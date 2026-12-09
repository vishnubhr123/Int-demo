using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Engine;
using Microsoft.IdentityModel.Tokens;
namespace Engine.Api.Endpoints;

public sealed record BreakGlassRequest(string Reason, int? Minutes);
public sealed record BreakGlassAllowRequest(bool Allowed);

/// <summary>Break-glass access: designated users get administrator rights for at most 4 hours with a reason; the security group is alerted at once.</summary>
public static class BreakGlassEndpoints
{
    public const int MaxMinutes = 240;

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/break-glass").RequireAuthorization(Policies.Viewer);

        g.MapPost("", async (BreakGlassRequest req, HttpContext http, BreakGlassRepo repo, UserRepo users, TenantRepo tenants, TokenService tokens, JwtOptions jwt, AlertService alerts, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var reason = (req.Reason ?? "").Trim();
            if (reason.Length < 10) return Results.BadRequest(new { error = "Describe the emergency (at least 10 characters), for example the incident number." });
            if (http.User.FindFirst("bg") is not null) return Results.Conflict(new { error = "You already have break-glass access." });
            if (http.IsSuper() || http.Role() == Roles.TenantAdmin) return Results.BadRequest(new { error = "Administrators do not need break-glass access." });
            if (!await repo.AllowedAsync(tid, http.UserId(), ct))
            {
                await audit.WriteAsync(tid, http.UserId(), http.Email(), "break_glass.refused", "user", http.UserId().ToString(), new { reason }, http.Ip());
                return Results.Json(new { error = "You are not designated for break-glass access." }, statusCode: 403);
            }
            var minutes = Math.Clamp(req.Minutes ?? 60, 5, MaxMinutes);
            var user = await users.GetAsync(tid, http.UserId(), ct);
            var tenant = await tenants.GetAsync(tid, ct);
            if (user is null || tenant is null) return Results.NotFound();
            var grant = await repo.CreateAsync(tid, user.Id, reason, user.Role, Roles.TenantAdmin, DateTime.UtcNow.AddMinutes(minutes), ct);
            // the elevated session: administrator role, tagged with the grant, ending with it
            var token = Elevated(tokens, jwt, user, tenant, grant);
            AuditContext.BreakGlass = grant.Id;
            await audit.WriteAsync(tid, user.Id, user.Email, "break_glass.granted", "break_glass", grant.Id.ToString(), new { reason, minutes, from = user.Role, to = grant.Role }, http.Ip());
            var delivered = await alerts.BreakGlassAsync(tid, $"Break-glass access: {user.Email} ({user.Role}) is administrator until {grant.ExpiresAt:yyyy-MM-dd HH:mm} UTC. Reason: {reason}", ct);
            return Results.Ok(new { token, grant, alerted = delivered });
        });

        g.MapPost("/{id:guid}/end", async (Guid id, HttpContext http, BreakGlassRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var grant = await repo.GetAsync(tid, id, ct);
            if (grant is null) return Results.NotFound();
            var own = grant.UserId == http.UserId();
            if (!own && http.Role() is not (Roles.TenantAdmin or Roles.SuperAdmin) && http.User.FindFirst("bg") is null) return Results.Forbid();
            if (!await repo.EndAsync(tid, id, http.Email(), ct)) return Results.Conflict(new { error = "This grant has ended already." });
            BreakGlassGate.Forget(id);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "break_glass.ended", "break_glass", id.ToString(), null, http.Ip());
            return Results.Ok(new { ended = true });
        });

        g.MapGet("", async (HttpContext http, BreakGlassRepo repo, CancellationToken ct) => Results.Ok(await repo.ListAsync(http.TenantId(), ct))).RequireAuthorization(Policies.Admin);

        app.MapPut("/api/users/{id:guid}/break-glass", async (Guid id, BreakGlassAllowRequest req, HttpContext http, BreakGlassRepo repo, UserRepo users, AuditRepo audit, CancellationToken ct) =>
        {
            if (await users.GetAsync(http.TenantId(), id, ct) is null) return Results.NotFound();
            await repo.SetAllowedAsync(http.TenantId(), id, req.Allowed, ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), req.Allowed ? "break_glass.designated" : "break_glass.undesignated", "user", id.ToString(), null, http.Ip());
            return Results.Ok(new { allowed = req.Allowed });
        }).RequireAuthorization(Policies.Admin);
    }

    private static string Elevated(TokenService tokens, JwtOptions jwt, UserRow u, TenantRow t, BreakGlassGrantRow g)
    {
        var claims = new List<Claim>
        {
            new("uid", u.Id.ToString()), new("tid", u.TenantId.ToString()), new("email", u.Email), new("name", u.DisplayName),
            new("role", g.Role), new("tenant", t.Name), new("bg", g.Id.ToString())
        };
        var token = new JwtSecurityToken(jwt.Issuer, jwt.Audience, claims, notBefore: DateTime.UtcNow, expires: g.ExpiresAt,
            signingCredentials: new SigningCredentials(tokens.SigningKey, SecurityAlgorithms.HmacSha256));
        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
