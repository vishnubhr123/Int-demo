using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.IdentityModel.Tokens;

namespace Engine.Tests;

/// <summary>A tiny OpenID Connect provider: discovery, signing keys and a token endpoint that enforces PKCE.</summary>
public sealed class FakeIdp : IDisposable
{
    private readonly HttpListener _l = new();
    private readonly RSA _rsa = RSA.Create(2048);
    private readonly Dictionary<string, (string Email, string Nonce, string Challenge, string? Groups, bool TamperNonce)> _codes = new();
    public int Port { get; }
    public string Authority => $"http://localhost:{Port}";
    public string ClientId => "nexbridge-test";
    public string ClientSecret => "s3cret";

    public FakeIdp()
    {
        var t = new System.Net.Sockets.TcpListener(IPAddress.Loopback, 0); t.Start(); Port = ((IPEndPoint)t.LocalEndpoint).Port; t.Stop();
        _l.Prefixes.Add(Authority + "/");
        _l.Start();
        _ = Task.Run(Loop);
    }

    private static string B64(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    /// <summary>What the user's browser would have received after logging in at the provider.</summary>
    public string IssueCode(string authorizeUrl, string email, string? groups = null, bool tamperNonce = false)
    {
        var q = System.Web.HttpUtility.ParseQueryString(new Uri(authorizeUrl).Query);
        var code = Guid.NewGuid().ToString("N");
        lock (_codes) _codes[code] = (email, q["nonce"]!, q["code_challenge"]!, groups, tamperNonce);
        return code;
    }

    private async Task Loop()
    {
        while (_l.IsListening)
        {
            HttpListenerContext c;
            try { c = await _l.GetContextAsync(); } catch { break; }
            try { await Handle(c); } catch { try { c.Response.StatusCode = 500; c.Response.Close(); } catch { } }
        }
    }

    private async Task Write(HttpListenerContext c, int status, object body)
    {
        var bytes = JsonSerializer.SerializeToUtf8Bytes(body);
        c.Response.StatusCode = status; c.Response.ContentType = "application/json";
        await c.Response.OutputStream.WriteAsync(bytes); c.Response.Close();
    }

    private async Task Handle(HttpListenerContext c)
    {
        var path = c.Request.Url!.AbsolutePath;
        if (path == "/.well-known/openid-configuration")
            await Write(c, 200, new { issuer = Authority, authorization_endpoint = Authority + "/authorize", token_endpoint = Authority + "/token", jwks_uri = Authority + "/jwks", response_types_supported = new[] { "code" }, subject_types_supported = new[] { "public" }, id_token_signing_alg_values_supported = new[] { "RS256" } });
        else if (path == "/jwks")
        {
            var p = _rsa.ExportParameters(false);
            await Write(c, 200, new { keys = new[] { new { kty = "RSA", use = "sig", alg = "RS256", kid = "k1", n = B64(p.Modulus!), e = B64(p.Exponent!) } } });
        }
        else if (path == "/token")
        {
            using var sr = new StreamReader(c.Request.InputStream);
            var form = System.Web.HttpUtility.ParseQueryString(await sr.ReadToEndAsync());
            (string Email, string Nonce, string Challenge, string? Groups, bool Tamper) entry;
            bool found; lock (_codes) { found = _codes.Remove(form["code"] ?? "", out entry); }
            if (!found) { await Write(c, 400, new { error = "invalid_grant" }); return; }
            if (form["client_id"] != ClientId || form["client_secret"] != ClientSecret) { await Write(c, 401, new { error = "invalid_client" }); return; }
            if (B64(SHA256.HashData(Encoding.ASCII.GetBytes(form["code_verifier"] ?? ""))) != entry.Challenge) { await Write(c, 400, new { error = "invalid_grant", error_description = "PKCE" }); return; }
            var claims = new List<Claim> { new("sub", "u-" + entry.Email), new("email", entry.Email), new("email_verified", "true"), new("name", "Test Person"), new("nonce", entry.Tamper ? "wrong" : entry.Nonce) };
            if (entry.Groups is not null) claims.Add(new Claim("groups", entry.Groups));
            var jwt = new JwtSecurityToken(Authority, ClientId, claims, expires: DateTime.UtcNow.AddMinutes(5),
                signingCredentials: new SigningCredentials(new RsaSecurityKey(_rsa) { KeyId = "k1" }, SecurityAlgorithms.RsaSha256));
            await Write(c, 200, new { id_token = new JwtSecurityTokenHandler().WriteToken(jwt), access_token = "x", token_type = "Bearer" });
        }
        else { c.Response.StatusCode = 404; c.Response.Close(); }
    }

    public void Dispose() { try { _l.Stop(); } catch { } _rsa.Dispose(); }
}

public partial class ApiIntegrationTests
{
    private HttpClient NoRedirectClient() => f.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    private async Task<(string? Token, string? Error)> SsoSignIn(string email, string? groups = null, bool tamperNonce = false, bool reuse = false)
    {
        var c = NoRedirectClient();
        var start = await c.GetAsync("/api/auth/sso/start");
        Assert.Equal(HttpStatusCode.Redirect, start.StatusCode);
        var authorize = start.Headers.Location!.ToString();
        Assert.StartsWith(f.Idp.Authority + "/authorize", authorize);
        Assert.Contains("code_challenge_method=S256", authorize);
        var state = System.Web.HttpUtility.ParseQueryString(new Uri(authorize).Query)["state"];
        var code = f.Idp.IssueCode(authorize, email, groups, tamperNonce);
        var cb = await c.GetAsync($"/api/auth/sso/callback?code={code}&state={state}");
        Assert.Equal(HttpStatusCode.Redirect, cb.StatusCode);
        var loc = cb.Headers.Location!.ToString();
        if (reuse)
        {
            var again = await c.GetAsync($"/api/auth/sso/callback?code={f.Idp.IssueCode(authorize, email)}&state={state}");
            Assert.Contains("sso_error", again.Headers.Location!.ToString());     // the state can be used once
        }
        if (loc.StartsWith("/#sso=")) return (Uri.UnescapeDataString(loc[6..]), null);
        return (null, System.Web.HttpUtility.ParseQueryString(loc[(loc.IndexOf('?') + 1)..])["sso_error"]);
    }

    [Fact]
    public async Task Single_sign_on_signs_in_existing_users_provisions_allowed_domains_and_rejects_forgeries()
    {
        var cfg = await Body(await NewClient().GetAsync("/api/auth/sso/config"));
        Assert.True(cfg.GetProperty("enabled").GetBoolean());

        // the company that new SSO users join must exist
        var sup = await SuperAsync();
        var existing = await sup.GetAsync("/api/tenants");
        if (!(await Body(existing)).EnumerateArray().Any(t => t.GetProperty("slug").GetString() == "sso-co"))
            await Post(sup, "/api/tenants", new { name = "SSO Company", slug = "sso-co", adminEmail = "boss@sso-co.test", adminPassword = "Tmp!Passw0rd12" }, HttpStatusCode.Created);

        // a new person from an allowed domain is created as a Viewer and signed in
        var email = $"new{Guid.NewGuid():N}"[..10] + "@acme-sso.test";
        var (token, err) = await SsoSignIn(email, reuse: true);
        Assert.Null(err);
        var me = NewClient(); me.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
        var who = await Body(await me.GetAsync("/api/auth/me"));
        Assert.Equal(email, who.GetProperty("email").GetString());
        Assert.Equal("Viewer", who.GetProperty("role").GetString());
        Assert.Equal("SSO Company", who.GetProperty("tenantName").GetString());
        Assert.False(who.GetProperty("mustChangePassword").GetBoolean());

        // signing in again finds the same user; a group maps to a role only for new users
        var (token2, err2) = await SsoSignIn(email);
        Assert.Null(err2);
        Assert.NotNull(token2);

        var adminEmail = $"adm{Guid.NewGuid():N}"[..10] + "@acme-sso.test";
        var (adminToken, _) = await SsoSignIn(adminEmail, groups: "nexbridge-admins");
        var adminMe = NewClient(); adminMe.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", adminToken);
        Assert.Equal("TenantAdmin", (await Body(await adminMe.GetAsync("/api/auth/me"))).GetProperty("role").GetString());

        // outsiders and forged tokens are refused
        var (t3, e3) = await SsoSignIn("someone@other-domain.test");
        Assert.Null(t3); Assert.Contains("no account", e3);
        var (t4, e4) = await SsoSignIn(email, tamperNonce: true);
        Assert.Null(t4); Assert.Contains("does not belong", e4);

        // a disabled user cannot get in through SSO
        var users = await Body(await (await LoginAsyncAs(adminToken!)).GetAsync("/api/users"));
        var victim = users.EnumerateArray().First(u => u.GetProperty("email").GetString() == email);
        var put = await (await LoginAsyncAs(adminToken!)).PutAsJsonAsync($"/api/users/{victim.GetProperty("id").GetGuid()}", new { displayName = "x", role = "Viewer", enabled = false });
        Assert.Equal(HttpStatusCode.NoContent, put.StatusCode);
        var (t5, e5) = await SsoSignIn(email);
        Assert.Null(t5); Assert.Contains("disabled", e5);

        // garbage in the callback never signs anyone in
        var junk = await NoRedirectClient().GetAsync("/api/auth/sso/callback?code=abc&state=nope");
        Assert.Contains("sso_error", junk.Headers.Location!.ToString());
    }

    private Task<HttpClient> LoginAsyncAs(string token)
    {
        var c = NewClient(); c.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
        return Task.FromResult(c);
    }
}
