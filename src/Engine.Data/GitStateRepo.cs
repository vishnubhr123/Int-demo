using Dapper;

namespace Engine.Data;

public sealed class GitStateRow
{
    public Guid TenantId { get; set; }
    public bool Enabled { get; set; }
    public string RemoteUrl { get; set; } = "";
    public string Branch { get; set; } = "main";
    /// <summary>Encrypted JSON with the deploy key or HTTPS token. Never returned by the API.</summary>
    public string Secret { get; set; } = "";
    public long LastAuditId { get; set; }
    public string LastCommit { get; set; } = "";
    public string LastError { get; set; } = "";
    public DateTime? LastSyncAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

/// <summary>Git-backed export settings and progress per tenant.</summary>
public sealed class GitStateRepo(Db db)
{
    private const string Cols = "tenant_id, enabled, remote_url, branch, secret, last_audit_id, last_commit, last_error, last_sync_at, updated_at";

    public async Task<GitStateRow> GetAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<GitStateRow>($"select {Cols} from git_state where tenant_id=@tenantId", new { tenantId }) ?? new GitStateRow { TenantId = tenantId };
    }

    public async Task SaveSettingsAsync(Guid tenantId, bool enabled, string remoteUrl, string branch, string secret, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        // switching on starts from the current end of the audit log: the first commit is the full current state
        await c.ExecuteAsync(
            """
            insert into git_state(tenant_id, enabled, remote_url, branch, secret, last_audit_id)
            values (@tenantId, @enabled, @remoteUrl, @branch, @secret, 0)
            on conflict (tenant_id) do update set enabled=excluded.enabled, remote_url=excluded.remote_url, branch=excluded.branch, secret=excluded.secret, last_error='', updated_at=now()
            """, new { tenantId, enabled, remoteUrl, branch, secret });
    }

    public async Task<List<Guid>> EnabledTenantsAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<Guid>("select tenant_id from git_state where enabled")).ToList();
    }

    /// <summary>Audit entries that change the exported configuration, after the last one committed.</summary>
    public async Task<List<AuditRow>> PendingChangesAsync(Guid tenantId, long afterId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<AuditRow>(
            """
            select id, user_email, action, entity_type, entity_id, detail::text as detail, ip, at from audit_log
            where id > @afterId and (action like 'channel.%' or action like 'mapping.%' or action like 'library.%' or action like 'alert.%' or action like 'config.%'
                                     or action in ('workspace.applied', 'workspace.rolled_back', 'backup.restored', 'git.enabled'))
            order by id limit 500
            """, new { afterId })).ToList();
    }

    public async Task<long> LastAuditIdAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteScalarAsync<long?>("select max(id) from audit_log") ?? 0;
    }

    /// <summary>Runs <paramref name="work"/> while holding this tenant's Git lock (a database advisory lock), so only one server commits at a time. False when another server holds it.</summary>
    public async Task<bool> WithLockAsync(Guid tenantId, Func<Task> work, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var t = tenantId.ToString();
        if (!await c.ExecuteScalarAsync<bool>("select pg_try_advisory_lock(hashtext('nb-git'), hashtext(@t))", new { t })) return false;
        try { await work(); }
        finally { await c.ExecuteAsync("select pg_advisory_unlock(hashtext('nb-git'), hashtext(@t))", new { t }); }
        return true;
    }

    public async Task RecordAsync(Guid tenantId, long lastAuditId, string? commit, string error, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update git_state set last_audit_id=greatest(last_audit_id, @lastAuditId), last_commit=coalesce(@commit, last_commit), last_error=@error, last_sync_at=now() where tenant_id=@tenantId",
            new { tenantId, lastAuditId, commit, error });
    }
}
