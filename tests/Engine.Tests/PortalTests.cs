using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Engine.Data;
using Engine.Runtime.Engine;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace Engine.Tests;

/// <summary>Integration Portal: onboarding to production with approvals, routing by configuration, rollback and service levels.</summary>
public partial class ApiIntegrationTests
{
    [Fact]
    public async Task Flow_goes_from_onboarding_to_production_with_a_second_persons_approval_and_can_roll_back()
    {
        var t = await NewTenantAsync();
        var reviewer = await SecondUserAsync(t);
        var created = await Post(t.Http, "/api/portal/flows", new { partner = "Crest Medical", name = UniqueName("crest-flow"), format = "x12-810" }, HttpStatusCode.Created);
        var fid = created.GetProperty("id").GetGuid();
        var pid = created.GetProperty("profileId").GetGuid();
        var flow = await Body(await t.Http.GetAsync($"/api/portal/flows/{fid}"));
        Assert.Equal("ONBOARDING", flow.GetProperty("stage").GetString());
        Assert.True(flow.GetProperty("steps")[0].GetProperty("done").GetBoolean());
        Assert.False(flow.GetProperty("readyToPromote").GetBoolean());

        // certification set from the old path, then the profile is approved by someone else
        await Post(t.Http, $"/api/profiles/{pid}/golden", new { name = "balanced", text = OncareSample("SAMPLE_balanced_edi810.txt"), oncareRule = "InvoiceEdi810Discount" }, HttpStatusCode.Created);
        await Post(t.Http, $"/api/profiles/{pid}/submit", new { });
        var dv = (await Body(await t.Http.GetAsync($"/api/profiles/{pid}"))).GetProperty("draftVersion").GetInt32();
        await Post(reviewer.Http, $"/api/profiles/{pid}/approve", new { draftVersion = dv });
        Assert.Equal("CERTIFICATION", (await Body(await t.Http.GetAsync($"/api/portal/flows/{fid}"))).GetProperty("stage").GetString());

        // test channel: real connection, routing by platform, two deliveries
        var tc = await Post(t.Http, $"/api/portal/flows/{fid}/test-channel", new
        {
            source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-flow" } },
            destinations = new object[]
            {
                new { name = "OnCare", type = "file", settings = new Dictionary<string, string> { ["directory"] = "flow-oncare-test", ["fileName"] = "{{messageId}}.json" }, route = new { field = "customer.platform", values = new[] { "OnCare" } } },
                new { name = "Hybrent", type = "file", settings = new Dictionary<string, string> { ["directory"] = "flow-hybrent-test", ["fileName"] = "{{messageId}}.json" }, route = new { field = "customer.platform", values = new[] { "Hybrent" } } },
            }
        });
        var testId = tc.GetProperty("channelId").GetGuid();
        Assert.Equal("DEPLOYED", tc.GetProperty("state").GetString());
        var m1 = await SendInvoice(testId, "k-flow", OncareSample("SAMPLE_balanced_edi810.txt"));
        var d1 = await WaitStatus(t, m1, "SENT");
        Assert.True(File.Exists(TenantPath(t.TenantId, $"flow-oncare-test/{m1:N}.json")));
        Assert.Contains(d1.GetProperty("destinations").EnumerateArray(), d => d.GetProperty("destinationName").GetString() == "Hybrent" && d.GetProperty("status").GetString() == "FILTERED");

        // not ready: shadow, business owner and rollback are missing
        var early = await t.Http.PostAsJsonAsync($"/api/portal/flows/{fid}/promote", new { note = "go" });
        Assert.Equal(HttpStatusCode.BadRequest, early.StatusCode);
        Assert.Contains("Shadow", await early.Content.ReadAsStringAsync());
        await t.Http.PutAsJsonAsync($"/api/profiles/{pid}/golive", new { shadowStarted = DateTime.UtcNow.AddDays(-10).ToString("yyyy-MM-dd"), owner = "AP lead", ownerApprovedAt = DateTime.UtcNow.ToString("yyyy-MM-dd"), rollbackReady = true });
        // production uses its own delivery folder
        Assert.Equal(HttpStatusCode.OK, (await t.Http.PutAsJsonAsync($"/api/portal/flows/{fid}", new { owner = "AP lead", prodOverrides = new { destinations = new Dictionary<string, object> { ["OnCare"] = new { directory = "flow-oncare-prod" } } } })).StatusCode);
        Assert.True((await Body(await t.Http.GetAsync($"/api/portal/flows/{fid}"))).GetProperty("readyToPromote").GetBoolean());

        var req = await Post(t.Http, $"/api/portal/flows/{fid}/promote", new { note = "NHCA wave 1" });
        var prid = req.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.Forbidden, (await t.Http.PostAsJsonAsync($"/api/portal/flows/{fid}/promotions/{prid}/approve", new { })).StatusCode);
        var promoted = await Post(reviewer.Http, $"/api/portal/flows/{fid}/promotions/{prid}/approve", new { note = "approved" });
        var prodId = promoted.GetProperty("channelId").GetGuid();
        Assert.Equal("DEPLOYED", promoted.GetProperty("state").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await reviewer.Http.PostAsJsonAsync($"/api/portal/flows/{fid}/promotions/{prid}/approve", new { })).StatusCode);

        var prodFlow = await Body(await t.Http.GetAsync($"/api/portal/flows/{fid}"));
        Assert.Equal("PRODUCTION", prodFlow.GetProperty("stage").GetString());
        Assert.Equal("flow-oncare-prod", prodFlow.GetProperty("production").GetProperty("config").GetProperty("destinations")[0].GetProperty("settings").GetProperty("directory").GetString());
        // a new invoice number: the one sent in test was already delivered under this profile
        var m2 = await SendInvoice(prodId, "k-flow", OncareSample("SAMPLE_balanced_edi810.txt").Replace("INV1001", "INV-PROD-1"));
        await WaitStatus(t, m2, "SENT");
        Assert.True(File.Exists(TenantPath(t.TenantId, $"flow-oncare-prod/{m2:N}.json")));

        // service levels are measured on production
        var slo = prodFlow.GetProperty("serviceLevels");
        Assert.Equal("production", slo.GetProperty("channel").GetString());
        Assert.Equal(3, slo.GetProperty("objectives").GetArrayLength());

        // a second promotion keeps the previous production config, so it can be rolled back
        await t.Http.PutAsJsonAsync($"/api/portal/flows/{fid}", new { prodOverrides = new { destinations = new Dictionary<string, object> { ["OnCare"] = new { directory = "flow-oncare-prod-v2" } } } });
        var req2 = await Post(t.Http, $"/api/portal/flows/{fid}/promote", new { note = "new folder" });
        await Post(reviewer.Http, $"/api/portal/flows/{fid}/promotions/{req2.GetProperty("id").GetGuid()}/approve", new { });
        Assert.True((await Body(await t.Http.GetAsync($"/api/portal/flows/{fid}"))).GetProperty("canRollback").GetBoolean());
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync($"/api/portal/flows/{fid}/rollback", new { note = "" })).StatusCode);
        await Post(t.Http, $"/api/portal/flows/{fid}/rollback", new { note = "v2 folder not mounted" });
        var back = await Body(await t.Http.GetAsync($"/api/portal/flows/{fid}"));
        Assert.Equal("flow-oncare-prod", back.GetProperty("production").GetProperty("config").GetProperty("destinations")[0].GetProperty("settings").GetProperty("directory").GetString());
        Assert.Contains(back.GetProperty("promotions").EnumerateArray(), p => p.GetProperty("status").GetString() == "ROLLED_BACK");

        var list = await Body(await t.Http.GetAsync("/api/portal/flows"));
        Assert.Contains(list.EnumerateArray(), f => f.GetProperty("id").GetGuid() == fid && f.GetProperty("stage").GetString() == "PRODUCTION" && f.GetProperty("production").GetString() == "DEPLOYED");
    }

    [Fact]
    public async Task Held_documents_and_missed_service_levels_raise_alerts()
    {
        var t = await NewTenantAsync();
        var created = await Post(t.Http, "/api/portal/flows", new { partner = "Lorien", name = UniqueName("lorien-flow"), format = "x12-810" }, HttpStatusCode.Created);
        var fid = created.GetProperty("id").GetGuid();
        var pid = created.GetProperty("profileId").GetGuid();
        var reviewer = await SecondUserAsync(t);
        await Post(t.Http, $"/api/profiles/{pid}/submit", new { });
        var dv = (await Body(await t.Http.GetAsync($"/api/profiles/{pid}"))).GetProperty("draftVersion").GetInt32();
        await Post(reviewer.Http, $"/api/profiles/{pid}/approve", new { draftVersion = dv });
        var tc = await Post(t.Http, $"/api/portal/flows/{fid}/test-channel", new
        {
            source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-slo" } },
            destinations = new[] { new { name = "out", type = "file", settings = new Dictionary<string, string> { ["directory"] = "slo-out" } } }
        });
        var ch = tc.GetProperty("channelId").GetGuid();
        var held = await SendInvoice(ch, "k-slo", OncareSample("SAMPLE_dropped_sac_B720.txt"));
        await WaitStatus(t, held, "HELD");
        // pretend it has waited two days
        await using (var c = await f.Services.GetRequiredService<Db>().OpenSystemAsync())
            await Dapper.SqlMapper.ExecuteAsync(c, "update messages set received_at = now() - interval '2 days' where id = @held", new { held });

        var detail = await Body(await t.Http.GetAsync($"/api/portal/flows/{fid}"));
        var heldObjective = detail.GetProperty("serviceLevels").GetProperty("objectives").EnumerateArray().Single(o => o.GetProperty("key").GetString() == "held");
        Assert.Equal("breached", heldObjective.GetProperty("state").GetString());

        var alerts = f.Services.GetServices<IHostedService>().OfType<AlertService>().Single();
        var rule = new AlertRuleRow { TenantId = t.TenantId, Name = "slo", Kind = AlertKinds.SloBreach, WindowMinutes = 60, Threshold = 1 };
        Assert.Contains("Held documents resolved within 24 h", await alerts.CheckAsync(rule, CancellationToken.None));
        var heldRule = new AlertRuleRow { TenantId = t.TenantId, Name = "held", Kind = AlertKinds.HeldDocuments, WindowMinutes = 60, Threshold = 1 };
        Assert.Contains("1 document(s) held", await alerts.CheckAsync(heldRule, CancellationToken.None));
    }
}
