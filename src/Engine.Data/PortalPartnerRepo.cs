using Dapper;
namespace Engine.Data;
public sealed class PortalPartnerRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public string Name { get; set; } = "";
    public string[] IsaIds { get; set; } = [];
    public string[] GsIds { get; set; } = [];
    public string[] As2Ids { get; set; } = [];
    /// <summary>test or production: where uploads go.</summary>
    public string Stage { get; set; } = "test";
    public Guid? TestChannelId { get; set; }
    public Guid? ProdChannelId { get; set; }
    public int MaxUploadBytes { get; set; } = 10 * 1024 * 1024;
    public string Extensions { get; set; } = ".edi,.x12,.txt,.xml,.csv,.json";
    /// <summary>Onboarding checklist: item key to { done, by, at, note }.</summary>
    public string Checklist { get; set; } = "{}";
    /// <summary>Service level targets: ackMinutes, maxErrorPercent, onTimePercent.</summary>
    public string Slo { get; set; } = "{}";
    public string CreatedBy { get; set; } = "";
    public string? RequestedBy { get; set; }
    public DateTime? RequestedAt { get; set; }
    public string? ApprovedBy { get; set; }
    public DateTime? ApprovedAt { get; set; }
    public DateTime CreatedAt { get; set; }
}
public sealed class PartnerMessageRow
{
    public Guid Id { get; set; }
    public Guid ChannelId { get; set; }
    public DateTime ReceivedAt { get; set; }
    public string Status { get; set; } = "";
    public string SourceMap { get; set; } = "{}";
    public string? Head { get; set; }
    public string? AckStatus { get; set; }
    public string? AckKind { get; set; }
    public string? Ta1Status { get; set; }
    public string? As2Status { get; set; }
}
/// <summary>
/// Trading partners of the partner portal. Staff use tenant connections; the portal uses partner connections, where
/// row-level security shows only the partner's own row, messages and acknowledgments.
/// </summary>
public sealed class PortalPartnerRepo(Db db, IBlobStore? blobs = null)
{
    private const string Cols = "id, tenant_id, name, isa_ids, gs_ids, as2_ids, stage, test_channel_id, prod_channel_id, max_upload_bytes, extensions, checklist::text as checklist, slo::text as slo, created_by, requested_by, requested_at, approved_by, approved_at, created_at";
    public async Task<List<PortalPartnerRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<PortalPartnerRow>($"select {Cols} from portal_partners order by name")).ToList();
    }
    public async Task<PortalPartnerRow?> GetAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<PortalPartnerRow>($"select {Cols} from portal_partners where id=@id", new { id });
    }
    /// <summary>The partner as its own portal session sees it (row-level security: only its own row).</summary>
    public async Task<PortalPartnerRow?> OwnAsync(Guid tenantId, Guid partnerId, CancellationToken ct = default)
    {
        await using var c = await db.OpenPartnerAsync(tenantId, partnerId, ct);
        return await c.QuerySingleOrDefaultAsync<PortalPartnerRow>($"select {Cols} from portal_partners");
    }
    public async Task<PortalPartnerRow> SaveAsync(Guid tenantId, PortalPartnerRow r, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        if (r.Id == Guid.Empty)
            return await c.QuerySingleAsync<PortalPartnerRow>($"""
                insert into portal_partners(tenant_id, name, isa_ids, gs_ids, as2_ids, test_channel_id, prod_channel_id, max_upload_bytes, extensions, slo, created_by)
                values (@tenantId, @Name, @IsaIds, @GsIds, @As2Ids, @TestChannelId, @ProdChannelId, @MaxUploadBytes, @Extensions, @Slo::jsonb, @by) returning {Cols}
                """, new { tenantId, r.Name, r.IsaIds, r.GsIds, r.As2Ids, r.TestChannelId, r.ProdChannelId, r.MaxUploadBytes, r.Extensions, r.Slo, by });
        return await c.QuerySingleAsync<PortalPartnerRow>($"""
            update portal_partners set name=@Name, isa_ids=@IsaIds, gs_ids=@GsIds, as2_ids=@As2Ids, test_channel_id=@TestChannelId, prod_channel_id=@ProdChannelId,
                max_upload_bytes=@MaxUploadBytes, extensions=@Extensions, slo=@Slo::jsonb where id=@Id returning {Cols}
            """, r);
    }
    public async Task<bool> DeleteAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from portal_partners where id=@id", new { id }) > 0;
    }
    public async Task SetChecklistAsync(Guid tenantId, Guid id, string json, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update portal_partners set checklist=@json::jsonb where id=@id", new { id, json });
    }
    /// <summary>The partner asks for production; staff then approve.</summary>
    public async Task RequestProductionAsync(Guid tenantId, Guid id, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync("update portal_partners set requested_by=@by, requested_at=now() where id=@id and tenant_id=@tenantId", new { id, tenantId, by });
    }
    public async Task SetStageAsync(Guid tenantId, Guid id, string stage, string? approvedBy, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("""
            update portal_partners set stage=@stage, approved_by=@approvedBy, approved_at = case when @approvedBy::text is null then null else now() end,
                requested_by = case when @stage = 'test' then null else requested_by end, requested_at = case when @stage = 'test' then null else requested_at end
            where id=@id
            """, new { id, stage, approvedBy });
    }
    /// <summary>All partners of all tenants (for recognising the partner of a new message).</summary>
    public async Task<List<PortalPartnerRow>> AllTenantsAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<PortalPartnerRow>($"select {Cols} from portal_partners")).ToList();
    }

    // ---------------- portal reads (partner connection: row-level security limits them to this partner) ----------------

    public async Task<(List<PartnerMessageRow> Items, long Total)> MessagesAsync(Guid tenantId, Guid partnerId, string? status, int limit, int offset, CancellationToken ct = default)
    {
        await using var c = await db.OpenPartnerAsync(tenantId, partnerId, ct);
        var where = string.IsNullOrWhiteSpace(status) || status == "all" ? "true" : "m.status = @status";
        var total = await c.ExecuteScalarAsync<long>($"select count(*) from messages m where {where}", new { status });
        var rows = (await c.QueryAsync<PartnerMessageRow>($"""
            select m.id, m.channel_id, m.received_at, m.status, m.source_map::text as source_map,
                   (select left(mc.content, 600) from message_content mc where mc.message_id = m.id and mc.kind = 'raw') as head,
                   (select a.ack_status from x12_acks a where a.message_id = m.id order by a.ack_at desc nulls last limit 1) as ack_status,
                   (select a.ack_kind from x12_acks a where a.message_id = m.id order by a.ack_at desc nulls last limit 1) as ack_kind,
                   (select i.ta1_status from x12_interchanges i where i.message_id = m.id order by i.sent_at desc limit 1) as ta1_status,
                   (select r.status from as2_receipts r where r.message_id = m.id order by r.created_at desc limit 1) as as2_status
            from messages m where {where} order by m.received_at desc limit @limit offset @offset
            """, new { status, limit = Math.Clamp(limit, 1, 200), offset = Math.Max(0, offset) })).ToList();
        return (rows, total);
    }
    public async Task<(PartnerMessageRow? Message, string? Raw, string? Ack, string? Validation, string? Error)> MessageAsync(Guid tenantId, Guid partnerId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenPartnerAsync(tenantId, partnerId, ct);
        var m = await c.QuerySingleOrDefaultAsync<PartnerMessageRow>("""
            select m.id, m.channel_id, m.received_at, m.status, m.source_map::text as source_map, null as head,
                   (select a.ack_status from x12_acks a where a.message_id = m.id order by a.ack_at desc nulls last limit 1) as ack_status,
                   (select a.ack_kind from x12_acks a where a.message_id = m.id order by a.ack_at desc nulls last limit 1) as ack_kind,
                   (select i.ta1_status from x12_interchanges i where i.message_id = m.id order by i.sent_at desc limit 1) as ta1_status,
                   (select r.status from as2_receipts r where r.message_id = m.id order by r.created_at desc limit 1) as as2_status
            from messages m where m.id = @id
            """, new { id });
        if (m is null) return (null, null, null, null, null);
        // only the partner's own document and what we answered; never the transformed message or other destinations
        var content = (await c.QueryAsync<(string Kind, string Content)>("select kind, content from message_content where message_id=@id and kind in ('raw','ack','validation')", new { id }))
            .ToDictionary(x => x.Kind, x => x.Content);
        async Task<string?> U(string k) => content.TryGetValue(k, out var v) ? await Blob.UnpackAsync(blobs, tenantId, v, ct) : null;
        var error = await c.ExecuteScalarAsync<string?>("select error from messages where id=@id", new { id });
        return (m, await U("raw"), await U("ack"), await U("validation"), error);
    }
    /// <summary>Business transactions (orders, claims) with a document of this partner.</summary>
    public async Task<List<(Guid Id, string Definition, string Key, string Status, DateTime OpenedAt, string Steps)>> TransactionsAsync(Guid tenantId, Guid partnerId, CancellationToken ct = default)
    {
        await using var c = await db.OpenPartnerAsync(tenantId, partnerId, ct);
        return (await c.QueryAsync<(Guid, string, string, string, DateTime, string)>("""
            select i.id, d.name, i.key, i.status, i.opened_at, coalesce((select string_agg(distinct x.step, ',') from process_documents x where x.instance_id = i.id), '')
            from process_instances i join process_definitions d on d.id = i.definition_id order by i.opened_at desc limit 200
            """)).ToList();
    }

    /// <summary>Service level actuals over the last <paramref name="days"/> days (staff connection).</summary>
    public async Task<(double? AckOnTimePercent, double ErrorPercent, double? OnTimePercent, long Messages)> ActualsAsync(Guid tenantId, Guid partnerId, int ackMinutes, int days, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var r = await c.QuerySingleAsync<(long Total, long Errors, long Acks, long AcksOnTime, long Inst, long InstOnTime)>("""
            select (select count(*) from messages m where m.partner_id = @partnerId and m.received_at > now() - make_interval(days => @days)),
                   (select count(*) from messages m where m.partner_id = @partnerId and m.status = 'ERROR' and m.received_at > now() - make_interval(days => @days)),
                   (select count(*) from x12_acks a join messages m on m.id = a.message_id where m.partner_id = @partnerId and a.sent_at > now() - make_interval(days => @days)),
                   (select count(*) from x12_acks a join messages m on m.id = a.message_id where m.partner_id = @partnerId and a.sent_at > now() - make_interval(days => @days)
                        and a.ack_at is not null and a.ack_at <= a.sent_at + make_interval(mins => @ackMinutes)),
                   (select count(distinct i.id) from process_instances i join process_documents d on d.instance_id = i.id join messages m on m.id = d.message_id
                        where m.partner_id = @partnerId and i.opened_at > now() - make_interval(days => @days)),
                   (select count(distinct i.id) from process_instances i join process_documents d on d.instance_id = i.id join messages m on m.id = d.message_id
                        where m.partner_id = @partnerId and i.opened_at > now() - make_interval(days => @days) and i.completed_at is not null
                          and not exists (select 1 from jsonb_array_elements(i.flags) f where f->>'kind' = 'late'))
            """, new { partnerId, days, ackMinutes });
        return (r.Acks == 0 ? null : Math.Round(100.0 * r.AcksOnTime / r.Acks, 1), r.Total == 0 ? 0 : Math.Round(100.0 * r.Errors / r.Total, 1), r.Inst == 0 ? null : Math.Round(100.0 * r.InstOnTime / r.Inst, 1), r.Total);
    }
}
