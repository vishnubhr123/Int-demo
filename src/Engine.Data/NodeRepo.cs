using Dapper;
namespace Engine.Data;
public sealed class NodeRow
{
    public string Name { get; set; } = "";
    public string InternalUrl { get; set; } = "";
    public DateTime StartedAt { get; set; }
    public DateTime HeartbeatAt { get; set; }
    public bool Draining { get; set; }
}
/// <summary>The servers of a cluster: each writes a heartbeat; other servers find a lease holder's internal address here. Not tenant data.</summary>
public sealed class NodeRepo(Db db)
{
    public async Task HeartbeatAsync(string name, string internalUrl, bool draining, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync("""
            insert into nodes(name, internal_url, started_at, heartbeat_at, draining) values (@name, @internalUrl, now(), now(), @draining)
            on conflict (name) do update set internal_url = excluded.internal_url, heartbeat_at = now(), draining = excluded.draining
            """, new { name, internalUrl, draining });
    }
    public async Task<List<NodeRow>> ListAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<NodeRow>("select name, internal_url, started_at, heartbeat_at, draining from nodes order by name")).ToList();
    }
    /// <summary>Removes servers that have not written a heartbeat for this long (they stopped without saying so).</summary>
    public async Task<int> RemoveStaleAsync(TimeSpan silent, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return await c.ExecuteAsync("delete from nodes where heartbeat_at < now() - make_interval(secs => @s)", new { s = silent.TotalSeconds });
    }
    public async Task RemoveAsync(string name, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync("delete from nodes where name = @name", new { name });
    }
    /// <summary>The server that reads this channel's source now, with its internal address (null when nobody holds the lease).</summary>
    public async Task<(string Node, string InternalUrl)?> LeaseHolderAsync(Guid channelId, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        var r = await c.QuerySingleOrDefaultAsync<(string Node, string? Url)>("""
            select l.node, n.internal_url from source_leases l left join nodes n on n.name = l.node where l.channel_id = @channelId and l.expires_at > now()
            """, new { channelId });
        return r.Node is null ? null : (r.Node, r.Url ?? "");
    }
}
