using Dapper;
namespace Engine.Data;

/// <summary>Per-channel traffic of the last hour, day and week, for the monitor.</summary>
public sealed class ChannelTraffic
{
    public Guid ChannelId { get; set; }
    public long Received1h { get; set; }
    public long Errors1h { get; set; }
    public long Received24h { get; set; }
    public long Errors24h { get; set; }
    /// <summary>Messages in the 7 days before the last 24 hours.</summary>
    public long ReceivedPrior7d { get; set; }
    public DateTime? LastReceivedAt { get; set; }
}
public sealed class ErrorRow
{
    public Guid Id { get; set; }
    public Guid ChannelId { get; set; }
    public string Error { get; set; } = "";
    public DateTime ReceivedAt { get; set; }
}
public sealed class DestinationTrouble
{
    public Guid ChannelId { get; set; }
    public string DestinationName { get; set; } = "";
    public string Status { get; set; } = "";
    public long Count { get; set; }
    public string? LastError { get; set; }
    public DateTime Oldest { get; set; }
}

/// <summary>Read-only queries the monitor and the Copilot use. Row-level security keeps each tenant to its own data.</summary>
public sealed class MonitorRepo(Db db)
{
    public async Task<List<ChannelTraffic>> TrafficAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ChannelTraffic>("""
            select channel_id as ChannelId,
              count(*) filter (where received_at > now() - interval '1 hour') as Received1h,
              count(*) filter (where received_at > now() - interval '1 hour' and status = 'ERROR') as Errors1h,
              count(*) filter (where received_at > now() - interval '24 hours') as Received24h,
              count(*) filter (where received_at > now() - interval '24 hours' and status = 'ERROR') as Errors24h,
              count(*) filter (where received_at <= now() - interval '24 hours') as ReceivedPrior7d,
              max(received_at) as LastReceivedAt
            from messages where received_at > now() - interval '8 days' group by channel_id
            """)).ToList();
    }

    public async Task<List<ErrorRow>> ErrorsAsync(Guid tenantId, Guid? channelId, int hours, int limit = 500, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ErrorRow>("""
            select id as Id, channel_id as ChannelId, coalesce(error, '') as Error, received_at as ReceivedAt from messages
            where status = 'ERROR' and received_at > now() - make_interval(hours => @hours) and (@channelId::uuid is null or channel_id = @channelId)
            order by received_at desc limit @limit
            """, new { channelId, hours = Math.Clamp(hours, 1, 24 * 30), limit = Math.Clamp(limit, 1, 1000) })).ToList();
    }

    /// <summary>Destinations that keep failing or wait longer than 15 minutes.</summary>
    public async Task<List<DestinationTrouble>> DestinationTroubleAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<DestinationTrouble>("""
            select m.channel_id as ChannelId, d.destination_name as DestinationName, d.status as Status, count(*) as Count,
              (array_agg(d.last_error order by d.created_at desc) filter (where d.last_error is not null))[1] as LastError, min(d.created_at) as Oldest
            from message_destinations d join messages m on m.id = d.message_id
            where (d.status in ('RETRY', 'ERROR') and d.created_at > now() - interval '24 hours')
               or (d.status in ('QUEUED', 'WAITING', 'SENDING') and d.created_at < now() - interval '15 minutes' and d.created_at > now() - interval '7 days')
            group by 1, 2, 3 order by 4 desc limit 50
            """)).ToList();
    }
}
