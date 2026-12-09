using Engine.Api.Auth;
using Engine.Data;
using Engine.Runtime.Security;
namespace Engine.Api.Endpoints;

public sealed record SecuritySettingsRequest(bool? MaskPhi = null, bool? RequirePhishingResistantMfa = null, bool? AllowPasswordless = null);
public sealed record ViewPhiRequest(bool Allowed);

/// <summary>Platform security: data keys for stored secrets (status, rotation).</summary>
public static partial class SecurityEndpoints
{
    public static void Map(WebApplication app)
    {
        var k = app.MapGroup("/api/platform/keys").RequireAuthorization(Policies.Super);

        k.MapGet("", async (KeyRing ring, SecretKeyRepo repo, CancellationToken ct) =>
        {
            if (!ring.Enabled) return Results.Ok(new { enabled = false, mode = ring.Mode, versions = Array.Empty<object>() });
            var used = await repo.CountByVersionAsync(ct);
            var versions = (await repo.ListAsync(ct)).Select(v => new { v.Version, v.Active, v.CreatedAt, v.RetiredAt, wrappedBy = v.WrappedBy, values = used.GetValueOrDefault(v.Version) });
            return Results.Ok(new { enabled = true, mode = ring.Mode, active = ring.Active, versions, waiting = used.Where(u => u.Key != ring.Active).Sum(u => u.Value) });
        });

        // a new data key; values move to it in the background, old ones stay readable until then
        k.MapPost("/rotate", async (HttpContext http, KeyRing ring, SecretResealService reseal, AuditRepo audit, CancellationToken ct) =>
        {
            if (!ring.Enabled) return Results.Conflict(new { error = "Encryption of stored secrets is off. Set Security:MasterKeyFile or Security:KmsKeyId." });
            var old = ring.Active;
            var v = await ring.RotateAsync(ct);
            await audit.WriteAsync(Guid.Parse(http.User.FindFirst("tid")!.Value), http.UserId(), http.Email(), "keys.rotated", "secret_key", v.ToString(), new { from = old, to = v }, http.Ip());
            _ = Task.Run(() => reseal.PassAsync(CancellationToken.None));
            return Results.Ok(new { active = v, previous = old });
        });

        k.MapPost("/reseal", async (SecretResealService reseal, CancellationToken ct) => Results.Ok(new { changed = await reseal.PassAsync(ct) }));

        // tenant security settings and the View PHI permission
        var s = app.MapGroup("/api/security").RequireAuthorization(Policies.Admin);
        s.MapGet("/settings", async (HttpContext http, SettingsRepo settings, CancellationToken ct) =>
        {
            var t = await settings.TenantAsync(http.TenantId(), ct);
            return Results.Ok(new { maskPhi = t.MaskPhi, requirePhishingResistantMfa = t.RequirePhishingResistantMfa, allowPasswordless = t.AllowPasswordless });
        });
        s.MapPut("/settings", async (SecuritySettingsRequest req, HttpContext http, SettingsRepo settings, WebAuthnService wa, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var cur = await settings.TenantAsync(tid, ct);
            // switching on "passkeys only" without one of your own would lock you out
            if (req.RequirePhishingResistantMfa == true && !cur.RequirePhishingResistantMfa && !http.IsSuper() && await wa.CountAsync(tid, http.UserId(), ct) == 0)
                return Results.Conflict(new { error = "Register a passkey or security key for yourself first; otherwise you could not sign in any more." });
            cur.MaskPhi = req.MaskPhi ?? cur.MaskPhi;
            cur.RequirePhishingResistantMfa = req.RequirePhishingResistantMfa ?? cur.RequirePhishingResistantMfa;
            cur.AllowPasswordless = req.AllowPasswordless ?? cur.AllowPasswordless;
            await settings.SaveTenantAsync(tid, cur, ct);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "security.settings", "tenant", tid.ToString(), new { cur.MaskPhi, cur.RequirePhishingResistantMfa, cur.AllowPasswordless }, http.Ip());
            return Results.Ok(new { maskPhi = cur.MaskPhi, requirePhishingResistantMfa = cur.RequirePhishingResistantMfa, allowPasswordless = cur.AllowPasswordless });
        });
        app.MapPut("/api/users/{id:guid}/view-phi", async (Guid id, ViewPhiRequest req, HttpContext http, UserRepo users, PhiPolicy phi, AuditRepo audit, CancellationToken ct) =>
        {
            if (await users.GetAsync(http.TenantId(), id, ct) is null) return Results.NotFound();
            await phi.SetAsync(http.TenantId(), id, req.Allowed, ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), req.Allowed ? "phi.permission_granted" : "phi.permission_removed", "user", id.ToString(), null, http.Ip());
            return Results.Ok(new { allowed = req.Allowed });
        }).RequireAuthorization(Policies.Admin);
    }
}
