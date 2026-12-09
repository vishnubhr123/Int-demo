using Dapper;

namespace Engine.Data;

public sealed class ApiTokenRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public Guid UserId { get; set; }
    public string Name { get; set; } = "";
    public string Prefix { get; set; } = "";
    public string Hash { get; set; } = "";
    public string[] Scopes { get; set; } = [];
    public string[] IpRanges { get; set; } = [];
    public DateTime ExpiresAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? LastUsedAt { get; set; }
    public string? LastUsedIp { get; set; }
    public DateTime? RevokedAt { get; set; }
    /// <summary>Filled by ListAsync: the owner's e-mail.</summary>
    public string? UserEmail { get; set; }
}

/// <summary>Scoped API tokens. Only a SHA-256 hash of the secret part is stored; the token is shown once.</summary>
public sealed class ApiTokenRepo(Db db)
{
    private const string Cols = "t.id, t.tenant_id, t.user_id, t.name, t.prefix, t.hash, t.scopes, t.ip_ranges, t.expires_at, t.created_at, t.last_used_at, t.last_used_ip, t.revoked_at";

    public async Task<ApiTokenRow> CreateAsync(Guid tenantId, Guid userId, string name, string prefix, string hash, string[] scopes, string[] ipRanges, DateTime expiresAt, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleAsync<ApiTokenRow>(
            $"""
            with t as (insert into api_tokens(tenant_id, user_id, name, prefix, hash, scopes, ip_ranges, expires_at)
                       values (@tenantId, @userId, @name, @prefix, @hash, @scopes, @ipRanges, @expiresAt) returning *)
            select {Cols} from t
            """, new { tenantId, userId, name, prefix, hash, scopes, ipRanges, expiresAt });
    }

    /// <summary>Tokens of the tenant (all, for administrators) or of one user.</summary>
    public async Task<List<ApiTokenRow>> ListAsync(Guid tenantId, Guid? userId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ApiTokenRow>(
            $"select {Cols}, u.email as user_email from api_tokens t join users u on u.id = t.user_id where (@userId::uuid is null or t.user_id = @userId) order by t.created_at desc",
            new { userId })).ToList();
    }

    /// <summary>Finds a token by its public prefix, before the tenant is known (the hash is compared by the caller).</summary>
    public async Task<(ApiTokenRow Token, UserRow User)?> FindAsync(string prefix, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        var t = await c.QuerySingleOrDefaultAsync<ApiTokenRow>($"select {Cols} from api_tokens t where t.prefix = @prefix", new { prefix });
        if (t is null) return null;
        var u = await c.QuerySingleOrDefaultAsync<UserRow>("select * from users where id = @id and tenant_id = @tid", new { id = t.UserId, tid = t.TenantId });
        return u is null ? null : (t, u);
    }

    public async Task TouchAsync(Guid tenantId, Guid id, string ip, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update api_tokens set last_used_at = now(), last_used_ip = @ip where id = @id", new { id, ip });
    }

    public async Task<bool> RevokeAsync(Guid tenantId, Guid id, Guid? userId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("update api_tokens set revoked_at = now() where id = @id and revoked_at is null and (@userId::uuid is null or user_id = @userId)", new { id, userId }) > 0;
    }
}
