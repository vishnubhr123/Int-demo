using Dapper;
namespace Engine.Data;

/// <summary>
/// A flow is one partner's document path through the platform (for example "Crest Medical invoices to OnCare"):
/// its vendor profile, a test channel and a production channel, its service levels, and where it is in its life
/// (ONBOARDING, CERTIFICATION, TEST, PRODUCTION).
/// </summary>
public sealed class FlowRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public string Name { get; set; } = "";
    public string Partner { get; set; } = "";
    public string Document { get; set; } = "invoice";
    public Guid? ProfileId { get; set; }
    public Guid? TestChannelId { get; set; }
    public Guid? ProdChannelId { get; set; }
    public string Stage { get; set; } = "ONBOARDING";
    public string Owner { get; set; } = "";
    public string Slo { get; set; } = "{}";
    /// <summary>Production connection settings that replace the test ones on promotion: { "source": {k:v}, "destinations": { name: {k:v} } }.</summary>
    public string ProdOverrides { get; set; } = "{}";
    public string? PreviousProdConfig { get; set; }
    public string CreatedBy { get; set; } = "";
    public DateTime UpdatedAt { get; set; }
}

public sealed class PromotionRow
{
    public Guid Id { get; set; }
    public Guid FlowId { get; set; }
    public string RequestedBy { get; set; } = "";
    public DateTime RequestedAt { get; set; }
    /// <summary>PENDING, APPROVED, REJECTED, ROLLED_BACK.</summary>
    public string Status { get; set; } = "PENDING";
    public string? DecidedBy { get; set; }
    public DateTime? DecidedAt { get; set; }
    public string Note { get; set; } = "";
    public string Snapshot { get; set; } = "";
    public int? ProfileVersion { get; set; }
}

public sealed class SloStats
{
    public long Received { get; set; }
    public long Delivered { get; set; }
    public long DeliveredInTime { get; set; }
    public long Failed { get; set; }
    public long Held { get; set; }
    public long HeldOverdue { get; set; }
    public double? P95DeliveryMinutes { get; set; }
}

public sealed class FlowRepo(Db db)
{
    private const string Cols = "id, tenant_id, name, partner, document, profile_id, test_channel_id, prod_channel_id, stage, owner, slo, prod_overrides, previous_prod_config, created_by, updated_at";

    public async Task<List<FlowRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<FlowRow>($"select {Cols} from flows order by name")).ToList();
    }

    public async Task<List<FlowRow>> ListAllTenantsAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<FlowRow>($"select {Cols} from flows")).ToList();
    }

    public async Task<FlowRow?> GetAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<FlowRow>($"select {Cols} from flows where id=@id", new { id });
    }

    public async Task<FlowRow> CreateAsync(Guid tenantId, string name, string partner, string document, Guid profileId, string slo, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleAsync<FlowRow>(
            $"insert into flows(tenant_id, name, partner, document, profile_id, slo, created_by) values (@tenantId, @name, @partner, @document, @profileId, @slo, @by) returning {Cols}",
            new { tenantId, name, partner, document, profileId, slo, by });
    }

    public async Task UpdateAsync(Guid tenantId, FlowRow f, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync(
            """
            update flows set name=@Name, partner=@Partner, owner=@Owner, slo=@Slo, prod_overrides=@ProdOverrides, stage=@Stage, test_channel_id=@TestChannelId,
              prod_channel_id=@ProdChannelId, previous_prod_config=@PreviousProdConfig, updated_at=now() where id=@Id
            """, f);
    }

    public async Task<bool> DeleteAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from flows where id=@id", new { id }) > 0;
    }

    public async Task<List<PromotionRow>> PromotionsAsync(Guid tenantId, Guid flowId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<PromotionRow>("select id, flow_id, requested_by, requested_at, status, decided_by, decided_at, note, snapshot, profile_version from flow_promotions where flow_id=@flowId order by requested_at desc", new { flowId })).ToList();
    }

    public async Task<PromotionRow> RequestAsync(Guid tenantId, Guid flowId, string by, string note, string snapshot, int? profileVersion, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update flow_promotions set status='REJECTED', note=note || ' (replaced by a newer request)' where flow_id=@flowId and status='PENDING'", new { flowId });
        return await c.QuerySingleAsync<PromotionRow>(
            "insert into flow_promotions(tenant_id, flow_id, requested_by, note, snapshot, profile_version) values (@tenantId, @flowId, @by, @note, @snapshot, @profileVersion) returning id, flow_id, requested_by, requested_at, status, decided_by, decided_at, note, snapshot, profile_version",
            new { tenantId, flowId, by, note, snapshot, profileVersion });
    }

    public async Task<bool> DecideAsync(Guid tenantId, Guid promotionId, string status, string by, string note, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("update flow_promotions set status=@status, decided_by=@by, decided_at=now(), note = case when @note = '' then note else @note end where id=@promotionId and status='PENDING'",
            new { promotionId, status, by, note }) > 0;
    }

    public async Task MarkRolledBackAsync(Guid tenantId, Guid flowId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update flow_promotions set status='ROLLED_BACK' where id = (select id from flow_promotions where flow_id=@flowId and status='APPROVED' order by decided_at desc limit 1)", new { flowId });
    }

    /// <summary>Service-level figures for one channel over the last days.</summary>
    public async Task<SloStats> StatsAsync(Guid tenantId, Guid channelId, int days, int deliverMinutes, int heldHours, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleAsync<SloStats>(
            """
            with m as (select id, status, received_at from messages where channel_id=@channelId and received_at > now() - make_interval(days => @days)),
                 d as (select md.message_id, max(md.sent_at) as sent_at from message_destinations md join m on m.id = md.message_id where md.status = 'SENT' group by md.message_id)
            select (select count(*) from m) as received,
                   (select count(*) from d) as delivered,
                   (select count(*) from d join m on m.id = d.message_id where d.sent_at - m.received_at <= make_interval(mins => @deliverMinutes)) as delivered_in_time,
                   (select count(*) from m where status = 'ERROR') as failed,
                   (select count(*) from m where status = 'HELD' and not exists (select 1 from messages r where r.original_message_id = m.id)) as held,
                   (select count(*) from m where status = 'HELD' and received_at < now() - make_interval(hours => @heldHours) and not exists (select 1 from messages r where r.original_message_id = m.id)) as held_overdue,
                   (select percentile_cont(0.95) within group (order by extract(epoch from d.sent_at - m.received_at) / 60.0) from d join m on m.id = d.message_id) as p95_delivery_minutes
            """, new { channelId, days, deliverMinutes, heldHours });
    }
}
