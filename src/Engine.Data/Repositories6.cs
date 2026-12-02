using Dapper;
namespace Engine.Data;

public sealed class PartnerRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public string Name { get; set; } = "";
    public string Format { get; set; } = "";
    public string Options { get; set; } = "{}";
    public string IdentifyPath { get; set; } = "";
    public string IdentifyValue { get; set; } = "";
    public string Fields { get; set; } = "[]";
    public string Sample { get; set; } = "";
    public string UpdatedBy { get; set; } = "";
    public DateTime UpdatedAt { get; set; }
}

/// <summary>A trading partner (vendor, hospital system) and where each business field, such as SKU, sits in the files they send or expect.</summary>
public sealed class PartnerRepo(Db db)
{
    private const string Cols = "id, tenant_id, name, format, options, identify_path, identify_value, fields, sample, updated_by, updated_at";

    public async Task<List<PartnerRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<PartnerRow>($"select {Cols} from partner_profiles order by name")).ToList();
    }
    public async Task<PartnerRow?> GetAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<PartnerRow>($"select {Cols} from partner_profiles where id=@id", new { id });
    }
    public async Task<PartnerRow> SaveAsync(Guid tenantId, Guid id, PartnerRow p, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var args = new { tenantId, id, p.Name, p.Format, p.Options, p.IdentifyPath, p.IdentifyValue, p.Fields, p.Sample, by };
        if (id == Guid.Empty)
            return await c.QuerySingleAsync<PartnerRow>(
                $"insert into partner_profiles(tenant_id, name, format, options, identify_path, identify_value, fields, sample, updated_by) values (@tenantId, @Name, @Format, @Options, @IdentifyPath, @IdentifyValue, @Fields, @Sample, @by) returning {Cols}", args);
        return await c.QuerySingleAsync<PartnerRow>(
            $"update partner_profiles set name=@Name, format=@Format, options=@Options, identify_path=@IdentifyPath, identify_value=@IdentifyValue, fields=@Fields, sample=@Sample, updated_by=@by, updated_at=now() where id=@id returning {Cols}", args);
    }
    public async Task<bool> DeleteAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from partner_profiles where id=@id", new { id }) > 0;
    }
}
