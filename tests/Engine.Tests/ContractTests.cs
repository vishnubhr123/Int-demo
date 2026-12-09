using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;

namespace Engine.Tests;

/// <summary>
/// The API contract a Terraform provider (separate repository, see docs/TERRAFORM.md) relies on: for each resource, create returns an id,
/// read returns what was written, update is idempotent, delete removes it and a later read says so. Called with an API token, as the provider does.
/// Secrets written are never read back.
/// </summary>
public partial class ApiIntegrationTests
{
    private static async Task<JsonElement> Ok(Task<HttpResponseMessage> call, string what)
    {
        var r = await call;
        Assert.True(r.IsSuccessStatusCode, $"{what}: {(int)r.StatusCode} {await r.Content.ReadAsStringAsync()}");
        return await Body(r);
    }

    [Fact]
    public async Task Contract_for_channels_mappings_schedules_alerts_certificates_and_configuration_keys()
    {
        var t = await NewTenantAsync();
        var (token, _) = await NewTokenAsync(t.Http, ["channels:read", "channels:write"]);
        var api = TokenClient(token);
        var tag = UniqueName("tf");

        // channel
        var chBody = new
        {
            name = $"tf channel {tag}", description = "v1",
            config = new
            {
                source = new { type = "file", settings = new Dictionary<string, string> { ["directory"] = "tf-in", ["pattern"] = "*", ["pollSeconds"] = "5" } },
                destinations = new[] { new { name = "out", type = "sftp", settings = new Dictionary<string, string> { ["host"] = "h", ["username"] = "u", ["password"] = "tf-secret-pw", ["directory"] = "/" } } }
            }
        };
        var ch = await Ok(api.PostAsJsonAsync("/api/channels", chBody), "create channel");
        var chId = ch.GetProperty("id").GetGuid();
        var chRead = await Ok(api.GetAsync($"/api/channels/{chId}"), "read channel");
        Assert.Equal(chBody.name, chRead.GetProperty("name").GetString());
        Assert.DoesNotContain("tf-secret-pw", chRead.ToString());
        var rev = chRead.GetProperty("revision").GetInt32();
        // writing the masked value back keeps the stored secret (what a provider does on update)
        var upd = await Ok(api.PutAsJsonAsync($"/api/channels/{chId}", new { name = chBody.name, description = "v2", config = chRead.GetProperty("config") }), "update channel");
        Assert.Equal(rev + 1, upd.GetProperty("channel").GetProperty("revision").GetInt32());
        Assert.Equal("v2", (await Ok(api.GetAsync($"/api/channels/{chId}"), "read channel")).GetProperty("description").GetString());

        // mapping
        var mapDef = new { sourceFormat = "json", targetFormat = "json", rules = new object[] { new { target = "a", constant = "1" } } };
        var m = await Ok(api.PostAsJsonAsync("/api/mappings", new { name = $"tf map {tag}", description = "d", definition = mapDef }), "create mapping");
        var mId = m.GetProperty("id").GetGuid();
        Assert.Equal("DRAFT", m.GetProperty("status").GetString());
        await Ok(api.PutAsJsonAsync($"/api/mappings/{mId}", new { name = $"tf map {tag}", description = "d2", definition = mapDef }), "update mapping");
        Assert.Equal("d2", (await Ok(api.GetAsync($"/api/mappings/{mId}"), "read mapping")).GetProperty("description").GetString());

        // schedule
        var s = await Ok(api.PostAsJsonAsync("/api/schedules", new { name = $"tf sched {tag}", channelId = chId, cron = "0 2 * * *", timezone = "UTC", enabled = false }), "create schedule");
        var sId = s.GetProperty("id").GetGuid();
        await Ok(api.PutAsJsonAsync($"/api/schedules/{sId}", new { name = $"tf sched {tag}", channelId = chId, cron = "30 2 * * *", timezone = "UTC", enabled = false }), "update schedule");
        var sched = (await Ok(api.GetAsync("/api/schedules"), "list schedules")).EnumerateArray().Single(x => x.GetProperty("id").GetGuid() == sId);
        Assert.Equal("30 2 * * *", sched.GetProperty("cron").GetString());

        // alert rule
        var alertBody = new { name = $"tf alert {tag}", kind = "errors", channelId = chId, threshold = 3, windowMinutes = 10, cooldownMinutes = 30, emails = "ops@x.test", enabled = false };
        var al = await Ok(api.PostAsJsonAsync("/api/alerts", alertBody), "create alert");
        var alId = al.GetProperty("id").GetGuid();
        await Ok(api.PutAsJsonAsync($"/api/alerts/{alId}", alertBody with { }), "update alert (same values)");
        var alert = (await Ok(api.GetAsync("/api/alerts"), "list alerts")).EnumerateArray().Single(x => x.GetProperty("id").GetGuid() == alId);
        Assert.Equal(3, alert.GetProperty("threshold").GetInt32());

        // certificate (metadata only is read back)
        using var key = RSA.Create(2048);
        using var cert = new System.Security.Cryptography.X509Certificates.CertificateRequest($"CN=tf-{tag}", key, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1).CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(90));
        var c = await Ok(api.PostAsJsonAsync("/api/certificates", new { name = $"tf-ca-{tag}", kind = "ca", content = cert.ExportCertificatePem(), description = "partner CA" }), "create certificate");
        var cId = c.GetProperty("id").GetGuid();
        var certRead = (await Ok(api.GetAsync("/api/certificates"), "list certificates")).EnumerateArray().Single(x => x.GetProperty("id").GetGuid() == cId);
        Assert.Equal("ca", certRead.GetProperty("kind").GetString());
        Assert.DoesNotContain("PRIVATE KEY", certRead.ToString());

        // configuration key (a secret value is never read back)
        await Ok(api.PutAsJsonAsync("/api/config", new { key = $"TF_{tag.Replace('-', '_').ToUpperInvariant()}", value = "tf-config-secret", secret = true, description = "token" }), "set config");
        var cfg = await api.GetStringAsync("/api/config");
        Assert.Contains($"TF_{tag.Replace('-', '_').ToUpperInvariant()}", cfg);
        Assert.DoesNotContain("tf-config-secret", cfg);

        // deletes, then reads say the resource is gone
        await Ok(api.DeleteAsync($"/api/config/TF_{tag.Replace('-', '_').ToUpperInvariant()}"), "delete config");
        await Ok(api.DeleteAsync($"/api/certificates/{cId}"), "delete certificate");
        await Ok(api.DeleteAsync($"/api/alerts/{alId}"), "delete alert");
        await Ok(api.DeleteAsync($"/api/schedules/{sId}"), "delete schedule");
        await Ok(api.DeleteAsync($"/api/mappings/{mId}"), "delete mapping");
        Assert.Equal(HttpStatusCode.NotFound, (await api.GetAsync($"/api/mappings/{mId}")).StatusCode);
        Assert.DoesNotContain(cId.ToString(), await api.GetStringAsync("/api/certificates"));
        Assert.DoesNotContain(alId.ToString(), await api.GetStringAsync("/api/alerts"));
        Assert.DoesNotContain(sId.ToString(), await api.GetStringAsync("/api/schedules"));
        Assert.DoesNotContain($"TF_{tag.Replace('-', '_').ToUpperInvariant()}", await api.GetStringAsync("/api/config"));
        await Ok(api.DeleteAsync($"/api/channels/{chId}"), "delete channel");
        Assert.Equal(HttpStatusCode.NotFound, (await api.GetAsync($"/api/channels/{chId}")).StatusCode);
    }
}
