using System.Net;
using System.Net.Http.Json;
using Dapper;
using Engine.Data;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    [Fact]
    public async Task Legal_hold_keeps_messages_through_pruning_removal_and_channel_delete_until_released()
    {
        var t = await NewTenantAsync();
        async Task<(Guid Id, string In)> Channel(string tag)
        {
            var c = await Post(t.Http, "/api/channels", FileToFileChannel(UniqueName(tag), $"{tag}-in", $"{tag}-out"), HttpStatusCode.Created);
            var id = c.GetProperty("id").GetGuid();
            Assert.Equal(HttpStatusCode.OK, (await t.Http.PostAsync($"/api/channels/{id}/deploy", null)).StatusCode);
            return (id, $"{tag}-in");
        }
        var (held, heldIn) = await Channel("lh-a");
        var (free, freeIn) = await Channel("lh-b");
        Directory.CreateDirectory(TenantPath(t.TenantId, heldIn)); Directory.CreateDirectory(TenantPath(t.TenantId, freeIn));
        for (var i = 0; i < 2; i++)
        {
            await File.WriteAllTextAsync(TenantPath(t.TenantId, $"{heldIn}/a{i}.txt"), $"claim A-{i}");
            await File.WriteAllTextAsync(TenantPath(t.TenantId, $"{freeIn}/b{i}.txt"), i == 0 ? "case-4711 evidence" : "ordinary");
        }
        async Task<long> Count(Guid ch) => (await Body(await t.Http.GetAsync($"/api/messages?channelId={ch}"))).GetProperty("total").GetInt64();
        async Task<long> Sent(Guid ch) => (await Body(await t.Http.GetAsync($"/api/messages?channelId={ch}&status=SENT"))).GetProperty("total").GetInt64();
        // finished messages only can be pruned, so wait until every delivery is done
        await Eventually(async () => await Sent(held) == 2 && await Sent(free) == 2 ? "ok" : null);
        await t.Http.PostAsync($"/api/channels/{held}/undeploy", null); await t.Http.PostAsync($"/api/channels/{free}/undeploy", null);
        var db = f.Services.GetRequiredService<Db>();
        // make them older than the retention period
        await using (var c = await db.OpenSystemAsync())
            await c.ExecuteAsync("update messages set received_at = now() - interval '40 days' where channel_id = any(@ids)", new { ids = new[] { held, free } });

        // validation: a reason and a scope are required; editors cannot place holds
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync("/api/legal-holds", new { name = "x", reason = "" , channelId = held })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync("/api/legal-holds", new { name = "everything", reason = "case 1" })).StatusCode);
        var editor = await NewEditorIn(t);
        Assert.Equal(HttpStatusCode.Forbidden, (await editor.PostAsJsonAsync("/api/legal-holds", new { name = "x", reason = "case 1", channelId = held })).StatusCode);

        var byChannel = await Post(t.Http, "/api/legal-holds", new { name = "Matter 2026-17", reason = "Litigation hold, request LH-17", channelId = held, from = DateTime.UtcNow.AddDays(-60), to = DateTime.UtcNow }, HttpStatusCode.Created);
        var bySearch = await Post(t.Http, "/api/legal-holds", new { name = "Case 4711", reason = "Subpoena 4711", channelId = free, search = "case-4711" }, HttpStatusCode.Created);

        // the hold shows on the message
        var heldMsg = (await Body(await t.Http.GetAsync($"/api/messages?channelId={held}"))).GetProperty("items")[0].GetProperty("id").GetGuid();
        Assert.Contains("Matter 2026-17", (await Body(await t.Http.GetAsync($"/api/messages/{heldMsg}"))).GetProperty("holds").ToString());

        // pruning and archive-delete skip held messages
        await f.Services.GetRequiredService<ArchiveRepo>().ArchiveAndPruneAsync(30, (_, _) => Task.CompletedTask, t.TenantId);
        await f.Services.GetRequiredService<MessageRepo>().PruneAsync(30);
        Assert.Equal(2, await Count(held));
        Assert.Equal(1, await Count(free));   // only the message the search found is kept
        // "Remove all messages" keeps held ones; the channel cannot be deleted while it has held messages
        await t.Http.DeleteAsync($"/api/channels/{held}/messages");
        Assert.Equal(2, await Count(held));
        var del = await t.Http.DeleteAsync($"/api/channels/{held}");
        Assert.Equal(HttpStatusCode.Conflict, del.StatusCode);
        Assert.Contains("legal hold", await del.Content.ReadAsStringAsync());
        var list = await Body(await t.Http.GetAsync("/api/legal-holds"));
        Assert.Equal(2, list.EnumerateArray().Single(h => h.GetProperty("name").GetString() == "Matter 2026-17").GetProperty("messages").GetInt64());

        // released: retention applies again
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync($"/api/legal-holds/{byChannel.GetProperty("id").GetGuid()}/release", new { reason = "" })).StatusCode);
        await Post(t.Http, $"/api/legal-holds/{byChannel.GetProperty("id").GetGuid()}/release", new { reason = "Case closed" });
        await Post(t.Http, $"/api/legal-holds/{bySearch.GetProperty("id").GetGuid()}/release", new { reason = "Case closed" });
        await f.Services.GetRequiredService<ArchiveRepo>().ArchiveAndPruneAsync(30, (_, _) => Task.CompletedTask, t.TenantId);
        Assert.Equal(0, await Count(held));
        Assert.Equal(0, await Count(free));
        var audit = await t.Http.GetStringAsync("/api/audit");
        Assert.Contains("legal_hold.placed", audit); Assert.Contains("legal_hold.released", audit);
        Assert.Equal(HttpStatusCode.NoContent, (await t.Http.DeleteAsync($"/api/channels/{held}")).StatusCode);
    }
}
