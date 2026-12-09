using Dapper;

namespace Engine.Data;

public sealed class WebAuthnCredentialRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public Guid UserId { get; set; }
    public byte[] CredentialId { get; set; } = [];
    public byte[] PublicKey { get; set; } = [];
    public long SignCount { get; set; }
    public byte[] UserHandle { get; set; } = [];
    public string Name { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public DateTime? LastUsedAt { get; set; }
}

/// <summary>Passkeys and security keys (WebAuthn credentials) per user, and the short-lived challenges of the ceremonies.</summary>
public sealed class WebAuthnRepo(Db db)
{
    private const string Cols = "id, tenant_id, user_id, credential_id, public_key, sign_count, user_handle, name, created_at, last_used_at";

    public async Task<List<WebAuthnCredentialRow>> ListAsync(Guid tenantId, Guid userId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<WebAuthnCredentialRow>($"select {Cols} from webauthn_credentials where user_id=@userId order by created_at", new { userId })).ToList();
    }
    /// <summary>A credential by its id, before the tenant is known (sign-in).</summary>
    public async Task<WebAuthnCredentialRow?> FindAsync(byte[] credentialId, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return await c.QuerySingleOrDefaultAsync<WebAuthnCredentialRow>($"select {Cols} from webauthn_credentials where credential_id=@credentialId", new { credentialId });
    }
    public async Task<bool> ExistsAsync(byte[] credentialId, CancellationToken ct = default) => await FindAsync(credentialId, ct) is not null;
    public async Task AddAsync(WebAuthnCredentialRow r, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(r.TenantId, ct);
        await c.ExecuteAsync("insert into webauthn_credentials(tenant_id, user_id, credential_id, public_key, sign_count, user_handle, name) values (@TenantId, @UserId, @CredentialId, @PublicKey, @SignCount, @UserHandle, @Name)", r);
    }
    public async Task UsedAsync(Guid tenantId, Guid id, long signCount, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update webauthn_credentials set sign_count=@signCount, last_used_at=now() where id=@id", new { id, signCount });
    }
    public async Task<bool> DeleteAsync(Guid tenantId, Guid userId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from webauthn_credentials where id=@id and user_id=@userId", new { id, userId }) > 0;
    }
    public async Task<int> DeleteAllAsync(Guid tenantId, Guid userId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from webauthn_credentials where user_id=@userId", new { userId });
    }

    // challenges: kept in the database so any server can finish a ceremony another one started
    public async Task SaveChallengeAsync(string key, string options, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync("delete from webauthn_challenges where expires_at < now(); insert into webauthn_challenges(key, options, expires_at) values (@key, @options, now() + interval '5 minutes') on conflict (key) do update set options=excluded.options, expires_at=excluded.expires_at",
            new { key, options });
    }
    /// <summary>Takes a challenge (once): null when unknown or expired.</summary>
    public async Task<string?> TakeChallengeAsync(string key, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return await c.ExecuteScalarAsync<string?>("delete from webauthn_challenges where key=@key and expires_at > now() returning options", new { key });
    }
}
