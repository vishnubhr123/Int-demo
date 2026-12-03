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

public sealed class DestinationStats
{
    public Guid ChannelId { get; set; }
    public string ChannelName { get; set; } = "";
    public string DestinationName { get; set; } = "";
    public long Sent { get; set; }
    public long Failed { get; set; }
    public long Waiting { get; set; }
    public double? AvgSeconds { get; set; }
    public double? P95Seconds { get; set; }
    public double? OldestWaitingMinutes { get; set; }
    public string? LastError { get; set; }
}
public sealed class ThroughputPoint
{
    public DateTime Minute { get; set; }
    public long Received { get; set; }
    public long Errors { get; set; }
}

/// <summary>Performance figures for the Health page: delivery time, backlog and failures per destination.</summary>
public sealed class HealthRepo(Db db)
{
    public async Task<List<DestinationStats>> DestinationsAsync(Guid tenantId, int minutes, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<DestinationStats>(
            """
            select m.channel_id, ch.name as channel_name, d.destination_name,
                   count(*) filter (where d.status='SENT' and d.sent_at > now() - make_interval(mins => @minutes)) as sent,
                   count(*) filter (where d.status='ERROR' and d.created_at > now() - make_interval(mins => @minutes)) as failed,
                   count(*) filter (where d.status in ('QUEUED','RETRY','SENDING')) as waiting,
                   avg(extract(epoch from d.sent_at - d.created_at)) filter (where d.status='SENT' and d.sent_at > now() - make_interval(mins => @minutes)) as avg_seconds,
                   percentile_cont(0.95) within group (order by extract(epoch from d.sent_at - d.created_at)) filter (where d.status='SENT' and d.sent_at > now() - make_interval(mins => @minutes)) as p95_seconds,
                   extract(epoch from now() - min(d.created_at) filter (where d.status in ('QUEUED','RETRY','SENDING'))) / 60.0 as oldest_waiting_minutes,
                   (array_agg(d.last_error order by d.created_at desc) filter (where d.last_error is not null and d.created_at > now() - make_interval(mins => @minutes)))[1] as last_error
            from message_destinations d
            join messages m on m.id = d.message_id
            join channels ch on ch.id = m.channel_id
            where d.status in ('QUEUED','RETRY','SENDING') or d.created_at > now() - make_interval(mins => @minutes)
            group by m.channel_id, ch.name, d.destination_name
            order by waiting desc, failed desc, ch.name, d.destination_name
            limit 500
            """, new { minutes })).ToList();
    }

    public async Task<List<ThroughputPoint>> ThroughputAsync(Guid tenantId, int minutes, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ThroughputPoint>(
            """
            select date_trunc('minute', received_at) as minute, count(*) as received, count(*) filter (where status='ERROR') as errors
            from messages where received_at > now() - make_interval(mins => @minutes)
            group by 1 order by 1
            """, new { minutes })).ToList();
    }
}
public sealed class ConfigValue
{
    public string Key { get; set; } = "";
    public string Value { get; set; } = "";
    public bool Secret { get; set; }
    public string Description { get; set; } = "";
    public string UpdatedBy { get; set; } = "";
    public DateTime UpdatedAt { get; set; }
}

/// <summary>
/// Per-tenant settings such as host names, folders and passwords that differ between test and production
/// (Mirth configuration map). Channels use them as {{cfg.KEY}}; scripts read configurationMap.get('KEY').
/// </summary>
public sealed class ConfigRepo(Db db)
{
    private readonly System.Collections.Concurrent.ConcurrentDictionary<Guid, (DateTime At, Dictionary<string, string> Map)> _cache = new();

    public async Task<List<ConfigValue>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ConfigValue>("select key, value, secret, description, updated_by, updated_at from config_values order by key")).ToList();
    }

    /// <summary>All values for one tenant, cached for 5 seconds so a change reaches running scripts quickly.</summary>
    public async Task<Dictionary<string, string>> MapAsync(Guid tenantId, CancellationToken ct = default)
    {
        if (_cache.TryGetValue(tenantId, out var hit) && DateTime.UtcNow - hit.At < TimeSpan.FromSeconds(5)) return hit.Map;
        var map = (await ListAsync(tenantId, ct)).ToDictionary(v => v.Key, v => v.Value, StringComparer.OrdinalIgnoreCase);
        _cache[tenantId] = (DateTime.UtcNow, map);
        return map;
    }

    public async Task SetAsync(Guid tenantId, ConfigValue v, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync(
            """
            insert into config_values(tenant_id, key, value, secret, description, updated_by) values (@tenantId, @Key, @Value, @Secret, @Description, @by)
            on conflict (tenant_id, key) do update set value = excluded.value, secret = excluded.secret, description = excluded.description, updated_by = excluded.updated_by, updated_at = now()
            """, new { tenantId, v.Key, v.Value, v.Secret, v.Description, by });
        _cache.TryRemove(tenantId, out _);
    }

    private const string StampSql = "count(*)::text || ':' || coalesce(extract(epoch from max(updated_at))::text, '')";
    /// <summary>Changes whenever a value is added, changed or removed.</summary>
    public async Task<string> StampAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var s = await c.ExecuteScalarAsync<string>($"select {StampSql} from config_values");
        return s == "0:" ? "" : s ?? "";
    }
    public async Task<Dictionary<Guid, string>> AllStampsAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<(Guid TenantId, string Stamp)>($"select tenant_id, {StampSql} from config_values group by tenant_id")).ToDictionary(x => x.TenantId, x => x.Stamp);
    }

    public async Task<bool> DeleteAsync(Guid tenantId, string key, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var n = await c.ExecuteAsync("delete from config_values where key = @key", new { key });
        _cache.TryRemove(tenantId, out _);
        return n > 0;
    }
}
/// <summary>
/// Makes sure a polling source (file, SFTP, FTP, database, API, S3, script) runs on only one node at a time,
/// so two servers never pick up the same file. A lease expires when its node stops renewing it.
/// </summary>
public sealed class LeaseRepo(Db db)
{
    public async Task<bool> TryAcquireAsync(Guid channelId, string node, TimeSpan ttl, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        var owner = await c.ExecuteScalarAsync<string?>(
            """
            insert into source_leases(channel_id, node, expires_at) values (@channelId, @node, now() + make_interval(secs => @secs))
            on conflict (channel_id) do update set node = excluded.node, expires_at = excluded.expires_at
            where source_leases.node = excluded.node or source_leases.expires_at < now()
            returning node
            """, new { channelId, node, secs = ttl.TotalSeconds });
        return owner == node;
    }
    public async Task ReleaseAsync(Guid channelId, string node, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync("delete from source_leases where channel_id = @channelId and node = @node", new { channelId, node });
    }
    public async Task<Dictionary<Guid, string>> OwnersAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<(Guid ChannelId, string Node)>("select channel_id, node from source_leases where expires_at > now()")).ToDictionary(x => x.ChannelId, x => x.Node);
    }
}
/// <summary>Sign-in requests waiting for the identity provider to answer. In the database so any node can finish the sign-in.</summary>
public sealed class SsoStateRepo(Db db)
{
    public async Task SaveAsync(string state, string verifier, string nonce, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync("delete from sso_pending where created_at < now() - interval '10 minutes'");
        await c.ExecuteAsync("insert into sso_pending(state, verifier, nonce) values (@state, @verifier, @nonce)", new { state, verifier, nonce });
    }
    /// <summary>Returns and removes the request, so a state can be used once.</summary>
    public async Task<(string Verifier, string Nonce)?> TakeAsync(string state, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        var row = await c.QuerySingleOrDefaultAsync<(string Verifier, string Nonce)?>(
            "delete from sso_pending where state = @state and created_at > now() - interval '10 minutes' returning verifier, nonce", new { state });
        return row;
    }
}