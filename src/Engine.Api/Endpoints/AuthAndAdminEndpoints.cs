using System.Text.RegularExpressions;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Npgsql;

namespace Engine.Api.Endpoints;

public sealed record LoginRequest(string Email, string Password, string? Code = null, System.Text.Json.JsonElement? Assertion = null);
public sealed record MfaCodeRequest(string? Code, string? Password);
public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);
public sealed record CreateTenantRequest(string Name, string Slug, string AdminEmail, string AdminPassword);
public sealed record SetEnabledRequest(bool Enabled);
public sealed record CreateUserRequest(string Email, string DisplayName, string Role, string Password);
public sealed record UpdateUserRequest(string DisplayName, string Role, bool Enabled);
public sealed record ResetPasswordRequest(string Password);
public sealed record ProfileRequest(string? FirstName, string? LastName, string? Phone, string? Organization, string? Description);

public static class AuthAndAdminEndpoints
{
    private static readonly Regex EmailRx = new(@"^[^@\s]+@[^@\s]+\.[^@\s]+$", RegexOptions.Compiled);
    private static readonly Regex SlugRx = new(@"^[a-z0-9][a-z0-9\-]{1,38}[a-z0-9]$", RegexOptions.Compiled);
    private const int MaxFailedAttempts = 5;
    private static readonly TimeSpan LockFor = TimeSpan.FromMinutes(15);
    private static readonly string DummyHash = PasswordHasher.Hash("not-a-real-password-Aa1!");

    public static void Map(WebApplication app)
    {
        var auth = app.MapGroup("/api/auth");

        auth.MapPost("/login", async (LoginRequest req, UserRepo users, TenantRepo tenants, AuditRepo audit, TokenService tokens, LdapService ldap, SecretProtector protector, MfaRepo mfa, WebAuthnService webauthn, SettingsRepo settings, HttpContext http, CancellationToken ct) =>
        {
            var invalid = Results.Json(new { error = "Invalid credentials, or the account is locked or disabled." }, statusCode: 401);
            if (string.IsNullOrWhiteSpace(req.Email) || string.IsNullOrEmpty(req.Password)) return invalid;
            var user = await users.FindByEmailAsync(req.Email.Trim());
            var locked = user?.LockedUntil is { } l && l > DateTime.UtcNow;
            var ok = user is not null ? PasswordHasher.Verify(req.Password, user.PasswordHash) : PasswordHasher.Verify(req.Password, DummyHash);
            var via = "password";
            // the company directory is asked when the local password does not match (or there is no local account yet)
            if (!ok && !locked && ldap.Enabled && user?.Role != Roles.SuperAdmin)
            {
                var r = await ldap.SignInAsync(req.Email, req.Password, http.Ip(), ct);
                if (r.User is not null) { user = r.User; ok = true; via = "ldap"; locked = user.LockedUntil is { } l2 && l2 > DateTime.UtcNow; }
            }
            if (user is null) return invalid;
            if (!ok)
            {
                await users.RegisterFailureAsync(user.Id, MaxFailedAttempts, LockFor);
                await audit.WriteAsync(user.TenantId, user.Id, user.Email, "login.failed", "user", user.Id.ToString(), new { locked }, http.Ip());
                return invalid;
            }
            var tenant = await tenants.GetAsync(user.TenantId);
            if (locked || !user.Enabled || tenant is null || !tenant.Enabled) return invalid;
            // two-step sign-in with a passkey or security key (WebAuthn) when the user has one; it replaces the authenticator code
            var keys = await webauthn.CountAsync(user.TenantId, user.Id, ct);
            var phishingResistant = (await settings.TenantAsync(user.TenantId, ct)).RequirePhishingResistantMfa;
            if (keys > 0)
            {
                if (req.Assertion is not { ValueKind: System.Text.Json.JsonValueKind.Object } assertion)
                    return Results.Json(new { error = "Use your passkey or security key.", webauthnRequired = true, code = "webauthn_required", options = await webauthn.LoginOptionsAsync(user, ct) }, statusCode: 401);
                if (await webauthn.VerifyLoginAsync(user, assertion, ct) is { } why)
                {
                    await users.RegisterFailureAsync(user.Id, MaxFailedAttempts, LockFor);
                    await audit.WriteAsync(user.TenantId, user.Id, user.Email, "login.webauthn_failed", "user", user.Id.ToString(), new { why }, http.Ip());
                    return Results.Json(new { error = "The passkey or security key was not accepted. Try again.", webauthnRequired = true, code = "webauthn_required" }, statusCode: 401);
                }
                via = via == "ldap" ? "ldap" : "webauthn";
            }
            else if (phishingResistant && user.Role != Roles.SuperAdmin)
            {
                await audit.WriteAsync(user.TenantId, user.Id, user.Email, "login.refused_policy", "user", user.Id.ToString(), new { reason = "phishing-resistant MFA required" }, http.Ip());
                return Results.Json(new { error = "Your company requires a passkey or security key. Ask an administrator to let you register one.", code = "passkey_required" }, statusCode: 401);
            }
            // two-step sign-in: the password was right, now the authenticator code
            else if (user.TotpEnabled)
            {
                if (string.IsNullOrWhiteSpace(req.Code))
                    return Results.Json(new { error = "Enter the 6-digit code from your authenticator app.", mfaRequired = true, code = "mfa_required" }, statusCode: 401);
                var secret = protector.Unprotect(user.TotpSecret);
                var step = secret is null ? null : Totp.Verify(secret, req.Code, DateTime.UtcNow);
                if (step is null || !await mfa.UseStepAsync(user.Id, step.Value, ct))
                {
                    await users.RegisterFailureAsync(user.Id, MaxFailedAttempts, LockFor);
                    await audit.WriteAsync(user.TenantId, user.Id, user.Email, "login.mfa_failed", "user", user.Id.ToString(), null, http.Ip());
                    return Results.Json(new { error = "That code is not right or was already used. Wait for the next code.", mfaRequired = true, code = "mfa_required" }, statusCode: 401);
                }
            }
            await users.RegisterSuccessAsync(user.Id);
            await audit.WriteAsync(user.TenantId, user.Id, user.Email, via == "ldap" ? "login.ldap" : via == "webauthn" ? "login.webauthn" : "login.success", "user", user.Id.ToString(), null, http.Ip());
            var (token, expires) = tokens.Create(user, tenant);
            return Results.Ok(new { token, expiresAt = expires, user = ToMe(user, tenant) });
        }).AllowAnonymous().RequireRateLimiting("login");

        // ---- two-step sign-in (TOTP authenticator app) ----
        auth.MapPost("/mfa/setup", async (HttpContext http, UserRepo users, SecretProtector protector, MfaRepo mfa, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var u = await users.GetAsync(tid, http.UserId());
            if (u is null) return Results.Unauthorized();
            if (u.TotpEnabled) return Results.Conflict(new { error = "Two-step sign-in is already on. Switch it off first to use another phone." });
            var secret = Totp.NewSecret();
            await mfa.SetAsync(tid, u.Id, protector.Protect(secret), false, ct);
            return Results.Ok(new { secret, uri = Totp.Uri("NexBridge", u.Email, secret) });
        }).RequireAuthorization().RequireRateLimiting("login");
        auth.MapPost("/mfa/enable", async (MfaCodeRequest req, HttpContext http, UserRepo users, SecretProtector protector, MfaRepo mfa, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var u = await users.GetAsync(tid, http.UserId());
            if (u is null) return Results.Unauthorized();
            var secret = protector.Unprotect(u.TotpSecret);
            if (secret is null) return Results.BadRequest(new { error = "Start the setup first." });
            if (Totp.Verify(secret, req.Code, DateTime.UtcNow) is not { } step) return Results.BadRequest(new { error = "That code is not right. Check the time on your phone and try the current code." });
            await mfa.SetAsync(tid, u.Id, u.TotpSecret, true, ct);
            await mfa.UseStepAsync(u.Id, step, ct);
            await audit.WriteAsync(tid, u.Id, u.Email, "mfa.enabled", "user", u.Id.ToString(), null, http.Ip());
            return Results.Ok(new { enabled = true });
        }).RequireAuthorization().RequireRateLimiting("login");
        auth.MapPost("/mfa/disable", async (MfaCodeRequest req, HttpContext http, UserRepo users, SecretProtector protector, MfaRepo mfa, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var u = await users.GetAsync(tid, http.UserId());
            if (u is null) return Results.Unauthorized();
            var secret = protector.Unprotect(u.TotpSecret);
            if (!PasswordHasher.Verify(req.Password ?? "", u.PasswordHash) || secret is null || Totp.Verify(secret, req.Code, DateTime.UtcNow) is null)
                return Results.BadRequest(new { error = "Enter your password and a current code to switch two-step sign-in off." });
            await mfa.SetAsync(tid, u.Id, null, false, ct);
            await audit.WriteAsync(tid, u.Id, u.Email, "mfa.disabled", "user", u.Id.ToString(), null, http.Ip());
            return Results.Ok(new { enabled = false });
        }).RequireAuthorization().RequireRateLimiting("login");

        // ---- single sign-on (OpenID Connect) ----
        auth.MapGet("/sso/config", (SsoService sso) => Results.Ok(new { enabled = sso.Enabled, label = sso.Label })).AllowAnonymous();
        auth.MapGet("/sso/start", async (SsoService sso, HttpContext http, CancellationToken ct) =>
        {
            if (!sso.Enabled) return Results.NotFound();
            try { return Results.Redirect(await sso.StartAsync(http.Request, ct)); }
            catch (Exception) { return Results.Redirect("/?sso_error=" + Uri.EscapeDataString("Single sign-on is not available right now.")); }
        }).AllowAnonymous().RequireRateLimiting("login");
        auth.MapGet("/sso/callback", async (SsoService sso, HttpContext http, string? code, string? state, string? error, CancellationToken ct) =>
        {
            if (!sso.Enabled) return Results.NotFound();
            var r = await sso.CompleteAsync(http.Request, code, state, error, http.Ip(), ct);
            return r.Token is not null ? Results.Redirect("/#sso=" + r.Token) : Results.Redirect("/?sso_error=" + Uri.EscapeDataString(r.Error ?? "Sign-in failed."));
        }).AllowAnonymous().RequireRateLimiting("login");

        auth.MapGet("/me", async (HttpContext http, UserRepo users, TenantRepo tenants) =>
        {
            var u = await users.GetAsync(Guid.Parse(http.User.FindFirst("tid")!.Value), http.UserId());
            if (u is null || !u.Enabled) return Results.Unauthorized();
            var t = await tenants.GetAsync(u.TenantId);
            return Results.Ok(ToMe(u, t!));
        }).RequireAuthorization();

        auth.MapPost("/change-password", async (ChangePasswordRequest req, HttpContext http, UserRepo users, AuditRepo audit) =>
        {
            var tid = Guid.Parse(http.User.FindFirst("tid")!.Value);
            var u = await users.GetAsync(tid, http.UserId());
            if (u is null || !PasswordHasher.Verify(req.CurrentPassword ?? "", u.PasswordHash))
                return Results.Json(new { error = "Current password is incorrect." }, statusCode: 400);
            if (PasswordHasher.Validate(req.NewPassword ?? "") is { } problem) return Results.BadRequest(new { error = problem });
            if (req.NewPassword == req.CurrentPassword) return Results.BadRequest(new { error = "New password must differ from the current one." });
            await users.SetPasswordAsync(tid, u.Id, PasswordHasher.Hash(req.NewPassword!), false);
            await audit.WriteAsync(tid, u.Id, u.Email, "password.changed", "user", u.Id.ToString(), null, http.Ip());
            return Results.Ok(new { message = "Password changed. Please sign in again." });
        }).RequireAuthorization();

        // ---- tenants (platform admin) ----
        var tg = app.MapGroup("/api/tenants").RequireAuthorization(Policies.Super);
        tg.MapGet("", async (TenantRepo t) => Results.Ok(await t.ListAsync()));
        tg.MapPost("", async (CreateTenantRequest req, TenantRepo tenants, UserRepo users, AuditRepo audit, HttpContext http) =>
        {
            if (string.IsNullOrWhiteSpace(req.Name) || req.Name.Length > 100) return Results.BadRequest(new { error = "Name is required (max 100)." });
            if (!SlugRx.IsMatch(req.Slug ?? "")) return Results.BadRequest(new { error = "Slug must be 3-40 chars: lower-case letters, digits and dashes." });
            if (!EmailRx.IsMatch(req.AdminEmail ?? "")) return Results.BadRequest(new { error = "A valid admin email is required." });
            if (PasswordHasher.Validate(req.AdminPassword ?? "") is { } pw) return Results.BadRequest(new { error = pw });
            try
            {
                var t = await tenants.CreateAsync(req.Name.Trim(), req.Slug!);
                await users.CreateAsync(t.Id, req.AdminEmail!.Trim(), "Tenant Admin", PasswordHasher.Hash(req.AdminPassword!), Roles.TenantAdmin, true);
                await audit.WriteAsync(t.Id, http.UserId(), http.Email(), "tenant.created", "tenant", t.Id.ToString(), new { t.Name, t.Slug }, http.Ip());
                return Results.Created($"/api/tenants/{t.Id}", t);
            }
            catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
            {
                return Results.Conflict(new { error = "Tenant slug or admin email already exists." });
            }
        });
        tg.MapPut("/{id:guid}/enabled", async (Guid id, SetEnabledRequest req, TenantRepo tenants, AuditRepo audit, HttpContext http) =>
        {
            if (await tenants.GetAsync(id) is null) return Results.NotFound();
            await tenants.SetEnabledAsync(id, req.Enabled);
            await audit.WriteAsync(id, http.UserId(), http.Email(), req.Enabled ? "tenant.enabled" : "tenant.disabled", "tenant", id.ToString(), null, http.Ip());
            return Results.NoContent();
        });

        // ---- users (tenant admin) ----
        var ug = app.MapGroup("/api/users").RequireAuthorization(Policies.Admin);
        ug.MapPut("/{id:guid}/profile", async (Guid id, ProfileRequest req, HttpContext http, UserRepo users, UserProfileRepo profiles, AuditRepo audit) =>
        {
            static string Cut(string? s, int n) => (s ?? "").Trim() is var t && t.Length > n ? t[..n] : (s ?? "").Trim();
            var tid = http.TenantId();
            if (await users.GetAsync(tid, id) is not { PartnerId: null }) return Results.NotFound();
            await profiles.SaveAsync(tid, id, Cut(req.FirstName, 80), Cut(req.LastName, 80), Cut(req.Phone, 40), Cut(req.Organization, 120), Cut(req.Description, 500));
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "user.profile", "user", id.ToString(), new { }, http.Ip());
            return Results.Ok(new { saved = true });
        });

        ug.MapGet("", async (HttpContext http, UserRepo users) =>
            Results.Ok((await users.ListAsync(http.TenantId())).Select(ToDto)));

        // a user who lost their phone: an administrator switches two-step sign-in off; the user sets it up again
        ug.MapPost("/{id:guid}/mfa/reset", async (Guid id, HttpContext http, UserRepo users, MfaRepo mfa, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var u = await users.GetAsync(tid, id);
            if (u?.PartnerId is not null) u = null;   // partner portal users are managed on their partner, not here
            if (u is null) return Results.NotFound();
            if (u.Role == Roles.SuperAdmin && !http.IsSuper()) return Results.Json(new { error = "Only a platform admin can change a platform admin." }, statusCode: 403);
            await mfa.SetAsync(tid, id, null, false, ct);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "mfa.reset", "user", id.ToString(), new { u.Email }, http.Ip());
            return Results.Ok();
        });

        ug.MapPost("", async (CreateUserRequest req, HttpContext http, UserRepo users, AuditRepo audit) =>
        {
            if (!EmailRx.IsMatch(req.Email ?? "")) return Results.BadRequest(new { error = "A valid email is required." });
            if (!Roles.All.Contains(req.Role)) return Results.BadRequest(new { error = "Unknown role." });
            if (req.Role == Roles.SuperAdmin && !http.IsSuper()) return Results.Json(new { error = "Only a platform admin can create platform admins." }, statusCode: 403);
            if (PasswordHasher.Validate(req.Password ?? "") is { } pw) return Results.BadRequest(new { error = pw });
            var tid = http.TenantId();
            try
            {
                var u = await users.CreateAsync(tid, req.Email!.Trim(), req.DisplayName?.Trim() ?? "", PasswordHasher.Hash(req.Password!), req.Role, true);
                await audit.WriteAsync(tid, http.UserId(), http.Email(), "user.created", "user", u.Id.ToString(), new { u.Email, u.Role }, http.Ip());
                return Results.Created($"/api/users/{u.Id}", ToDto(u));
            }
            catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
            {
                return Results.Conflict(new { error = "A user with this email already exists." });
            }
        });

        ug.MapPut("/{id:guid}", async (Guid id, UpdateUserRequest req, HttpContext http, UserRepo users, AuditRepo audit) =>
        {
            var tid = http.TenantId();
            var u = await users.GetAsync(tid, id);
            if (u?.PartnerId is not null) u = null;   // partner portal users are managed on their partner, not here
            if (u is null) return Results.NotFound();
            if (!Roles.All.Contains(req.Role)) return Results.BadRequest(new { error = "Unknown role." });
            if ((u.Role == Roles.SuperAdmin || req.Role == Roles.SuperAdmin) && !http.IsSuper())
                return Results.Json(new { error = "Only a platform admin can change platform admins." }, statusCode: 403);
            var losesAdmin = (u.Role is Roles.TenantAdmin or Roles.SuperAdmin) && u.Enabled
                             && (req.Role is not (Roles.TenantAdmin or Roles.SuperAdmin) || !req.Enabled);
            if (losesAdmin && await users.CountAdminsAsync(tid) <= 1)
                return Results.BadRequest(new { error = "The last administrator cannot be demoted or disabled." });
            await users.UpdateAsync(tid, id, req.DisplayName?.Trim() ?? "", req.Role, req.Enabled);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "user.updated", "user", id.ToString(), new { req.Role, req.Enabled }, http.Ip());
            return Results.NoContent();
        });

        ug.MapPost("/{id:guid}/reset-password", async (Guid id, ResetPasswordRequest req, HttpContext http, UserRepo users, AuditRepo audit) =>
        {
            var tid = http.TenantId();
            var u = await users.GetAsync(tid, id);
            if (u?.PartnerId is not null) u = null;   // partner portal users are managed on their partner, not here
            if (u is null) return Results.NotFound();
            if (u.Role == Roles.SuperAdmin && !http.IsSuper()) return Results.Json(new { error = "Not allowed." }, statusCode: 403);
            if (PasswordHasher.Validate(req.Password ?? "") is { } pw) return Results.BadRequest(new { error = pw });
            await users.SetPasswordAsync(tid, id, PasswordHasher.Hash(req.Password!), true);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "user.password_reset", "user", id.ToString(), null, http.Ip());
            return Results.NoContent();
        });

        app.MapGet("/api/audit", async (HttpContext http, AuditRepo audit, int? limit) =>
            Results.Ok(await audit.ListAsync(http.TenantId(), limit ?? 100))).RequireAuthorization(Policies.Admin);
    }

    private static object ToMe(UserRow u, TenantRow t) => new
    {
        id = u.Id, email = u.Email, displayName = u.DisplayName, role = u.Role,
        tenantId = t.Id, tenantName = t.Name, mustChangePassword = u.MustChangePassword, mfaEnabled = u.TotpEnabled
    };

    private static object ToDto(UserRow u) => new
    {
        id = u.Id, email = u.Email, displayName = u.DisplayName, role = u.Role, enabled = u.Enabled,
        mustChangePassword = u.MustChangePassword, lastLoginAt = u.LastLoginAt, lockedUntil = u.LockedUntil, createdAt = u.CreatedAt,
        firstName = u.FirstName, lastName = u.LastName, phone = u.Phone, organization = u.Organization, description = u.Description,
        mfaEnabled = u.TotpEnabled, partnerId = u.PartnerId
    };
}
