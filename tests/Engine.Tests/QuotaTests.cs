using System.Net;
using System.Net.Http.Json;
using Engine.Data;
using Engine.Runtime.Cluster;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Tests;

public class TokenBucketTests
{
    [Fact]
    public void A_bucket_allows_its_limit_then_refills_evenly()
    {
        var t0 = DateTime.UtcNow;
        var b = new TokenBucket(3);
        Assert.True(b.TryTake(t0)); Assert.True(b.TryTake(t0)); Assert.True(b.TryTake(t0));
        Assert.False(b.TryTake(t0));
        Assert.True(b.Empty(t0.AddSeconds(10)));          // 3 per minute = one every 20 s
        Assert.True(b.TryTake(t0.AddSeconds(21)));
        Assert.False(b.TryTake(t0.AddSeconds(22)));
    }
}

public partial class ApiIntegrationTests
{
    [Fact]
    public async Task An_intake_limit_answers_429_to_HTTP_sources_and_is_recorded()
    {
        var t = await NewTenantAsync();
        var super = await SuperAsync();
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("quota-http"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-quota-1" } },
                destinations = new[] { new { name = "out", type = "file", settings = new Dictionary<string, string> { ["directory"] = "quota-out" } } }
            }
        });
        var put = await super.PutAsJsonAsync($"/api/tenants/{t.TenantId}/quota", new { intakePerMinute = 2 });
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await t.Http.PutAsJsonAsync($"/api/tenants/{t.TenantId}/quota", new { intakePerMinute = 1000 })).StatusCode);   // tenants cannot raise their own limit
        var anon = NewClient();
        async Task<HttpResponseMessage> Send()
        {
            var r = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{id}") { Content = new StringContent("{\"a\":1}") };
            r.Headers.Add("X-Api-Key", "k-quota-1");
            return await anon.SendAsync(r);
        }
        try
        {
            Assert.Equal(HttpStatusCode.Accepted, (await Send()).StatusCode);
            Assert.Equal(HttpStatusCode.Accepted, (await Send()).StatusCode);
            var third = await Send();
            Assert.Equal((HttpStatusCode)429, third.StatusCode);
            Assert.True(third.Headers.RetryAfter?.Delta?.TotalSeconds > 0);
            Assert.Contains("limit is 2 per minute", await third.Content.ReadAsStringAsync());
            // the event is in the tenant's audit log
            await Eventually(async () => (await t.Http.GetStringAsync("/api/audit")).Contains("quota.exceeded") ? "ok" : null);
        }
        finally { await super.PutAsJsonAsync($"/api/tenants/{t.TenantId}/quota", new { }); }
    }

    [Fact]
    public async Task A_large_backlog_of_one_tenant_does_not_keep_another_tenant_out_of_the_batch()
    {
        var a = await NewTenantAsync();
        var b = await NewTenantAsync();
        var db = f.Services.GetRequiredService<Db>();
        var repo = f.Services.GetRequiredService<MessageRepo>();
        // channels that are not deployed, so the running dispatcher does not take these rows
        async Task<Guid> Channel(TestUser u) => (await Post(u.Http, "/api/channels", new { name = UniqueName("fair"), config = new { source = new { type = "channel", settings = new Dictionary<string, string>() }, destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "fair" } } } } }, HttpStatusCode.Created)).GetProperty("id").GetGuid();
        var chA = await Channel(a); var chB = await Channel(b);
        async Task Seed(Guid tenant, Guid ch, int n, int ageSeconds)
        {
            await using var c = await db.OpenSystemAsync();
            await Dapper.SqlMapper.ExecuteAsync(c, """
                with m as (
                    insert into messages(id, tenant_id, channel_id, status, received_at) select gen_random_uuid(), @tenant, @ch, 'QUEUED', now() from generate_series(1, @n) returning id
                )
                insert into message_destinations(tenant_id, message_id, destination_name, status, next_attempt_at, payload)
                select @tenant, m.id, 'o', 'QUEUED', now() - make_interval(secs => @age), 'x' from m
                """, new { tenant, ch, n, age = ageSeconds });
        }
        await Seed(a.TenantId, chA, 5000, 600);   // tenant A: a big, older backlog
        await Seed(b.TenantId, chB, 20, 10);      // tenant B: 20 newer deliveries
        try
        {
            var batch = await repo.ClaimDueFairAsync([chA, chB], [a.TenantId, b.TenantId], [], 100);
            Assert.Equal(100, batch.Count);
            Assert.Equal(20, batch.Count(d => d.TenantId == b.TenantId));   // all of B in the first batch
            // a tenant alone still fills the batch
            Assert.Equal(100, (await repo.ClaimDueFairAsync([chA], [a.TenantId], [], 100)).Count);
            // a tenant over its delivery limit is left out
            Assert.Empty(await repo.ClaimDueFairAsync([chA, chB], [a.TenantId, b.TenantId], [a.TenantId, b.TenantId], 100));
            // what was claimed and given back is due again
            var claimed = batch.Select(d => d.Id).ToList();
            await repo.ReleaseClaimedAsync(claimed, TimeSpan.Zero);
            await using var c = await db.OpenSystemAsync();
            Assert.Equal(0L, await Dapper.SqlMapper.ExecuteScalarAsync<long>(c, "select count(*) from message_destinations where id = any(@claimed) and status <> 'QUEUED'", new { claimed = claimed.ToArray() }));
        }
        finally
        {
            await using var c = await db.OpenSystemAsync();
            await Dapper.SqlMapper.ExecuteAsync(c, "delete from messages where channel_id = any(@ids)", new { ids = new[] { chA, chB } });
        }
    }
}
