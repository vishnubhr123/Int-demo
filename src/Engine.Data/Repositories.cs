using Dapper;
using Engine.Core;
using Npgsql;

namespace Engine.Data;

public sealed class TenantRow
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    public string Slug { get; set; } = "";
    public bool Enabled { get; set; }
    public DateTime CreatedAt { get; set; }
}

public sealed class UserRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public string Email { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public string Role { get; set; } = "";
    public bool Enabled { get; set; }
    public bool MustChangePassword { get; set; }
    public int FailedAttempts { get; set; }
    public DateTime? LockedUntil { get; set; }
    public DateTime? LastLoginAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public string FirstName { get; set; } = "";
    public string LastName { get; set; } = "";
    public string Phone { get; set; } = "";
    public string Organization { get; set; } = "";
    public string Description { get; set; } = "";
    /// <summary>Two-step sign-in: the encrypted authenticator secret, and whether it is switched on.</summary>
    public string? TotpSecret { get; set; }
    public bool TotpEnabled { get; set; }
    /// <summary>Set for partner portal users: the trading partner they belong to. Staff users have none.</summary>
    public Guid? PartnerId { get; set; }
}

public sealed class ChannelRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    public bool Enabled { get; set; }
    public string Config { get; set; } = "{}";
    public int Revision { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    /// <summary>Folder-like group shown on the Channels and Dashboard pages (Mirth channel groups).</summary>
    public string GroupName { get; set; } = "";
    public string[] Tags { get; set; } = [];
    /// <summary>Source stopped by a person; destinations keep delivering what is queued.</summary>
    public bool Paused { get; set; }
    /// <summary>"Current" statistics count from here (Clear statistics).</summary>
    public DateTime? StatsResetAt { get; set; }
    public ChannelConfig ParseConfig() => ChannelConfig.FromJson(Config);
}

public sealed class ChannelVersionRow
{
    public int Revision { get; set; }
    public string Config { get; set; } = "{}";
    public string ChangedBy { get; set; } = "";
    public DateTime ChangedAt { get; set; }
}

public sealed class MessageRow
{
    public Guid Id { get; set; }
    public Guid ChannelId { get; set; }
    public string? ChannelName { get; set; }
    public DateTime ReceivedAt { get; set; }
    public DateTime? ProcessedAt { get; set; }
    public string Status { get; set; } = "";
    public string? CorrelationId { get; set; }
    public string SourceMap { get; set; } = "{}";
    public string? Error { get; set; }
    public Guid? OriginalMessageId { get; set; }
    /// <summary>Custom metadata columns of the channel (JSON object).</summary>
    public string Metadata { get; set; } = "{}";
}

public sealed class DestinationRow
{
    public Guid Id { get; set; }
    public string DestinationName { get; set; } = "";
    public string Status { get; set; } = "";
    public int Attempts { get; set; }
    public DateTime NextAttemptAt { get; set; }
    public string? LastError { get; set; }
    public string Payload { get; set; } = "";
    public DateTime? SentAt { get; set; }
    /// <summary>What the destination's system answered (after the response transformer).</summary>
    public string? Response { get; set; }
    /// <summary>The channel map when the destination was queued (JSON).</summary>
    public string? SentContent { get; set; }
    public string? SentName { get; set; }
    public string? Map { get; set; }
    public DateTime? CreatedAt { get; set; }
}
/// <summary>One connector row of a message in the message browser (no content).</summary>
public sealed class ConnectorSummary
{
    public Guid Id { get; set; }
    public Guid MessageId { get; set; }
    public string DestinationName { get; set; } = "";
    public string Status { get; set; } = "";
    public int Attempts { get; set; }
    public string? LastError { get; set; }
    public DateTime? SentAt { get; set; }
    public DateTime? CreatedAt { get; set; }
}

public sealed class DueDestination
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public Guid MessageId { get; set; }
    public Guid ChannelId { get; set; }
    public string DestinationName { get; set; } = "";
    public string Payload { get; set; } = "";
    public int Attempts { get; set; }
    public string Map { get; set; } = "{}";
    public string SourceMap { get; set; } = "{}";
    /// <summary>Set by the dispatcher after sending; stored with the SENT status.</summary>
    public string? Response { get; set; }
    /// <summary>Set by the dispatcher when the destination's template made the sent content differ from the payload.</summary>
    public string? SentContent { get; set; }
    /// <summary>Set by the dispatcher: the name of the file a file-type destination wrote.</summary>
    public string? SentName { get; set; }
}

public sealed class AuditRow
{
    public long Id { get; set; }
    public string UserEmail { get; set; } = "";
    public string Action { get; set; } = "";
    public string EntityType { get; set; } = "";
    public string EntityId { get; set; } = "";
    public string Detail { get; set; } = "{}";
    public string Ip { get; set; } = "";
    public DateTime At { get; set; }
    /// <summary>Set when the action was done with break-glass access.</summary>
    public Guid? BreakGlassId { get; set; }
}

public sealed record NewDestination(string Name, string Status, string Payload, string MapJson);

public sealed class MessageQuery
{
    public Guid? ChannelId { get; set; }
    public string? Status { get; set; }
    public string? Text { get; set; }
    public DateTime? From { get; set; }
    public DateTime? To { get; set; }
    public int Limit { get; set; } = 50;
    public int Offset { get; set; }
    /// <summary>received, status, channel or reference</summary>
    public string? Sort { get; set; }
    public bool Desc { get; set; } = true;
    /// <summary>Channels the current user may not see.</summary>
    public Guid[]? ExcludeChannels { get; set; }
    public string? MetaKey { get; set; }
    public string? MetaValue { get; set; }
}

public sealed class TenantRepo(Db db)
{
    public async Task<List<TenantRow>> ListAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<TenantRow>("select * from tenants order by name")).ToList();
    }

    public async Task<TenantRow?> GetAsync(Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return await c.QuerySingleOrDefaultAsync<TenantRow>("select * from tenants where id=@id", new { id });
    }

    public async Task<TenantRow?> GetBySlugAsync(string slug, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return await c.QuerySingleOrDefaultAsync<TenantRow>("select * from tenants where slug=@slug", new { slug });
    }

    public async Task<TenantRow> CreateAsync(string name, string slug, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return await c.QuerySingleAsync<TenantRow>(
            "insert into tenants(name, slug) values (@name, @slug) returning *", new { name, slug });
    }

    public async Task SetEnabledAsync(Guid id, bool enabled, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync("update tenants set enabled=@enabled where id=@id", new { id, enabled });
    }
}

public sealed class UserRepo(Db db)
{
    public async Task<UserRow?> FindByEmailAsync(string email, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return await c.QuerySingleOrDefaultAsync<UserRow>("select * from users where lower(email)=lower(@email)", new { email });
    }

    public async Task<UserRow?> GetAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<UserRow>("select * from users where id=@id", new { id });
    }

    public async Task<List<UserRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        // staff users only; partner portal users are managed on the partner
        return (await c.QueryAsync<UserRow>("select * from users where partner_id is null order by email")).ToList();
    }

    /// <summary>A partner portal user (role Partner, must change the password and set up two-step sign-in).</summary>
    public async Task<UserRow> CreatePartnerUserAsync(Guid tenantId, Guid partnerId, string email, string displayName, string passwordHash, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleAsync<UserRow>(
            """
            insert into users(tenant_id, email, display_name, password_hash, role, must_change_password, partner_id)
            values (@tenantId, @email, @displayName, @passwordHash, 'Partner', true, @partnerId) returning *
            """, new { tenantId, email, displayName, passwordHash, partnerId });
    }
    public async Task<List<UserRow>> PartnerUsersAsync(Guid tenantId, Guid partnerId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<UserRow>("select * from users where partner_id = @partnerId order by email", new { partnerId })).ToList();
    }
    public async Task<UserRow> CreateAsync(Guid tenantId, string email, string displayName, string passwordHash, string role, bool mustChange, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleAsync<UserRow>(
            """
            insert into users(tenant_id, email, display_name, password_hash, role, must_change_password)
            values (@tenantId, @email, @displayName, @passwordHash, @role, @mustChange) returning *
            """, new { tenantId, email, displayName, passwordHash, role, mustChange });
    }

    public async Task UpdateAsync(Guid tenantId, Guid id, string displayName, string role, bool enabled, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update users set display_name=@displayName, role=@role, sessions_valid_after = case when enabled and not @enabled then now() else sessions_valid_after end, enabled=@enabled where id=@id",
            new { id, displayName, role, enabled });
    }

    public async Task SetPasswordAsync(Guid tenantId, Guid id, string hash, bool mustChange, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync(
            "update users set password_hash=@hash, must_change_password=@mustChange, failed_attempts=0, locked_until=null where id=@id",
            new { id, hash, mustChange });
    }

    public async Task RegisterFailureAsync(Guid id, int maxAttempts, TimeSpan lockFor, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync(
            """
            update users set failed_attempts = failed_attempts + 1,
                locked_until = case when failed_attempts + 1 >= @maxAttempts then now() + @lockFor else locked_until end
            where id=@id
            """, new { id, maxAttempts, lockFor });
    }

    public async Task RegisterSuccessAsync(Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync("update users set failed_attempts=0, locked_until=null, last_login_at=now() where id=@id", new { id });
    }

    public async Task<int> CountAdminsAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteScalarAsync<int>("select count(*) from users where role in ('TenantAdmin','SuperAdmin') and enabled");
    }
}

public sealed class ChannelRepo(Db db)
{
    public async Task<List<ChannelRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ChannelRow>("select id, tenant_id, name, description, enabled, config::text as config, revision, created_at, updated_at, group_name, tags, paused, stats_reset_at from channels order by name")).ToList();
    }

    public async Task<ChannelRow?> GetAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<ChannelRow>(
            "select id, tenant_id, name, description, enabled, config::text as config, revision, created_at, updated_at, group_name, tags, paused, stats_reset_at from channels where id=@id", new { id });
    }

    public async Task<List<ChannelRow>> ListEnabledAllTenantsAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<ChannelRow>(
            "select id, tenant_id, name, description, enabled, config::text as config, revision, created_at, updated_at, group_name, tags, paused, stats_reset_at from channels where enabled")).ToList();
    }

    public async Task<ChannelRow> CreateAsync(Guid tenantId, string name, string description, ChannelConfig cfg, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var row = await c.QuerySingleAsync<ChannelRow>(
            """
            insert into channels(tenant_id, name, description, config) values (@tenantId, @name, @description, @cfg::jsonb)
            returning id, tenant_id, name, description, enabled, config::text as config, revision, created_at, updated_at, group_name, tags, paused, stats_reset_at
            """, new { tenantId, name, description, cfg = cfg.ToStorageJson() }, tx);
        await c.ExecuteAsync(
            "insert into channel_versions(tenant_id, channel_id, revision, config, changed_by) values (@tenantId, @id, 1, @cfg::jsonb, @by)",
            new { tenantId, id = row.Id, cfg = cfg.ToStorageJson(), by }, tx);
        await tx.CommitAsync(ct);
        return row;
    }

    public async Task<ChannelRow?> UpdateAsync(Guid tenantId, Guid id, string name, string description, ChannelConfig cfg, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var row = await c.QuerySingleOrDefaultAsync<ChannelRow>(
            """
            update channels set name=@name, description=@description, config=@cfg::jsonb, revision=revision+1, updated_at=now()
            where id=@id
            returning id, tenant_id, name, description, enabled, config::text as config, revision, created_at, updated_at, group_name, tags, paused, stats_reset_at
            """, new { id, name, description, cfg = cfg.ToStorageJson() }, tx);
        if (row is null) return null;
        await c.ExecuteAsync(
            "insert into channel_versions(tenant_id, channel_id, revision, config, changed_by) values (@tenantId, @id, @rev, @cfg::jsonb, @by)",
            new { tenantId, id, rev = row.Revision, cfg = cfg.ToStorageJson(), by }, tx);
        await tx.CommitAsync(ct);
        return row;
    }

    public async Task SetEnabledAsync(Guid tenantId, Guid id, bool enabled, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update channels set enabled=@enabled where id=@id", new { id, enabled });
    }

    public async Task<bool> DeleteAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from channels where id=@id", new { id }) > 0;
    }

    public async Task<List<ChannelVersionRow>> VersionsAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ChannelVersionRow>(
            "select revision, config::text as config, changed_by, changed_at from channel_versions where channel_id=@id order by revision desc limit 100", new { id })).ToList();
    }
}

public sealed class MessageRepo(Db db, IBlobStore? blobs = null, BlobOptions? blobOptions = null)
{
    public async Task<Guid> CreateAsync(Guid tenantId, Guid channelId, string? correlationId,
        IReadOnlyDictionary<string, string> sourceMap, string content, Guid? originalId, CancellationToken ct = default, string? dedupKey = null, Guid? partnerId = null)
    {
        var id = Guid.NewGuid();
        var track = ProcessTracking.IsDocument(content);
        content = await Blob.PackAsync(blobs, blobOptions, tenantId, content, ct);
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        // one round trip: both inserts run as a single batch (an implicit transaction)
        await using var batch = new NpgsqlBatch(c);
        var m = new NpgsqlBatchCommand("insert into messages(id, tenant_id, channel_id, status, correlation_id, source_map, original_message_id, dedup_key, partner_id) values ($1, $2, $3, 'RECEIVED', $4, $5::jsonb, $6, $7, $8)");
        m.Parameters.AddWithValue(id); m.Parameters.AddWithValue(tenantId); m.Parameters.AddWithValue(channelId);
        m.Parameters.Add(new NpgsqlParameter { Value = (object?)correlationId ?? DBNull.Value, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Text });
        m.Parameters.Add(new NpgsqlParameter { Value = System.Text.Json.JsonSerializer.Serialize(sourceMap), NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Text });
        m.Parameters.Add(new NpgsqlParameter { Value = (object?)originalId ?? DBNull.Value, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Uuid });
        m.Parameters.Add(new NpgsqlParameter { Value = (object?)dedupKey ?? DBNull.Value, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Text });
        m.Parameters.Add(new NpgsqlParameter { Value = (object?)partnerId ?? DBNull.Value, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Uuid });
        batch.BatchCommands.Add(m);
        var mc = new NpgsqlBatchCommand("insert into message_content(message_id, tenant_id, kind, content) values ($1, $2, 'raw', $3)");
        mc.Parameters.AddWithValue(id); mc.Parameters.AddWithValue(tenantId); mc.Parameters.Add(new NpgsqlParameter { Value = content, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Text });
        batch.BatchCommands.Add(mc);
        if (track)
        {
            // business process tracking reads X12 documents later, from this outbox (same transaction, so nothing is lost)
            var ob = new NpgsqlBatchCommand("insert into process_outbox(tenant_id, message_id, direction) values ($1, $2, 'in')");
            ob.Parameters.AddWithValue(tenantId); ob.Parameters.AddWithValue(id);
            batch.BatchCommands.Add(ob);
        }
        try { await batch.ExecuteNonQueryAsync(ct); }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation && ex.ConstraintName == "ux_messages_dedup")
        {
            // the same file was already taken in (for example by a node that stopped before moving it)
            await using var c2 = await db.OpenTenantAsync(tenantId, ct);
            var existing = await c2.ExecuteScalarAsync<Guid>("select id from messages where channel_id = @channelId and dedup_key = @dedupKey", new { channelId, dedupKey });
            throw new DuplicateMessageException(existing);
        }
        return id;
    }

    public async Task CompleteAsync(Guid tenantId, Guid messageId, string? transformed, string status, string? error,
        IReadOnlyList<NewDestination> dests, CancellationToken ct = default, IReadOnlyDictionary<string, string>? extraContent = null)
    {
        // large bodies go to the blob store first, so the database transaction stays small
        if (transformed is not null) transformed = await Blob.PackAsync(blobs, blobOptions, tenantId, transformed, ct);
        if (extraContent is not null)
        {
            var packed = new Dictionary<string, string>();
            foreach (var (k, v) in extraContent) packed[k] = await Blob.PackAsync(blobs, blobOptions, tenantId, v, ct);
            extraContent = packed;
        }
        var packedDests = new List<NewDestination>();
        foreach (var d0 in dests) packedDests.Add(d0 with { Payload = await Blob.PackAsync(blobs, blobOptions, tenantId, d0.Payload, ct) });
        dests = packedDests;
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var batch = new NpgsqlBatch(c);
        void Content(string kind, string content)
        {
            var cmd = new NpgsqlBatchCommand("insert into message_content(message_id, tenant_id, kind, content) values ($1, $2, $3, $4) on conflict (message_id, kind) do update set content = excluded.content");
            cmd.Parameters.AddWithValue(messageId); cmd.Parameters.AddWithValue(tenantId);
            cmd.Parameters.Add(new NpgsqlParameter { Value = kind, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Text });
            cmd.Parameters.Add(new NpgsqlParameter { Value = content, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Text });
            batch.BatchCommands.Add(cmd);
        }
        if (transformed is not null) Content("transformed", transformed);
        if (extraContent is not null) foreach (var (kind, content) in extraContent) Content(kind, content);
        var seq = 0;
        foreach (var d in dests)
        {
            var cmd = new NpgsqlBatchCommand("insert into message_destinations(tenant_id, message_id, destination_name, status, payload, map, seq) values ($1, $2, $3, $4, $5, $6::jsonb, $7)");
            cmd.Parameters.AddWithValue(tenantId); cmd.Parameters.AddWithValue(messageId);
            cmd.Parameters.Add(new NpgsqlParameter { Value = d.Name, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Text });
            cmd.Parameters.Add(new NpgsqlParameter { Value = d.Status, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Text });
            cmd.Parameters.Add(new NpgsqlParameter { Value = d.Payload, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Text });
            cmd.Parameters.Add(new NpgsqlParameter { Value = d.MapJson, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Text });
            cmd.Parameters.Add(new NpgsqlParameter { Value = seq++, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Integer });
            batch.BatchCommands.Add(cmd);
        }
        var upd = new NpgsqlBatchCommand("update messages set status=$1, error=$2, processed_at=now() where id=$3");
        upd.Parameters.Add(new NpgsqlParameter { Value = status, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Text });
        upd.Parameters.Add(new NpgsqlParameter { Value = (object?)error ?? DBNull.Value, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Text });
        upd.Parameters.AddWithValue(messageId);
        batch.BatchCommands.Add(upd);
        await batch.ExecuteNonQueryAsync(ct);   // one round trip, one implicit transaction
    }

    /// <summary>The destination rows (no content) of the given messages, for the message browser.</summary>
    public async Task<List<ConnectorSummary>> ConnectorsAsync(Guid tenantId, IReadOnlyCollection<Guid> messageIds, CancellationToken ct = default)
    {
        if (messageIds.Count == 0) return [];
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ConnectorSummary>(
            "select id, message_id, destination_name, status, attempts, last_error, sent_at, created_at from message_destinations where message_id = any(@ids) order by message_id, seq, created_at",
            new { ids = messageIds.ToArray() })).ToList();
    }
    public async Task<(List<MessageRow> Items, long Total)> SearchAsync(Guid tenantId, MessageQuery q, CancellationToken ct = default)
    {
        var where = new List<string> { "1=1" };
        var p = new DynamicParameters();
        if (q.ChannelId is { } ch) { where.Add("m.channel_id=@ch"); p.Add("ch", ch); }
        if (q.ExcludeChannels is { Length: > 0 } ex) { where.Add("not (m.channel_id = any(@ex))"); p.Add("ex", ex); }
        // one status or a comma list (RECEIVED,ERROR)
        if (!string.IsNullOrWhiteSpace(q.Status)) { where.Add("m.status = any(@st)"); p.Add("st", q.Status.ToUpperInvariant().Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)); }
        if (q.From is { } f) { where.Add("m.received_at>=@f"); p.Add("f", f); }
        if (!string.IsNullOrWhiteSpace(q.MetaKey) && !string.IsNullOrWhiteSpace(q.MetaValue))
        {
            // custom metadata column search (Mirth: custom metadata columns in the message browser)
            where.Add("m.metadata->>@mk ilike @mv");
            p.Add("mk", q.MetaKey.Trim()); p.Add("mv", "%" + q.MetaValue.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%");
        }
        if (q.To is { } t) { where.Add("m.received_at<=@t"); p.Add("t", t); }
        if (!string.IsNullOrWhiteSpace(q.Text))
        {
            where.Add("(m.correlation_id ilike @txt or m.id::text = @exact or exists (select 1 from message_content mc where mc.message_id=m.id and mc.content ilike @txt))");
            p.Add("txt", "%" + q.Text.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%");
            p.Add("exact", q.Text.Trim());
        }
        p.Add("limit", Math.Clamp(q.Limit, 1, 200));
        p.Add("offset", Math.Max(0, q.Offset));
        var w = string.Join(" and ", where);
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var total = await c.ExecuteScalarAsync<long>($"select count(*) from messages m where {w}", p);
        var items = (await c.QueryAsync<MessageRow>(
            $"""
            select m.id, m.channel_id, ch.name as channel_name, m.received_at, m.processed_at, m.status, m.correlation_id,
                   m.source_map::text as source_map, m.error, m.original_message_id, m.metadata::text as metadata
            from messages m join channels ch on ch.id=m.channel_id
            where {w} order by {OrderBy(q)} limit @limit offset @offset
            """, p)).ToList();
        return (items, total);
    }

    private static string OrderBy(MessageQuery q)
    {
        var col = (q.Sort ?? "received").ToLowerInvariant() switch
        {
            "status" => "m.status", "channel" => "ch.name", "reference" => "m.correlation_id", _ => "m.received_at"
        };
        return $"{col} {(q.Desc ? "desc" : "asc")}, m.id";
    }

    public async Task<Dictionary<string, long>> StatusCountsAsync(Guid tenantId, Guid? channelId, Guid[]? exclude = null, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var rows = await c.QueryAsync<(string Status, long N)>("select status, count(*) from messages where (@channelId::uuid is null or channel_id=@channelId) and not (channel_id = any(@exclude)) group by 1", new { channelId, exclude = exclude ?? [] });
        return rows.ToDictionary(r => r.Status, r => r.N);
    }

    public async Task<(MessageRow? Message, Dictionary<string, string> Content, List<DestinationRow> Destinations)> GetAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var m = await c.QuerySingleOrDefaultAsync<MessageRow>(
            """
            select m.id, m.channel_id, ch.name as channel_name, m.received_at, m.processed_at, m.status, m.correlation_id,
                   m.source_map::text as source_map, m.error, m.original_message_id, m.metadata::text as metadata
            from messages m join channels ch on ch.id=m.channel_id where m.id=@id
            """, new { id });
        if (m is null) return (null, new(), new());
        var content = new Dictionary<string, string>();
        foreach (var x in await c.QueryAsync<(string Kind, string Content)>("select kind, content from message_content where message_id=@id", new { id }))
            content[x.Kind] = await Blob.UnpackAsync(blobs, tenantId, x.Content, ct);
        var dests = (await c.QueryAsync<DestinationRow>(
            "select id, destination_name, status, attempts, next_attempt_at, last_error, payload, sent_at, response, map::text as map, created_at, sent_content, sent_name from message_destinations where message_id=@id order by seq, created_at", new { id })).ToList();
        foreach (var d in dests)
        {
            d.Payload = await Blob.UnpackAsync(blobs, tenantId, d.Payload, ct);
            if (d.Response is not null) d.Response = await Blob.UnpackAsync(blobs, tenantId, d.Response, ct);
            if (d.SentContent is not null) d.SentContent = await Blob.UnpackAsync(blobs, tenantId, d.SentContent, ct);
        }
        return (m, content, dests);
    }

    public async Task<bool> RequeueDestinationAsync(Guid tenantId, Guid messageId, Guid destinationId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var n = await c.ExecuteAsync(
            "update message_destinations set status='QUEUED', attempts=0, next_attempt_at=now(), locked_until=null, last_error=null where id=@destinationId and message_id=@messageId and status in ('ERROR','SENT','RETRY')",
            new { destinationId, messageId }, tx);
        if (n > 0) await c.ExecuteAsync("update messages set status='QUEUED' where id=@messageId", new { messageId }, tx);
        await tx.CommitAsync(ct);
        return n > 0;
    }

    public async Task<Dictionary<(Guid ChannelId, string Status), long>> CountsAsync(Guid tenantId, DateTime since, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var rows = await c.QueryAsync<(Guid ChannelId, string Status, long N)>(
            "select channel_id, status, count(*) from messages where received_at>=@since group by 1,2", new { since });
        return rows.ToDictionary(r => (r.ChannelId, r.Status), r => r.N);
    }

    // ---- dispatcher (system level) ----

    /// <summary>
    /// Fair share: first every tenant with due work gets up to its share of the batch (batch / tenants), then the rest
    /// of the batch goes to whoever still has work. Tenants over their delivery limit are left out. Still SKIP LOCKED,
    /// so several servers never take the same delivery.
    /// </summary>
    public async Task<List<DueDestination>> ClaimDueFairAsync(Guid[] channelIds, Guid[] tenants, Guid[] skipTenants, int limit, CancellationToken ct = default)
    {
        var ten = tenants.Except(skipTenants).ToArray();
        if (channelIds.Length == 0 || ten.Length == 0) return [];
        if (ten.Length == 1 && skipTenants.Length == 0) return await ClaimDueAsync(channelIds, limit, ct);
        var per = Math.Max(1, (int)Math.Ceiling(limit / (double)ten.Length));
        await using var c = await db.OpenSystemAsync(ct);
        var due = (await c.QueryAsync<DueDestination>(
            """
            with claimed as (
                update message_destinations d set status='SENDING', locked_until = now() + interval '5 minutes'
                from (
                    select x.id from unnest(@ten::uuid[]) t(tid) cross join lateral (
                        select md.id from message_destinations md join messages m on m.id = md.message_id
                        where md.tenant_id = t.tid and m.channel_id = any(@ids)
                          and ((md.status in ('QUEUED','RETRY') and md.next_attempt_at <= now())
                               or (md.status = 'SENDING' and md.locked_until < now()))
                        order by md.next_attempt_at limit @per
                        for update of md skip locked
                    ) x
                ) x
                where d.id = x.id
                returning d.id, d.tenant_id, d.message_id, d.destination_name, d.payload, d.attempts, d.map
            )
            select c.id, c.tenant_id, c.message_id, m.channel_id, c.destination_name, c.payload, c.attempts,
                   c.map::text as map, m.source_map::text as source_map
            from claimed c join messages m on m.id = c.message_id
            """, new { ids = channelIds, ten, per })).ToList();
        foreach (var d in due) d.Payload = await Blob.UnpackAsync(blobs, d.TenantId, d.Payload, ct);
        // the rest of the batch for whoever still has work (a tenant alone still fills the batch); those come unpacked
        if (due.Count < limit) due.AddRange(await ClaimDueAsync(channelIds, limit - due.Count, ct, ten));
        return due;
    }
    /// <summary>Puts claimed deliveries back (for example when their tenant is over its delivery limit).</summary>
    public async Task ReleaseClaimedAsync(IReadOnlyCollection<Guid> ids, TimeSpan delay, CancellationToken ct = default)
    {
        if (ids.Count == 0) return;
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync("update message_destinations set status = case when attempts > 0 then 'RETRY' else 'QUEUED' end, locked_until = null, next_attempt_at = now() + make_interval(secs => @s) where id = any(@ids) and status = 'SENDING'",
            new { ids = ids.ToArray(), s = delay.TotalSeconds });
    }
    public async Task<List<DueDestination>> ClaimDueAsync(Guid[] channelIds, int limit, CancellationToken ct = default, Guid[]? onlyTenants = null)
    {
        if (channelIds.Length == 0) return [];
        await using var c = await db.OpenSystemAsync(ct);
        var due = (await c.QueryAsync<DueDestination>(
            """
            with claimed as (
                update message_destinations d set status='SENDING', locked_until = now() + interval '5 minutes'
                from (
                    select md.id from message_destinations md join messages m on m.id = md.message_id
                    where m.channel_id = any(@ids) and (@only::uuid[] is null or md.tenant_id = any(@only))
                      and ((md.status in ('QUEUED','RETRY') and md.next_attempt_at <= now())
                           or (md.status = 'SENDING' and md.locked_until < now()))
                    order by md.next_attempt_at limit @limit
                    for update of md skip locked
                ) x
                where d.id = x.id
                returning d.id, d.tenant_id, d.message_id, d.destination_name, d.payload, d.attempts, d.map
            )
            select c.id, c.tenant_id, c.message_id, m.channel_id, c.destination_name, c.payload, c.attempts,
                   c.map::text as map, m.source_map::text as source_map
            from claimed c join messages m on m.id = c.message_id
            """, new { ids = channelIds, limit, only = onlyTenants })).ToList();
        foreach (var d in due) d.Payload = await Blob.UnpackAsync(blobs, d.TenantId, d.Payload, ct);
        return due;
    }

    /// <summary>Marks many deliveries as sent with two statements instead of two per message.</summary>
    public async Task MarkSentBatchAsync(IReadOnlyCollection<DueDestination> sent, CancellationToken ct = default)
    {
        if (sent.Count == 0) return;
        await using var c = await db.OpenSystemAsync(ct);
        var ids = sent.Select(d => d.Id).ToArray();
        var messageIds = sent.Select(d => d.MessageId).Distinct().ToArray();
        await using var tx = await c.BeginTransactionAsync(ct);
        await c.ExecuteAsync("update message_destinations set status='SENT', sent_at=now(), attempts=attempts+1, locked_until=null, last_error=null where id = any(@ids)", new { ids }, tx);
        var withResponse = sent.Where(d => d.Response is not null).ToList();
        if (withResponse.Count > 0)
        {
            var packed = new List<string>();
            foreach (var d in withResponse) packed.Add(await Blob.PackAsync(blobs, blobOptions, d.TenantId, d.Response!, ct));
            await c.ExecuteAsync("update message_destinations d set response = x.r from unnest(@rids, @resp) as x(id, r) where d.id = x.id",
                new { rids = withResponse.Select(d => d.Id).ToArray(), resp = packed.ToArray() }, tx);
        }
        var withName = sent.Where(d => d.SentName is not null).ToList();
        if (withName.Count > 0)
            await c.ExecuteAsync("update message_destinations d set sent_name = x.n from unnest(@nids, @names) as x(id, n) where d.id = x.id",
                new { nids = withName.Select(d => d.Id).ToArray(), names = withName.Select(d => d.SentName!).ToArray() }, tx);
        var withSent = sent.Where(d => d.SentContent is not null).ToList();
        if (withSent.Count > 0)
        {
            var packed = new List<string>();
            foreach (var d in withSent) packed.Add(await Blob.PackAsync(blobs, blobOptions, d.TenantId, d.SentContent!, ct));
            await c.ExecuteAsync("update message_destinations d set sent_content = x.s from unnest(@sids, @sc) as x(id, s) where d.id = x.id",
                new { sids = withSent.Select(d => d.Id).ToArray(), sc = packed.ToArray() }, tx);
        }
        await c.ExecuteAsync(ReleaseWaiting, new { messageIds }, tx);
        var tracked = sent.Where(d => ProcessTracking.IsDocument(d.Payload)).ToList();
        if (tracked.Count > 0)
            await c.ExecuteAsync("insert into process_outbox(tenant_id, message_id, destination_id, direction) select * from unnest(@t, @m, @d, @dir)",
                new { t = tracked.Select(d => d.TenantId).ToArray(), m = tracked.Select(d => d.MessageId).ToArray(), d = tracked.Select(d => d.Id).ToArray(), dir = tracked.Select(_ => "out").ToArray() }, tx);
        await c.ExecuteAsync(
            """
            update messages m set processed_at = now(), status = case
                when m.error is not null then 'ERROR'
                when exists (select 1 from message_destinations where message_id=m.id and status='ERROR') then 'ERROR'
                when exists (select 1 from message_destinations where message_id=m.id and status in ('QUEUED','RETRY','SENDING','WAITING')) then 'QUEUED'
                when exists (select 1 from message_destinations where message_id=m.id and status='SENT') then 'SENT'
                else 'FILTERED' end
            where m.id = any(@messageIds)
            """, new { messageIds }, tx);
        await tx.CommitAsync(ct);
    }
    /// <summary>"Wait for previous destination": a waiting delivery is queued once every delivery before it is sent or filtered.</summary>
    private const string ReleaseWaiting = """
        update message_destinations w set status='QUEUED', next_attempt_at=now()
        where w.message_id = any(@messageIds) and w.status='WAITING'
          and not exists (select 1 from message_destinations p where p.message_id=w.message_id and p.seq < w.seq and p.status not in ('SENT','FILTERED'))
        """;

    /// <summary>Where one delivery stands (used by a source that responds with that destination).</summary>
    public async Task<(string Status, string? Response, string? Error)?> DestinationOutcomeAsync(Guid tenantId, Guid messageId, string name, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var r = await c.QuerySingleOrDefaultAsync<(string Status, string? Response, string? Error)?>(
            "select status, response, last_error from message_destinations where message_id=@messageId and destination_name=@name limit 1", new { messageId, name });
        if (r is { Response: { } resp } x) return (x.Status, await Blob.UnpackAsync(blobs, tenantId, resp, ct), x.Error);
        return r;
    }

    public async Task SetMetadataAsync(Guid tenantId, Guid messageId, string json, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update messages set metadata=@json::jsonb where id=@messageId", new { messageId, json });
    }

    public async Task MarkSentAsync(DueDestination d, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync(
            "update message_destinations set status='SENT', sent_at=now(), attempts=attempts+1, locked_until=null, last_error=null where id=@id", new { d.Id });
        await c.ExecuteAsync(ReleaseWaiting, new { messageIds = new[] { d.MessageId } });
        await RecomputeAsync(c, d.MessageId);
    }

    public async Task MarkFailedAsync(DueDestination d, string error, bool final, DateTime nextAttempt, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync(
            """
            update message_destinations set status=@status, attempts=attempts+1, last_error=@error, next_attempt_at=@next, locked_until=null, failed_at = case when @status = 'ERROR' then now() else failed_at end
            where id=@id
            """, new { d.Id, status = final ? DestStatus.Error : DestStatus.Retry, error = error.Length > 8000 ? error[..8000] : error, next = nextAttempt });
        if (final)
            // a chain stops at a destination that failed for good: the ones waiting behind it are not sent
            await c.ExecuteAsync(
                """
                update message_destinations w set status='ERROR', last_error = 'Not sent: ' || @name || ' (an earlier destination) failed.'
                where w.message_id=@mid and w.status='WAITING' and w.seq > (select seq from message_destinations where id=@id)
                """, new { mid = d.MessageId, d.Id, name = d.DestinationName });
        await RecomputeAsync(c, d.MessageId);
    }

    private static Task RecomputeAsync(NpgsqlConnection c, Guid messageId) => c.ExecuteAsync(
        """
        update messages m set processed_at = now(), status = case
            when m.error is not null then 'ERROR'
            when exists (select 1 from message_destinations where message_id=m.id and status='ERROR') then 'ERROR'
            when exists (select 1 from message_destinations where message_id=m.id and status in ('QUEUED','RETRY','SENDING','WAITING')) then 'QUEUED'
            when exists (select 1 from message_destinations where message_id=m.id and status='SENT') then 'SENT'
            else 'FILTERED' end
        where m.id=@messageId
        """, new { messageId });

    public async Task<int> PruneAsync(int retentionDays, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return await c.ExecuteAsync(
            $"delete from messages m where m.received_at < now() - make_interval(days => @d) and m.status in ('SENT','FILTERED','PROCESSED','ERROR','REJECTED') and not {LegalHoldRepo.HeldSql("m")}",
            new { d = retentionDays });
    }
}

public sealed class AuditRepo(Db db)
{
    public async Task WriteAsync(Guid tenantId, Guid? userId, string email, string action, string entityType, string entityId, object? detail, string ip, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync(
            """
            insert into audit_log(tenant_id, user_id, user_email, action, entity_type, entity_id, detail, ip, break_glass_id)
            values (@tenantId, @userId, @email, @action, @entityType, @entityId, @detail::jsonb, @ip, @bg)
            """, new
            {
                tenantId, userId, email, action, entityType, entityId, ip, bg = AuditContext.BreakGlass,
                detail = System.Text.Json.JsonSerializer.Serialize(detail ?? new { })
            });
    }

    public async Task<List<AuditRow>> ListAsync(Guid tenantId, int limit, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<AuditRow>(
            "select id, user_email, action, entity_type, entity_id, detail::text as detail, ip, at, break_glass_id from audit_log order by at desc limit @limit",
            new { limit = Math.Clamp(limit, 1, 500) })).ToList();
    }
}

public sealed class DuplicateMessageException(Guid existingId) : Exception("This message was already received.")
{
    public Guid ExistingId { get; } = existingId;
}
