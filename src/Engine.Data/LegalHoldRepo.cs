using Dapper;

namespace Engine.Data;

public sealed class LegalHoldRow
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    public string Reason { get; set; } = "";
    public Guid? ChannelId { get; set; }
    public Guid? PartnerId { get; set; }
    public DateTime? FromAt { get; set; }
    public DateTime? ToAt { get; set; }
    /// <summary>A message search; the messages it found when the hold was placed are held (listed in legal_hold_messages).</summary>
    public string? Query { get; set; }
    public string CreatedBy { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public string? ReleasedBy { get; set; }
    public DateTime? ReleasedAt { get; set; }
    public string? ReleaseReason { get; set; }
    /// <summary>Filled by ListAsync.</summary>
    public long Messages { get; set; }
}

/// <summary>
/// Legal holds: messages matching an active hold are never pruned, archive-deleted or removed. A hold matches by channel, partner and
/// received time, or by the messages a search found when it was placed.
/// </summary>
public sealed class LegalHoldRepo(Db db)
{
    /// <summary>SQL condition: message alias <paramref name="m"/> is under an active hold.</summary>
    public static string HeldSql(string m) =>
        $"""
        exists (select 1 from legal_holds h where h.tenant_id = {m}.tenant_id and h.released_at is null
          and (h.channel_id is null or h.channel_id = {m}.channel_id)
          and (h.partner_id is null or h.partner_id = {m}.partner_id)
          and (h.from_at is null or {m}.received_at >= h.from_at)
          and (h.to_at is null or {m}.received_at < h.to_at)
          and (h.query is null or exists (select 1 from legal_hold_messages hm where hm.hold_id = h.id and hm.message_id = {m}.id)))
        """;

    private const string Cols = "id, name, reason, channel_id, partner_id, from_at, to_at, query, created_by, created_at, released_by, released_at, release_reason";

    public async Task<List<LegalHoldRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var rows = (await c.QueryAsync<LegalHoldRow>($"select {Cols} from legal_holds order by created_at desc")).ToList();
        foreach (var h in rows.Where(h => h.ReleasedAt is null))
            h.Messages = await c.ExecuteScalarAsync<long>($"select count(*) from messages m where {HeldSql("m").Replace("h.released_at is null", "h.released_at is null and h.id = @id")}", new { id = h.Id }, commandTimeout: 120);
        return rows;
    }

    public async Task<LegalHoldRow> CreateAsync(Guid tenantId, LegalHoldRow h, IReadOnlyCollection<Guid>? messageIds, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var row = await c.QuerySingleAsync<LegalHoldRow>(
            $"insert into legal_holds(tenant_id, name, reason, channel_id, partner_id, from_at, to_at, query, created_by) values (@tenantId, @Name, @Reason, @ChannelId, @PartnerId, @FromAt, @ToAt, @Query, @by) returning {Cols}",
            new { tenantId, h.Name, h.Reason, h.ChannelId, h.PartnerId, h.FromAt, h.ToAt, h.Query, by }, tx);
        if (messageIds is { Count: > 0 })
            await c.ExecuteAsync("insert into legal_hold_messages(hold_id, message_id, tenant_id) select @hid, unnest(@ids), @tenantId on conflict do nothing",
                new { hid = row.Id, ids = messageIds.ToArray(), tenantId }, tx);
        await tx.CommitAsync(ct);
        return row;
    }

    public async Task<bool> ReleaseAsync(Guid tenantId, Guid id, string by, string reason, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("update legal_holds set released_by=@by, released_at=now(), release_reason=@reason where id=@id and released_at is null", new { id, by, reason }) > 0;
    }

    /// <summary>The active holds on one message.</summary>
    public async Task<List<LegalHoldRow>> HoldsOnAsync(Guid tenantId, Guid messageId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<LegalHoldRow>(
            $"""
            select {string.Join(", ", Cols.Split(", ").Select(x => "h." + x))} from legal_holds h join messages m on m.id = @messageId
            where h.released_at is null and (h.channel_id is null or h.channel_id = m.channel_id) and (h.partner_id is null or h.partner_id = m.partner_id)
              and (h.from_at is null or m.received_at >= h.from_at) and (h.to_at is null or m.received_at < h.to_at)
              and (h.query is null or exists (select 1 from legal_hold_messages hm where hm.hold_id = h.id and hm.message_id = m.id))
            """, new { messageId })).ToList();
    }

    public async Task<long> HeldInChannelAsync(Guid tenantId, Guid channelId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteScalarAsync<long>($"select count(*) from messages m where m.channel_id = @channelId and {HeldSql("m")}", new { channelId }, commandTimeout: 120);
    }
}
