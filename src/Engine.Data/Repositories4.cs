using Dapper;

namespace Engine.Data;

public sealed class AccessEntry
{
    public Guid UserId { get; set; }
    public string Level { get; set; } = "view";
    public string? Email { get; set; }
}

public sealed record DeniedChannels(Guid[] View, Guid[] Edit)
{
    public static readonly DeniedChannels None = new([], []);
    public bool CanView(Guid channelId) => !View.Contains(channelId);
    public bool CanEdit(Guid channelId) => !Edit.Contains(channelId);
}

/// <summary>
/// Optional per-channel access list. A channel with no entries is open to everyone their role allows.
/// A channel with entries is visible only to the listed people (and to administrators); "edit" is needed to change or run it.
/// </summary>
public sealed class ChannelAccessRepo(Db db)
{
    public async Task<List<AccessEntry>> ListAsync(Guid tenantId, Guid channelId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<AccessEntry>(
            "select a.user_id, a.level, u.email from channel_access a join users u on u.id = a.user_id where a.channel_id=@channelId order by u.email", new { channelId })).ToList();
    }

    public async Task SetAsync(Guid tenantId, Guid channelId, IEnumerable<AccessEntry> entries, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        await c.ExecuteAsync("delete from channel_access where channel_id=@channelId", new { channelId }, tx);
        foreach (var e in entries.GroupBy(x => x.UserId).Select(g => g.OrderByDescending(x => x.Level == "edit").First()))
            await c.ExecuteAsync("insert into channel_access(tenant_id, channel_id, user_id, level) values (@tenantId, @channelId, @UserId, @Level)",
                new { tenantId, channelId, e.UserId, Level = e.Level == "edit" ? "edit" : "view" }, tx);
        await tx.CommitAsync(ct);
    }

    public async Task<DeniedChannels> DeniedAsync(Guid tenantId, Guid userId, bool isAdmin, CancellationToken ct = default)
    {
        if (isAdmin) return DeniedChannels.None;
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var rows = (await c.QueryAsync<(Guid ChannelId, bool Listed, bool CanEdit)>(
            "select channel_id, bool_or(user_id=@userId), bool_or(user_id=@userId and level='edit') from channel_access group by channel_id", new { userId })).ToList();
        return new DeniedChannels(rows.Where(r => !r.Listed).Select(r => r.ChannelId).ToArray(), rows.Where(r => !r.CanEdit).Select(r => r.ChannelId).ToArray());
    }
}