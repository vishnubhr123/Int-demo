using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
namespace Engine.Api.Endpoints;

public sealed record CreateTokenRequest(string Name, string[]? Scopes, int? ExpiresInDays, string[]? IpRanges);

/// <summary>Scoped API tokens: create (shown once), list (prefix, scopes, last use, expiry), revoke.</summary>
public static class TokenEndpoints
{
    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/tokens").RequireAuthorization(Policies.Viewer);
        g.MapGet("/scopes", () => Results.Ok(ApiTokens.Catalog.Select(c => new { scope = c.Scope, text = c.Text })));

        g.MapGet("", async (HttpContext http, ApiTokenRepo repo, bool? all, CancellationToken ct) =>
        {
            var admin = http.Role() is Roles.TenantAdmin or Roles.SuperAdmin;
            var rows = await repo.ListAsync(http.TenantId(), admin && all == true ? null : http.UserId(), ct);
            return Results.Ok(rows.Select(View));
        });

        g.MapPost("", async (CreateTokenRequest req, HttpContext http, ApiTokenRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            var name = (req.Name ?? "").Trim();
            var scopes = (req.Scopes ?? []).Select(s => s.Trim()).Where(s => s.Length > 0).Distinct().Order(StringComparer.Ordinal).ToArray();
            var ranges = (req.IpRanges ?? []).Select(s => s.Trim()).Where(s => s.Length > 0).Distinct().ToArray();
            var errors = new List<string>();
            if (name.Length is 0 or > 100) errors.Add("Give the token a name (at most 100 characters).");
            if (scopes.Length == 0) errors.Add("Choose at least one scope.");
            errors.AddRange(scopes.Where(s => !ApiTokens.IsKnown(s)).Select(s => $"Unknown scope '{s}'."));
            errors.AddRange(ranges.Where(r => !ApiTokens.ValidRange(r)).Select(r => $"'{r}' is not an IP address or range such as 10.0.0.0/8."));
            var days = req.ExpiresInDays ?? 90;
            if (days is < 1 or > 365) errors.Add("A token expires after 1 to 365 days.");
            if (errors.Count > 0) return Results.BadRequest(new { error = string.Join(" ", errors) });
            var (token, prefix) = ApiTokens.NewToken();
            var row = await repo.CreateAsync(http.TenantId(), http.UserId(), name, prefix, ApiTokens.Hash(token), scopes, ranges, DateTime.UtcNow.AddDays(days), ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "token.created", "api_token", row.Id.ToString(), new { name, prefix, scopes, ranges, days }, http.Ip());
            // the only time the token is shown
            return Results.Created($"/api/tokens/{row.Id}", new { token, info = View(row) });
        });

        g.MapDelete("/{id:guid}", async (Guid id, HttpContext http, ApiTokenRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            var admin = http.Role() is Roles.TenantAdmin or Roles.SuperAdmin;
            if (!await repo.RevokeAsync(http.TenantId(), id, admin ? null : http.UserId(), ct)) return Results.NotFound();
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "token.revoked", "api_token", id.ToString(), null, http.Ip());
            return Results.NoContent();
        });
    }

    private static object View(ApiTokenRow t) => new
    {
        t.Id, t.Name, prefix = ApiTokens.TokenPrefix + t.Prefix, t.Scopes, t.IpRanges, t.ExpiresAt, t.CreatedAt, t.LastUsedAt, t.LastUsedIp, t.RevokedAt, owner = t.UserEmail,
        state = t.RevokedAt is not null ? "revoked" : t.ExpiresAt <= DateTime.UtcNow ? "expired" : "active"
    };
}
