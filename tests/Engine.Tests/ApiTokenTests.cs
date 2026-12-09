using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Engine.Data;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    private HttpClient TokenClient(string token)
    {
        var c = NewClient();
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return c;
    }

    private async Task<(string Token, Guid Id)> NewTokenAsync(HttpClient http, string[] scopes, string[]? ipRanges = null, int days = 30)
    {
        var r = await Post(http, "/api/tokens", new { name = UniqueName("tok"), scopes, expiresInDays = days, ipRanges }, HttpStatusCode.Created);
        return (r.GetProperty("token").GetString()!, r.GetProperty("info").GetProperty("id").GetGuid());
    }

    [Fact]
    public async Task Api_tokens_are_shown_once_limited_to_their_scopes_and_can_be_revoked()
    {
        var t = await NewTenantAsync();
        var (token, id) = await NewTokenAsync(t.Http, ["channels:read", "messages:read"]);
        Assert.StartsWith("nbt_", token);

        // the list shows the prefix, never the token or its hash
        var list = await t.Http.GetStringAsync("/api/tokens");
        Assert.DoesNotContain(token, list);
        Assert.Contains(token[..14], list);
        Assert.DoesNotContain(Engine.Api.Auth.ApiTokens.Hash(token), list, StringComparison.OrdinalIgnoreCase);

        var api = TokenClient(token);
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/channels")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/messages")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await api.GetAsync("/api/auth/me")).StatusCode);
        // outside the scopes: 403, and audited
        var create = await api.PostAsJsonAsync("/api/channels", new { name = "x", config = new { } });
        Assert.Equal(HttpStatusCode.Forbidden, create.StatusCode);
        Assert.Contains("channels:write", await create.Content.ReadAsStringAsync());
        // never with a token: users, tokens, tenants
        Assert.Equal(HttpStatusCode.Forbidden, (await api.GetAsync("/api/users")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.PostAsJsonAsync("/api/tokens", new { name = "more", scopes = new[] { "send" } })).StatusCode);
        var audit = await t.Http.GetStringAsync("/api/audit");
        Assert.Contains("token.denied", audit);
        Assert.Contains("token.created", audit);

        // last use is recorded
        var info = (await Body(await t.Http.GetAsync("/api/tokens"))).EnumerateArray().Single(x => x.GetProperty("id").GetGuid() == id);
        Assert.NotEqual(JsonValueKind.Null, info.GetProperty("lastUsedAt").ValueKind);

        // revoked: 401
        Assert.Equal(HttpStatusCode.NoContent, (await t.Http.DeleteAsync($"/api/tokens/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await api.GetAsync("/api/channels")).StatusCode);
        // a made-up token: 401
        Assert.Equal(HttpStatusCode.Unauthorized, (await TokenClient("nbt_0123456789_abc").GetAsync("/api/channels")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await TokenClient(token[..^2] + "zz").GetAsync("/api/channels")).StatusCode);
    }

    [Fact]
    public async Task Api_tokens_respect_expiry_ip_ranges_and_the_owners_role()
    {
        var t = await NewTenantAsync();
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync("/api/tokens", new { name = "long", scopes = new[] { "send" }, expiresInDays = 400 })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync("/api/tokens", new { name = "bad", scopes = new[] { "everything" } })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync("/api/tokens", new { name = "net", scopes = new[] { "send" }, ipRanges = new[] { "not-an-ip" } })).StatusCode);

        // only from 10.0.0.0/8: the test client is not, so 403
        var (fenced, _) = await NewTokenAsync(t.Http, ["channels:read"], ["10.0.0.0/8"]);
        var denied = await TokenClient(fenced).GetAsync("/api/channels");
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
        Assert.Contains("address", await denied.Content.ReadAsStringAsync());

        // expired: 401 and audited
        var (old, oldId) = await NewTokenAsync(t.Http, ["channels:read"]);
        var db = f.Services.GetRequiredService<Db>();
        await using (var c = await db.OpenSystemAsync()) await Dapper.SqlMapper.ExecuteAsync(c, "update api_tokens set expires_at = now() - interval '1 minute' where id = @oldId", new { oldId });
        Assert.Equal(HttpStatusCode.Unauthorized, (await TokenClient(old).GetAsync("/api/channels")).StatusCode);
        Assert.Contains("token.rejected", await t.Http.GetStringAsync("/api/audit"));

        // a viewer's token with a write scope still cannot write: the owner's role applies
        var viewer = await NewTenantAsync("Viewer");
        var (vt, _) = await NewTokenAsync(viewer.Http, ["channels:write", "channels:read"]);
        Assert.Equal(HttpStatusCode.Forbidden, (await TokenClient(vt).PostAsJsonAsync("/api/channels", FileToFileChannel(UniqueName("v"), "in", "out"))).StatusCode);
        // and tokens stay in their tenant
        var (at, _) = await NewTokenAsync(t.Http, ["channels:read"]);
        var ch = await Post(viewer.Http, "/api/channels", FileToFileChannel(UniqueName("x"), "in", "out"), HttpStatusCode.Forbidden);
        var mine = await Post(t.Http, "/api/channels", FileToFileChannel(UniqueName("mine"), "in", "out"), HttpStatusCode.Created);
        Assert.Equal(HttpStatusCode.OK, (await TokenClient(at).GetAsync($"/api/channels/{mine.GetProperty("id").GetGuid()}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await TokenClient(vt).GetAsync($"/api/channels/{mine.GetProperty("id").GetGuid()}")).StatusCode);
    }

    [Theory]
    [InlineData("GET", "/api/channels", "channels:read")]
    [InlineData("POST", "/api/channels", "channels:write")]
    [InlineData("POST", "/api/channels/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d/deploy", "channels:deploy")]
    [InlineData("POST", "/api/channels/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d/send", "send")]
    [InlineData("GET", "/api/messages/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d", "messages:read")]
    [InlineData("POST", "/api/messages/reprocess", "messages:write")]
    [InlineData("GET", "/api/workspace/export", "workspace:read")]
    [InlineData("POST", "/api/workspace/plan", "workspace:read")]
    [InlineData("POST", "/api/workspace/apply", "workspace:write")]
    [InlineData("POST", "/api/releases", "releases")]
    [InlineData("GET", "/api/auth/me", "")]
    [InlineData("POST", "/ingest/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d", "")]
    [InlineData("GET", "/api/users", null)]
    [InlineData("POST", "/api/tokens", null)]
    [InlineData("POST", "/api/auth/login", null)]
    public void Token_scope_matrix(string method, string path, string? scope) =>
        Assert.Equal(scope, Engine.Api.Auth.ApiTokens.RequiredScope(method, path));

    [Fact]
    public void Token_ip_ranges_match_v4_v6_and_single_addresses()
    {
        Assert.True(Engine.Api.Auth.ApiTokens.IpAllowed(IPAddress.Parse("10.1.2.3"), ["10.0.0.0/8"]));
        Assert.True(Engine.Api.Auth.ApiTokens.IpAllowed(IPAddress.Parse("::ffff:10.1.2.3"), ["10.0.0.0/8"]));
        Assert.True(Engine.Api.Auth.ApiTokens.IpAllowed(IPAddress.Parse("192.168.1.5"), ["192.168.1.5"]));
        Assert.True(Engine.Api.Auth.ApiTokens.IpAllowed(IPAddress.Parse("2001:db8::1"), ["2001:db8::/32"]));
        Assert.False(Engine.Api.Auth.ApiTokens.IpAllowed(IPAddress.Parse("11.0.0.1"), ["10.0.0.0/8"]));
        Assert.False(Engine.Api.Auth.ApiTokens.IpAllowed(null, ["10.0.0.0/8"]));
        Assert.True(Engine.Api.Auth.ApiTokens.IpAllowed(null, []));
    }
}
