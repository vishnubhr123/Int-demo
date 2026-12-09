using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Engine;
using Engine.Runtime.Portal;
namespace Engine.Api.Endpoints;

/// <summary>
/// Partner portal users reach only /api/partner/* and their own sign-in endpoints. Anything else answers 404 (as if it
/// did not exist) and is written to the audit log. Until two-step sign-in is on, only its setup is allowed.
/// </summary>
public sealed class PartnerGate(RequestDelegate next)
{
    private static readonly string[] Always = ["/api/auth/login", "/api/auth/me", "/api/auth/change-password", "/api/auth/logout"];
    private static readonly string[] MfaSetup = ["/api/auth/mfa/setup", "/api/auth/mfa/enable"];
    public async Task InvokeAsync(HttpContext ctx, AuditRepo audit)
    {
        var path = ctx.Request.Path.Value ?? "";
        if (ctx.User.Identity?.IsAuthenticated != true || ctx.User.FindFirst("role")?.Value != Roles.Partner || !path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase) && path != "/metrics")
        { await next(ctx); return; }
        var mfaOn = ctx.User.FindFirst("mfa")?.Value == "1";
        var allowed = Always.Any(p => path.Equals(p, StringComparison.OrdinalIgnoreCase)) || MfaSetup.Any(p => path.Equals(p, StringComparison.OrdinalIgnoreCase))
                      || mfaOn && path.StartsWith("/api/partner/", StringComparison.OrdinalIgnoreCase);
        if (allowed) { await next(ctx); return; }
        if (!mfaOn && path.StartsWith("/api/partner/", StringComparison.OrdinalIgnoreCase))
        {
            ctx.Response.StatusCode = 403;
            await ctx.Response.WriteAsJsonAsync(new { error = "Set up two-step sign-in first (account menu, Two-step sign-in), then sign in again.", code = "mfa_setup_required" });
            return;
        }
        await audit.WriteAsync(ctx.TenantId(), ctx.UserId(), ctx.Email(), "partner.denied", "endpoint", path, new { method = ctx.Request.Method }, ctx.Ip());
        ctx.Response.StatusCode = 404;
    }
}

public sealed record PortalPartnerRequest(string Name, string[]? IsaIds, string[]? GsIds, string[]? As2Ids, Guid? TestChannelId, Guid? ProdChannelId, int? MaxUploadBytes, string? Extensions, JsonObject? Slo);
public sealed record PartnerUserRequest(string Email, string? DisplayName);
public sealed record ChecklistRequest(string Item, bool Done, string? Note);
public sealed record PartnerUploadRequest(string FileName, string Content, bool Base64 = false);

public static class PartnerPortalEndpoints
{
    /// <summary>The onboarding checklist. Required items must be done before the partner can ask for production.</summary>
    public static readonly (string Key, string Label, bool Required)[] Checklist =
    [
        ("contacts", "Contacts agreed (business and technical, with phone numbers)", true),
        ("connection", "Connection set up (AS2, SFTP or HTTPS) and tested", true),
        ("certificates", "Certificates exchanged (AS2 or TLS), when used", false),
        ("test-sent", "Test files sent", true),
        ("test-accepted", "Test files accepted (997/999 accepted)", true),
        ("guide-checks", "Implementation-guide checks passed", false),
        ("go-live-date", "Go-live date agreed", true),
    ];
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    public static void Map(WebApplication app)
    {
        // ====================== for the partner (portal) ======================
        var p = app.MapGroup("/api/partner").RequireAuthorization();
        p.MapGet("/me", async (HttpContext http, PortalPartnerRepo repo, CancellationToken ct) =>
        {
            if (await Own(http, repo, ct) is not { } me) return Results.NotFound();
            // no ids of other partners, no channel ids, no secrets
            return Results.Ok(new { me.Name, me.Stage, maxUploadBytes = me.MaxUploadBytes, extensions = Ext(me), canUpload = (me.Stage == "production" ? me.ProdChannelId : me.TestChannelId) is not null, me.RequestedAt, me.ApprovedAt });
        });
        p.MapGet("/messages", async (HttpContext http, PortalPartnerRepo repo, string? status, int? limit, int? offset, CancellationToken ct) =>
        {
            var (items, total) = await repo.MessagesAsync(http.TenantId(), http.PartnerId()!.Value, status, limit ?? 50, offset ?? 0, ct);
            return Results.Ok(new { total, items = items.Select(Summary) });
        });
        p.MapGet("/messages/{id:guid}", async (Guid id, HttpContext http, PortalPartnerRepo repo, CancellationToken ct) =>
        {
            var (m, raw, ack, validation, error) = await repo.MessageAsync(http.TenantId(), http.PartnerId()!.Value, id, ct);
            if (m is null) return Results.NotFound();
            return Results.Ok(new { message = Summary(m), content = raw, acknowledgment = ack, validation, error = ErrorReport.Summary(error) });
        });
        p.MapPost("/upload", async (PartnerUploadRequest req, HttpContext http, PortalPartnerRepo repo, EngineManager engine, AuditRepo audit, CancellationToken ct) =>
        {
            if (await Own(http, repo, ct) is not { } me) return Results.NotFound();
            var name = Path.GetFileName((req.FileName ?? "").Replace('\\', '/'));
            if (name.Length == 0 || name.Length > 200) return Results.BadRequest(new { error = "Give the file a name." });
            var ext = Path.GetExtension(name).ToLowerInvariant();
            if (!Ext(me).Contains(ext)) return Results.BadRequest(new { error = $"Files of type {(ext.Length > 0 ? ext : "(none)")} are not accepted. Accepted: {string.Join(", ", Ext(me))}." });
            string content;
            try { content = req.Base64 ? Convert.ToBase64String(Convert.FromBase64String(req.Content ?? "")) : req.Content ?? ""; }
            catch (FormatException) { return Results.BadRequest(new { error = "The file could not be read." }); }
            var size = req.Base64 ? (content.Length * 3 / 4) : System.Text.Encoding.UTF8.GetByteCount(content);
            if (size == 0) return Results.BadRequest(new { error = "The file is empty." });
            if (size > me.MaxUploadBytes) return Results.BadRequest(new { error = $"The file is larger than {me.MaxUploadBytes / 1024 / 1024.0:0.#} MB." });
            // a partner in test sends to the test path only
            var channelId = me.Stage == "production" ? me.ProdChannelId : me.TestChannelId;
            if (channelId is not { } ch || engine.Get(ch) is not { } rt) return Results.Conflict(new { error = $"Uploads are not open yet ({me.Stage}). Ask your contact to set up the {me.Stage} channel." });
            var src = new Dictionary<string, string> { ["source"] = "partner-portal", ["partnerId"] = me.Id.ToString(), ["partnerUser"] = http.Email(), ["originalFilename"] = name, ["stage"] = me.Stage };
            var r = await rt.ReceiveAsync(new InboundMessage(content, src), ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "partner.upload", "message", r.MessageId.ToString(), new { name, size, me.Stage }, http.Ip());
            var (_, _, ack, validation, error) = await repo.MessageAsync(http.TenantId(), me.Id, r.MessageId, ct);
            return Results.Ok(new { messageId = r.MessageId, status = r.Status, stage = me.Stage, acknowledgment = ack, validation, error = ErrorReport.Summary(error ?? r.Error) });
        }).RequireRateLimiting("partner-upload");
        p.MapGet("/onboarding", async (HttpContext http, PortalPartnerRepo repo, CancellationToken ct) =>
            await Own(http, repo, ct) is { } me ? Results.Ok(Onboarding(me)) : Results.NotFound());
        p.MapPost("/onboarding/request-production", async (HttpContext http, PortalPartnerRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            if (await Own(http, repo, ct) is not { } me) return Results.NotFound();
            if (me.Stage == "production") return Results.Conflict(new { error = "You are in production already." });
            var missing = Missing(me);
            if (missing.Count > 0) return Results.Conflict(new { error = "These steps are not done yet: " + string.Join("; ", missing) + "." });
            await repo.RequestProductionAsync(http.TenantId(), me.Id, http.Email(), ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "partner.production_requested", "partner", me.Id.ToString(), null, http.Ip());
            return Results.Ok(new { requested = true });
        });
        p.MapGet("/slos", async (HttpContext http, PortalPartnerRepo repo, CancellationToken ct) =>
            await Own(http, repo, ct) is { } me ? Results.Ok(await Slos(http.TenantId(), me, repo, ct)) : Results.NotFound());
        p.MapGet("/transactions", async (HttpContext http, PortalPartnerRepo repo, CancellationToken ct) =>
            Results.Ok((await repo.TransactionsAsync(http.TenantId(), http.PartnerId()!.Value, ct)).Select(t => new { t.Id, process = t.Definition, t.Key, t.Status, t.OpenedAt, steps = t.Steps.Split(',', StringSplitOptions.RemoveEmptyEntries) })));

        // ====================== for staff ======================
        var s = app.MapGroup("/api/portal-partners").RequireAuthorization(Policies.Viewer);
        s.MapGet("", async (HttpContext http, PortalPartnerRepo repo, CancellationToken ct) => Results.Ok((await repo.ListAsync(http.TenantId(), ct)).Select(Staff)));
        s.MapGet("/{id:guid}", async (Guid id, HttpContext http, PortalPartnerRepo repo, UserRepo users, CancellationToken ct) =>
        {
            var row = await repo.GetAsync(http.TenantId(), id, ct);
            if (row is null) return Results.NotFound();
            var people = (await users.PartnerUsersAsync(http.TenantId(), id, ct)).Select(u => new { u.Id, u.Email, u.DisplayName, u.Enabled, mfaEnabled = u.TotpEnabled, u.LastLoginAt, u.MustChangePassword });
            return Results.Ok(new { partner = Staff(row), users = people, onboarding = Onboarding(row), slos = await Slos(http.TenantId(), row, repo, ct) });
        });
        s.MapPost("", (PortalPartnerRequest req, HttpContext http, PortalPartnerRepo repo, ChannelRepo channels, AuditRepo audit, CancellationToken ct) => Save(Guid.Empty, req, http, repo, channels, audit, ct)).RequireAuthorization(Policies.Admin);
        s.MapPut("/{id:guid}", (Guid id, PortalPartnerRequest req, HttpContext http, PortalPartnerRepo repo, ChannelRepo channels, AuditRepo audit, CancellationToken ct) => Save(id, req, http, repo, channels, audit, ct)).RequireAuthorization(Policies.Admin);
        s.MapDelete("/{id:guid}", async (Guid id, HttpContext http, PortalPartnerRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            if (!await repo.DeleteAsync(http.TenantId(), id, ct)) return Results.NotFound();
            PartnerDirectory.Forget();
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "partner.deleted", "partner", id.ToString(), null, http.Ip());
            return Results.NoContent();
        }).RequireAuthorization(Policies.Admin);
        s.MapPost("/{id:guid}/users", async (Guid id, PartnerUserRequest req, HttpContext http, PortalPartnerRepo repo, UserRepo users, AuditRepo audit, CancellationToken ct) =>
        {
            if (await repo.GetAsync(http.TenantId(), id, ct) is null) return Results.NotFound();
            var email = (req.Email ?? "").Trim();
            if (!System.Net.Mail.MailAddress.TryCreate(email, out _)) return Results.BadRequest(new { error = "Enter a valid e-mail address." });
            if (await users.FindByEmailAsync(email, ct) is not null) return Results.Conflict(new { error = "There is an account with this e-mail address already." });
            var temp = TempPassword();
            var u = await users.CreatePartnerUserAsync(http.TenantId(), id, email, (req.DisplayName ?? email).Trim(), PasswordHasher.Hash(temp), ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "partner.user_invited", "user", u.Id.ToString(), new { email, partner = id }, http.Ip());
            // the temporary password is shown once to the inviting admin; the partner changes it and sets up two-step sign-in at first sign-in
            return Results.Created($"/api/portal-partners/{id}/users/{u.Id}", new { u.Id, u.Email, temporaryPassword = temp });
        }).RequireAuthorization(Policies.Admin);
        s.MapPut("/{id:guid}/users/{userId:guid}/enabled", async (Guid id, Guid userId, HttpContext http, UserRepo users, AuditRepo audit, bool enabled, CancellationToken ct) =>
        {
            var u = (await users.PartnerUsersAsync(http.TenantId(), id, ct)).FirstOrDefault(x => x.Id == userId);
            if (u is null) return Results.NotFound();
            await users.UpdateAsync(http.TenantId(), userId, u.DisplayName, Roles.Partner, enabled, ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), enabled ? "partner.user_enabled" : "partner.user_disabled", "user", userId.ToString(), null, http.Ip());
            return Results.Ok(new { enabled });
        }).RequireAuthorization(Policies.Admin);
        s.MapPost("/{id:guid}/users/{userId:guid}/reset", async (Guid id, Guid userId, HttpContext http, UserRepo users, MfaRepo mfa, AuditRepo audit, CancellationToken ct) =>
        {
            var u = (await users.PartnerUsersAsync(http.TenantId(), id, ct)).FirstOrDefault(x => x.Id == userId);
            if (u is null) return Results.NotFound();
            var temp = TempPassword();
            await users.SetPasswordAsync(http.TenantId(), userId, PasswordHasher.Hash(temp), true, ct);
            await mfa.SetAsync(http.TenantId(), userId, null, false, ct);   // a lost phone: two-step sign-in is set up again
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "partner.user_reset", "user", userId.ToString(), null, http.Ip());
            return Results.Ok(new { temporaryPassword = temp });
        }).RequireAuthorization(Policies.Admin);
        s.MapPut("/{id:guid}/onboarding", async (Guid id, ChecklistRequest req, HttpContext http, PortalPartnerRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            var row = await repo.GetAsync(http.TenantId(), id, ct);
            if (row is null) return Results.NotFound();
            if (Checklist.All(c => c.Key != req.Item)) return Results.BadRequest(new { error = "Unknown checklist item." });
            var list = JsonNode.Parse(row.Checklist) as JsonObject ?? [];
            list[req.Item] = new JsonObject { ["done"] = req.Done, ["by"] = http.Email(), ["at"] = DateTime.UtcNow.ToString("O"), ["note"] = (req.Note ?? "").Trim() };
            await repo.SetChecklistAsync(http.TenantId(), id, list.ToJsonString(), ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "partner.checklist", "partner", id.ToString(), req, http.Ip());
            return Results.Ok(Onboarding((await repo.GetAsync(http.TenantId(), id, ct))!));
        }).RequireAuthorization(Policies.Editor);
        s.MapPost("/{id:guid}/approve", async (Guid id, HttpContext http, PortalPartnerRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            var row = await repo.GetAsync(http.TenantId(), id, ct);
            if (row is null) return Results.NotFound();
            if (row.Stage == "production") return Results.Conflict(new { error = "The partner is in production already." });
            if (Missing(row) is { Count: > 0 } missing) return Results.Conflict(new { error = "Not ready: " + string.Join("; ", missing) + "." });
            if (row.ProdChannelId is null) return Results.Conflict(new { error = "Choose the production channel first." });
            // four eyes: not the person who set up the partner
            if (string.Equals(row.CreatedBy, http.Email(), StringComparison.OrdinalIgnoreCase))
                return Results.Conflict(new { error = "Another person must approve: you set up this partner." });
            await repo.SetStageAsync(http.TenantId(), id, "production", http.Email(), ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "partner.production_approved", "partner", id.ToString(), new { requestedBy = row.RequestedBy }, http.Ip());
            return Results.Ok(Staff((await repo.GetAsync(http.TenantId(), id, ct))!));
        }).RequireAuthorization(Policies.Admin);
        s.MapPost("/{id:guid}/rollback", async (Guid id, HttpContext http, PortalPartnerRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            var row = await repo.GetAsync(http.TenantId(), id, ct);
            if (row is null) return Results.NotFound();
            await repo.SetStageAsync(http.TenantId(), id, "test", null, ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "partner.rolled_back", "partner", id.ToString(), new { from = row.Stage }, http.Ip());
            return Results.Ok(Staff((await repo.GetAsync(http.TenantId(), id, ct))!));
        }).RequireAuthorization(Policies.Admin);
    }

    private static async Task<PortalPartnerRow?> Own(HttpContext http, PortalPartnerRepo repo, CancellationToken ct)
        => http.PartnerId() is { } pid ? await repo.OwnAsync(http.TenantId(), pid, ct) : null;
    private static string[] Ext(PortalPartnerRow p) => p.Extensions.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(e => e.StartsWith('.') ? e.ToLowerInvariant() : "." + e.ToLowerInvariant()).ToArray();
    private static string TempPassword() => "Nb!" + Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(12)).Replace('+', 'x').Replace('/', 'y') + "9a";
    private static object Staff(PortalPartnerRow p) => new
    {
        p.Id, p.Name, p.IsaIds, p.GsIds, p.As2Ids, p.Stage, p.TestChannelId, p.ProdChannelId, p.MaxUploadBytes, p.Extensions, slo = JsonNode.Parse(p.Slo),
        p.CreatedBy, p.RequestedBy, p.RequestedAt, p.ApprovedBy, p.ApprovedAt, p.CreatedAt
    };
    private static List<string> Missing(PortalPartnerRow p)
    {
        var list = JsonNode.Parse(p.Checklist) as JsonObject ?? [];
        return Checklist.Where(c => c.Required && list[c.Key]?["done"]?.GetValue<bool>() != true).Select(c => c.Label).ToList();
    }
    private static object Onboarding(PortalPartnerRow p)
    {
        var list = JsonNode.Parse(p.Checklist) as JsonObject ?? [];
        return new
        {
            stage = p.Stage, p.RequestedAt, p.RequestedBy, p.ApprovedAt, p.ApprovedBy, ready = Missing(p).Count == 0,
            items = Checklist.Select(c => new { key = c.Key, label = c.Label, required = c.Required, done = list[c.Key]?["done"]?.GetValue<bool>() == true, at = list[c.Key]?["at"]?.GetValue<string>(), note = list[c.Key]?["note"]?.GetValue<string>() ?? "" })
        };
    }
    private static object Summary(PartnerMessageRow m)
    {
        var src = JsonSerializer.Deserialize<Dictionary<string, string>>(m.SourceMap) ?? new();
        var (type, control) = DocInfo(m.Head);
        return new
        {
            m.Id, m.ReceivedAt, m.Status, fileName = src.GetValueOrDefault("originalFilename") ?? src.GetValueOrDefault("filename") ?? "",
            documentType = type, control, acknowledgment = m.AckStatus is null ? null : $"{m.AckKind} {m.AckStatus}", ta1 = m.Ta1Status, as2Receipt = m.As2Status
        };
    }
    /// <summary>X12 set and ISA13, or EDIFACT message type and UNB control reference, from the start of the file.</summary>
    private static (string Type, string Control) DocInfo(string? head)
    {
        if (string.IsNullOrEmpty(head)) return ("", "");
        var t = head.TrimStart();
        if (t.StartsWith("ISA") && t.Length > 106)
        {
            var sep = t[3];
            var isa = t.Split(sep);
            var st = t.IndexOf("ST" + sep, StringComparison.Ordinal);
            var set = st < 0 ? "" : t[(st + 3)..].Split(sep)[0];
            return (set.Length > 0 ? "X12 " + set : "X12", isa.Length > 13 ? isa[13].Trim() : "");
        }
        if (t.StartsWith("UNA") || t.StartsWith("UNB"))
        {
            var unh = t.IndexOf("UNH+", StringComparison.Ordinal);
            var type = unh < 0 ? "" : t[(unh + 4)..].Split('+').ElementAtOrDefault(1)?.Split(':')[0] ?? "";
            var unb = t.IndexOf("UNB+", StringComparison.Ordinal);
            var ctl = unb < 0 ? "" : t[(unb + 4)..].Split('\'')[0].Split('+').ElementAtOrDefault(4) ?? "";
            return ("EDIFACT " + type, ctl);
        }
        return (t.StartsWith('<') ? "XML" : t.StartsWith('{') || t.StartsWith('[') ? "JSON" : "file", "");
    }
    private static async Task<object> Slos(Guid tenantId, PortalPartnerRow p, PortalPartnerRepo repo, CancellationToken ct)
    {
        var slo = JsonNode.Parse(p.Slo) as JsonObject ?? [];
        var ackMinutes = slo["ackMinutes"]?.GetValue<int>() ?? 60;
        var maxError = slo["maxErrorPercent"]?.GetValue<double>();
        var onTime = slo["onTimePercent"]?.GetValue<double>();
        object Period(int days, (double? Ack, double Err, double? OnTime, long N) a) => new
        {
            days, messages = a.N, ackOnTimePercent = a.Ack, errorPercent = a.Err, onTimePercent = a.OnTime,
            ackMet = a.Ack is null || slo["ackMinutes"] is null || a.Ack >= 95, errorMet = maxError is null || a.Err <= maxError, onTimeMet = onTime is null || a.OnTime is null || a.OnTime >= onTime
        };
        return new
        {
            targets = new { ackMinutes = slo["ackMinutes"]?.GetValue<int>(), maxErrorPercent = maxError, onTimePercent = onTime },
            last7 = Period(7, await repo.ActualsAsync(tenantId, p.Id, ackMinutes, 7, ct)),
            last30 = Period(30, await repo.ActualsAsync(tenantId, p.Id, ackMinutes, 30, ct))
        };
    }
    private static async Task<IResult> Save(Guid id, PortalPartnerRequest req, HttpContext http, PortalPartnerRepo repo, ChannelRepo channels, AuditRepo audit, CancellationToken ct)
    {
        var tid = http.TenantId();
        if (string.IsNullOrWhiteSpace(req.Name) || req.Name.Length > 100) return Results.BadRequest(new { error = "Name is required (max 100 characters)." });
        static string[] Ids(string[]? v) => (v ?? []).Select(x => x.Trim()).Where(x => x.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        var isa = Ids(req.IsaIds); var gs = Ids(req.GsIds); var as2 = Ids(req.As2Ids);
        if (isa.Length + gs.Length + as2.Length == 0) return Results.BadRequest(new { error = "Enter at least one id that identifies the partner (ISA, GS or AS2)." });
        foreach (var ch in new[] { req.TestChannelId, req.ProdChannelId })
            if (ch is { } c && await channels.GetAsync(tid, c) is null) return Results.BadRequest(new { error = "Channel not found." });
        // a message belongs to one partner: ids may not be shared
        var others = (await repo.ListAsync(tid, ct)).Where(o => o.Id != id).ToList();
        var clash = others.FirstOrDefault(o => o.IsaIds.Intersect(isa, StringComparer.OrdinalIgnoreCase).Any() || o.GsIds.Intersect(gs, StringComparer.OrdinalIgnoreCase).Any() || o.As2Ids.Intersect(as2, StringComparer.OrdinalIgnoreCase).Any());
        if (clash is not null) return Results.Conflict(new { error = $"One of these ids belongs to the partner {clash.Name} already." });
        var row = new PortalPartnerRow
        {
            Id = id, Name = req.Name.Trim(), IsaIds = isa, GsIds = gs, As2Ids = as2, TestChannelId = req.TestChannelId, ProdChannelId = req.ProdChannelId,
            MaxUploadBytes = Math.Clamp(req.MaxUploadBytes ?? 10 * 1024 * 1024, 1024, 100 * 1024 * 1024), Extensions = string.IsNullOrWhiteSpace(req.Extensions) ? ".edi,.x12,.txt,.xml,.csv,.json" : req.Extensions.Trim(),
            Slo = (req.Slo ?? []).ToJsonString()
        };
        if (id != Guid.Empty && await repo.GetAsync(tid, id, ct) is null) return Results.NotFound();
        var saved = await repo.SaveAsync(tid, row, http.Email(), ct);
        PartnerDirectory.Forget();
        await audit.WriteAsync(tid, http.UserId(), http.Email(), id == Guid.Empty ? "partner.created" : "partner.updated", "partner", saved.Id.ToString(), new { saved.Name }, http.Ip());
        return id == Guid.Empty ? Results.Created($"/api/portal-partners/{saved.Id}", Staff(saved)) : Results.Ok(Staff(saved));
    }
}
