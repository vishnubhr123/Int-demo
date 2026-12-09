using Engine.Data;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    [Fact]
    public async Task Restore_check_passes_on_a_migrated_database_and_fails_when_isolation_is_off()
    {
        var db = f.Services.GetRequiredService<Db>();
        var ok = await RestoreCheck.RunAsync(db, repair: false);
        Assert.True(ok.All(r => r.Ok), string.Join(" | ", ok.Where(r => !r.Ok).Select(r => $"{r.Check}: {r.Detail}")));
        Assert.Contains(ok, r => r.Check == "Tenant isolation" && r.Detail.Contains("all"));
        // one table loses forced row-level security (as after a careless manual restore): the check fails and names it
        await using (var owner = new NpgsqlConnection(db.Options.Owner))
        {
            await owner.OpenAsync();
            await Dapper.SqlMapper.ExecuteAsync(owner, "alter table x12_acks no force row level security");
            try
            {
                var bad = await RestoreCheck.RunAsync(db, repair: false);
                var iso = bad.Single(r => r.Check == "Tenant isolation");
                Assert.False(iso.Ok);
                Assert.Contains("x12_acks (not forced)", iso.Detail);
            }
            finally { await Dapper.SqlMapper.ExecuteAsync(owner, "alter table x12_acks force row level security"); }
        }
        // repair: leases and servers from before the restore are cleared, deliveries being sent are queued again
        var t = await NewTenantAsync();
        var ch = (await Post(t.Http, "/api/channels", new { name = UniqueName("restore"), config = new { source = new { type = "channel", settings = new Dictionary<string, string>() }, destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "restore" } } } } }, System.Net.HttpStatusCode.Created)).GetProperty("id").GetGuid();
        await using (var c = await db.OpenSystemAsync())
            await Dapper.SqlMapper.ExecuteAsync(c, """
                with m as (insert into messages(id, tenant_id, channel_id, status) values (gen_random_uuid(), @tenant, @ch, 'QUEUED') returning id)
                insert into message_destinations(tenant_id, message_id, destination_name, status, locked_until, payload) select @tenant, id, 'o', 'SENDING', now() + interval '5 minutes', 'x' from m
                """, new { tenant = t.TenantId, ch });
        var fixedUp = await RestoreCheck.RunAsync(db, repair: true);
        Assert.Contains(fixedUp, r => r.Check == "Deliveries in progress" && r.Detail.Contains("queued again"));
        await using (var c = await db.OpenSystemAsync())
        {
            Assert.Equal(0L, await Dapper.SqlMapper.ExecuteScalarAsync<long>(c, "select count(*) from message_destinations d join messages m on m.id = d.message_id where m.channel_id = @ch and d.status = 'SENDING'", new { ch }));
            await Dapper.SqlMapper.ExecuteAsync(c, "delete from messages where channel_id = @ch", new { ch });
        }
    }
}
