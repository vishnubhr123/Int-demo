using System.Text.Json;
using System.Text.Json.Nodes;
using Dapper;
using Engine.Api.Auth;
using Engine.Canonical;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Engine;
namespace Engine.Api.Endpoints;

public sealed record NewFlowRequest(string? Name, string? Partner, string? Format);
public sealed record SaveFlowRequest(string? Name, string? Owner, FlowSloSettings? Slo, JsonElement? ProdOverrides);
public sealed record TestChannelRequest(ConnectorConfig? Source, List<DestinationConfig>? Destinations);
public sealed record DecisionRequest(string? Note);

/// <summary>
/// Integration Portal: the control plane over flows. Onboarding (profile from a template, samples, certification set),
/// configuration (profile, connections, routing, delivery, schedule), test to production with a second person's approval,
/// rollback, and service levels per flow. Tracing and the held-documents queue are in ProfileEndpoints.
/// </summary>
public static class PortalEndpoints
{
    private static readonly JsonSerializerOptions J = new(JsonSerializerDefaults.Web);

    public sealed record Step(string Key, string Title, bool Done, string Detail);

    /// <summary>Production settings replace the test ones key by key: { source: {k: v}, destinations: { "name": {k: v} } }.</summary>
    public static ChannelConfig ApplyOverrides(ChannelConfig cfg, string overridesJson)
    {
        var o = JsonNode.Parse(string.IsNullOrWhiteSpace(overridesJson) ? "{}" : overridesJson) as JsonObject ?? new JsonObject();
        if (o["source"] is JsonObject src) foreach (var (k, v) in src) if (v is not null) cfg.Source.Settings[k] = v.ToString();
        if (o["destinations"] is JsonObject ds)
            foreach (var d in cfg.Destinations)
                if (ds[d.Name] is JsonObject dv) foreach (var (k, v) in dv) if (v is not null) d.Settings[k] = v.ToString();
        return cfg;
    }

    private static async Task<int> ReadyDocsAsync(Db db, Guid tenantId, Guid channelId, CancellationToken ct)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteScalarAsync<int>("select count(*) from documents where channel_id=@channelId and status='READY'", new { channelId });
    }

    private static string StageOf(FlowRow f, VendorProfileRow? p, int golden) =>
        f.ProdChannelId is not null ? "PRODUCTION" : f.TestChannelId is not null ? "TEST" : golden > 0 || p?.Status is "IN_REVIEW" or "APPROVED" ? "CERTIFICATION" : "ONBOARDING";

    private static async Task<IResult?> DeployAsync(ChannelRepo channels, EngineManager engine, Guid tid, Guid id)
    {
        var row = await channels.GetAsync(tid, id);
        if (row is null) return Results.NotFound();
        await channels.SetEnabledAsync(tid, id, true);
        try { await engine.DeployAsync(row); }
        catch (Exception ex) { await channels.SetEnabledAsync(tid, id, false); return Results.BadRequest(new { error = "The channel could not start: " + ex.Message }); }
        return null;
    }

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/portal/flows").RequireAuthorization(Policies.Viewer);

        g.MapGet("", async (HttpContext http, FlowRepo flows, VendorProfileRepo profiles, EngineManager engine, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var list = new List<object>();
            var plist = (await profiles.ListAsync(tid, ct)).ToDictionary(p => p.Id);
            foreach (var f in await flows.ListAsync(tid, ct))
            {
                var p = f.ProfileId is { } pid ? plist.GetValueOrDefault(pid) : null;
                var golden = p is null ? 0 : (await profiles.GoldenAsync(tid, p.Id, ct)).Count;
                var slo = await FlowSlo.MeasureAsync(flows, f, ct);
                list.Add(new
                {
                    f.Id, f.Name, f.Partner, f.Document, f.Owner, stage = StageOf(f, p, golden), f.UpdatedAt,
                    profile = p is null ? null : new { p.Id, p.Name, p.Status, p.ApprovedVersion },
                    test = f.TestChannelId is { } t ? engine.StateOf(t).State : null, production = f.ProdChannelId is { } pc ? engine.StateOf(pc).State : null,
                    held = slo?.Stats.Held ?? 0, slo = slo is null ? "no-data" : slo.Breached ? "breached" : slo.Objectives.All(o => o.State == "no-data") ? "no-data" : "met"
                });
            }
            return Results.Ok(list);
        });

        g.MapPost("", async (NewFlowRequest req, HttpContext http, FlowRepo flows, VendorProfileRepo profiles, AuditRepo audit, CancellationToken ct) =>
        {
            var partner = (req.Partner ?? "").Trim(); var format = req.Format ?? "x12-810";
            var name = string.IsNullOrWhiteSpace(req.Name) ? $"{partner} invoices" : req.Name.Trim();
            if (partner.Length is 0 or > 100) return Results.BadRequest(new { error = "Enter the partner (max 100 characters)." });
            if (name.Length > 90) return Results.BadRequest(new { error = "The flow name can have at most 90 characters." });
            if (!BaseMappers.Formats.Contains(format)) return Results.BadRequest(new { error = "Choose what the partner sends." });
            var tid = http.TenantId();
            try
            {
                // onboarding starts from a template: the usual routines and OnCare's charge-code table
                var profile = await profiles.CreateAsync(tid, name, partner, "invoice", VendorProfile.Template(partner, format).ToJson(), http.Email(), ct);
                var flow = await flows.CreateAsync(tid, name, partner, "invoice", profile.Id, new FlowSloSettings().ToJson(), http.Email(), ct);
                await audit.WriteAsync(tid, http.UserId(), http.Email(), "flow.created", "flow", flow.Id.ToString(), new { name, partner, format }, http.Ip(), ct);
                return Results.Created($"/api/portal/flows/{flow.Id}", new { flow.Id, profileId = profile.Id });
            }
            catch (Npgsql.PostgresException ex) when (ex.SqlState == "23505") { return Results.Conflict(new { error = "A flow or profile with this name already exists." }); }
        }).RequireAuthorization(Policies.Editor);

        g.MapGet("/{id:guid}", async (Guid id, HttpContext http, FlowRepo flows, VendorProfileRepo profiles, ChannelRepo channels, EngineManager engine, Db db, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var f = await flows.GetAsync(tid, id, ct);
            if (f is null) return Results.NotFound();
            var p = f.ProfileId is { } pid ? await profiles.GetAsync(tid, pid, ct) : null;
            var parity = p is null ? null : await ProfileEndpoints.ParityAsync(profiles, tid, p, ct);
            var golden = p is null ? 0 : (await profiles.GoldenAsync(tid, p.Id, ct)).Count;
            var test = f.TestChannelId is { } t ? await channels.GetAsync(tid, t, ct) : null;
            var prod = f.ProdChannelId is { } pc ? await channels.GetAsync(tid, pc, ct) : null;
            var testDocs = test is null ? 0 : await ReadyDocsAsync(db, tid, test.Id, ct);
            var promotions = await flows.PromotionsAsync(tid, id, ct);
            var steps = new List<Step>
            {
                new("profile", "Partner profile from a template", p is not null, p is null ? "No profile." : $"{p.Name}: {p.Status.ToLowerInvariant().Replace('_', ' ')}"),
                new("certification", "Certification test set", parity is { Files.Count: > 0, UnexplainedMoney: 0 }, golden == 0 ? "Add real files with the old path's output." : parity!.UnexplainedMoney == 0 ? $"{golden} file(s), no unexplained money differences." : $"{parity.UnexplainedMoney} unexplained money difference(s)."),
                new("approved", "Profile approved by a second person", p?.Status == "APPROVED", p?.ApprovedVersion is { } v ? $"Version {v} runs." : "Not approved yet."),
                new("test", "Running in test with real connections", test is not null && testDocs > 0, test is null ? "No test channel yet." : $"{testDocs} document(s) processed in test."),
                new("golive", "Go/no-go: shadow, business owner, rollback", parity?.Go == true, parity is null ? "" : string.Join(" ", parity.Checks.Where(c => !c.Ok).Select(c => c.Text)) is { Length: > 0 } miss ? miss : "Every check passes."),
                new("production", "Promoted to production with approval", prod is not null, prod is null ? "Not in production." : $"Production channel {(engine.StateOf(prod.Id).State == "DEPLOYED" ? "running" : "stopped")}."),
            };
            object? Ch(ChannelRow? r) => r is null ? null : new { r.Id, r.Name, state = engine.StateOf(r.Id).State, config = r.ParseConfig() };
            return Results.Ok(new
            {
                f.Id, f.Name, f.Partner, f.Document, f.Owner, stage = StageOf(f, p, golden), f.CreatedBy, f.UpdatedAt,
                slo = FlowSloSettings.Parse(f.Slo), prodOverrides = JsonNode.Parse(f.ProdOverrides), canRollback = f.PreviousProdConfig is not null,
                profile = p is null ? null : new { p.Id, p.Name, p.Status, p.ApprovedVersion, p.DraftVersion },
                test = Ch(test), production = Ch(prod), steps,
                promotions = promotions.Select(x => new { x.Id, x.RequestedBy, x.RequestedAt, x.Status, x.DecidedBy, x.DecidedAt, x.Note, x.ProfileVersion,
                    canDecide = x.Status == "PENDING" && !string.Equals(x.RequestedBy, http.Email(), StringComparison.OrdinalIgnoreCase) }),
                serviceLevels = await FlowSlo.MeasureAsync(flows, f, ct),
                readyToPromote = steps.Take(5).All(s => s.Done),
            });
        });

        g.MapPut("/{id:guid}", async (Guid id, SaveFlowRequest req, HttpContext http, FlowRepo flows, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var f = await flows.GetAsync(tid, id, ct);
            if (f is null) return Results.NotFound();
            if (req.Slo is { } s && s.Validate() is { Count: > 0 } errs) return Results.BadRequest(new { error = string.Join(" ", errs) });
            if (req.Name is { } n) { if (n.Trim().Length is 0 or > 90) return Results.BadRequest(new { error = "The flow name must have 1 to 90 characters." }); f.Name = n.Trim(); }
            if (req.Owner is { } o) f.Owner = o.Trim();
            if (req.Slo is { } slo) f.Slo = slo.ToJson();
            if (req.ProdOverrides is { ValueKind: JsonValueKind.Object } po) f.ProdOverrides = po.GetRawText();
            await flows.UpdateAsync(tid, f, ct);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "flow.updated", "flow", id.ToString(), new { f.Name, f.Owner, slo = req.Slo }, http.Ip(), ct);
            return Results.Ok();
        }).RequireAuthorization(Policies.Editor);

        // the test channel: the flow's real connections, routing, delivery and schedule, running the approved profile
        g.MapPost("/{id:guid}/test-channel", async (Guid id, TestChannelRequest req, HttpContext http, FlowRepo flows, VendorProfileRepo profiles, ChannelRepo channels, EngineManager engine, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var f = await flows.GetAsync(tid, id, ct);
            if (f is null || f.ProfileId is null) return Results.NotFound();
            if (req.Source is null || req.Destinations is not { Count: > 0 }) return Results.BadRequest(new { error = "Say where documents arrive and where they go." });
            var cfg = new ChannelConfig { Source = req.Source, Destinations = req.Destinations, Profile = new ProfileRef { ProfileId = f.ProfileId.Value }, MaxRetries = 5, RetryBackoffSeconds = 30 };
            if (cfg.Validate() is { Count: > 0 } errs) return Results.BadRequest(new { error = string.Join(" ", errs) });
            ChannelRow row;
            try
            {
                if (f.TestChannelId is { } existing && await channels.GetAsync(tid, existing, ct) is not null)
                    row = (await channels.UpdateAsync(tid, existing, $"{f.Name} (test)", $"Test path of flow {f.Name}.", cfg, http.Email(), ct))!;
                else
                    row = await channels.CreateAsync(tid, $"{f.Name} (test)", $"Test path of flow {f.Name}.", cfg, http.Email(), ct);
            }
            catch (Npgsql.PostgresException ex) when (ex.SqlState == "23505") { return Results.Conflict(new { error = $"A channel called '{f.Name} (test)' already exists." }); }
            f.TestChannelId = row.Id;
            await flows.UpdateAsync(tid, f, ct);
            if (await DeployAsync(channels, engine, tid, row.Id) is { } failed) return failed;
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "flow.test_channel", "flow", id.ToString(), new { channel = row.Id, source = cfg.Source.Type, destinations = cfg.Destinations.Select(d => d.Type) }, http.Ip(), ct);
            return Results.Ok(new { channelId = row.Id, state = engine.StateOf(row.Id).State });
        }).RequireAuthorization(Policies.Editor);

        // test -> production: requested by one person, approved by another; every onboarding step must be done
        g.MapPost("/{id:guid}/promote", async (Guid id, DecisionRequest req, HttpContext http, FlowRepo flows, VendorProfileRepo profiles, ChannelRepo channels, Db db, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var f = await flows.GetAsync(tid, id, ct);
            if (f is null || f.ProfileId is null) return Results.NotFound();
            var p = await profiles.GetAsync(tid, f.ProfileId.Value, ct);
            if (p is null) return Results.NotFound();
            var parity = await ProfileEndpoints.ParityAsync(profiles, tid, p, ct);
            var test = f.TestChannelId is { } t ? await channels.GetAsync(tid, t, ct) : null;
            var missing = parity.Checks.Where(c => !c.Ok).Select(c => c.Text).ToList();
            if (test is null) missing.Add("There is no test channel.");
            else if (await ReadyDocsAsync(db, tid, test.Id, ct) == 0) missing.Add("No document has passed through the test channel yet.");
            if (missing.Count > 0) return Results.BadRequest(new { error = "Not ready for production: " + string.Join(" ", missing), missing });
            var snapshot = test!.Config;
            var pr = await flows.RequestAsync(tid, id, http.Email(), (req.Note ?? "").Trim(), snapshot, p.ApprovedVersion, ct);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "flow.promotion_requested", "flow", id.ToString(), new { promotion = pr.Id, profileVersion = p.ApprovedVersion }, http.Ip(), ct);
            return Results.Ok(new { pr.Id, pr.Status });
        }).RequireAuthorization(Policies.Editor);

        g.MapPost("/{id:guid}/promotions/{pid:guid}/approve", async (Guid id, Guid pid, DecisionRequest req, HttpContext http, FlowRepo flows, ChannelRepo channels, EngineManager engine, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var f = await flows.GetAsync(tid, id, ct);
            var pr = f is null ? null : (await flows.PromotionsAsync(tid, id, ct)).FirstOrDefault(x => x.Id == pid);
            if (f is null || pr is null) return Results.NotFound();
            if (pr.Status != "PENDING") return Results.Conflict(new { error = "This request was already decided." });
            if (string.Equals(pr.RequestedBy, http.Email(), StringComparison.OrdinalIgnoreCase))
                return Results.Json(new { error = "A second person must approve the move to production. You requested it." }, statusCode: 403);
            // production gets exactly the configuration that was tested, with the production connection settings
            var cfg = ApplyOverrides(ChannelConfig.FromJson(pr.Snapshot), f.ProdOverrides);
            if (cfg.Validate() is { Count: > 0 } errs) return Results.BadRequest(new { error = string.Join(" ", errs) });
            ChannelRow row;
            try
            {
                if (f.ProdChannelId is { } existing && await channels.GetAsync(tid, existing, ct) is { } current)
                {
                    f.PreviousProdConfig = current.Config;
                    row = (await channels.UpdateAsync(tid, existing, f.Name, $"Production path of flow {f.Name}.", cfg, http.Email(), ct))!;
                }
                else row = await channels.CreateAsync(tid, f.Name, $"Production path of flow {f.Name}.", cfg, http.Email(), ct);
            }
            catch (Npgsql.PostgresException ex) when (ex.SqlState == "23505") { return Results.Conflict(new { error = $"A channel called '{f.Name}' already exists. Rename the flow or the channel." }); }
            if (!await flows.DecideAsync(tid, pid, "APPROVED", http.Email(), (req.Note ?? "").Trim(), ct)) return Results.Conflict(new { error = "This request was already decided." });
            f.ProdChannelId = row.Id; f.Stage = "PRODUCTION";
            await flows.UpdateAsync(tid, f, ct);
            if (await DeployAsync(channels, engine, tid, row.Id) is { } failed) return failed;
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "flow.promoted", "flow", id.ToString(), new { promotion = pid, channel = row.Id, pr.ProfileVersion, requestedBy = pr.RequestedBy }, http.Ip(), ct);
            return Results.Ok(new { channelId = row.Id, state = engine.StateOf(row.Id).State });
        }).RequireAuthorization(Policies.Editor);

        g.MapPost("/{id:guid}/promotions/{pid:guid}/reject", async (Guid id, Guid pid, DecisionRequest req, HttpContext http, FlowRepo flows, AuditRepo audit, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Note)) return Results.BadRequest(new { error = "Say why it is not ready." });
            var tid = http.TenantId();
            if (!await flows.DecideAsync(tid, pid, "REJECTED", http.Email(), req.Note.Trim(), ct)) return Results.Conflict(new { error = "This request was already decided." });
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "flow.promotion_rejected", "flow", id.ToString(), new { promotion = pid, req.Note }, http.Ip(), ct);
            return Results.Ok();
        }).RequireAuthorization(Policies.Editor);

        // switch back to the production configuration that ran before the last promotion
        g.MapPost("/{id:guid}/rollback", async (Guid id, DecisionRequest req, HttpContext http, FlowRepo flows, ChannelRepo channels, EngineManager engine, AuditRepo audit, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Note)) return Results.BadRequest(new { error = "Say why you roll back." });
            var tid = http.TenantId();
            var f = await flows.GetAsync(tid, id, ct);
            if (f is null) return Results.NotFound();
            if (f.ProdChannelId is not { } prodId || f.PreviousProdConfig is null) return Results.Conflict(new { error = "There is no earlier production configuration to go back to." });
            await channels.UpdateAsync(tid, prodId, f.Name, $"Production path of flow {f.Name} (rolled back).", ChannelConfig.FromJson(f.PreviousProdConfig), http.Email(), ct);
            f.PreviousProdConfig = null;
            await flows.UpdateAsync(tid, f, ct);
            await flows.MarkRolledBackAsync(tid, id, ct);
            if (await DeployAsync(channels, engine, tid, prodId) is { } failed) return failed;
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "flow.rolled_back", "flow", id.ToString(), new { req.Note }, http.Ip(), ct);
            return Results.Ok();
        }).RequireAuthorization(Policies.Editor);

        g.MapDelete("/{id:guid}", async (Guid id, HttpContext http, FlowRepo flows, AuditRepo audit, CancellationToken ct) =>
        {
            // channels and the profile stay; only the flow record goes
            if (!await flows.DeleteAsync(http.TenantId(), id, ct)) return Results.NotFound();
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "flow.deleted", "flow", id.ToString(), null, http.Ip(), ct);
            return Results.NoContent();
        }).RequireAuthorization(Policies.Admin);

        // replay straight from the trace page
        app.MapGet("/api/portal/route-fields", () => Results.Ok(RouteRule.Fields)).RequireAuthorization(Policies.Viewer);
    }
}
