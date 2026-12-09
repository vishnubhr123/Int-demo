using Dapper;

namespace Engine.Data;

public sealed class ScimUserRow
{
    public Guid Id { get; set; }
    public string Email { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string FirstName { get; set; } = "";
    public string LastName { get; set; } = "";
    public bool Enabled { get; set; }
    public string Role { get; set; } = "";
    public string? ScimExternalId { get; set; }
    public bool ScimManaged { get; set; }
    public DateTime CreatedAt { get; set; }
}

public sealed class ScimGroupRow
{
    public Guid Id { get; set; }
    public string DisplayName { get; set; } = "";
    public string? ExternalId { get; set; }
    public DateTime CreatedAt { get; set; }
}

/// <summary>SCIM 2.0 provisioning data: the tenant's SCIM token, users as SCIM sees them, groups and members.</summary>
public sealed class ScimRepo(Db db)
{
    private const string UserCols = "id, email, display_name, first_name, last_name, enabled, role, scim_external_id, scim_managed, created_at";
    // staff users only: partner portal users and platform administrators are never provisioned by SCIM
    private const string UserScope = "partner_id is null and role <> 'SuperAdmin' and not scim_deleted";

    public async Task SetTokenAsync(Guid tenantId, string prefix, string hash, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("insert into scim_tokens(tenant_id, prefix, hash, created_by) values (@tenantId, @prefix, @hash, @by) on conflict (tenant_id) do update set prefix=excluded.prefix, hash=excluded.hash, created_by=excluded.created_by, created_at=now()",
            new { tenantId, prefix, hash, by });
    }
    public sealed class TokenInfo { public string Prefix { get; set; } = ""; public string CreatedBy { get; set; } = ""; public DateTime CreatedAt { get; set; } public Guid TenantId { get; set; } public string Hash { get; set; } = ""; }
    public async Task<TokenInfo?> TokenInfoAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<TokenInfo>("select prefix, created_by, created_at, tenant_id, '' as hash from scim_tokens where tenant_id=@tenantId", new { tenantId });
    }
    public async Task<bool> DeleteTokenAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from scim_tokens where tenant_id=@tenantId", new { tenantId }) > 0;
    }
    /// <summary>The tenant and hash of a SCIM token, found by its prefix before the tenant is known.</summary>
    public async Task<TokenInfo?> FindTokenAsync(string prefix, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return await c.QuerySingleOrDefaultAsync<TokenInfo>("select prefix, created_by, created_at, tenant_id, hash from scim_tokens where prefix=@prefix", new { prefix });
    }

    // ---------------- users ----------------

    public async Task<(List<ScimUserRow> Rows, int Total)> UsersAsync(Guid tenantId, string? userName, string? externalId, int startIndex, int count, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var where = $"{UserScope} and (@userName::text is null or lower(email) = lower(@userName)) and (@externalId::text is null or scim_external_id = @externalId)";
        var p = new { userName, externalId, offset = Math.Max(0, startIndex - 1), count };
        var total = await c.ExecuteScalarAsync<int>($"select count(*) from users where {where}", p);
        var rows = (await c.QueryAsync<ScimUserRow>($"select {UserCols} from users where {where} order by created_at, id offset @offset limit @count", p)).ToList();
        return (rows, total);
    }
    public async Task<ScimUserRow?> UserAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<ScimUserRow>($"select {UserCols} from users where id=@id and {UserScope}", new { id });
    }
    public async Task MarkManagedAsync(Guid tenantId, Guid id, string? externalId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update users set scim_managed = true, scim_external_id = @externalId where id=@id", new { id, externalId });
    }
    /// <summary>Saves what SCIM may change. Deactivating ends the user's sign-in sessions.</summary>
    public async Task UpdateUserAsync(Guid tenantId, ScimUserRow u, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync(
            """
            update users set email=@Email, display_name=@DisplayName, first_name=@FirstName, last_name=@LastName, scim_external_id=@ScimExternalId,
                sessions_valid_after = case when enabled and not @Enabled then now() else sessions_valid_after end, enabled=@Enabled
            where id=@Id
            """, u);
    }
    public async Task SetRoleAsync(Guid tenantId, Guid id, string role, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update users set role=@role where id=@id and role <> 'SuperAdmin'", new { id, role });
    }
    /// <summary>SCIM delete: the account is switched off, its sessions end and SCIM no longer sees it (the audit trail keeps the user).</summary>
    public async Task<bool> DeleteUserAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("delete from scim_group_members where user_id=@id", new { id });
        return await c.ExecuteAsync($"update users set enabled=false, scim_deleted=true, sessions_valid_after=now() where id=@id and {UserScope}", new { id }) > 0;
    }
    public async Task<List<(Guid Id, string Name)>> GroupsOfAsync(Guid tenantId, Guid userId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<(Guid, string)>("select g.id, g.display_name from scim_groups g join scim_group_members m on m.group_id = g.id where m.user_id=@userId order by g.display_name", new { userId })).ToList();
    }

    // ---------------- groups ----------------

    public async Task<(List<ScimGroupRow> Rows, int Total)> GroupsAsync(Guid tenantId, string? displayName, int startIndex, int count, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var p = new { displayName, offset = Math.Max(0, startIndex - 1), count };
        const string where = "(@displayName::text is null or lower(display_name) = lower(@displayName))";
        var total = await c.ExecuteScalarAsync<int>($"select count(*) from scim_groups where {where}", p);
        var rows = (await c.QueryAsync<ScimGroupRow>($"select id, display_name, external_id, created_at from scim_groups where {where} order by created_at, id offset @offset limit @count", p)).ToList();
        return (rows, total);
    }
    public async Task<ScimGroupRow?> GroupAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<ScimGroupRow>("select id, display_name, external_id, created_at from scim_groups where id=@id", new { id });
    }
    public async Task<ScimGroupRow> CreateGroupAsync(Guid tenantId, string name, string? externalId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleAsync<ScimGroupRow>("insert into scim_groups(tenant_id, display_name, external_id) values (@tenantId, @name, @externalId) returning id, display_name, external_id, created_at", new { tenantId, name, externalId });
    }
    public async Task RenameGroupAsync(Guid tenantId, Guid id, string name, string? externalId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update scim_groups set display_name=@name, external_id=coalesce(@externalId, external_id) where id=@id", new { id, name, externalId });
    }
    public async Task<List<Guid>> DeleteGroupAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var members = (await c.QueryAsync<Guid>("select user_id from scim_group_members where group_id=@id", new { id })).ToList();
        await c.ExecuteAsync("delete from scim_groups where id=@id", new { id });
        return members;
    }
    public async Task<List<(Guid Id, string Email)>> MembersAsync(Guid tenantId, Guid groupId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<(Guid, string)>("select u.id, u.email from scim_group_members m join users u on u.id = m.user_id where m.group_id=@groupId order by u.email", new { groupId })).ToList();
    }
    /// <summary>Adds and removes members (users of this tenant only). Returns the users whose membership changed.</summary>
    public async Task<List<Guid>> ChangeMembersAsync(Guid tenantId, Guid groupId, IEnumerable<Guid> add, IEnumerable<Guid> remove, bool replace, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var before = (await c.QueryAsync<Guid>("select user_id from scim_group_members where group_id=@groupId", new { groupId }, tx)).ToHashSet();
        if (replace) await c.ExecuteAsync("delete from scim_group_members where group_id=@groupId", new { groupId }, tx);
        foreach (var r in remove) await c.ExecuteAsync("delete from scim_group_members where group_id=@groupId and user_id=@r", new { groupId, r }, tx);
        foreach (var a in add.Distinct())
            await c.ExecuteAsync($"insert into scim_group_members(group_id, user_id, tenant_id) select @groupId, id, @tenantId from users where id=@a and {UserScope} on conflict do nothing", new { groupId, a, tenantId }, tx);
        var after = (await c.QueryAsync<Guid>("select user_id from scim_group_members where group_id=@groupId", new { groupId }, tx)).ToHashSet();
        await tx.CommitAsync(ct);
        return before.Union(after).Where(u => before.Contains(u) != after.Contains(u)).ToList();
    }
}
