using Dapper;

namespace Engine.Data;

/// <summary>The break-glass grant the current request runs under (set per request); every audit entry written meanwhile carries it.</summary>
public static class AuditContext
{
    private static readonly AsyncLocal<Guid?> Current = new();
    public static Guid? BreakGlass { get => Current.Value; set => Current.Value = value; }
}

public sealed class BreakGlassGrantRow
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string UserEmail { get; set; } = "";
    public string Reason { get; set; } = "";
    public string FromRole { get; set; } = "";
    public string Role { get; set; } = "";
    public DateTime GrantedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? EndedAt { get; set; }
    public string? EndedBy { get; set; }
    /// <summary>Filled by ListAsync: audit entries made with this grant.</summary>
    public long Actions { get; set; }
    public bool Active => EndedAt is null && ExpiresAt > DateTime.UtcNow;
}

/// <summary>Emergency elevated access: designated users, a reason, at most 4 hours, alerted and tagged in the audit log.</summary>
public sealed class BreakGlassRepo(Db db)
{
    private const string Cols = "g.id, g.user_id, u.email as user_email, g.reason, g.from_role, g.role, g.granted_at, g.expires_at, g.ended_at, g.ended_by";

    public async Task SetAllowedAsync(Guid tenantId, Guid userId, bool allowed, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update users set break_glass_allowed=@allowed where id=@userId", new { userId, allowed });
    }
    public async Task<bool> AllowedAsync(Guid tenantId, Guid userId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteScalarAsync<bool?>("select break_glass_allowed from users where id=@userId and enabled", new { userId }) ?? false;
    }
    public async Task<BreakGlassGrantRow> CreateAsync(Guid tenantId, Guid userId, string reason, string fromRole, string role, DateTime expiresAt, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var id = await c.ExecuteScalarAsync<Guid>("insert into break_glass_grants(tenant_id, user_id, reason, from_role, role, expires_at) values (@tenantId, @userId, @reason, @fromRole, @role, @expiresAt) returning id",
            new { tenantId, userId, reason, fromRole, role, expiresAt });
        return (await c.QuerySingleAsync<BreakGlassGrantRow>($"select {Cols} from break_glass_grants g join users u on u.id = g.user_id where g.id=@id", new { id }));
    }
    public async Task<BreakGlassGrantRow?> GetAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<BreakGlassGrantRow>($"select {Cols} from break_glass_grants g join users u on u.id = g.user_id where g.id=@id", new { id });
    }
    public async Task<List<BreakGlassGrantRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var rows = (await c.QueryAsync<BreakGlassGrantRow>($"select {Cols} from break_glass_grants g join users u on u.id = g.user_id order by g.granted_at desc limit 200")).ToList();
        foreach (var r in rows) r.Actions = await c.ExecuteScalarAsync<long>("select count(*) from audit_log where break_glass_id=@id", new { id = r.Id });
        return rows;
    }
    public async Task<bool> EndAsync(Guid tenantId, Guid id, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("update break_glass_grants set ended_at=now(), ended_by=@by where id=@id and ended_at is null", new { id, by }) > 0;
    }
}
