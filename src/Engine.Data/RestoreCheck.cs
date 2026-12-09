using Dapper;
namespace Engine.Data;
/// <summary>
/// After a database restore (for example an Aurora point-in-time restore): checks the schema level and tenant isolation,
/// clears what belonged to the servers that ran before (source leases, node list), puts deliveries that were being sent
/// back in the queue, and lists the channels that will start. Run it before starting servers on the restored database.
/// </summary>
public static class RestoreCheck
{
    public sealed record Result(string Check, bool Ok, string Detail);
    /// <summary>Tables with a tenant_id column that are platform-level on purpose (no row-level security).</summary>
    private static readonly HashSet<string> PlatformTables = ["tenant_quotas"];

    public static async Task<List<Result>> RunAsync(Db db, bool repair, CancellationToken ct = default)
    {
        var res = new List<Result>();
        await using var c = await db.OpenSystemAsync(ct);
        var level = await c.ExecuteScalarAsync<int?>("select level from schema_info where id = 1");
        res.Add(level is { } l && l >= Migrator.Level
            ? new("Schema level", true, $"{l} (this version needs {Migrator.Level})")
            : new("Schema level", false, $"{level?.ToString() ?? "none"}, this version needs {Migrator.Level}: start one server with Db__AutoMigrate=true (the default) to migrate, then run this check again."));
        // every table with tenant data: row-level security on and forced, with at least one policy
        var tables = (await c.QueryAsync<(string Table, bool Enabled, bool Forced, long Policies)>("""
            select t.relname, t.relrowsecurity, t.relforcerowsecurity, (select count(*) from pg_policy p where p.polrelid = t.oid)
            from pg_class t join pg_namespace n on n.oid = t.relnamespace
            where n.nspname = 'public' and t.relkind = 'r'
              and exists (select 1 from information_schema.columns col where col.table_schema = 'public' and col.table_name = t.relname and col.column_name = 'tenant_id')
            order by t.relname
            """)).Where(x => !PlatformTables.Contains(x.Table)).ToList();
        var bad = tables.Where(x => !x.Enabled || !x.Forced || x.Policies == 0).Select(x => $"{x.Table} ({(!x.Enabled ? "row-level security off" : !x.Forced ? "not forced" : "no policy")})").ToList();
        res.Add(bad.Count == 0
            ? new("Tenant isolation", true, $"row-level security on, forced and with a policy on all {tables.Count} tenant tables")
            : new("Tenant isolation", false, "Fix before starting: " + string.Join(", ", bad) + ". Starting a server with Db__AutoMigrate=true puts the policies back."));
        var leases = await c.ExecuteScalarAsync<long>("select count(*) from source_leases");
        var nodes = await c.ExecuteScalarAsync<long>("select count(*) from nodes");
        var sending = await c.ExecuteScalarAsync<long>("select count(*) from message_destinations where status = 'SENDING'");
        if (repair)
        {
            await c.ExecuteAsync("delete from source_leases; delete from nodes;");
            // deliveries that were in the middle of being sent at the restore point are sent again (the partner may see them twice)
            await c.ExecuteAsync("update message_destinations set status = 'RETRY', locked_until = null, next_attempt_at = now() where status = 'SENDING'");
        }
        res.Add(new("Source leases and servers", true, repair ? $"cleared {leases} lease(s) and {nodes} server(s) from before the restore" : $"{leases} lease(s) and {nodes} server(s) from before the restore (run with --repair to clear them)"));
        res.Add(new("Deliveries in progress", true, repair ? $"{sending} delivery(ies) that were being sent are queued again" : $"{sending} delivery(ies) were being sent at the restore point (run with --repair to queue them again)"));
        var channels = (await c.QueryAsync<(string Tenant, long Enabled, long Total)>("""
            select t.name, count(*) filter (where ch.enabled), count(*) from channels ch join tenants t on t.id = ch.tenant_id group by t.name order by t.name
            """)).ToList();
        res.Add(new("Channels", true, channels.Count == 0 ? "no channels" : string.Join("; ", channels.Select(x => $"{x.Tenant}: {x.Enabled} of {x.Total} switched on (they start with the first server)"))));
        var queued = await c.ExecuteScalarAsync<long>("select count(*) from message_destinations where status in ('QUEUED','RETRY','WAITING')");
        res.Add(new("Waiting deliveries", true, $"{queued} delivery(ies) will be sent when the servers start"));
        return res;
    }
}
