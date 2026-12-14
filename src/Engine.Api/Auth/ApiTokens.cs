using System.Collections.Concurrent;
using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using Engine.Data;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace Engine.Api.Auth;

/// <summary>
/// Scoped API tokens: <c>nbt_&lt;prefix&gt;_&lt;secret&gt;</c>. The server keeps the prefix (to find the token) and a SHA-256 hash.
/// A token acts as its owner, never with more rights than the owner's role, and only for the routes its scopes allow.
/// </summary>
public static class ApiTokens
{
    public const string Scheme = "ApiToken";
    public const string TokenPrefix = "nbt_";

    public static readonly (string Scope, string Text)[] Catalog =
    [
        ("channels:read", "Read channels and the rest of the configuration (mappings, code library, alerts, schedules, configuration keys)"),
        ("channels:write", "Create, change and delete channels and other configuration"),
        ("channels:deploy", "Deploy, undeploy, pause and resume channels"),
        ("send", "Send a message into a channel"),
        ("messages:read", "Search and read messages"),
        ("messages:write", "Reprocess, remove and export messages"),
        ("workspace:read", "Export the configuration folder, preview an import, check drift"),
        ("workspace:write", "Apply an import or a release promotion, and roll it back"),
        ("releases", "Create releases and request promotions")
    ];
    public static bool IsKnown(string scope) => Catalog.Any(c => c.Scope == scope);

    public static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    public static (string Token, string Prefix) NewToken()
    {
        var prefix = Convert.ToHexString(RandomNumberGenerator.GetBytes(5)).ToLowerInvariant();
        var secret = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        return ($"{TokenPrefix}{prefix}_{secret}", prefix);
    }

    public static string? PrefixOf(string token)
    {
        if (!token.StartsWith(TokenPrefix, StringComparison.Ordinal)) return null;
        var rest = token[TokenPrefix.Length..];
        var i = rest.IndexOf('_');
        return i == 10 ? rest[..10] : null;
    }

    /// <summary>The scope a route needs when it is called with a token. "" = any token may call it; null = tokens may never call it.</summary>
    public static string? RequiredScope(string method, string path)
    {
        var p = path.ToLowerInvariant().TrimEnd('/');
        var read = HttpMethods.IsGet(method) || HttpMethods.IsHead(method);
        if (p == "/api/auth/me" && read) return "";
        if (!p.StartsWith("/api/")) return "";   // not the management API (for example /ingest, /health)
        string[] never = ["/api/tokens", "/api/users", "/api/auth", "/api/tenants", "/api/partner", "/api/portal-partners", "/api/cluster", "/api/settings", "/api/backup", "/api/platform", "/api/security", "/api/break-glass", "/api/legal-holds", "/api/scim", "/scim"];
        if (never.Any(n => p == n || p.StartsWith(n + "/"))) return null;
        if (p.StartsWith("/api/messages")) return read ? "messages:read" : "messages:write";
        if (p.StartsWith("/api/workspace") || p.StartsWith("/api/git"))
            return read || p.EndsWith("/plan") || p.EndsWith("/unzip") ? "workspace:read" : "workspace:write";
        if (p.StartsWith("/api/releases")) return "releases";
        // creating a router can also start its channels
        if (p == "/api/router" && !read) return "channels:deploy";
        if (p.StartsWith("/api/channels/"))
        {
            var last = p[(p.LastIndexOf('/') + 1)..];
            if (!read && last is "deploy" or "undeploy" or "pause" or "resume" or "start" or "stop" or "redeploy") return "channels:deploy";
            if (!read && last == "send") return "send";
        }
        return read ? "channels:read" : "channels:write";
    }

    public static bool IpAllowed(IPAddress? ip, IEnumerable<string> ranges)
    {
        var list = ranges.Where(r => !string.IsNullOrWhiteSpace(r)).ToList();
        if (list.Count == 0) return true;
        if (ip is null) return false;
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        foreach (var r in list)
            if (IPNetwork.TryParse(r.Contains('/') ? r : r + (r.Contains(':') ? "/128" : "/32"), out var net) && net.Contains(ip)) return true;
        return false;
    }

    public static bool ValidRange(string r) => IPNetwork.TryParse(r.Contains('/') ? r : r + (r.Contains(':') ? "/128" : "/32"), out _);
}

public sealed class ApiTokenHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder,
    ApiTokenRepo tokens, AuditRepo audit) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    private static readonly ConcurrentDictionary<Guid, DateTime> LastTouch = new();

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var header = Request.Headers.Authorization.ToString();
        if (!header.StartsWith("Bearer " + ApiTokens.TokenPrefix, StringComparison.Ordinal)) return AuthenticateResult.NoResult();
        var token = header["Bearer ".Length..].Trim();
        if (ApiTokens.PrefixOf(token) is not { } prefix) return AuthenticateResult.Fail("Not a valid API token.");
        var found = await tokens.FindAsync(prefix, Context.RequestAborted);
        if (found is not { } f) return AuthenticateResult.Fail("Unknown API token.");
        var (t, u) = f;
        if (!CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(ApiTokens.Hash(token)), Encoding.ASCII.GetBytes(t.Hash)))
            return AuthenticateResult.Fail("Unknown API token.");
        string? why = t.RevokedAt is not null ? "revoked" : t.ExpiresAt <= DateTime.UtcNow ? "expired" : !u.Enabled ? "owner disabled" : u.PartnerId is not null ? "partner user" : null;
        if (why is not null)
        {
            await audit.WriteAsync(t.TenantId, u.Id, u.Email, "token.rejected", "api_token", t.Id.ToString(), new { t.Name, t.Prefix, reason = why, path = Request.Path.Value }, Context.Connection.RemoteIpAddress?.ToString() ?? "");
            return AuthenticateResult.Fail($"The API token is {why}.");
        }
        var claims = new List<Claim>
        {
            new("uid", u.Id.ToString()), new("tid", u.TenantId.ToString()), new("email", u.Email), new("name", u.DisplayName),
            new("role", u.Role), new("tok", t.Id.ToString()), new("tok_name", t.Name)
        };
        claims.AddRange(t.Scopes.Select(s => new Claim("scp", s)));
        if (!ApiTokens.IpAllowed(Context.Connection.RemoteIpAddress, t.IpRanges)) claims.Add(new Claim("tok_ip", "denied"));
        var ip = Context.Connection.RemoteIpAddress?.ToString() ?? "";
        if (!LastTouch.TryGetValue(t.Id, out var last) || DateTime.UtcNow - last > TimeSpan.FromMinutes(1))
        {
            LastTouch[t.Id] = DateTime.UtcNow;
            await tokens.TouchAsync(t.TenantId, t.Id, ip, Context.RequestAborted);
        }
        var id = new ClaimsIdentity(claims, ApiTokens.Scheme, "email", "role");
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(id), ApiTokens.Scheme));
    }

    protected override async Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        Response.StatusCode = StatusCodes.Status401Unauthorized;
        var r = await HandleAuthenticateOnceSafeAsync();
        await Response.WriteAsJsonAsync(new { error = r.Failure?.Message ?? "Sign in or send a valid API token." });
    }
}

/// <summary>Requests made with an API token: only the routes the token's scopes allow, and only from its IP ranges.</summary>
public sealed class ApiTokenGate(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext ctx, AuditRepo audit)
    {
        var tok = ctx.User.FindFirst("tok")?.Value;
        if (tok is not null)
        {
            var path = ctx.Request.Path.Value ?? "";
            var need = ApiTokens.RequiredScope(ctx.Request.Method, path);
            string? why = ctx.User.HasClaim("tok_ip", "denied") ? "address not allowed"
                : need is null ? "tokens cannot be used here"
                : need.Length > 0 && !ctx.User.HasClaim("scp", need) ? $"needs scope {need}" : null;
            if (why is not null)
            {
                await audit.WriteAsync(ctx.TenantId(), ctx.UserId(), ctx.Email(), "token.denied", "api_token", tok, new { name = ctx.User.FindFirst("tok_name")?.Value, reason = why, method = ctx.Request.Method, path }, ctx.Ip());
                ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                await ctx.Response.WriteAsJsonAsync(new { error = $"This API token cannot do that ({why})." });
                return;
            }
        }
        await next(ctx);
    }
}
