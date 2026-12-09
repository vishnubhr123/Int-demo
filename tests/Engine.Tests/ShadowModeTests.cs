using System.Net;
using Engine.Core;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    [Fact]
    public async Task Shadow_mode_captures_what_destinations_would_send_and_sends_nothing()
    {
        var opts = f.Services.GetRequiredService<EngineOptions>();
        var t = await NewTenantAsync();
        opts.ShadowMode = true;
        try
        {
            var ch = await Post(t.Http, "/api/channels", new
            {
                name = UniqueName("shadow"), description = "",
                config = new
                {
                    source = new { type = "file", settings = new Dictionary<string, string> { ["directory"] = "shadow-in", ["pattern"] = "*.txt", ["pollSeconds"] = "1" } },
                    transformer = new { language = "javascript", code = "return msg.toUpperCase();" },
                    // would go to a partner: in shadow mode it must not
                    destinations = new[] { new { name = "partner", type = "http", settings = new Dictionary<string, string> { ["url"] = "http://127.0.0.1:9/never", ["method"] = "POST" } } },
                    maxRetries = 0, retryBackoffSeconds = 1
                }
            }, HttpStatusCode.Created);
            var id = ch.GetProperty("id").GetGuid();
            Assert.Equal(HttpStatusCode.OK, (await t.Http.PostAsync($"/api/channels/{id}/deploy", null)).StatusCode);
            Directory.CreateDirectory(TenantPath(t.TenantId, "shadow-in"));
            await File.WriteAllTextAsync(TenantPath(t.TenantId, "shadow-in/order-1.txt"), "po 4711");
            var captured = await Eventually(async () =>
            {
                await Task.Yield();
                var dir = TenantPath(t.TenantId, Path.Combine("_shadow", ch.GetProperty("name").GetString()!.Replace(' ', '_'), "partner"));
                return Directory.Exists(dir) ? Directory.GetFiles(dir).FirstOrDefault() : null;
            });
            Assert.Equal("order-1.txt", Path.GetFileName(captured));
            Assert.Equal("PO 4711", await File.ReadAllTextAsync(captured));
            var sent = await Eventually(async () => (await Body(await t.Http.GetAsync($"/api/messages?channelId={id}&status=SENT"))).GetProperty("total").GetInt64() == 1 ? "ok" : null);
            await t.Http.PostAsync($"/api/channels/{id}/undeploy", null);
        }
        finally { opts.ShadowMode = false; }
    }
}
