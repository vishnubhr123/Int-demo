using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Engine.Tests;

/// <summary>Channel debugger: every step is recorded, nothing is stored or delivered, and other tenants cannot use it.</summary>
public partial class ApiIntegrationTests
{
    private static object DebugChannel(string name, string dir) => new
    {
        name,
        config = new
        {
            source = new { type = "http", settings = S(("apiKey", "k-dbg")) },
            preprocessor = new { language = "javascript", code = "logger.info('pre'); return msg.trim();" },
            filter = new { language = "javascript", code = "return msg.indexOf('BLOCK') < 0;" },
            transformer = new { language = "javascript", code = "channelMap.put('po', 'PO-9'); logger.info('tr'); if (msg.indexOf('BOOM') >= 0) throw new Error('boom'); return msg.toUpperCase();" },
            destinations = new object[]
            {
                new
                {
                    name = "out", type = "file", settings = S(("directory", dir), ("fileName", "{{messageId}}.txt")),
                    transformer = new { language = "javascript", code = "return msg + '|' + channelMap.get('po');" }
                },
                new
                {
                    name = "never", type = "file", settings = S(("directory", dir), ("fileName", "n.txt")),
                    filter = new { language = "javascript", code = "return false;" }
                }
            }
        }
    };

    [Fact]
    public async Task Debugger_records_every_step_and_never_delivers_or_stores_anything()
    {
        var t = await NewTenantAsync();
        var id = await CreateAndDeploy(t, DebugChannel(UniqueName("dbg"), "dbg-out"));

        var res = await Post(t.Http, $"/api/channels/{id}/debug", new { message = "  <a>hello</a>  ", sourceMap = new { who = "me" } });
        Assert.Equal("QUEUED", res.GetProperty("status").GetString());
        var steps = res.GetProperty("steps").EnumerateArray().ToList();
        Assert.Equal(new[] { "input", "preprocessor", "filter", "transformer", "destination-transformer", "destination-filter" },
            steps.Select(s => s.GetProperty("kind").GetString()).ToArray());
        Assert.All(steps.Where(s => s.GetProperty("kind").GetString() != "destination-filter"), s => Assert.Equal("ok", s.GetProperty("status").GetString()));
        Assert.Equal("<a>hello</a>", steps[1].GetProperty("message").GetString());
        Assert.Equal("pre", steps[1].GetProperty("logs")[0].GetString()!.Replace("INFO ", ""));
        Assert.Equal("me", steps[3].GetProperty("sourceMap").GetProperty("who").GetString());
        Assert.Equal("PO-9", steps[3].GetProperty("channelMap").GetProperty("po").GetString());
        Assert.Equal("<A>HELLO</A>", steps[3].GetProperty("message").GetString());
        Assert.Equal("filtered", steps[5].GetProperty("status").GetString());
        Assert.Equal("<A>HELLO</A>|PO-9", steps[4].GetProperty("message").GetString());

        var del = res.GetProperty("deliveries").EnumerateArray().ToDictionary(d => d.GetProperty("destination").GetString()!);
        Assert.Equal("<A>HELLO</A>|PO-9", del["out"].GetProperty("payload").GetString());
        Assert.Equal("QUEUED", del["out"].GetProperty("status").GetString());
        Assert.Equal("FILTERED", del["never"].GetProperty("status").GetString());

        // nothing was delivered or stored
        await Task.Delay(500);
        Assert.False(Directory.Exists(TenantPath(t.TenantId, "dbg-out")));
        var list = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}"));
        Assert.Equal(0, list.GetProperty("items").GetArrayLength());

        // a filtered message stops at the filter; a failing script is reported on its step
        var blocked = await Post(t.Http, $"/api/channels/{id}/debug", new { message = "BLOCK" });
        Assert.Equal("FILTERED", blocked.GetProperty("status").GetString());
        Assert.Equal("filtered", blocked.GetProperty("steps").EnumerateArray().Last().GetProperty("status").GetString());
        Assert.Equal(0, blocked.GetProperty("deliveries").GetArrayLength());
        var boom = await Post(t.Http, $"/api/channels/{id}/debug", new { message = "BOOM" });
        Assert.Equal("ERROR", boom.GetProperty("status").GetString());
        var last = boom.GetProperty("steps").EnumerateArray().Last();
        Assert.Equal("transformer", last.GetProperty("kind").GetString());
        Assert.Contains("boom", last.GetProperty("error").GetString());
        Assert.Equal("INFO tr", last.GetProperty("logs")[0].GetString());

        // a stored message can be debugged, and the debugger refuses empty input
        var sent = await Send(id, "k-dbg", "<s/>");
        var stored = await Post(t.Http, $"/api/channels/{id}/debug", new { messageId = sent });
        Assert.Equal("<S/>", stored.GetProperty("steps").EnumerateArray().First(s => s.GetProperty("kind").GetString() == "transformer").GetProperty("message").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync($"/api/channels/{id}/debug", new { message = " " })).StatusCode);
    }

    [Fact]
    public async Task Debugger_does_not_work_across_tenants()
    {
        var a = await NewTenantAsync();
        var b = await NewTenantAsync();
        var id = await CreateAndDeploy(a, DebugChannel(UniqueName("dbg-iso"), "dbg-iso"));
        Assert.Equal(HttpStatusCode.NotFound, (await b.Http.PostAsJsonAsync($"/api/channels/{id}/debug", new { message = "x" })).StatusCode);
        var viewer = await NewTenantAsync("Viewer");
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.Http.PostAsJsonAsync($"/api/channels/{id}/debug", new { message = "x" })).StatusCode);
    }
}
