using Dapper;
namespace Engine.Data;
public sealed class X12AckRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public Guid ChannelId { get; set; }
    public Guid MessageId { get; set; }
    public string Destination { get; set; } = "";
    public string FunctionalId { get; set; } = "";
    public string Sender { get; set; } = "";
    public string Receiver { get; set; } = "";
    public string Control { get; set; } = "";
    public int TransactionCount { get; set; }
    public DateTime SentAt { get; set; }
    /// <summary>Null while waiting; A, E, P or R from the partner's AK9.</summary>
    public string? AckStatus { get; set; }
    public string? AckKind { get; set; }
    public DateTime? AckAt { get; set; }
    public Guid? AckMessageId { get; set; }
    public string AckDetail { get; set; } = "";
}
/// <summary>X12 groups we sent and the 997 / 999 the partner returned for them.</summary>
public sealed class X12AckRepo(Db db)
{
    private const string Cols = "id, tenant_id, channel_id, message_id, destination, functional_id, sender, receiver, control, transaction_count, sent_at, ack_status, ack_kind, ack_at, ack_message_id, ack_detail";
    public async Task AddSentAsync(X12AckRow r, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(r.TenantId, ct);
        await c.ExecuteAsync("""
            insert into x12_acks(tenant_id, channel_id, message_id, destination, functional_id, sender, receiver, control, transaction_count)
            values (@TenantId, @ChannelId, @MessageId, @Destination, @FunctionalId, @Sender, @Receiver, @Control, @TransactionCount)
            on conflict (tenant_id, message_id, destination, sender, receiver, functional_id, control) do nothing
            """, r);
    }
    /// <summary>Marks the latest matching group as acknowledged. Returns the number of rows updated (0 or 1).</summary>
    public async Task<int> MatchAckAsync(Guid tenantId, string sender, string receiver, string functionalId, string control, string status, string kind, string detail, Guid ackMessageId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        // leading zeros differ between systems (GS06 1 and AK102 000000001)
        return await c.ExecuteAsync("""
            update x12_acks set ack_status=@status, ack_kind=@kind, ack_at=now(), ack_message_id=@ackMessageId, ack_detail=@detail
            where id = (select id from x12_acks where sender=@sender and receiver=@receiver and functional_id=@functionalId
                        and ltrim(control, '0') = ltrim(@control, '0') order by (ack_status is null) desc, sent_at desc limit 1)
            """, new { sender, receiver, functionalId, control, status, kind, detail = detail.Length > 1000 ? detail[..1000] : detail, ackMessageId });
    }
    /// <summary>state: waiting, overdue (waiting longer than hours), accepted (A or E), rejected (R or P), or all.</summary>
    public async Task<List<X12AckRow>> ListAsync(Guid tenantId, string state, int hours, int limit, CancellationToken ct = default)
    {
        var where = state switch
        {
            "waiting" => "ack_status is null",
            "overdue" => "ack_status is null and sent_at < now() - make_interval(hours => @hours)",
            "accepted" => "ack_status in ('A','E')",
            "rejected" => "ack_status in ('R','P')",
            _ => "true"
        };
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<X12AckRow>($"select {Cols} from x12_acks where {where} order by sent_at desc limit @limit", new { hours, limit = Math.Clamp(limit, 1, 1000) })).ToList();
    }
    public async Task<Dictionary<string, long>> CountsAsync(Guid tenantId, int hours, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var r = await c.QuerySingleAsync<(long Waiting, long Overdue, long Accepted, long Rejected)>("""
            select count(*) filter (where ack_status is null),
                   count(*) filter (where ack_status is null and sent_at < now() - make_interval(hours => @hours)),
                   count(*) filter (where ack_status in ('A','E')),
                   count(*) filter (where ack_status in ('R','P'))
            from x12_acks
            """, new { hours });
        return new() { ["waiting"] = r.Waiting, ["overdue"] = r.Overdue, ["accepted"] = r.Accepted, ["rejected"] = r.Rejected };
    }
}
