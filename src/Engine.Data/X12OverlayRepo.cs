using Dapper;
namespace Engine.Data;
public sealed class X12OverlayRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public string Name { get; set; } = "";
    public string Guide { get; set; } = "";
    public string IsaSender { get; set; } = "";
    public string IsaReceiver { get; set; } = "";
    public string GsSender { get; set; } = "";
    public string GsReceiver { get; set; } = "";
    public string As2Id { get; set; } = "";
    public string Content { get; set; } = "";
    public int Version { get; set; }
    public bool Enabled { get; set; }
    public string UpdatedBy { get; set; } = "";
    public DateTime UpdatedAt { get; set; }
}
public sealed class X12OverlayVersionRow
{
    public int Version { get; set; }
    public string Content { get; set; } = "";
    public string ChangedBy { get; set; } = "";
    public DateTime ChangedAt { get; set; }
}
/// <summary>Partner overlays per tenant (row-level security). Every save keeps the previous content as a version.</summary>
public sealed class X12OverlayRepo(Db db)
{
    private const string Cols = "id, tenant_id, name, guide, isa_sender, isa_receiver, gs_sender, gs_receiver, as2_id, content, version, enabled, updated_by, updated_at";
    public async Task<List<X12OverlayRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<X12OverlayRow>($"select {Cols} from x12_overlays order by guide, name")).ToList();
    }
    public async Task<X12OverlayRow?> GetAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<X12OverlayRow>($"select {Cols} from x12_overlays where id=@id", new { id });
    }
    public async Task<X12OverlayRow> SaveAsync(Guid tenantId, X12OverlayRow r, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        X12OverlayRow row;
        if (r.Id == Guid.Empty)
            row = await c.QuerySingleAsync<X12OverlayRow>($"""
                insert into x12_overlays(tenant_id, name, guide, isa_sender, isa_receiver, gs_sender, gs_receiver, as2_id, content, version, enabled, updated_by)
                values (@tenantId, @Name, @Guide, @IsaSender, @IsaReceiver, @GsSender, @GsReceiver, @As2Id, @Content, 1, @Enabled, @by) returning {Cols}
                """, new { tenantId, r.Name, r.Guide, r.IsaSender, r.IsaReceiver, r.GsSender, r.GsReceiver, r.As2Id, r.Content, r.Enabled, by }, tx);
        else
            row = await c.QuerySingleAsync<X12OverlayRow>($"""
                update x12_overlays set name=@Name, guide=@Guide, isa_sender=@IsaSender, isa_receiver=@IsaReceiver, gs_sender=@GsSender, gs_receiver=@GsReceiver,
                    as2_id=@As2Id, enabled=@Enabled, updated_by=@by, updated_at=now(),
                    version = case when content = @Content then version else version + 1 end, content=@Content
                where id=@Id returning {Cols}
                """, new { r.Id, r.Name, r.Guide, r.IsaSender, r.IsaReceiver, r.GsSender, r.GsReceiver, r.As2Id, r.Content, r.Enabled, by }, tx);
        await c.ExecuteAsync("insert into x12_overlay_versions(overlay_id, tenant_id, version, content, changed_by) values (@Id, @tenantId, @Version, @Content, @by) on conflict do nothing",
            new { row.Id, tenantId, row.Version, row.Content, by }, tx);
        await tx.CommitAsync(ct);
        return row;
    }
    public async Task<bool> DeleteAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from x12_overlays where id=@id", new { id }) > 0;
    }
    public async Task<List<X12OverlayVersionRow>> VersionsAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<X12OverlayVersionRow>("select version, content, changed_by, changed_at from x12_overlay_versions where overlay_id=@id order by version desc", new { id })).ToList();
    }
}
