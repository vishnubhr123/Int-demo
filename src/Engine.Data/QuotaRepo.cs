using Dapper;
namespace Engine.Data;
public sealed class TenantQuotaRow
{
    public Guid TenantId { get; set; }
    public int? IntakePerMinute { get; set; }
    public int? DeliveriesPerMinute { get; set; }
    public long? StoredBytes { get; set; }
    public DateTime UpdatedAt { get; set; }
}
/// <summary>Per-tenant limits, set by platform admins (system level, not visible to tenants).</summary>
public sealed class QuotaRepo(Db db)
{
    public async Task<List<TenantQuotaRow>> ListAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<TenantQuotaRow>("select tenant_id, intake_per_minute, deliveries_per_minute, stored_bytes, updated_at from tenant_quotas")).ToList();
    }
    public async Task<TenantQuotaRow> GetAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return await c.QuerySingleOrDefaultAsync<TenantQuotaRow>("select tenant_id, intake_per_minute, deliveries_per_minute, stored_bytes, updated_at from tenant_quotas where tenant_id=@tenantId", new { tenantId })
               ?? new TenantQuotaRow { TenantId = tenantId };
    }
    public async Task SaveAsync(TenantQuotaRow q, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync("""
            insert into tenant_quotas(tenant_id, intake_per_minute, deliveries_per_minute, stored_bytes) values (@TenantId, @IntakePerMinute, @DeliveriesPerMinute, @StoredBytes)
            on conflict (tenant_id) do update set intake_per_minute = excluded.intake_per_minute, deliveries_per_minute = excluded.deliveries_per_minute, stored_bytes = excluded.stored_bytes, updated_at = now()
            """, q);
    }
    /// <summary>Bytes of stored message content per tenant (content kept in the blob store counts with its reference only).</summary>
    public async Task<Dictionary<Guid, long>> StoredBytesAsync(Guid[] tenants, CancellationToken ct = default)
    {
        if (tenants.Length == 0) return [];
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<(Guid T, long B)>("select tenant_id, coalesce(sum(octet_length(content)), 0)::bigint from message_content where tenant_id = any(@tenants) group by tenant_id", new { tenants }))
            .ToDictionary(x => x.T, x => x.B);
    }
}
