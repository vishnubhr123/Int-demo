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
        var list = (await c.QueryAsync<ConfigValue>("select key, value, secret, description, updated_by, updated_at from config_values order by key")).ToList();
        foreach (var v in list) v.Value = Engine.Core.SecretBox.Open(v.Value);
        return list;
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
            """, new { tenantId, v.Key, Value = v.Secret ? Engine.Core.SecretBox.Seal(v.Value) : v.Value, v.Secret, v.Description, by });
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
/// <summary>Channel group, tags, pause and statistics reset. None of these change the channel's revision.</summary>
public sealed class ChannelOpsRepo(Db db)
{
    public async Task<bool> OrganizeAsync(Guid tenantId, Guid id, string group, string[] tags, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("update channels set group_name=@group, tags=@tags where id=@id", new { id, group, tags }) > 0;
    }
    public async Task<bool> SetPausedAsync(Guid tenantId, Guid id, bool paused, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("update channels set paused=@paused where id=@id", new { id, paused }) > 0;
    }
    public async Task<bool> ResetStatsAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("update channels set stats_reset_at=now() where id=@id", new { id }) > 0;
    }
    public async Task<int> ResetAllStatsAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("update channels set stats_reset_at=now()");
    }
    /// <summary>Removes every stored message of a channel (Mirth "Remove All Messages").</summary>
    public async Task<int> RemoveMessagesAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        // messages under a legal hold stay
        return await c.ExecuteAsync($"delete from messages m where m.channel_id=@id and not {LegalHoldRepo.HeldSql("m")}", new { id }, commandTimeout: 300);
    }

    /// <summary>Per channel and status: since the channel's last statistics reset ("current") or everything still stored ("lifetime").</summary>
    public async Task<List<(Guid ChannelId, string Status, long N)>> StatsAsync(Guid tenantId, bool lifetime, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<(Guid, string, long)>(
            """
            select m.channel_id, m.status, count(*) from messages m join channels ch on ch.id = m.channel_id
            where @lifetime or ch.stats_reset_at is null or m.received_at >= ch.stats_reset_at
            group by 1, 2
            """, new { lifetime }, commandTimeout: 60)).ToList();
    }
}

public sealed class ServerSettings
{
    /// <summary>Shown in the top bar and the browser tab, for example "Production" or "Test".</summary>
    public string EnvironmentName { get; set; } = "";
    /// <summary>Colour of the environment bar, so people can tell production from test at a glance.</summary>
    public string EnvironmentColor { get; set; } = "#0f7b4f";
    /// <summary>Signs people out after this many idle minutes. 0 = never.</summary>
    public int AutoLogoutMinutes { get; set; }
    /// <summary>Text people must accept before signing in (Mirth login notification and consent).</summary>
    public string LoginNotice { get; set; } = "";
    public bool RequireConsent { get; set; }
    public string SmtpHost { get; set; } = "";
    public int SmtpPort { get; set; } = 587;
    public string SmtpSecurity { get; set; } = "starttls";
    public string SmtpUser { get; set; } = "";
    public string SmtpPassword { get; set; } = "";
    public string SmtpFrom { get; set; } = "";
    public int SmtpTimeoutSeconds { get; set; } = 20;
    /// <summary>Name used in error e-mails (${serverName}), for example "NexBridge Prod". Empty = the environment name, or "NexBridge".</summary>
    public string ServerName { get; set; } = "";
    /// <summary>Address of this console, for links in e-mails, for example https://nexbridge.example.com. Empty = no links.</summary>
    public string ConsoleUrl { get; set; } = "";
}

public sealed class TenantSettings
{
    /// <summary>Run for every channel of the tenant (Mirth global scripts). Language "mirth" or "javascript".</summary>
    public Engine.Core.ScriptConfig? GlobalDeploy { get; set; }
    public Engine.Core.ScriptConfig? GlobalUndeploy { get; set; }
    public Engine.Core.ScriptConfig? GlobalPreprocessor { get; set; }
    public Engine.Core.ScriptConfig? GlobalPostprocessor { get; set; }
    /// <summary>Users without the View PHI permission see healthcare content masked. Off by default.</summary>
    public bool MaskPhi { get; set; }
    /// <summary>Only passkeys and security keys (WebAuthn) count as the second sign-in step; authenticator-app codes are refused.</summary>
    public bool RequirePhishingResistantMfa { get; set; }
    /// <summary>Users may sign in with a passkey alone (no password).</summary>
    public bool AllowPasswordless { get; set; }
}

public sealed class SettingsRepo(Db db)
{
    private static readonly System.Text.Json.JsonSerializerOptions J = new(System.Text.Json.JsonSerializerDefaults.Web);
    private (DateTime At, ServerSettings S)? _server;
    private readonly System.Collections.Concurrent.ConcurrentDictionary<Guid, (DateTime At, TenantSettings S)> _tenant = new();

    public async Task<ServerSettings> ServerAsync(CancellationToken ct = default)
    {
        if (_server is { } hit && DateTime.UtcNow - hit.At < TimeSpan.FromSeconds(10)) return hit.S;
        await using var c = await db.OpenSystemAsync(ct);
        var json = await c.ExecuteScalarAsync<string?>("select settings::text from server_settings where id = 1");
        var s = json is null ? new ServerSettings() : System.Text.Json.JsonSerializer.Deserialize<ServerSettings>(json, J) ?? new ServerSettings();
        s.SmtpPassword = Engine.Core.SecretBox.Open(s.SmtpPassword);
        _server = (DateTime.UtcNow, s);
        return s;
    }
    private static ServerSettings Sealed(ServerSettings s)
    {
        var copy = System.Text.Json.JsonSerializer.Deserialize<ServerSettings>(System.Text.Json.JsonSerializer.Serialize(s, J), J)!;
        copy.SmtpPassword = Engine.Core.SecretBox.Seal(copy.SmtpPassword);
        return copy;
    }
    public async Task SaveServerAsync(ServerSettings s, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync("insert into server_settings(id, settings) values (1, @j::jsonb) on conflict (id) do update set settings = excluded.settings, updated_at = now()",
            new { j = System.Text.Json.JsonSerializer.Serialize(Sealed(s), J) });
        _server = null;
    }
    public async Task<TenantSettings> TenantAsync(Guid tenantId, CancellationToken ct = default)
    {
        if (_tenant.TryGetValue(tenantId, out var hit) && DateTime.UtcNow - hit.At < TimeSpan.FromSeconds(5)) return hit.S;
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var json = await c.ExecuteScalarAsync<string?>("select settings::text from tenant_settings where tenant_id = @tenantId", new { tenantId });
        var s = json is null ? new TenantSettings() : System.Text.Json.JsonSerializer.Deserialize<TenantSettings>(json, J) ?? new TenantSettings();
        _tenant[tenantId] = (DateTime.UtcNow, s);
        return s;
    }
    public async Task SaveTenantAsync(Guid tenantId, TenantSettings s, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("insert into tenant_settings(tenant_id, settings) values (@tenantId, @j::jsonb) on conflict (tenant_id) do update set settings = excluded.settings, updated_at = now()",
            new { tenantId, j = System.Text.Json.JsonSerializer.Serialize(s, J) });
        _tenant.TryRemove(tenantId, out _);
    }
    /// <summary>Changes whenever the tenant's global scripts change, so running channels restart with them.</summary>
    public async Task<Dictionary<Guid, string>> TenantStampsAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<(Guid TenantId, DateTime At)>("select tenant_id, updated_at from tenant_settings")).ToDictionary(x => x.TenantId, x => x.At.Ticks.ToString());
    }
}
public sealed class UserProfileRepo(Db db)
{
    public async Task<bool> SaveAsync(Guid tenantId, Guid id, string first, string last, string phone, string organization, string description, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("update users set first_name=@first, last_name=@last, phone=@phone, organization=@organization, description=@description where id=@id",
            new { id, first, last, phone, organization, description }) > 0;
    }
}