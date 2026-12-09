using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    [Fact]
    public async Task Release_promotion_shows_the_diff_needs_a_second_person_applies_all_and_rolls_back()
    {
        f.Services.GetRequiredService<Engine.Api.DevEx.ReleaseTargetClient>().Handler = f.Server.CreateHandler();
        var a = await NewTenantAsync();
        var tag = UniqueName("r");
        var chName = await SeedWorkspaceAsync(a, tag);
        var approver = await NewEditorIn(a);

        // the target environment (another tenant here, reached by URL and token like another installation)
        var b = await NewTenantAsync();
        var (token, _) = await NewTokenAsync(b.Http, ["workspace:read", "workspace:write"]);
        const string url = "http://localhost";

        var rel = await Post(a.Http, "/api/releases", new { name = $"release {tag}", note = "first", channels = new[] { chName } }, HttpStatusCode.Created);
        var relId = rel.GetProperty("id").GetGuid();
        var kinds = rel.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("kind").GetString()).Order().ToList();
        Assert.Equal(["channel", "mapping"], kinds);   // the channel brought its mapping
        Assert.Contains("WS_HOST", rel.GetProperty("configKeys").ToString());
        var detail = await a.Http.GetStringAsync($"/api/releases/{relId}");
        Assert.DoesNotContain("Sup3rSecret!pw", detail);
        Assert.DoesNotContain("sftp.test.local", detail);

        // the key is missing there: blocked, with the list
        var blocked = await a.Http.PostAsJsonAsync($"/api/releases/{relId}/promotions", new { targetUrl = url, token });
        Assert.Equal(422, (int)blocked.StatusCode);
        Assert.Contains("WS_HOST", await blocked.Content.ReadAsStringAsync());
        await b.Http.PutAsJsonAsync("/api/config", new { key = "WS_HOST", value = "sftp.prod.local", secret = false });

        // a wrong token is refused by the target
        Assert.Equal(502, (int)(await a.Http.PostAsJsonAsync($"/api/releases/{relId}/promotions", new { targetUrl = url, token = "nbt_0000000000_nope" })).StatusCode);

        var prom = await Post(a.Http, $"/api/releases/{relId}/promotions", new { targetUrl = url, token }, HttpStatusCode.Created);
        var pid = prom.GetProperty("id").GetGuid();
        Assert.Equal("PENDING", prom.GetProperty("status").GetString());
        Assert.Equal(2, prom.GetProperty("plan").GetProperty("changes").GetInt32());
        Assert.DoesNotContain(token, prom.ToString());
        Assert.DoesNotContain(token, await a.Http.GetStringAsync("/api/releases/promotions"));
        Assert.Empty((await Body(await b.Http.GetAsync("/api/channels"))).EnumerateArray());   // nothing changes before approval

        // the requester cannot approve their own promotion
        Assert.Equal(HttpStatusCode.Forbidden, (await a.Http.PostAsync($"/api/releases/promotions/{pid}/approve", null)).StatusCode);
        var ok = await Post(approver, $"/api/releases/promotions/{pid}/approve", new { });
        Assert.Equal("APPLIED", ok.GetProperty("promotion").GetProperty("status").GetString());
        var bChannels = (await Body(await b.Http.GetAsync("/api/channels"))).EnumerateArray().ToList();
        Assert.Single(bChannels);
        Assert.Equal(chName, bChannels[0].GetProperty("name").GetString());
        Assert.Equal("PUBLISHED", (await Body(await b.Http.GetAsync("/api/mappings"))).EnumerateArray().Single().GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await approver.PostAsync($"/api/releases/promotions/{pid}/approve", null)).StatusCode);

        // one action puts the target back
        var rb = await Post(a.Http, $"/api/releases/promotions/{pid}/rollback", new { });
        Assert.Equal("ROLLED_BACK", rb.GetProperty("status").GetString());
        Assert.Empty((await Body(await b.Http.GetAsync("/api/channels"))).EnumerateArray());
        Assert.Empty((await Body(await b.Http.GetAsync("/api/mappings"))).EnumerateArray());

        // the target changes after the diff: approval is refused, nothing is applied
        var again = await Post(a.Http, $"/api/releases/{relId}/promotions", new { targetUrl = url, token }, HttpStatusCode.Created);
        await Post(b.Http, "/api/mappings", new { name = $"ws map {tag}", definition = new { sourceFormat = "json", targetFormat = "json", rules = new object[] { new { target = "z", constant = "1" } } } }, HttpStatusCode.Created);
        Assert.Equal(HttpStatusCode.Conflict, (await approver.PostAsync($"/api/releases/promotions/{again.GetProperty("id").GetGuid()}/approve", null)).StatusCode);
        Assert.Empty((await Body(await b.Http.GetAsync("/api/channels"))).EnumerateArray());
        var rej = await Post(approver, $"/api/releases/promotions/{again.GetProperty("id").GetGuid()}/reject", new { });
        Assert.Equal("REJECTED", rej.GetProperty("status").GetString());

        var audit = await a.Http.GetStringAsync("/api/audit");
        Assert.Contains("release.promoted", audit); Assert.Contains("release.rolled_back", audit);
        Assert.Contains("workspace.applied", await b.Http.GetStringAsync("/api/audit"));
    }
}
