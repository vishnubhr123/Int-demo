using Dapper;

namespace Engine.Data;

public sealed class CodeTemplateRow
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    public string Code { get; set; } = "";
    public bool Enabled { get; set; }
    public string UpdatedBy { get; set; } = "";
    public DateTime UpdatedAt { get; set; }
}

public sealed class CodeTemplateRepo(Db db)
{
    private const string Cols = "id, name, description, code, enabled, updated_by, updated_at";

    public async Task<List<CodeTemplateRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<CodeTemplateRow>($"select {Cols} from code_templates order by name")).ToList();
    }

    public async Task<CodeTemplateRow> SaveAsync(Guid tenantId, Guid id, string name, string description, string code, bool enabled, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        if (id == Guid.Empty)
            return await c.QuerySingleAsync<CodeTemplateRow>(
                $"insert into code_templates(tenant_id, name, description, code, enabled, updated_by) values (@tenantId, @name, @description, @code, @enabled, @by) returning {Cols}",
                new { tenantId, name, description, code, enabled, by });
        return await c.QuerySingleAsync<CodeTemplateRow>(
            $"update code_templates set name=@name, description=@description, code=@code, enabled=@enabled, updated_by=@by, updated_at=now() where id=@id returning {Cols}",
            new { id, name, description, code, enabled, by });
    }

    public async Task<bool> DeleteAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from code_templates where id=@id", new { id }) > 0;
    }
}