using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Dapper;
using Engine.Api.Auth;
using Engine.Canonical;
using Engine.Core;
using Engine.Data;
using NbOncare;
namespace Engine.Api.Endpoints;

public sealed record NewProfileRequest(string? Name, string? Vendor, string? Format);
public sealed record SaveProfileRequest(string? Name, JsonElement Definition);
public sealed record ReviewRequest(int DraftVersion, string? Note);
public sealed record ProfileTestRequest(string? Text);
public sealed record GoldenRequest(string? Name, string? Text, string? OncareRule, int? CustomerId, List<GoldenExpectation>? Expected);
public sealed record ExplainRequest(string? Key, string? Note);
public sealed record GoliveRequest(string? ShadowStarted, string? Owner, string? OwnerApprovedAt, bool RollbackReady, string? Notes);
public sealed record RejectHeldRequest(string? Note);

/// <summary>
/// Vendor profiles (configuration per partner), their review, golden-file parity and go/no-go; held documents with reason codes;
/// and tracing documents by PO, invoice, vendor or customer.
/// </summary>
public static class ProfileEndpoints
{
    private const int MaxInput = 8 * 1024 * 1024;
    private static readonly JsonSerializerOptions J = new(JsonSerializerDefaults.Web);

    private static object Summary(CanonicalInvoice d) => new
    {
        d.InvoiceNumber, d.DocumentType, d.PoNumber, d.InvoiceDate, d.TransactionId, customer = d.Customer, shipTo = d.ShipTo, d.Summary, d.Stated,
        lines = d.Lines.Count, d.Holds, d.Trace, held = d.Held,
        holdDetails = d.Holds.Select(h => new { h.Code, h.Message, title = HoldReasons.Get(h.Code).Title, whatToDo = HoldReasons.Get(h.Code).WhatToDo })
    };

    public sealed record Golive(string? ShadowStarted, string? Owner, string? OwnerApprovedAt, bool RollbackReady, string? Notes);
    public sealed record GoCheck(string Key, bool Ok, string Text);
    public sealed record ParityOutcome(List<object> Files, int UnexplainedMoney, int UnexplainedOther, Golive Golive, int ShadowDays, List<GoCheck> Checks, bool Go);

    /// <summary>Golden-file replay plus the go/no-go checklist of a profile. Used by the profile page and by promotion to production.</summary>
    public static async Task<ParityOutcome> ParityAsync(VendorProfileRepo repo, Guid tenantId, VendorProfileRow row, CancellationToken ct)
    {
        var golden = await repo.GoldenAsync(tenantId, row.Id, ct);
        var files = await Task.Run(() => { var l = Replay(VendorProfile.FromJson(row.Draft), golden, out var m, out var o); return (l: l, m: m, o: o); }, ct);
        var gl = JsonSerializer.Deserialize<Golive>(row.Golive, J) ?? new Golive(null, null, null, false, null);
        var shadowDays = WorkingDays(gl.ShadowStarted);
        var checks = new List<GoCheck>
        {
            new("approved", row.Status == "APPROVED", row.Status == "APPROVED" ? $"Profile approved by a second person (version {row.ApprovedVersion})." : "The current draft is not approved yet."),
            new("golden", golden.Count > 0, golden.Count > 0 ? $"{golden.Count} golden file(s) in the certification set." : "Add at least one real file with the old path's output (certification set)."),
            new("parity", golden.Count > 0 && files.m == 0, files.m == 0 ? "No unexplained money differences against the old path." : $"{files.m} unexplained money difference(s) against the old path."),
            new("shadow", shadowDays >= 5, gl.ShadowStarted is null ? "Shadow run not started (at least 5 working days of live copies)." : $"Shadow running for {shadowDays} working day(s) (5 needed)."),
            new("owner", !string.IsNullOrWhiteSpace(gl.Owner) && !string.IsNullOrWhiteSpace(gl.OwnerApprovedAt), string.IsNullOrWhiteSpace(gl.Owner) ? "No go decision from the business owner yet." : $"Go given by {gl.Owner} on {gl.OwnerApprovedAt}."),
            new("rollback", gl.RollbackReady, gl.RollbackReady ? "The old path stays ready to roll back." : "Confirm the old path stays ready to roll back."),
        };
        return new ParityOutcome(files.l, files.m, files.o, gl, shadowDays, checks, checks.All(c => c.Ok));
    }

    /// <summary>Working days (Mon-Fri) from the shadow start to today.</summary>
    private static int WorkingDays(string? start)
    {
        if (!DateTime.TryParse(start, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var s)) return 0;
        var n = 0;
        for (var d = s.Date; d < DateTime.UtcNow.Date; d = d.AddDays(1)) if (d.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday)) n++;
        return n;
    }

    private static List<object> Replay(VendorProfile p, List<GoldenFileRow> golden, out int unexplainedMoney, out int unexplainedOther)
    {
        unexplainedMoney = 0; unexplainedOther = 0;
        var list = new List<object>();
        foreach (var g in golden)
        {
            var expected = JsonSerializer.Deserialize<List<GoldenExpectation>>(g.Expected, J) ?? [];
            var explained = JsonSerializer.Deserialize<Dictionary<string, string>>(g.Explained, J) ?? [];
            var run = Pipeline.Run(p, g.Input);
            var diffs = Parity.Compare(expected, run).Select(d => new { d.Key, d.Invoice, d.Field, d.Expected, d.Actual, d.Money, explanation = explained.GetValueOrDefault(d.Key) }).ToList();
            unexplainedMoney += diffs.Count(d => d.Money && d.explanation is null);
            unexplainedOther += diffs.Count(d => !d.Money && d.explanation is null);
            list.Add(new
            {
                g.Id, g.Name, g.Source, g.CreatedBy, g.CreatedAt, invoices = expected.Count,
                passed = diffs.All(d => d.explanation is not null), diffs,
                held = run.Documents.Where(d => d.Held).Select(d => new { d.InvoiceNumber, codes = d.Holds.Select(h => h.Code).Distinct() }),
                failed = run.FailedReason
            });
        }
        return list;
    }

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/profiles").RequireAuthorization(Policies.Viewer);

        g.MapGet("/catalog", () => Results.Ok(new
        {
            routines = Routines.Catalog, formats = BaseMappers.Formats, kinds = Routines.Kinds, reasons = HoldReasons.All,
            delimitedFields = BaseMappers.DelimitedFields, oncareSac = Routines.OncareSacTable, oncareRules = InvoiceRules.Catalog.Select(r => new { r.Key, r.Title, r.Family })
        }));

        g.MapGet("", async (HttpContext http, VendorProfileRepo repo, CancellationToken ct) =>
            Results.Ok((await repo.ListAsync(http.TenantId(), ct)).Select(r => new { r.Id, r.Name, r.Vendor, r.Document, r.Status, r.DraftVersion, r.ApprovedVersion, r.UpdatedBy, r.UpdatedAt, format = VendorProfile.FromJson(r.Draft).Format })));

        g.MapPost("", async (NewProfileRequest req, HttpContext http, VendorProfileRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            var name = (req.Name ?? "").Trim(); var vendor = (req.Vendor ?? "").Trim(); var format = req.Format ?? "x12-810";
            if (name.Length is 0 or > 100) return Results.BadRequest(new { error = "Enter a profile name (max 100 characters)." });
            if (vendor.Length is 0 or > 100) return Results.BadRequest(new { error = "Enter the vendor (max 100 characters)." });
            if (!BaseMappers.Formats.Contains(format)) return Results.BadRequest(new { error = "Choose a format." });
            try
            {
                var row = await repo.CreateAsync(http.TenantId(), name, vendor, "invoice", VendorProfile.Template(vendor, format).ToJson(), http.Email(), ct);
                await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "profile.created", "profile", row.Id.ToString(), new { name, vendor, format }, http.Ip(), ct);
                return Results.Created($"/api/profiles/{row.Id}", new { row.Id });
            }
            catch (Npgsql.PostgresException ex) when (ex.SqlState == "23505") { return Results.Conflict(new { error = "A profile with this name already exists." }); }
        }).RequireAuthorization(Policies.Editor);

        g.MapGet("/{id:guid}", async (Guid id, HttpContext http, VendorProfileRepo repo, CancellationToken ct) =>
        {
            var row = await repo.GetAsync(http.TenantId(), id, ct);
            if (row is null) return Results.NotFound();
            var versions = await repo.VersionsAsync(http.TenantId(), id, ct);
            return Results.Ok(new
            {
                row.Id, row.Name, row.Vendor, row.Document, row.Status, row.DraftVersion, row.ApprovedVersion, row.SubmittedBy, row.SubmittedAt, row.ReviewNote, row.UpdatedBy, row.UpdatedAt,
                definition = JsonNode.Parse(row.Draft), golive = JsonNode.Parse(row.Golive),
                versions = versions.Select(v => new { v.Version, v.Author, v.ApprovedBy, v.ApprovedAt, v.Note, definition = JsonNode.Parse(v.Definition) }),
                canApprove = row.Status == "IN_REVIEW" && !string.Equals(row.SubmittedBy, http.Email(), StringComparison.OrdinalIgnoreCase) && !string.Equals(row.UpdatedBy, http.Email(), StringComparison.OrdinalIgnoreCase),
            });
        });

        g.MapPut("/{id:guid}", async (Guid id, SaveProfileRequest req, HttpContext http, VendorProfileRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            var row = await repo.GetAsync(http.TenantId(), id, ct);
            if (row is null) return Results.NotFound();
            VendorProfile p;
            try { p = req.Definition.Deserialize<VendorProfile>(VendorProfile.Json) ?? new(); }
            catch (JsonException ex) { return Results.BadRequest(new { error = "The profile could not be read: " + ex.Message }); }
            var errors = p.Validate();
            var name = (req.Name ?? row.Name).Trim();
            if (name.Length is 0 or > 100) errors.Add("Enter a profile name (max 100 characters).");
            if (errors.Count > 0) return Results.BadRequest(new { error = string.Join(" ", errors), errors });
            var json = p.ToJson();
            if (json.Length > 1_000_000) return Results.BadRequest(new { error = "The profile is larger than 1 MB." });
            var saved = await repo.SaveDraftAsync(http.TenantId(), id, name, p.Vendor, json, http.Email(), ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "profile.saved", "profile", id.ToString(), new { saved!.DraftVersion }, http.Ip(), ct);
            return Results.Ok(new { saved.Status, saved.DraftVersion });
        }).RequireAuthorization(Policies.Editor);

        g.MapPost("/{id:guid}/submit", async (Guid id, HttpContext http, VendorProfileRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            var row = await repo.SubmitAsync(http.TenantId(), id, http.Email(), ct);
            if (row is null) return Results.Conflict(new { error = "Only a draft can be sent for review." });
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "profile.submitted", "profile", id.ToString(), new { row.DraftVersion }, http.Ip(), ct);
            return Results.Ok(new { row.Status });
        }).RequireAuthorization(Policies.Editor);

        // four eyes: the reviewer approves exactly the draft they looked at, and cannot be its author
        g.MapPost("/{id:guid}/approve", async (Guid id, ReviewRequest req, HttpContext http, VendorProfileRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            var row = await repo.GetAsync(http.TenantId(), id, ct);
            if (row is null) return Results.NotFound();
            if (string.Equals(row.SubmittedBy, http.Email(), StringComparison.OrdinalIgnoreCase) || string.Equals(row.UpdatedBy, http.Email(), StringComparison.OrdinalIgnoreCase))
                return Results.Json(new { error = "A second person must approve the profile. You wrote or submitted this draft." }, statusCode: 403);
            var version = await repo.ApproveAsync(http.TenantId(), id, req.DraftVersion, http.Email(), (req.Note ?? "").Trim(), ct);
            if (version is null) return Results.Conflict(new { error = "The draft changed since you opened it, or it is not in review. Reload and review it again." });
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "profile.approved", "profile", id.ToString(), new { version, req.DraftVersion }, http.Ip(), ct);
            return Results.Ok(new { version });
        }).RequireAuthorization(Policies.Editor);

        g.MapPost("/{id:guid}/send-back", async (Guid id, ReviewRequest req, HttpContext http, VendorProfileRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Note)) return Results.BadRequest(new { error = "Say what needs to change." });
            var row = await repo.SendBackAsync(http.TenantId(), id, req.Note.Trim(), ct);
            if (row is null) return Results.Conflict(new { error = "The profile is not in review." });
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "profile.sent_back", "profile", id.ToString(), new { req.Note }, http.Ip(), ct);
            return Results.Ok(new { row.Status });
        }).RequireAuthorization(Policies.Editor);

        g.MapDelete("/{id:guid}", async (Guid id, HttpContext http, VendorProfileRepo repo, ChannelRepo channels, AuditRepo audit, CancellationToken ct) =>
        {
            var users = (await channels.ListAsync(http.TenantId())).Where(c => c.ParseConfig().Profile?.ProfileId == id).Select(c => c.Name).ToList();
            if (users.Count > 0) return Results.Conflict(new { error = "Channels use this profile: " + string.Join(", ", users) });
            if (!await repo.DeleteAsync(http.TenantId(), id, ct)) return Results.NotFound();
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "profile.deleted", "profile", id.ToString(), null, http.Ip(), ct);
            return Results.NoContent();
        }).RequireAuthorization(Policies.Admin);

        // preview: run the draft on a sample file, nothing is stored
        g.MapPost("/{id:guid}/test", async (Guid id, ProfileTestRequest req, HttpContext http, VendorProfileRepo repo, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Text) || req.Text.Length > MaxInput) return Results.BadRequest(new { error = "Paste or upload a sample file (8 MB max)." });
            var row = await repo.GetAsync(http.TenantId(), id, ct);
            if (row is null) return Results.NotFound();
            var r = await Task.Run(() => Pipeline.Run(VendorProfile.FromJson(row.Draft), req.Text), ct);
            return Results.Ok(new { failed = r.FailedReason, documents = r.Documents.Select(Summary), canonical = JsonNode.Parse(CanonicalJson.Write(r.Documents)) });
        }).RequireAuthorization(Policies.Editor).RequireRateLimiting("login");

        // ---- golden files and go/no-go ----

        g.MapPost("/{id:guid}/golden", async (Guid id, GoldenRequest req, HttpContext http, VendorProfileRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Text) || req.Text.Length > MaxInput) return Results.BadRequest(new { error = "Upload the real input file (8 MB max)." });
            if (await repo.GetAsync(http.TenantId(), id, ct) is null) return Results.NotFound();
            List<GoldenExpectation> expected; string source;
            if (!string.IsNullOrWhiteSpace(req.OncareRule))
            {
                // the old path's output, produced by OnCare's own parser for this file
                if (!InvoiceRules.TryParse(req.OncareRule, out _)) return Results.BadRequest(new { error = "Choose an OnCare rule." });
                RunResult old;
                try { old = await Task.Run(() => InvoiceRules.Run(req.Text, req.OncareRule, req.CustomerId ?? 0), ct); }
                catch (Exception ex) when (ex is not OperationCanceledException) { return Results.BadRequest(new { error = $"OnCare's parser could not read the file: {ex.GetBaseException().Message}" }); }
                expected = Parity.FromOncareOutput(old.Output);
                source = "oncare:" + req.OncareRule;
            }
            else
            {
                expected = req.Expected ?? [];
                source = "manual";
            }
            if (expected.Count == 0) return Results.BadRequest(new { error = "There is nothing to compare with: give the old path's output." });
            var name = string.IsNullOrWhiteSpace(req.Name) ? $"golden {DateTime.UtcNow:yyyy-MM-dd HH:mm}" : req.Name.Trim();
            var row = await repo.AddGoldenAsync(http.TenantId(), id, name.Length > 200 ? name[..200] : name, req.Text, JsonSerializer.Serialize(expected, J), source, http.Email(), ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "profile.golden_added", "profile", id.ToString(), new { name, source, invoices = expected.Count }, http.Ip(), ct);
            return Results.Created($"/api/profiles/{id}/golden/{row.Id}", new { row.Id, invoices = expected.Count });
        }).RequireAuthorization(Policies.Editor).RequireRateLimiting("login");

        g.MapGet("/{id:guid}/parity", async (Guid id, HttpContext http, VendorProfileRepo repo, CancellationToken ct) =>
        {
            var row = await repo.GetAsync(http.TenantId(), id, ct);
            if (row is null) return Results.NotFound();
            var p = await ParityAsync(repo, http.TenantId(), row, ct);
            return Results.Ok(new { files = p.Files, unexplainedMoney = p.UnexplainedMoney, unexplainedOther = p.UnexplainedOther, golive = p.Golive, shadowDays = p.ShadowDays, checks = p.Checks, go = p.Go });
        });

        g.MapPost("/{id:guid}/golden/{goldenId:guid}/explain", async (Guid id, Guid goldenId, ExplainRequest req, HttpContext http, VendorProfileRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Key)) return Results.BadRequest(new { error = "Choose the difference." });
            var file = (await repo.GoldenAsync(http.TenantId(), id, ct)).FirstOrDefault(x => x.Id == goldenId);
            if (file is null) return Results.NotFound();
            var explained = JsonSerializer.Deserialize<Dictionary<string, string>>(file.Explained, J) ?? [];
            if (string.IsNullOrWhiteSpace(req.Note)) explained.Remove(req.Key);
            else explained[req.Key] = $"{req.Note.Trim()} ({http.Email()}, {DateTime.UtcNow:yyyy-MM-dd})";
            await repo.ExplainAsync(http.TenantId(), goldenId, JsonSerializer.Serialize(explained, J), ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "profile.difference_explained", "profile", id.ToString(), new { req.Key, req.Note }, http.Ip(), ct);
            return Results.Ok();
        }).RequireAuthorization(Policies.Editor);

        g.MapDelete("/{id:guid}/golden/{goldenId:guid}", async (Guid id, Guid goldenId, HttpContext http, VendorProfileRepo repo, CancellationToken ct) =>
            await repo.DeleteGoldenAsync(http.TenantId(), goldenId, ct) ? Results.NoContent() : Results.NotFound()).RequireAuthorization(Policies.Editor);

        g.MapPut("/{id:guid}/golive", async (Guid id, GoliveRequest req, HttpContext http, VendorProfileRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            if (await repo.GetAsync(http.TenantId(), id, ct) is null) return Results.NotFound();
            static string? D(string? s) => DateTime.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d.ToString("yyyy-MM-dd") : null;
            var gl = new Golive(D(req.ShadowStarted), string.IsNullOrWhiteSpace(req.Owner) ? null : req.Owner.Trim(), D(req.OwnerApprovedAt), req.RollbackReady, req.Notes?.Trim());
            await repo.SetGoliveAsync(http.TenantId(), id, JsonSerializer.Serialize(gl, J), ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "profile.golive_updated", "profile", id.ToString(), gl, http.Ip(), ct);
            return Results.Ok(gl);
        }).RequireAuthorization(Policies.Editor);

        // ---- held documents (work queue) ----

        app.MapGet("/api/held", async (HttpContext http, Db db, ChannelAccessRepo access, CancellationToken ct) =>
        {
            var denied = await access.DeniedAsync(http);
            await using var c = await db.OpenTenantAsync(http.TenantId(), ct);
            var rows = (await c.QueryAsync<(Guid Id, Guid ChannelId, string Channel, DateTime ReceivedAt, string? Error, string? Codes, string? Invoices, string? Vendor)>(
                """
                select m.id, m.channel_id, ch.name, m.received_at, m.error,
                       string_agg(distinct d.hold_codes, ',') filter (where d.hold_codes <> ''), string_agg(distinct d.invoice_number, ', '), max(d.vendor)
                from messages m join channels ch on ch.id = m.channel_id left join documents d on d.message_id = m.id
                where m.status = 'HELD' and not exists (select 1 from messages r where r.original_message_id = m.id)
                group by m.id, m.channel_id, ch.name, m.received_at, m.error order by m.received_at desc limit 1000
                """)).Where(r => denied.CanView(r.ChannelId)).ToList();
            return Results.Ok(rows.Select(r =>
            {
                var codes = (r.Codes ?? (r.Error?.Contains("PARSE_FAILED") == true ? "PARSE_FAILED" : "")).Split(',', StringSplitOptions.RemoveEmptyEntries).Distinct().ToList();
                if (codes.Count == 0 && r.Error is not null) codes.Add("PARSE_FAILED");
                return new { id = r.Id, channelId = r.ChannelId, channel = r.Channel, receivedAt = r.ReceivedAt, reason = r.Error, codes, invoices = r.Invoices ?? "", vendor = r.Vendor ?? "",
                    titles = codes.Select(x => HoldReasons.Get(x).Title), whatToDo = codes.Select(x => HoldReasons.Get(x).WhatToDo).FirstOrDefault() ?? "" };
            }));
        }).RequireAuthorization(Policies.Viewer);

        app.MapPost("/api/held/{id:guid}/reject", async (Guid id, RejectHeldRequest req, HttpContext http, Db db, ChannelAccessRepo access, AuditRepo audit, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Note)) return Results.BadRequest(new { error = "Say why the document is rejected." });
            await using var c = await db.OpenTenantAsync(http.TenantId(), ct);
            var channelId = await c.ExecuteScalarAsync<Guid?>("select channel_id from messages where id=@id and status='HELD'", new { id });
            if (channelId is null || !(await access.DeniedAsync(http)).CanEdit(channelId.Value)) return Results.NotFound();
            await c.ExecuteAsync("update messages set status='REJECTED', error = error || ' | Rejected: ' || @note where id=@id", new { id, note = req.Note.Trim() });
            await c.ExecuteAsync("update documents set status='REJECTED' where message_id=@id", new { id });
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "message.rejected", "message", id.ToString(), new { req.Note }, http.Ip(), ct);
            return Results.Ok();
        }).RequireAuthorization(Policies.Editor);

        // ---- trace ----

        app.MapGet("/api/trace", async (string? q, HttpContext http, DocumentRepo docs, ChannelAccessRepo access, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(q) || q.Trim().Length < 2) return Results.BadRequest(new { error = "Type at least 2 characters of a PO, invoice, vendor or customer." });
            var denied = await access.DeniedAsync(http);
            return Results.Ok((await docs.SearchAsync(http.TenantId(), q.Trim(), 200, ct)).Where(d => denied.CanView(d.ChannelId)));
        }).RequireAuthorization(Policies.Viewer);
    }
}
