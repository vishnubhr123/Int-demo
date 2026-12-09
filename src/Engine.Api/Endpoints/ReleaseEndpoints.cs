using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Api.Auth;
using Engine.Api.DevEx;
using Engine.Core;
using Engine.Data;
namespace Engine.Api.Endpoints;

public sealed record CreateReleaseRequest(string Name, string? Note, string[]? Channels, string[]? Mappings, string[]? CodeLibrary, string[]? Alerts, string[]? ConfigKeys);
public sealed record PromoteRequest(string TargetUrl, string Token);

/// <summary>
/// Releases: a frozen set of channels, mappings, code library entries, alert rules and configuration key names.
/// A promotion shows the diff against the target, needs a second person's approval, applies all items or none on the target,
/// and can be rolled back in one action. Secret values never travel; missing configuration keys block the promotion.
/// </summary>
public static class ReleaseEndpoints
{
    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/releases").RequireAuthorization(Policies.Editor);

        g.MapGet("", async (HttpContext http, ReleaseRepo repo, CancellationToken ct) =>
            Results.Ok((await repo.ListAsync(http.TenantId(), ct)).Select(r => Summary(r))));

        g.MapGet("/{id:guid}", async (Guid id, HttpContext http, ReleaseRepo repo, CancellationToken ct) =>
        {
            var r = await repo.GetAsync(http.TenantId(), id, ct);
            if (r is null) return Results.NotFound();
            var promotions = await repo.PromotionsAsync(http.TenantId(), id, ct);
            return Results.Ok(new { release = Summary(r), files = JsonNode.Parse(r.Files), promotions = promotions.Select(View) });
        });

        g.MapPost("", async (CreateReleaseRequest req, HttpContext http, ReleaseRepo repo, WorkspaceService ws, ConfigRepo config, AuditRepo audit, CancellationToken ct) =>
        {
            var name = (req.Name ?? "").Trim();
            if (name.Length is 0 or > 100) return Results.BadRequest(new { error = "Give the release a name (at most 100 characters)." });
            var tid = http.TenantId();
            var all = await ws.ExportAsync(tid, ct);
            var items = all.Where(f => f.Key.Contains('/')).Select(f => (Path: f.Key, Node: JsonNode.Parse(f.Value)!.AsObject())).ToList();
            var want = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            void Want(string kind, string[]? names) { foreach (var n in names ?? []) want.Add(kind + "\n" + n.Trim()); }
            Want("channel", req.Channels); Want("mapping", req.Mappings); Want("code", req.CodeLibrary); Want("alert", req.Alerts);
            var missing = want.Where(w => !items.Any(i => w.Equals((string)i.Node["kind"]! + "\n" + (string)i.Node["name"]!, StringComparison.OrdinalIgnoreCase))).Select(w => w.Replace('\n', ' ')).ToList();
            if (missing.Count > 0) return Results.BadRequest(new { error = "Not found here: " + string.Join(", ", missing) });
            // a channel brings the mapping it uses
            foreach (var i in items.Where(i => (string)i.Node["kind"]! == "channel" && want.Contains("channel\n" + (string)i.Node["name"]!)).ToList())
                if ((string?)i.Node["mapping"] is { } m) want.Add("mapping\n" + m);
            if (want.Count == 0) return Results.BadRequest(new { error = "Choose at least one item." });
            var files = await ws.ExportSomeAsync(tid, (kind, n) => want.Contains(kind + "\n" + n), ct);
            // the configuration keys it needs (names only): those its items use, and those chosen
            var keys = new SortedSet<string>(files.Values.SelectMany(WorkspaceService.KeysUsed), StringComparer.OrdinalIgnoreCase);
            foreach (var k in req.ConfigKeys ?? []) if (!string.IsNullOrWhiteSpace(k)) keys.Add(k.Trim());
            var here = (await config.ListAsync(tid, ct)).ToDictionary(v => v.Key, StringComparer.OrdinalIgnoreCase);
            files[WorkspaceService.ConfigKeysFile] = StableJson.Write(new JsonObject
            {
                ["kind"] = "config-keys", ["required"] = true,
                ["keys"] = new JsonArray(keys.Select(k => (JsonNode)new JsonObject { ["key"] = k, ["secret"] = here.TryGetValue(k, out var v) && v.Secret, ["description"] = here.TryGetValue(k, out var d) ? d.Description : "" }).ToArray())
            });
            try
            {
                var row = await repo.CreateAsync(tid, name, (req.Note ?? "").Trim(), JsonSerializer.Serialize(files), keys.ToArray(), http.Email(), ct);
                await audit.WriteAsync(tid, http.UserId(), http.Email(), "release.created", "release", row.Id.ToString(), new { name, items = files.Count - 2, keys }, http.Ip());
                return Results.Created($"/api/releases/{row.Id}", Summary(row));
            }
            catch (Npgsql.PostgresException ex) when (ex.SqlState == Npgsql.PostgresErrorCodes.UniqueViolation)
            {
                return Results.Conflict(new { error = "A release with this name already exists." });
            }
        });

        // ask the target what would change (its diff, missing keys, problems) and wait for a second person
        g.MapPost("/{id:guid}/promotions", async (Guid id, PromoteRequest req, HttpContext http, ReleaseRepo repo, ReleaseTargetClient target, SecretProtector protector, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var r = await repo.GetAsync(tid, id, ct);
            if (r is null) return Results.NotFound();
            if (string.IsNullOrWhiteSpace(req.Token) || !req.Token.StartsWith(ApiTokens.TokenPrefix)) return Results.BadRequest(new { error = "Paste an API token of the target environment (nbt_…) with the workspace:read and workspace:write scopes." });
            ReleaseTargetClient.Response res;
            try { res = await target.PostAsync(req.TargetUrl, req.Token.Trim(), "api/workspace/plan", new { files = Files(r) }, ct); }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or HttpRequestException or TaskCanceledException)
            {
                return Results.BadRequest(new { error = "The target could not be reached: " + ex.Message });
            }
            if (res.Status != 200) return Results.Json(new { error = $"The target answered {res.Status}: {(string?)res.Body?["error"] ?? ""}".TrimEnd(' ', ':') }, statusCode: 502);
            var plan = res.Body!;
            if (plan["canApply"]?.GetValue<bool>() != true)
                return Results.Json(new { error = "The target cannot take this release: " + string.Join(" ", plan["blocking"]?.AsArray().Select(b => (string?)b) ?? []), plan }, statusCode: 422);
            var url = (await target.CheckAsync(req.TargetUrl, ct)).ToString();
            var p = await repo.RequestAsync(tid, id, url, protector.Protect(req.Token.Trim()), plan.ToJsonString(), http.Email(), ct);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "release.promotion_requested", "release", id.ToString(), new { release = r.Name, target = url, changes = (int?)plan["changes"] }, http.Ip());
            return Results.Created($"/api/releases/promotions/{p.Id}", View(p));
        }).RequireAuthorization(Policies.Editor);

        g.MapGet("/promotions", async (HttpContext http, ReleaseRepo repo, CancellationToken ct) =>
            Results.Ok((await repo.PromotionsAsync(http.TenantId(), null, ct)).Select(View)));

        g.MapGet("/promotions/{pid:guid}", async (Guid pid, HttpContext http, ReleaseRepo repo, CancellationToken ct) =>
            await repo.GetPromotionAsync(http.TenantId(), pid, ct) is { } p ? Results.Ok(View(p)) : Results.NotFound());

        // a second person approves: the target applies everything in one transaction, or nothing
        g.MapPost("/promotions/{pid:guid}/approve", async (Guid pid, HttpContext http, ReleaseRepo repo, ReleaseTargetClient target, SecretProtector protector, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var p = await repo.GetPromotionAsync(tid, pid, ct);
            if (p is null) return Results.NotFound();
            if (p.Status != "PENDING") return Results.Conflict(new { error = $"This promotion is {p.Status.ToLowerInvariant()}." });
            if (string.Equals(p.RequestedBy, http.Email(), StringComparison.OrdinalIgnoreCase))
                return Results.Json(new { error = "Someone other than the requester must approve the promotion." }, statusCode: 403);
            var r = (await repo.GetAsync(tid, p.ReleaseId, ct))!;
            var hash = (string?)JsonNode.Parse(p.Plan)?["planHash"];
            ReleaseTargetClient.Response res;
            try { res = await target.PostAsync(p.TargetUrl, protector.Unprotect(p.TargetToken) ?? "", "api/workspace/apply", new { files = Files(r), planHash = hash, source = $"release {r.Name}" }, ct); }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or HttpRequestException or TaskCanceledException)
            {
                return Results.Json(new { error = "The target could not be reached: " + ex.Message }, statusCode: 502);
            }
            var err = (string?)res.Body?["error"];
            if (res.Status == 409)
                return Results.Conflict(new { error = "The target changed after the diff was made. Request the promotion again to see the new diff." });
            if (res.Status != 200)
            {
                await repo.SetStatusAsync(tid, pid, "PENDING", "FAILED", http.Email(), error: $"{res.Status}: {err}", ct: ct);
                await audit.WriteAsync(tid, http.UserId(), http.Email(), "release.promotion_failed", "release", p.ReleaseId.ToString(), new { release = r.Name, target = p.TargetUrl, status = res.Status, err }, http.Ip());
                return Results.Json(new { error = $"The target refused the release ({res.Status}): {err}. Nothing was changed there." }, statusCode: 502);
            }
            var applyId = Guid.TryParse((string?)res.Body?["applyId"], out var a) ? a : (Guid?)null;
            if (!await repo.SetStatusAsync(tid, pid, "PENDING", "APPLIED", http.Email(), applyId, ct: ct)) return Results.Conflict(new { error = "Someone else decided this promotion first." });
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "release.promoted", "release", p.ReleaseId.ToString(), new { release = r.Name, target = p.TargetUrl, requestedBy = p.RequestedBy, applyId }, http.Ip());
            return Results.Ok(new { promotion = View((await repo.GetPromotionAsync(tid, pid, ct))!), deployErrors = res.Body?["deployErrors"] });
        });

        g.MapPost("/promotions/{pid:guid}/reject", async (Guid pid, HttpContext http, ReleaseRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            if (!await repo.SetStatusAsync(http.TenantId(), pid, "PENDING", "REJECTED", http.Email(), ct: ct)) return Results.Conflict(new { error = "Only a waiting promotion can be rejected." });
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "release.promotion_rejected", "release_promotion", pid.ToString(), null, http.Ip());
            return Results.Ok(View((await repo.GetPromotionAsync(http.TenantId(), pid, ct))!));
        });

        // one action: the target puts every item back as it was before the promotion
        g.MapPost("/promotions/{pid:guid}/rollback", async (Guid pid, HttpContext http, ReleaseRepo repo, ReleaseTargetClient target, SecretProtector protector, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var p = await repo.GetPromotionAsync(tid, pid, ct);
            if (p is null) return Results.NotFound();
            if (p.Status != "APPLIED" || p.TargetApplyId is null) return Results.Conflict(new { error = "Only an applied promotion can be rolled back." });
            ReleaseTargetClient.Response res;
            try { res = await target.PostAsync(p.TargetUrl, protector.Unprotect(p.TargetToken) ?? "", $"api/workspace/applies/{p.TargetApplyId}/rollback", new { }, ct); }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or HttpRequestException or TaskCanceledException)
            {
                return Results.Json(new { error = "The target could not be reached: " + ex.Message }, statusCode: 502);
            }
            if (res.Status != 200) return Results.Json(new { error = $"The target could not roll back ({res.Status}): {(string?)res.Body?["error"]}" }, statusCode: 502);
            await repo.SetStatusAsync(tid, pid, "APPLIED", "ROLLED_BACK", http.Email(), ct: ct);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "release.rolled_back", "release", p.ReleaseId.ToString(), new { release = p.ReleaseName, target = p.TargetUrl }, http.Ip());
            return Results.Ok(View((await repo.GetPromotionAsync(tid, pid, ct))!));
        });
    }

    private static Dictionary<string, string> Files(ReleaseRow r) => JsonSerializer.Deserialize<Dictionary<string, string>>(r.Files) ?? [];

    private static object Summary(ReleaseRow r)
    {
        var items = Files(r).Where(f => f.Key.Contains('/')).Select(f => JsonNode.Parse(f.Value)!).Select(n => new { kind = (string?)n["kind"], name = (string?)n["name"] }).ToList();
        return new { r.Id, r.Name, r.Note, r.CreatedBy, r.CreatedAt, r.ConfigKeys, items };
    }

    // the target token is never shown
    private static object View(ReleasePromotionRow p) => new
    {
        p.Id, p.ReleaseId, p.ReleaseName, p.TargetUrl, plan = JsonNode.Parse(p.Plan), p.Status, p.RequestedBy, p.RequestedAt, p.DecidedBy, p.DecidedAt, p.TargetApplyId, p.Error, p.RolledBackBy, p.RolledBackAt
    };
}
