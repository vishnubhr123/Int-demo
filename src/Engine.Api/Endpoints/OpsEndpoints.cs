using System.Text.RegularExpressions;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Engine;
namespace Engine.Api.Endpoints;

public sealed record OrganizeRequest(string? Group, string[]? Tags);
public sealed record SendMessageRequest(string Content, Dictionary<string, string>? SourceMap = null);
public sealed record TestEmailRequest(string To);
public sealed record ServerSettingsDto(string? EnvironmentName, string? EnvironmentColor, int AutoLogoutMinutes, string? LoginNotice, bool RequireConsent,
    string? SmtpHost, int SmtpPort, string? SmtpSecurity, string? SmtpUser, string? SmtpPassword, string? SmtpFrom, int SmtpTimeoutSeconds,
    string? ServerName = null, string? ConsoleUrl = null);

/// <summary>Day-to-day operations from the Mirth dashboard and settings: pause, send, clear statistics, groups and tags, logs, global maps, server settings.</summary>
public static class OpsEndpoints
{
    private static readonly Regex Color = new("^#[0-9a-fA-F]{6}$", RegexOptions.Compiled);

    private static async Task<IResult?> CanEdit(HttpContext http, ChannelAccessRepo access, ChannelRepo channels, Guid id)
    {
        var d = await access.DeniedAsync(http);
        if (!d.CanView(id) || await channels.GetAsync(http.TenantId(), id) is null) return Results.NotFound();
        return d.CanEdit(id) ? null : Results.Json(new { error = "You can view this channel but not change it." }, statusCode: 403);
    }

    public static void Map(WebApplication app)
    {
        var cg = app.MapGroup("/api/channels").RequireAuthorization(Policies.Editor);

        cg.MapPut("/{id:guid}/organize", async (Guid id, OrganizeRequest req, HttpContext http, ChannelAccessRepo access, ChannelRepo channels, ChannelOpsRepo ops) =>
        {
            if (await CanEdit(http, access, channels, id) is { } no) return no;
            var group = (req.Group ?? "").Trim();
            var tags = (req.Tags ?? []).Select(t => t.Trim()).Where(t => t.Length is > 0 and <= 40).Distinct(StringComparer.OrdinalIgnoreCase).Take(20).ToArray();
            if (group.Length > 80) return Results.BadRequest(new { error = "The group name is too long (80 characters at most)." });
            await ops.OrganizeAsync(http.TenantId(), id, group, tags);
            return Results.Ok(new { group, tags });
        });

        cg.MapPost("/{id:guid}/pause", (Guid id, HttpContext http, ChannelAccessRepo access, ChannelRepo channels, ChannelOpsRepo ops, EngineManager engine, AuditRepo audit) => SetPaused(id, true, http, access, channels, ops, engine, audit));
        cg.MapPost("/{id:guid}/resume", (Guid id, HttpContext http, ChannelAccessRepo access, ChannelRepo channels, ChannelOpsRepo ops, EngineManager engine, AuditRepo audit) => SetPaused(id, false, http, access, channels, ops, engine, audit));

        // Mirth "Send Message": put a message into a running channel by hand
        cg.MapPost("/{id:guid}/send", async (Guid id, SendMessageRequest req, HttpContext http, ChannelAccessRepo access, ChannelRepo channels, EngineManager engine, EngineOptions o, AuditRepo audit, CancellationToken ct) =>
        {
            if (await CanEdit(http, access, channels, id) is { } no) return no;
            if (string.IsNullOrEmpty(req.Content)) return Results.BadRequest(new { error = "Type or paste the message first." });
            if (req.Content.Length > o.MaxMessageBytes) return Results.BadRequest(new { error = "The message is too large." });
            var rt = engine.Get(id);
            if (rt is null) return Results.BadRequest(new { error = "Start the channel first." });
            // optional source map values (Mirth's Send Message dialog), for scripts and filters that read sourceMap
            var map = new Dictionary<string, string>();
            foreach (var (k, v) in req.SourceMap ?? [])
            {
                if (map.Count >= 20) return Results.BadRequest(new { error = "At most 20 source map values." });
                var key = (k ?? "").Trim();
                if (key.Length == 0) continue;
                if (!System.Text.RegularExpressions.Regex.IsMatch(key, @"^[A-Za-z_][\w.\-]{0,63}$")) return Results.BadRequest(new { error = $"Source map name '{key}': letters, digits, '.', '-' and '_' (max 64)." });
                if ((v ?? "").Length > 4000) return Results.BadRequest(new { error = $"Source map value '{key}' is longer than 4,000 characters." });
                map[key] = v ?? "";
            }
            map["source"] = "manual"; map["sentBy"] = http.Email();
            var res = await rt.ReceiveAsync(new InboundMessage(req.Content, map), ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "message.sent-by-hand", "channel", id.ToString(), new { res.MessageId }, http.Ip());
            return Results.Ok(new { res.MessageId, res.Status, res.Error });
        });

        cg.MapPost("/{id:guid}/clear-stats", async (Guid id, HttpContext http, ChannelAccessRepo access, ChannelRepo channels, ChannelOpsRepo ops) =>
        {
            if (await CanEdit(http, access, channels, id) is { } no) return no;
            await ops.ResetStatsAsync(http.TenantId(), id);
            return Results.Ok(new { cleared = true });
        });

        cg.MapPost("/clear-stats", async (HttpContext http, ChannelOpsRepo ops) => Results.Ok(new { cleared = await ops.ResetAllStatsAsync(http.TenantId()) })).RequireAuthorization(Policies.Admin);

        // Mirth "Remove All Messages"
        cg.MapDelete("/{id:guid}/messages", async (Guid id, HttpContext http, ChannelAccessRepo access, ChannelRepo channels, ChannelOpsRepo ops, AuditRepo audit) =>
        {
            if (await CanEdit(http, access, channels, id) is { } no) return no;
            var n = await ops.RemoveMessagesAsync(http.TenantId(), id);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "messages.removed-all", "channel", id.ToString(), new { n }, http.Ip());
            return Results.Ok(new { removed = n });
        }).RequireAuthorization(Policies.Admin);

        cg.MapPost("/redeploy-all", async (HttpContext http, EngineManager engine, AuditRepo audit) =>
        {
            var n = await engine.RestartTenantAsync(http.TenantId());
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "channels.redeployed-all", "tenant", http.TenantId().ToString(), new { n }, http.Ip());
            return Results.Ok(new { restarted = n });
        }).RequireAuthorization(Policies.Admin);

        // Mirth dashboard: statistics per channel, current (since the last clear) or lifetime, and what each connector is doing
        app.MapGet("/api/dashboard/channels", async (HttpContext http, ChannelRepo channels, ChannelOpsRepo ops, ChannelAccessRepo access, EngineManager engine, string? stats) =>
        {
            var tid = http.TenantId();
            var denied = await access.DeniedAsync(http);
            var lifetime = string.Equals(stats, "lifetime", StringComparison.OrdinalIgnoreCase);
            var counts = (await ops.StatsAsync(tid, lifetime)).GroupBy(x => x.ChannelId).ToDictionary(g => g.Key, g => g.ToDictionary(x => x.Status, x => x.N));
            var rows = (await channels.ListAsync(tid)).Where(r => denied.CanView(r.Id)).Select(r =>
            {
                var c = counts.GetValueOrDefault(r.Id) ?? new();
                long N(string s) => c.GetValueOrDefault(s);
                var rt = engine.Get(r.Id);
                var st = engine.StateOf(r.Id);
                var cfg = r.ParseConfig();
                return new
                {
                    id = r.Id, name = r.Name, group = r.GroupName, tags = r.Tags, enabled = r.Enabled,
                    state = r.Paused && rt is not null ? "PAUSED" : st.State, error = st.Error,
                    revision = r.Revision, deployedRevision = rt?.Revision, deployedAt = rt?.DeployedAt, lastReceivedAt = rt?.LastReceivedAt,
                    received = c.Values.Sum() - N("DUPLICATE"), filtered = N("FILTERED"), queued = N("QUEUED") + N("RECEIVED"), sent = N("SENT"), errored = N("ERROR"),
                    source = new { type = cfg.Source.Type, status = rt?.SourceStatus ?? (st.State == "FAILED" ? "Failed to start" : "Stopped") },
                    destinations = cfg.Destinations.Select(d => new { name = d.Name, type = d.Type, status = rt?.DestinationStatus().GetValueOrDefault(d.Name) ?? "Stopped" })
                };
            }).ToList();
            return Results.Ok(new { stats = lifetime ? "lifetime" : "current", channels = rows });
        }).RequireAuthorization(Policies.Viewer);

        // ----- logs and maps -----
        app.MapGet("/api/logs/connections", async (HttpContext http, ConnectionLog log, ChannelAccessRepo access, Guid? channelId, int? limit) =>
        {
            var denied = await access.DeniedAsync(http);
            return Results.Ok(log.Recent(http.TenantId(), Math.Clamp(limit ?? 200, 1, 1000), channelId).Where(e => denied.CanView(e.ChannelId)));
        }).RequireAuthorization(Policies.Viewer);

        // every tenant writes to the server log, so only platform administrators may read it
        app.MapGet("/api/logs/server", (ServerLog log, int? limit) => Results.Ok(log.Recent(Math.Clamp(limit ?? 300, 1, ServerLog.Max)))).RequireAuthorization(Policies.Super);

        app.MapGet("/api/global-maps", (HttpContext http, EngineManager engine) =>
        {
            static string Show(object? v) { var s = v switch { null => "null", string x => x, _ => System.Text.Json.JsonSerializer.Serialize(v) }; return s.Length > 500 ? s[..500] + "..." : s; }
            var g = engine.GlobalsOf(http.TenantId());
            return Results.Ok(new
            {
                node = engine.Node,
                globalMap = g.Where(k => !k.Key.StartsWith("gc:")).OrderBy(k => k.Key).Select(k => new { key = k.Key, value = Show(k.Value) }),
                globalChannelMap = g.Where(k => k.Key.StartsWith("gc:")).OrderBy(k => k.Key).Select(k => new { key = k.Key[3..], value = Show(k.Value) })
            });
        }).RequireAuthorization(Policies.Admin);

        // ----- settings -----
        app.MapGet("/api/settings/public", async (SettingsRepo repo) =>
        {
            var s = await repo.ServerAsync();
            return Results.Ok(new { s.EnvironmentName, s.EnvironmentColor, s.AutoLogoutMinutes, s.LoginNotice, s.RequireConsent });
        }).AllowAnonymous();

        app.MapGet("/api/settings/server", async (SettingsRepo repo) =>
        {
            var s = await repo.ServerAsync();
            return Results.Ok(new ServerSettingsDto(s.EnvironmentName, s.EnvironmentColor, s.AutoLogoutMinutes, s.LoginNotice, s.RequireConsent,
                s.SmtpHost, s.SmtpPort, s.SmtpSecurity, s.SmtpUser, s.SmtpPassword.Length > 0 ? SecretMasker.Mask : "", s.SmtpFrom, s.SmtpTimeoutSeconds, s.ServerName, s.ConsoleUrl));
        }).RequireAuthorization(Policies.Super);

        app.MapPut("/api/settings/server", async (ServerSettingsDto req, HttpContext http, SettingsRepo repo, AuditRepo audit) =>
        {
            if ((req.EnvironmentName?.Length ?? 0) > 40) return Results.BadRequest(new { error = "The environment name is too long (40 characters at most)." });
            if (!string.IsNullOrEmpty(req.EnvironmentColor) && !Color.IsMatch(req.EnvironmentColor)) return Results.BadRequest(new { error = "Choose a colour like #0f7b4f." });
            if (req.AutoLogoutMinutes is < 0 or > 1440) return Results.BadRequest(new { error = "Auto logout must be 0 to 1440 minutes." });
            if (req.SmtpPort is < 1 or > 65535) return Results.BadRequest(new { error = "Check the mail server port." });
            if ((req.ServerName?.Length ?? 0) > 80) return Results.BadRequest(new { error = "The server name is too long (80 characters at most)." });
            var consoleUrl = (req.ConsoleUrl ?? "").Trim();
            if (consoleUrl.Length > 0 && (!Uri.TryCreate(consoleUrl, UriKind.Absolute, out var cu) || (cu.Scheme != "https" && cu.Scheme != "http"))) return Results.BadRequest(new { error = "The console address must start with https:// or http://." });
            var old = await repo.ServerAsync();
            await repo.SaveServerAsync(new ServerSettings
            {
                EnvironmentName = req.EnvironmentName?.Trim() ?? "", EnvironmentColor = string.IsNullOrEmpty(req.EnvironmentColor) ? "#0f7b4f" : req.EnvironmentColor,
                AutoLogoutMinutes = req.AutoLogoutMinutes, LoginNotice = (req.LoginNotice ?? "").Trim(), RequireConsent = req.RequireConsent && !string.IsNullOrWhiteSpace(req.LoginNotice),
                SmtpHost = req.SmtpHost?.Trim() ?? "", SmtpPort = req.SmtpPort, SmtpSecurity = req.SmtpSecurity ?? "starttls", SmtpUser = req.SmtpUser ?? "",
                SmtpPassword = req.SmtpPassword == SecretMasker.Mask ? old.SmtpPassword : req.SmtpPassword ?? "", SmtpFrom = req.SmtpFrom ?? "", SmtpTimeoutSeconds = Math.Clamp(req.SmtpTimeoutSeconds, 5, 120),
                ServerName = req.ServerName?.Trim() ?? "", ConsoleUrl = consoleUrl
            });
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "settings.server", "server", "1", new { req.EnvironmentName }, http.Ip());
            return Results.Ok(new { saved = true });
        }).RequireAuthorization(Policies.Super);

        app.MapPost("/api/settings/server/test-email", async (TestEmailRequest req, Mailer mailer, CancellationToken ct) =>
        {
            try
            {
                await mailer.SendAsync([req.To], "NexBridge test e-mail", "This is a test from NexBridge. If you can read it, the mail settings work.", ct);
                return Results.Ok(new { sent = true });
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Results.BadRequest(new { error = "The e-mail was not sent: " + ex.Message }); }
        }).RequireAuthorization(Policies.Super).RequireRateLimiting("login");

        app.MapGet("/api/settings/tenant", async (HttpContext http, SettingsRepo repo) => Results.Ok(await repo.TenantAsync(http.TenantId()))).RequireAuthorization(Policies.Admin);
        app.MapPut("/api/settings/tenant", async (TenantSettings req, HttpContext http, SettingsRepo repo, AuditRepo audit) =>
        {
            foreach (var s in new[] { req.GlobalDeploy, req.GlobalUndeploy, req.GlobalPreprocessor, req.GlobalPostprocessor })
                if (s is not null && s.Language is not ("javascript" or "mirth")) return Results.BadRequest(new { error = "Global scripts are JavaScript or Mirth-style JavaScript." });
            await repo.SaveTenantAsync(http.TenantId(), req);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "settings.global-scripts", "tenant", http.TenantId().ToString(), new { }, http.Ip());
            return Results.Ok(new { saved = true, note = "Running channels restart with the new global scripts within 10 seconds." });
        }).RequireAuthorization(Policies.Admin);
    }

    private static async Task<IResult> SetPaused(Guid id, bool paused, HttpContext http, ChannelAccessRepo access, ChannelRepo channels, ChannelOpsRepo ops, EngineManager engine, AuditRepo audit)
    {
        if (await CanEdit(http, access, channels, id) is { } no) return no;
        await ops.SetPausedAsync(http.TenantId(), id, paused);
        // this server acts at once; the others within 10 seconds
        if (engine.Get(id) is { } rt)
        {
            rt.Paused = paused;
            if (paused) await rt.StopSourceAsync(); else if (!rt.NeedsLease) await rt.StartSourceAsync(CancellationToken.None);
            rt.Log("Source", paused ? "Paused" : "Resumed", http.Email());
        }
        await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), paused ? "channel.paused" : "channel.resumed", "channel", id.ToString(), new { }, http.Ip());
        return Results.Ok(new { paused });
    }
}
