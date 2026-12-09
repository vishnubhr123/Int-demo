using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Dapper;
using Engine.Api.Auth;
using Engine.Data;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    private async Task<string> RawAsync(string sql, object? p = null)
    {
        await using var c = await f.Services.GetRequiredService<Db>().OpenSystemAsync();
        return await c.ExecuteScalarAsync<string>(sql, p) ?? "";
    }

    [Fact]
    public async Task Stored_secrets_are_sealed_rotated_in_the_background_and_old_keys_stay_readable()
    {
        var t = await NewTenantAsync();
        var sup = await SuperAsync();
        var ch = await Post(t.Http, "/api/channels", new
        {
            name = UniqueName("enc"), description = "",
            config = new
            {
                source = new { type = "file", settings = new Dictionary<string, string> { ["directory"] = "enc-in", ["pattern"] = "*" } },
                destinations = new[] { new { name = "out", type = "sftp", settings = new Dictionary<string, string> { ["host"] = "h", ["username"] = "u", ["password"] = "Enc!Secret-pw-1", ["directory"] = "/" } } }
            }
        }, HttpStatusCode.Created);
        var id = ch.GetProperty("id").GetGuid();
        await t.Http.PutAsJsonAsync("/api/config", new { key = "ENC_TOKEN", value = "cfg-secret-value-9", secret = true });

        // at rest: sealed, never the plain value
        var raw = await RawAsync("select config::text from channels where id = @id", new { id });
        Assert.DoesNotContain("Enc!Secret-pw-1", raw);
        Assert.Contains("enc:v", raw);
        Assert.DoesNotContain("Enc!Secret-pw-1", await RawAsync("select string_agg(config::text, '') from channel_versions where channel_id = @id", new { id }));
        Assert.StartsWith("enc:v", await RawAsync("select value from config_values where key = 'ENC_TOKEN' and tenant_id = @tid", new { tid = t.TenantId }));
        // the engine reads the plain values; the API still masks them
        var row = await f.Services.GetRequiredService<ChannelRepo>().GetAsync(t.TenantId, id);
        Assert.Equal("Enc!Secret-pw-1", row!.ParseConfig().Destinations[0].Settings["password"]);
        Assert.Equal("cfg-secret-value-9", (await f.Services.GetRequiredService<ConfigRepo>().MapAsync(t.TenantId))["ENC_TOKEN"]);
        Assert.DoesNotContain("Enc!Secret-pw-1", await t.Http.GetStringAsync($"/api/channels/{id}"));

        // a secret stored in plain text before encryption was on is sealed by the background job
        await using (var c = await f.Services.GetRequiredService<Db>().OpenSystemAsync())
            await c.ExecuteAsync("insert into config_values(tenant_id, key, value, secret, updated_by) values (@tid, 'OLD_PLAIN', 'plain-before-1', true, 'test')", new { tid = t.TenantId });
        await Eventually(async () => (await RawAsync("select value from config_values where key = 'OLD_PLAIN' and tenant_id = @tid", new { tid = t.TenantId })).StartsWith("enc:v") ? "ok" : null, 30);
        Assert.Equal("plain-before-1", (await f.Services.GetRequiredService<ConfigRepo>().ListAsync(t.TenantId)).Single(v => v.Key == "OLD_PLAIN").Value);

        // rotation: a new version is active at once, values move to it, the old version stays readable and is retired when unused
        var before = Engine.Core.SecretBox.VersionOf(await RawAsync("select value from config_values where key = 'ENC_TOKEN' and tenant_id = @tid", new { tid = t.TenantId }))!.Value;
        var rot = await Post(sup, "/api/platform/keys/rotate", new { });
        var active = rot.GetProperty("active").GetInt32();
        Assert.True(active > before);
        Assert.Equal("Enc!Secret-pw-1", (await f.Services.GetRequiredService<ChannelRepo>().GetAsync(t.TenantId, id))!.ParseConfig().Destinations[0].Settings["password"]);
        await Post(sup, "/api/platform/keys/reseal", new { });
        await Eventually(async () => (await RawAsync("select config::text from channels where id = @id", new { id })).Contains($"enc:v{active}:") ? "ok" : null, 30);
        Assert.DoesNotContain($"enc:v{before}:", await RawAsync("select config::text from channels where id = @id", new { id }));
        // every value moves to the new version (other tests write at the same time, so this waits for the background passes)
        var keysText = await Eventually(async () =>
        {
            await sup.PostAsync("/api/platform/keys/reseal", null);
            var k = await Body(await sup.GetAsync("/api/platform/keys"));
            var o = k.GetProperty("versions").EnumerateArray().Single(v => v.GetProperty("version").GetInt32() == before);
            return k.GetProperty("versions").EnumerateArray().Where(v => !v.GetProperty("active").GetBoolean()).All(v => v.GetProperty("values").GetInt64() == 0)
                && o.GetProperty("retiredAt").ValueKind != System.Text.Json.JsonValueKind.Null ? k.ToString() : null;
        }, 60);
        Assert.Contains("\"enabled\":true", keysText.Replace(" ", ""));
        Assert.Contains("keys.rotated", await sup.GetStringAsync("/api/audit"));
        // only platform administrators
        Assert.Equal(HttpStatusCode.Forbidden, (await t.Http.PostAsync("/api/platform/keys/rotate", null)).StatusCode);
    }

    [Fact]
    public async Task Token_signing_keys_rotate_with_key_ids_and_the_previous_key_is_still_accepted()
    {
        var t = await NewTenantAsync();
        var me = await Body(await t.Http.GetAsync("/api/auth/me"));
        // tokens carry the key id of the current key
        var current = new JwtSecurityTokenHandler().ReadJwtToken(t.Http.DefaultRequestHeaders.Authorization!.Parameter);
        Assert.Equal(TokenService.KeyId("integration-test-signing-key-0123456789abcdef"), current.Header.Kid);

        var user = (await f.Services.GetRequiredService<UserRepo>().FindByEmailAsync(t.Email))!;
        var tenant = (await f.Services.GetRequiredService<TenantRepo>().GetAsync(t.TenantId))!;
        string TokenWith(string key) => new TokenService(new JwtOptions { Key = key }).Create(user, tenant).Token;
        HttpClient With(string token) { var c = NewClient(); c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token); return c; }

        // signed with the previous key (before a rotation): still accepted until it expires
        Assert.Equal(HttpStatusCode.OK, (await With(TokenWith(ApiFactory.PreviousJwtKey)).GetAsync("/api/auth/me")).StatusCode);
        // signed with any other key: refused
        Assert.Equal(HttpStatusCode.Unauthorized, (await With(TokenWith("some-other-signing-key-0123456789abcdefgh")).GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(me.GetProperty("email").GetString(), (await Body(await With(TokenWith(ApiFactory.PreviousJwtKey)).GetAsync("/api/auth/me"))).GetProperty("email").GetString());
    }
}
