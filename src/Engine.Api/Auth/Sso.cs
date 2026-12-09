using System.Collections.Concurrent;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Engine.Core;
using Engine.Data;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;

namespace Engine.Api.Auth;

public sealed class SsoOptions
{
    public bool Enabled { get; set; }
    /// <summary>Issuer URL of the identity provider (Entra ID, Okta, Cognito, Keycloak...). Its /.well-known/openid-configuration is read.</summary>
    public string Authority { get; set; } = "";
    public string ClientId { get; set; } = "";
    public string ClientSecret { get; set; } = "";
    public string Scopes { get; set; } = "openid email profile";
    public string ButtonLabel { get; set; } = "Sign in with company SSO";
    /// <summary>Public address of this application, used to build the callback address. Example: https://nexbridge.example.com</summary>
    public string PublicUrl { get; set; } = "";
    /// <summary>Create a user the first time someone signs in. Only for e-mail domains in AllowedDomains.</summary>
    public bool AutoProvision { get; set; }
    public string[] AllowedDomains { get; set; } = [];
    public string TenantSlug { get; set; } = "";
    public string DefaultRole { get; set; } = Roles.Viewer;
    /// <summary>Optional: group name in the "groups" claim mapped to a role, for example { "nexbridge-admins": "TenantAdmin" }.</summary>
    public Dictionary<string, string> GroupRoles { get; set; } = new();
}

/// <summary>OpenID Connect sign-in with authorization code flow and PKCE. State is kept in memory for 10 minutes (single node; use sticky sessions or a shared store when scaling out).</summary>
public sealed class SsoService(SsoOptions o, UserRepo users, TenantRepo tenants, AuditRepo audit, TokenService tokens, SsoStateRepo pendingRepo, ILogger<SsoService> log)
{
    /// <summary>The role for a set of identity-provider groups (the first group with a mapped role; never platform administrator). Used by OIDC sign-in and SCIM.</summary>
    public static string? RoleFromGroups(SsoOptions o, IEnumerable<string> groups) =>
        groups.Select(g => o.GroupRoles.TryGetValue(g, out var r) ? r : null).FirstOrDefault(r => r is not null && Roles.All.Contains(r) && r != Roles.SuperAdmin);
    public static string DefaultRoleOf(SsoOptions o) => Roles.All.Contains(o.DefaultRole) && o.DefaultRole != Roles.SuperAdmin ? o.DefaultRole : Roles.Viewer;
    private ConfigurationManager<OpenIdConnectConfiguration>? _config;
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(20) };

    public bool Enabled => o.Enabled && o.Authority.Length > 0 && o.ClientId.Length > 0;
    public string Label => o.ButtonLabel;

    private ConfigurationManager<OpenIdConnectConfiguration> Config => _config ??= new(
        o.Authority.TrimEnd('/') + "/.well-known/openid-configuration",
        new OpenIdConnectConfigurationRetriever(),
        new HttpDocumentRetriever { RequireHttps = !o.Authority.StartsWith("http://localhost") && !o.Authority.StartsWith("http://127.0.0.1") });

    private string Callback(HttpRequest req) => (o.PublicUrl.Length > 0 ? o.PublicUrl.TrimEnd('/') : $"{req.Scheme}://{req.Host}") + "/api/auth/sso/callback";

    private static string B64(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public async Task<string> StartAsync(HttpRequest req, CancellationToken ct)
    {
        var cfg = await Config.GetConfigurationAsync(ct);
        var state = B64(RandomNumberGenerator.GetBytes(24));
        var nonce = B64(RandomNumberGenerator.GetBytes(24));
        var verifier = B64(RandomNumberGenerator.GetBytes(48));
        await pendingRepo.SaveAsync(state, verifier, nonce, ct);
        var challenge = B64(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        var q = new Dictionary<string, string>
        {
            ["response_type"] = "code", ["client_id"] = o.ClientId, ["redirect_uri"] = Callback(req), ["scope"] = o.Scopes,
            ["state"] = state, ["nonce"] = nonce, ["code_challenge"] = challenge, ["code_challenge_method"] = "S256"
        };
        return cfg.AuthorizationEndpoint + (cfg.AuthorizationEndpoint.Contains('?') ? "&" : "?") + string.Join("&", q.Select(kv => $"{kv.Key}={Uri.EscapeDataString(kv.Value)}"));
    }

    public sealed record Outcome(string? Token, string? Error);

    public async Task<Outcome> CompleteAsync(HttpRequest req, string? code, string? state, string? idpError, string ip, CancellationToken ct)
    {
        if (!string.IsNullOrEmpty(idpError)) return new(null, "The identity provider refused the sign-in: " + idpError);
        var taken = string.IsNullOrEmpty(state) ? null : await pendingRepo.TakeAsync(state, ct);
        if (string.IsNullOrEmpty(code) || taken is not { } pending)
            return new(null, "The sign-in request expired or was already used. Please try again.");
        try
        {
            var cfg = await Config.GetConfigurationAsync(ct);
            var form = new Dictionary<string, string>
            {
                ["grant_type"] = "authorization_code", ["code"] = code, ["redirect_uri"] = Callback(req), ["client_id"] = o.ClientId,
                ["client_secret"] = o.ClientSecret, ["code_verifier"] = pending.Verifier
            };
            using var resp = await _http.PostAsync(cfg.TokenEndpoint, new FormUrlEncodedContent(form), ct);
            var body = await resp.Content.ReadAsStringAsync(ct);
            if (!resp.IsSuccessStatusCode) { log.LogWarning("SSO token exchange failed: {Status}", (int)resp.StatusCode); return new(null, "The identity provider did not accept the sign-in."); }
            var idToken = JsonDocument.Parse(body).RootElement.TryGetProperty("id_token", out var t) ? t.GetString() : null;
            if (string.IsNullOrEmpty(idToken)) return new(null, "The identity provider did not return an identity token.");

            var handler = new JwtSecurityTokenHandler { MapInboundClaims = false };
            var result = await handler.ValidateTokenAsync(idToken, new TokenValidationParameters
            {
                ValidIssuer = cfg.Issuer, ValidateIssuer = true, ValidAudience = o.ClientId, ValidateAudience = true,
                IssuerSigningKeys = cfg.SigningKeys, ValidateIssuerSigningKey = true, ValidateLifetime = true, ClockSkew = TimeSpan.FromMinutes(2),
            });
            if (!result.IsValid) { log.LogWarning(result.Exception, "SSO identity token rejected"); return new(null, "The identity token could not be verified."); }
            var jwt = (JwtSecurityToken)result.SecurityToken;
            if (jwt.Claims.FirstOrDefault(c => c.Type == "nonce")?.Value != pending.Nonce) return new(null, "The identity token does not belong to this sign-in.");

            string? Claim(string n) => jwt.Claims.FirstOrDefault(c => c.Type == n)?.Value;
            var email = Claim("email") ?? Claim("preferred_username") ?? Claim("upn");
            if (string.IsNullOrWhiteSpace(email) || !email.Contains('@')) return new(null, "The identity provider did not share an e-mail address.");
            if (Claim("email_verified") is "false") return new(null, "The e-mail address is not verified at the identity provider.");
            var groups = jwt.Claims.Where(c => c.Type is "groups" or "roles").Select(c => c.Value).ToList();
            var mappedRole = RoleFromGroups(o, groups);

            var user = await users.FindByEmailAsync(email, ct);
            if (user is null)
            {
                var domain = email[(email.IndexOf('@') + 1)..].ToLowerInvariant();
                if (!o.AutoProvision || !o.AllowedDomains.Select(d => d.ToLowerInvariant()).Contains(domain))
                    return new(null, $"{email} has no account here. Ask an administrator to add you.");
                var tenant = await tenants.GetBySlugAsync(o.TenantSlug, ct);
                if (tenant is null) return new(null, "SSO is not fully set up: the company for new users does not exist.");
                var role = mappedRole ?? DefaultRoleOf(o);
                user = await users.CreateAsync(tenant.Id, email, Claim("name") ?? email, PasswordHasher.Hash(Convert.ToBase64String(RandomNumberGenerator.GetBytes(33)) + "Aa1!"), role, false, ct);
                await audit.WriteAsync(tenant.Id, user.Id, email, "user.sso_provisioned", "user", user.Id.ToString(), new { role }, ip, ct);
            }
            var tn = await tenants.GetAsync(user.TenantId, ct);
            if (!user.Enabled || tn is null || !tn.Enabled) return new(null, "This account is disabled.");
            await users.RegisterSuccessAsync(user.Id, ct);
            await audit.WriteAsync(user.TenantId, user.Id, user.Email, "login.sso", "user", user.Id.ToString(), null, ip, ct);
            return new(tokens.Create(user, tn).Token, null);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            log.LogWarning(ex, "SSO sign-in failed");
            return new(null, "Single sign-on is not available right now. Please sign in with your password or try again later.");
        }
    }
}
