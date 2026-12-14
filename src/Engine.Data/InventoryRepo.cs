using Dapper;
namespace Engine.Data;

public sealed class InventoryRow
{
    public Guid Id { get; set; }
    public string Node { get; set; } = "";
    public string Name { get; set; } = "";
    public string Kind { get; set; } = "";
    public string Direction { get; set; } = "";
    public string Role { get; set; } = "";
    public string Partner { get; set; } = "";
    public string Documents { get; set; } = "";
    public string Purpose { get; set; } = "";
    public string Process { get; set; } = "";
    public string Description { get; set; } = "";
    public string Notes { get; set; } = "";
    public string Details { get; set; } = "{}";
    public string Destinations { get; set; } = "[]";
    public string Routes { get; set; } = "[]";
    public string ImportedBy { get; set; } = "";
    public DateTime ImportedAt { get; set; }
}

/// <summary>The tenant's interface inventory (from Mirth inventory workbooks). Row-level security keeps it to the tenant.</summary>
public sealed class InventoryRepo(Db db)
{
    private const string Cols = "id, node, name, kind, direction, role, partner, documents, purpose, process, description, notes, details::text as details, destinations::text as destinations, routes::text as routes, imported_by as importedby, imported_at as importedat";

    /// <summary>Replaces everything of one node (Mirth server) with the new rows, in one transaction.</summary>
    public async Task<int> ReplaceNodeAsync(Guid tenantId, string node, IReadOnlyList<InventoryRow> rows, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        await c.ExecuteAsync("delete from interface_inventory where node = @node", new { node }, tx);
        foreach (var r in rows)
            await c.ExecuteAsync("""
                insert into interface_inventory (tenant_id, node, name, kind, direction, role, partner, documents, purpose, process, description, notes, details, destinations, routes, imported_by)
                values (@tenantId, @Node, @Name, @Kind, @Direction, @Role, @Partner, @Documents, @Purpose, @Process, @Description, @Notes, @Details::jsonb, @Destinations::jsonb, @Routes::jsonb, @by)
                on conflict (tenant_id, node, name) do nothing
                """, new { tenantId, r.Node, r.Name, r.Kind, r.Direction, r.Role, r.Partner, r.Documents, r.Purpose, r.Process, r.Description, r.Notes, r.Details, r.Destinations, r.Routes, by }, tx);
        await tx.CommitAsync(ct);
        return rows.Count;
    }

    public async Task<List<InventoryRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<InventoryRow>($"select {Cols} from interface_inventory order by node, name")).ToList();
    }

    public async Task<List<InventoryRow>> FindAsync(Guid tenantId, string name, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<InventoryRow>($"select {Cols} from interface_inventory where lower(name) = lower(@name) order by node", new { name })).ToList();
    }

    public async Task<int> DeleteNodeAsync(Guid tenantId, string? node, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from interface_inventory where (@node::text is null or node = @node)", new { node });
    }
}
