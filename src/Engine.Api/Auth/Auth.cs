using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Engine.Core;
using Engine.Data;
using Microsoft.IdentityModel.Tokens;

namespace Engine.Api.Auth;

public sealed class JwtOptions
{
    public string Key { get; set; } = "";
    public string Issuer { get; set; } = "nexbridge";
    public string Audience { get; set; } = "nexbridge-ui";
    public int ExpiryMinutes { get; set; } = 480;
    /// <summary>Signing keys used before the current one. Tokens signed with them stay valid until they expire (key rotation).</summary>
    public List<string> PreviousKeys { get; set; } = [];
}

public sealed class TokenService(JwtOptions o)
{
    /// <summary>The current signing key, with its key id (kid) in every token header.</summary>
    public SymmetricSecurityKey SigningKey => Key(o.Key);
    /// <summary>Keys that validate tokens: the current one and the previous ones.</summary>
    public IEnumerable<SecurityKey> ValidationKeys => o.PreviousKeys.Where(k => !string.IsNullOrWhiteSpace(k)).Select(Key).Prepend(SigningKey);
    public static string KeyId(string key) => Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(key)))[..12].ToLowerInvariant();
    private static SymmetricSecurityKey Key(string k) => new(Encoding.UTF8.GetBytes(k)) { KeyId = KeyId(k) };

    public (string Token, DateTime Expires) Create(UserRow u, TenantRow t)
    {
        var expires = DateTime.UtcNow.AddMinutes(o.ExpiryMinutes);
        var claims = new List<Claim>
        {
            new("uid", u.Id.ToString()),
            new("tid", u.TenantId.ToString()),
            new("email", u.Email),
            new("name", u.DisplayName),
            new("role", u.Role),
            new("tenant", t.Name)
        };
        if (u.MustChangePassword) claims.Add(new Claim("mcp", "1"));
        // partner portal users: their partner, and whether two-step sign-in is on (the portal needs it)
        if (u.PartnerId is { } pid) { claims.Add(new Claim("pid", pid.ToString())); claims.Add(new Claim("mfa", u.TotpEnabled ? "1" : "0")); }
        var token = new JwtSecurityToken(o.Issuer, o.Audience, claims, notBefore: DateTime.UtcNow, expires: expires,
            signingCredentials: new SigningCredentials(SigningKey, SecurityAlgorithms.HmacSha256));
        return (new JwtSecurityTokenHandler().WriteToken(token), expires);
    }
}

public static class Policies
{
    public const string Viewer = "Viewer";
    public const string Editor = "Editor";
    public const string Admin = "Admin";
    public const string Super = "Super";
}

public static class HttpContextExtensions
{
    /// <summary>Channels this user may not see or change because of per-channel access lists. Administrators are never restricted.</summary>
    public static Task<DeniedChannels> DeniedAsync(this ChannelAccessRepo r, HttpContext h)
        => r.DeniedAsync(h.TenantId(), h.UserId(), h.Role() is Roles.TenantAdmin or Roles.SuperAdmin);

    public static Guid UserId(this HttpContext h) => Guid.Parse(h.User.FindFirstValue("uid")!);
    public static string Email(this HttpContext h) => h.User.FindFirstValue("email") ?? "";
    public static string Role(this HttpContext h) => h.User.FindFirstValue("role") ?? "";
    public static bool IsSuper(this HttpContext h) => h.Role() == Roles.SuperAdmin;
    public static Guid? PartnerId(this HttpContext h) => Guid.TryParse(h.User.FindFirstValue("pid"), out var p) ? p : null;
    public static string Ip(this HttpContext h) => h.Connection.RemoteIpAddress?.ToString() ?? "";

    /// <summary>The tenant this request acts on. Super admins may target any tenant with the X-Tenant-Id header.</summary>
    public static Guid TenantId(this HttpContext h)
    {
        if (h.IsSuper() && Guid.TryParse(h.Request.Headers["X-Tenant-Id"].FirstOrDefault(), out var t)) return t;
        return Guid.Parse(h.User.FindFirstValue("tid")!);
    }
}

/// <summary>Blocks every call except change-password/me while the user still has a temporary password.</summary>
public sealed class PasswordChangeGate(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext ctx)
    {
        if (ctx.User.Identity?.IsAuthenticated == true && ctx.User.HasClaim("mcp", "1"))
        {
            var path = ctx.Request.Path.Value ?? "";
            if (!path.Equals("/api/auth/change-password", StringComparison.OrdinalIgnoreCase) &&
                !path.Equals("/api/auth/me", StringComparison.OrdinalIgnoreCase))
            {
                ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                await ctx.Response.WriteAsJsonAsync(new { code = "password_change_required", error = "You must change your password first." });
                return;
            }
        }
        await next(ctx);
    }
}
