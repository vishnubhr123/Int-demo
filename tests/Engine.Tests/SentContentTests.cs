using System.Net;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    [Fact]
    public async Task A_destination_template_is_what_the_message_view_shows_as_sent()
    {
        var t = await NewTenantAsync();
        var ch = await Post(t.Http, "/api/channels", new
        {
            name = UniqueName("tpl-sent"), description = "",
            config = new
            {
                source = new { type = "file", settings = new Dictionary<string, string> { ["directory"] = "tpl-in", ["pattern"] = "*.txt", ["pollSeconds"] = "1" } },
                // like the Mirth writers: the script builds the file in the channel map, the destination's File content uses it
                transformer = new { language = "javascript", code = "channelMap.put('outInvoice', 'FIXED:' + msg); return msg;" },
                destinations = new[]
                {
                    new { name = "templated", type = "file", settings = new Dictionary<string, string> { ["directory"] = "tpl-out", ["fileName"] = "{{source.filename}}", ["template"] = "{{map.outInvoice}}" } },
                    new { name = "plain", type = "file", settings = new Dictionary<string, string> { ["directory"] = "tpl-plain", ["fileName"] = "{{source.filename}}" } }
                }
            }
        }, HttpStatusCode.Created);
        var id = ch.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await t.Http.PostAsync($"/api/channels/{id}/deploy", null)).StatusCode);
        Directory.CreateDirectory(TenantPath(t.TenantId, "tpl-in"));
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "tpl-in/inv.txt"), "ISA-raw");
        var mid = await Eventually(async () =>
        {
            var l = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}&status=SENT"));
            return l.GetProperty("total").GetInt64() == 1 ? l.GetProperty("items")[0].GetProperty("id").GetString() : null;
        });
        await t.Http.PostAsync($"/api/channels/{id}/undeploy", null);
        Assert.Equal("FIXED:ISA-raw", await File.ReadAllTextAsync(TenantPath(t.TenantId, "tpl-out/inv.txt")));
        var dests = (await Body(await t.Http.GetAsync($"/api/messages/{mid}"))).GetProperty("destinations").EnumerateArray().ToDictionary(d => d.GetProperty("destinationName").GetString()!);
        Assert.Equal("FIXED:ISA-raw", dests["templated"].GetProperty("sentContent").GetString());   // what the file really holds
        Assert.Equal("ISA-raw", dests["templated"].GetProperty("payload").GetString());              // kept for resend
        Assert.Equal("inv.txt", dests["templated"].GetProperty("sentName").GetString());             // the file name it wrote
        Assert.Equal("inv.txt", dests["plain"].GetProperty("sentName").GetString());
        Assert.Equal(System.Text.Json.JsonValueKind.Null, dests["plain"].GetProperty("sentContent").ValueKind);
        Assert.Contains("FIXED:ISA-raw", await t.Http.GetStringAsync($"/api/messages/export?channelId={id}"));
    }
}
