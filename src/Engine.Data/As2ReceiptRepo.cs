using Dapper;
namespace Engine.Data;
public sealed class As2ReceiptRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public Guid ChannelId { get; set; }
    /// <summary>out = we sent and the partner answered; in = the partner sent and we answered.</summary>
    public string Direction { get; set; } = "";
    public Guid? MessageId { get; set; }
    public string As2MessageId { get; set; } = "";
    public string Partner { get; set; } = "";
    public string? Mic { get; set; }
    public string MicAlg { get; set; } = "";
    /// <summary>sent, waiting, ok, failed (out); accepted, refused (in).</summary>
    public string Status { get; set; } = "";
    public string Detail { get; set; } = "";
    public string? Mdn { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}
/// <summary>AS2 messages and their receipts (MDN), per tenant.</summary>
public sealed class As2ReceiptRepo(Db db)
{
    private const string Cols = "id, tenant_id, channel_id, direction, message_id, as2_message_id, partner, mic, mic_alg, status, detail, mdn, created_at, updated_at";
    public async Task SaveAsync(As2ReceiptRow r, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(r.TenantId, ct);
        await c.ExecuteAsync("""
            insert into as2_receipts(tenant_id, channel_id, direction, message_id, as2_message_id, partner, mic, mic_alg, status, detail, mdn)
            values (@TenantId, @ChannelId, @Direction, @MessageId, @As2MessageId, @Partner, @Mic, @MicAlg, @Status, @Detail, @Mdn)
            on conflict (tenant_id, direction, as2_message_id) do update set
              status = excluded.status, detail = excluded.detail, mdn = coalesce(excluded.mdn, as2_receipts.mdn),
              mic = coalesce(as2_receipts.mic, excluded.mic), message_id = coalesce(as2_receipts.message_id, excluded.message_id), updated_at = now()
            """, r);
    }
    public async Task<As2ReceiptRow?> FindAsync(Guid tenantId, string direction, string as2MessageId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<As2ReceiptRow>($"select {Cols} from as2_receipts where direction=@direction and as2_message_id=@as2MessageId", new { direction, as2MessageId });
    }
    public async Task<List<As2ReceiptRow>> ListAsync(Guid tenantId, Guid? channelId, int limit, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<As2ReceiptRow>(
            $"select {Cols} from as2_receipts where (@channelId::uuid is null or channel_id=@channelId) order by created_at desc limit @limit",
            new { channelId, limit = Math.Clamp(limit, 1, 500) })).ToList();
    }
}
