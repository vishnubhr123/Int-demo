using System.Text.Json;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
namespace Engine.Api.Endpoints;

public sealed record WebAuthnRegisterRequest(string? Name, JsonElement Credential);
public sealed record PasskeySignInRequest(string Key, JsonElement Assertion);

/// <summary>Passkeys and security keys: register, list, remove, administrator reset, and passwordless sign-in when the tenant allows it.</summary>
public static class WebAuthnEndpoints
{
    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/auth/webauthn").RequireAuthorization();

        g.MapPost("/register/options", async (HttpContext http, UserRepo users, WebAuthnService wa, CancellationToken ct) =>
            await users.GetAsync(http.TenantId(), http.UserId(), ct) is { } u ? Results.Ok(await wa.RegisterOptionsAsync(u, ct)) : Results.Unauthorized()).RequireRateLimiting("login");

        g.MapPost("/register", async (WebAuthnRegisterRequest req, HttpContext http, UserRepo users, WebAuthnService wa, AuditRepo audit, CancellationToken ct) =>
        {
            if (await users.GetAsync(http.TenantId(), http.UserId(), ct) is not { } u) return Results.Unauthorized();
            var name = string.IsNullOrWhiteSpace(req.Name) ? "Passkey" : req.Name.Trim()[..Math.Min(req.Name.Trim().Length, 100)];
            if (await wa.RegisterAsync(u, req.Credential, name, ct) is { } why) return Results.BadRequest(new { error = why });
            await audit.WriteAsync(u.TenantId, u.Id, u.Email, "webauthn.registered", "user", u.Id.ToString(), new { name }, http.Ip());
            return Results.Ok(new { registered = true });
        }).RequireRateLimiting("login");

        g.MapGet("", async (HttpContext http, WebAuthnRepo repo, CancellationToken ct) =>
            Results.Ok((await repo.ListAsync(http.TenantId(), http.UserId(), ct)).Select(c => new { c.Id, c.Name, c.CreatedAt, c.LastUsedAt })));

        g.MapDelete("/{id:guid}", async (Guid id, HttpContext http, WebAuthnRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            if (!await repo.DeleteAsync(http.TenantId(), http.UserId(), id, ct)) return Results.NotFound();
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "webauthn.removed", "user", http.UserId().ToString(), new { id }, http.Ip());
            return Results.NoContent();
        });

        app.MapDelete("/api/users/{id:guid}/webauthn", async (Guid id, HttpContext http, WebAuthnRepo repo, UserRepo users, AuditRepo audit, CancellationToken ct) =>
        {
            if (await users.GetAsync(http.TenantId(), id, ct) is null) return Results.NotFound();
            var n = await repo.DeleteAllAsync(http.TenantId(), id, ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "webauthn.reset", "user", id.ToString(), new { removed = n }, http.Ip());
            return Results.Ok(new { removed = n });
        }).RequireAuthorization(Policies.Admin);

        // passwordless sign-in with a passkey
        app.MapPost("/api/auth/passkey/options", async (WebAuthnService wa, CancellationToken ct) =>
        {
            var (key, options) = await wa.PasswordlessOptionsAsync(ct);
            return Results.Ok(new { key, options });
        }).AllowAnonymous().RequireRateLimiting("login");

        app.MapPost("/api/auth/passkey", async (PasskeySignInRequest req, HttpContext http, WebAuthnService wa, UserRepo users, TenantRepo tenants, SettingsRepo settings, TokenService tokens, AuditRepo audit, CancellationToken ct) =>
        {
            var refused = Results.Json(new { error = "That passkey cannot sign you in here." }, statusCode: 401);
            var (cred, why) = await wa.VerifyPasswordlessAsync(req.Key ?? "", req.Assertion, ct);
            if (cred is null) return refused;
            var user = await users.GetAsync(cred.TenantId, cred.UserId, ct);
            var tenant = await tenants.GetAsync(cred.TenantId, ct);
            if (user is null || tenant is null || !user.Enabled || !tenant.Enabled || user.LockedUntil > DateTime.UtcNow) return refused;
            if (!(await settings.TenantAsync(cred.TenantId, ct)).AllowPasswordless)
            {
                await audit.WriteAsync(user.TenantId, user.Id, user.Email, "login.passwordless_refused", "user", user.Id.ToString(), new { reason = "not allowed by the company" }, http.Ip());
                return Results.Json(new { error = "Your company does not allow sign-in without a password. Use your password and then your passkey." }, statusCode: 401);
            }
            await users.RegisterSuccessAsync(user.Id, ct);
            await audit.WriteAsync(user.TenantId, user.Id, user.Email, "login.passkey", "user", user.Id.ToString(), null, http.Ip());
            var (token, expires) = tokens.Create(user, tenant);
            return Results.Ok(new { token, expiresAt = expires });
        }).AllowAnonymous().RequireRateLimiting("login");
    }
}
