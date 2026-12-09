using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    /// <summary>A small configuration: a published mapping, a code template, a channel (mapping, password, {{cfg.HOST}}) and an alert on it.</summary>
    private async Task<string> SeedWorkspaceAsync(TestUser t, string tag)
    {
        await t.Http.PutAsJsonAsync("/api/config", new { key = "WS_HOST", value = "sftp.test.local", secret = false, description = "partner host" });
        var mapName = $"ws map {tag}";
        var m = await Post(t.Http, "/api/mappings", new { name = mapName, definition = new { sourceFormat = "json", targetFormat = "json", rules = new object[] { new { target = "a", sources = new[] { "x" } } }, sourceSample = "{\"x\":\"patient data\"}" } }, HttpStatusCode.Created);
        Assert.Equal(HttpStatusCode.OK, (await t.Http.PostAsync($"/api/mappings/{m.GetProperty("id").GetGuid()}/publish", null)).StatusCode);
        await Post(t.Http, "/api/code-library", new { name = $"ws lib {tag}", description = "helpers", code = "function hello() { return 'v1'; }", enabled = true }, HttpStatusCode.OK);
        var chName = $"ws channel {tag}";
        var ch = await Post(t.Http, "/api/channels", new
        {
            name = chName, description = "round trip",
            config = new
            {
                source = new { type = "file", settings = new Dictionary<string, string> { ["directory"] = "ws-in", ["pattern"] = "*.json", ["pollSeconds"] = "5" } },
                mapping = new { mappingId = m.GetProperty("id").GetGuid(), enabled = true },
                destinations = new[] { new { name = "partner", type = "sftp", settings = new Dictionary<string, string> { ["host"] = "{{cfg.WS_HOST}}", ["username"] = "u", ["password"] = "Sup3rSecret!pw", ["directory"] = "/in" } } }
            }
        }, HttpStatusCode.Created);
        await Post(t.Http, "/api/alerts", new { name = $"ws alert {tag}", kind = "errors", channelId = ch.GetProperty("id").GetGuid(), threshold = 1, windowMinutes = 5, cooldownMinutes = 30, emails = "ops@x.test", enabled = false, webhookUrl = "https://hooks.example.test/T000/secret-key" }, HttpStatusCode.Created);
        return chName;
    }

    private static Dictionary<string, string> Files(JsonElement export) =>
        export.GetProperty("files").EnumerateObject().ToDictionary(p => p.Name, p => p.Value.GetString()!);

    [Fact]
    public async Task Workspace_export_is_stable_without_secrets_and_imports_into_another_tenant_with_a_dry_run()
    {
        var a = await NewTenantAsync();
        var tag = UniqueName("w");
        var chName = await SeedWorkspaceAsync(a, tag);

        var e1 = Files(await Body(await a.Http.GetAsync("/api/workspace/export")));
        var e2 = Files(await Body(await a.Http.GetAsync("/api/workspace/export")));
        Assert.Equal(e1, e2);   // same configuration, same files
        Assert.Contains(e1.Keys, k => k.StartsWith("channels/")); Assert.Contains(e1.Keys, k => k.StartsWith("mappings/"));
        Assert.Contains(e1.Keys, k => k.StartsWith("code-library/")); Assert.Contains(e1.Keys, k => k.StartsWith("alerts/"));
        Assert.Contains("config-keys.json", e1.Keys);
        var all = string.Join("\n", e1.Values);
        Assert.DoesNotContain("Sup3rSecret!pw", all);
        Assert.DoesNotContain("secret-key", all);
        Assert.DoesNotContain("sftp.test.local", all);   // configuration values stay behind, only key names go
        Assert.DoesNotContain("patient data", all);       // mapping samples stay behind
        Assert.DoesNotContain("\r", all);
        Assert.DoesNotContain("mappingId", all);
        Assert.Contains($"\"mapping\": \"ws map {tag}\"", all);

        // the same tenant: nothing to change
        var same = await Post(a.Http, "/api/workspace/plan", new { files = e1 });
        Assert.Equal(0, same.GetProperty("changes").GetInt32());
        Assert.True(same.GetProperty("canApply").GetBoolean());

        // another tenant: the missing configuration key blocks until it exists
        var b = await NewTenantAsync();
        var p1 = await Post(b.Http, "/api/workspace/plan", new { files = e1 });
        Assert.False(p1.GetProperty("canApply").GetBoolean());
        Assert.Contains("WS_HOST", p1.GetProperty("missingConfigKeys").ToString());
        Assert.Equal(422, (int)(await b.Http.PostAsJsonAsync("/api/workspace/apply", new { files = e1 })).StatusCode);
        Assert.Empty((await Body(await b.Http.GetAsync("/api/channels"))).EnumerateArray());   // dry run and refusal change nothing
        await b.Http.PutAsJsonAsync("/api/config", new { key = "WS_HOST", value = "sftp.prod.local", secret = false });
        var p2 = await Post(b.Http, "/api/workspace/plan", new { files = e1 });
        Assert.True(p2.GetProperty("canApply").GetBoolean(), p2.ToString());
        Assert.Equal(4, p2.GetProperty("items").EnumerateArray().Count(i => i.GetProperty("action").GetString() == "add"));
        Assert.Contains("partner.password", p2.GetProperty("warnings").ToString());   // the secret must be typed in there

        // editors may preview but not apply
        var editor = await NewEditorIn(b);
        Assert.Equal(HttpStatusCode.OK, (await editor.PostAsJsonAsync("/api/workspace/plan", new { files = e1 })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editor.PostAsJsonAsync("/api/workspace/apply", new { files = e1 })).StatusCode);

        var applied = await Post(b.Http, "/api/workspace/apply", new { files = e1, planHash = p2.GetProperty("planHash").GetString() });
        var firstApply = applied.GetProperty("applyId").GetGuid();
        Assert.Equal(4, applied.GetProperty("applied").GetInt32());
        // round trip: the other tenant now exports the same files
        var eb = Files(await Body(await b.Http.GetAsync("/api/workspace/export")));
        foreach (var k in e1.Keys.Where(k => k.Contains('/') && !k.StartsWith("alerts/"))) Assert.Equal(e1[k], eb[k]);
        // the webhook address is a secret: it is not copied, so the alert there has none until someone types it in
        var alertKey = e1.Keys.Single(k => k.StartsWith("alerts/"));
        Assert.Equal(e1[alertKey].Replace("\"webhookUrl\": \"********\"", "\"webhookUrl\": null"), eb[alertKey]);
        var bMap = (await Body(await b.Http.GetAsync("/api/mappings"))).EnumerateArray().Single();
        Assert.Equal("PUBLISHED", bMap.GetProperty("status").GetString());
        var bCh = (await Body(await b.Http.GetAsync("/api/channels"))).EnumerateArray().Single();
        Assert.Equal(bMap.GetProperty("id").GetGuid(), (await Body(await b.Http.GetAsync($"/api/channels/{bCh.GetProperty("id").GetGuid()}"))).GetProperty("config").GetProperty("mapping").GetProperty("mappingId").GetGuid());

        // a change in A shows as one changed file with its lines
        var lib = (await Body(await a.Http.GetAsync("/api/code-library"))).EnumerateArray().Single();
        Assert.Equal(HttpStatusCode.OK, (await a.Http.PutAsJsonAsync($"/api/code-library/{lib.GetProperty("id").GetGuid()}", new { name = $"ws lib {tag}", description = "helpers", code = "function hello() { return 'v2'; }", enabled = true })).StatusCode);
        var e3 = Files(await Body(await a.Http.GetAsync("/api/workspace/export")));
        var p3 = await Post(b.Http, "/api/workspace/plan", new { files = e3 });
        Assert.Equal(1, p3.GetProperty("changes").GetInt32());
        var changed = p3.GetProperty("items").EnumerateArray().Single(i => i.GetProperty("action").GetString() == "change");
        Assert.Contains(changed.GetProperty("lines").EnumerateArray(), l => l.GetProperty("kind").GetString() == "+" && l.GetProperty("text").GetString()!.Contains("v2"));
        // a preview made before a change here is refused
        Assert.Equal(HttpStatusCode.Conflict, (await b.Http.PostAsJsonAsync("/api/workspace/apply", new { files = e3, planHash = p2.GetProperty("planHash").GetString() })).StatusCode);
        var second = await Post(b.Http, "/api/workspace/apply", new { files = e3, planHash = p3.GetProperty("planHash").GetString() });
        Assert.Contains("v2", (await b.Http.GetStringAsync("/api/code-library")));

        // roll back: the second apply puts v1 back, the first removes what it created
        await Post(b.Http, $"/api/workspace/applies/{second.GetProperty("applyId").GetGuid()}/rollback", new { });
        Assert.Contains("v1", await b.Http.GetStringAsync("/api/code-library"));
        Assert.Equal(HttpStatusCode.NotFound, (await b.Http.PostAsJsonAsync($"/api/workspace/applies/{second.GetProperty("applyId").GetGuid()}/rollback", new { })).StatusCode);
        await Post(b.Http, $"/api/workspace/applies/{firstApply}/rollback", new { });
        Assert.Empty((await Body(await b.Http.GetAsync("/api/channels"))).EnumerateArray());
        Assert.Empty((await Body(await b.Http.GetAsync("/api/mappings"))).EnumerateArray());
        Assert.Empty((await Body(await b.Http.GetAsync("/api/code-library"))).EnumerateArray());
        Assert.Empty((await Body(await b.Http.GetAsync("/api/alerts"))).EnumerateArray());
        Assert.Contains("workspace.rolled_back", await b.Http.GetStringAsync("/api/audit"));
    }

    [Fact]
    public async Task Workspace_apply_is_all_or_nothing()
    {
        var t = await NewTenantAsync();
        var files = new Dictionary<string, string>
        {
            ["code-library/good.json"] = "{\"kind\":\"code\",\"name\":\"good\",\"code\":\"var x = 1;\",\"enabled\":true}",
            ["channels/bad.json"] = "{\"kind\":\"channel\",\"name\":\"bad\",\"config\":{\"source\":{\"type\":\"file\"},\"destinations\":[]}}",
            ["alerts/x.json"] = "{\"kind\":\"alert\",\"name\":\"x\",\"alertKind\":\"errors\",\"groups\":[\"nobody\"]}",
            ["channels/nojson.json"] = "{ not json",
            ["mappings/wrong-folder.json"] = "{\"kind\":\"code\",\"name\":\"misplaced\",\"code\":\"\"}"
        };
        var plan = await Post(t.Http, "/api/workspace/plan", new { files });
        var blocking = plan.GetProperty("blocking").ToString();
        Assert.Contains("At least one destination", blocking);
        Assert.Contains("nobody", blocking);
        Assert.Contains("not valid JSON", blocking);
        Assert.Contains("code-library/ folder", blocking);
        var r = await t.Http.PostAsJsonAsync("/api/workspace/apply", new { files });
        Assert.Equal(422, (int)r.StatusCode);
        Assert.Empty((await Body(await t.Http.GetAsync("/api/code-library"))).EnumerateArray());   // the good item was not applied either
    }
}
