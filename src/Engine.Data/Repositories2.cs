using Dapper;
using Npgsql;

namespace Engine.Data;

public sealed class MappingRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    public string Status { get; set; } = "DRAFT";
    public string Definition { get; set; } = "{}";
    public int Revision { get; set; }
    public int? PublishedRevision { get; set; }
    public string? PublishedDefinition { get; set; }
    public string? ReviewNote { get; set; }
    public string CreatedBy { get; set; } = "";
    public string UpdatedBy { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public sealed class MappingVersionRow
{
    public int Revision { get; set; }
    public string Definition { get; set; } = "{}";
    public string ChangedBy { get; set; } = "";
    public string Note { get; set; } = "";
    public DateTime ChangedAt { get; set; }
}

public sealed class MappingTestRow
{
    public Guid Id { get; set; }
    public Guid MappingId { get; set; }
    public string Name { get; set; } = "";
    public string Input { get; set; } = "";
    public string? Expected { get; set; }
    public DateTime CreatedAt { get; set; }
}

public sealed class MappingRepo(Db db)
{
    private const string Cols = "id, tenant_id, name, description, status, definition::text as definition, revision, published_revision, published_definition::text as published_definition, review_note, created_by, updated_by, created_at, updated_at";

    public async Task<List<MappingRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<MappingRow>($"select {Cols} from mappings order by name")).ToList();
    }

    public async Task<MappingRow?> GetAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<MappingRow>($"select {Cols} from mappings where id=@id", new { id });
    }

    public async Task<MappingRow> CreateAsync(Guid tenantId, string name, string description, string definition, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var row = await c.QuerySingleAsync<MappingRow>(
            $"insert into mappings(tenant_id, name, description, definition, created_by, updated_by) values (@tenantId, @name, @description, @definition::jsonb, @by, @by) returning {Cols}",
            new { tenantId, name, description, definition, by }, tx);
        await c.ExecuteAsync("insert into mapping_versions(tenant_id, mapping_id, revision, definition, changed_by, note) values (@tenantId, @id, 1, @definition::jsonb, @by, 'Created')",
            new { tenantId, id = row.Id, definition, by }, tx);
        await tx.CommitAsync(ct);
        return row;
    }

    public async Task<MappingRow?> UpdateAsync(Guid tenantId, Guid id, string name, string description, string definition, string by, string note, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var row = await c.QuerySingleOrDefaultAsync<MappingRow>(
            $"update mappings set name=@name, description=@description, definition=@definition::jsonb, revision=revision+1, status='DRAFT', review_note=null, updated_by=@by, updated_at=now() where id=@id returning {Cols}",
            new { id, name, description, definition, by }, tx);
        if (row is null) return null;
        await c.ExecuteAsync("insert into mapping_versions(tenant_id, mapping_id, revision, definition, changed_by, note) values (@tenantId, @id, @rev, @definition::jsonb, @by, @note)",
            new { tenantId, id, rev = row.Revision, definition, by, note }, tx);
        await tx.CommitAsync(ct);
        return row;
    }

    public async Task<bool> DeleteAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from mappings where id=@id", new { id }) > 0;
    }

    public async Task SetStatusAsync(Guid tenantId, Guid id, string status, string? note, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update mappings set status=@status, review_note=@note, updated_by=@by, updated_at=now() where id=@id", new { id, status, note, by });
    }

    public async Task<MappingRow?> PublishAsync(Guid tenantId, Guid id, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<MappingRow>(
            $"update mappings set status='PUBLISHED', published_revision=revision, published_definition=definition, review_note=null, updated_by=@by, updated_at=now() where id=@id returning {Cols}", new { id, by });
    }

    public async Task<List<MappingVersionRow>> VersionsAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<MappingVersionRow>(
            "select revision, definition::text as definition, changed_by, note, changed_at from mapping_versions where mapping_id=@id order by revision desc limit 100", new { id })).ToList();
    }

    public async Task<List<MappingTestRow>> TestsAsync(Guid tenantId, Guid mappingId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<MappingTestRow>("select id, mapping_id, name, input, expected, created_at from mapping_tests where mapping_id=@mappingId order by created_at", new { mappingId })).ToList();
    }

    public async Task<MappingTestRow> AddTestAsync(Guid tenantId, Guid mappingId, string name, string input, string? expected, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleAsync<MappingTestRow>(
            "insert into mapping_tests(tenant_id, mapping_id, name, input, expected) values (@tenantId, @mappingId, @name, @input, @expected) returning id, mapping_id, name, input, expected, created_at",
            new { tenantId, mappingId, name, input, expected });
    }

    public async Task<bool> DeleteTestAsync(Guid tenantId, Guid mappingId, Guid testId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from mapping_tests where id=@testId and mapping_id=@mappingId", new { testId, mappingId }) > 0;
    }
}

public sealed class ControlNumberRepo(Db db)
{
    /// <summary>Reserves <paramref name="count"/> consecutive numbers (1..999999999, wrapping) and returns the first.</summary>
    public async Task<long> AllocateAsync(Guid tenantId, string key, int count, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var last = await c.ExecuteScalarAsync<long>(
            """
            insert into control_numbers(tenant_id, key, value) values (@tenantId, @key, @count)
            on conflict (tenant_id, key) do update set value = control_numbers.value + @count
            returning value
            """, new { tenantId, key, count });
        return last - count + 1;
    }

    public static int Wrap(long n) => (int)((n - 1) % 999_999_999 + 1);
}

public sealed class AlertRuleRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public string Name { get; set; } = "";
    public string Kind { get; set; } = "errors";
    public Guid? ChannelId { get; set; }
    public int Threshold { get; set; }
    public int WindowMinutes { get; set; }
    public int CooldownMinutes { get; set; }
    public string? CheckCron { get; set; }
    public string Timezone { get; set; } = "UTC";
    public string? WebhookUrl { get; set; }
    public string? Emails { get; set; }
    public bool Enabled { get; set; }
    public DateTime? LastFiredAt { get; set; }
}

public sealed class AlertEventRow
{
    public long Id { get; set; }
    public Guid TenantId { get; set; }
    public string RuleName { get; set; } = "";
    public DateTime At { get; set; }
    public string Message { get; set; } = "";
    public string Delivered { get; set; } = "";
}

public sealed class ScheduleRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public string Name { get; set; } = "";
    public Guid ChannelId { get; set; }
    public string Cron { get; set; } = "";
    public string Timezone { get; set; } = "UTC";
    public bool Enabled { get; set; }
    public DateTime? LastRunAt { get; set; }
    public string? LastStatus { get; set; }
    public string? ChannelName { get; set; }
}

public sealed class AlertRepo(Db db)
{
    private const string RuleCols = "id, tenant_id, name, kind, channel_id, threshold, window_minutes, cooldown_minutes, check_cron, timezone, webhook_url, emails, enabled, last_fired_at";

    public async Task<List<AlertRuleRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<AlertRuleRow>($"select {RuleCols} from alert_rules order by name")).ToList();
    }

    public async Task<List<AlertRuleRow>> ListEnabledAllTenantsAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<AlertRuleRow>($"select {RuleCols} from alert_rules where enabled")).ToList();
    }

    public async Task<AlertRuleRow> SaveAsync(Guid tenantId, AlertRuleRow r, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        if (r.Id == Guid.Empty)
            return await c.QuerySingleAsync<AlertRuleRow>(
                $"""
                insert into alert_rules(tenant_id, name, kind, channel_id, threshold, window_minutes, cooldown_minutes, check_cron, timezone, webhook_url, emails, enabled)
                values (@tenantId, @Name, @Kind, @ChannelId, @Threshold, @WindowMinutes, @CooldownMinutes, @CheckCron, @Timezone, @WebhookUrl, @Emails, @Enabled)
                returning {RuleCols}
                """, new { tenantId, r.Name, r.Kind, r.ChannelId, r.Threshold, r.WindowMinutes, r.CooldownMinutes, r.CheckCron, r.Timezone, r.WebhookUrl, r.Emails, r.Enabled });
        return await c.QuerySingleAsync<AlertRuleRow>(
            $"""
            update alert_rules set name=@Name, kind=@Kind, channel_id=@ChannelId, threshold=@Threshold, window_minutes=@WindowMinutes, cooldown_minutes=@CooldownMinutes,
                check_cron=@CheckCron, timezone=@Timezone, webhook_url=@WebhookUrl, emails=@Emails, enabled=@Enabled where id=@Id returning {RuleCols}
            """, r);
    }

    public async Task<bool> DeleteAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from alert_rules where id=@id", new { id }) > 0;
    }

    public async Task MarkFiredAsync(Guid tenantId, Guid ruleId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update alert_rules set last_fired_at=now() where id=@ruleId", new { ruleId });
    }

    public async Task AddEventAsync(Guid tenantId, Guid? ruleId, string ruleName, string message, string delivered, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("insert into alert_events(tenant_id, rule_id, rule_name, message, delivered) values (@tenantId, @ruleId, @ruleName, @message, @delivered)",
            new { tenantId, ruleId, ruleName, message, delivered });
    }

    public async Task<List<AlertEventRow>> EventsAsync(Guid tenantId, int limit, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<AlertEventRow>("select id, tenant_id, rule_name, at, message, delivered from alert_events order by at desc limit @limit", new { limit = Math.Clamp(limit, 1, 500) })).ToList();
    }

    // metrics used by the evaluator (system level, no tenant context needed)
    public async Task<int> ErrorCountAsync(Guid tenantId, Guid? channelId, int minutes, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteScalarAsync<int>(
            "select count(*) from messages where status='ERROR' and received_at > now() - make_interval(mins => @minutes) and (@channelId::uuid is null or channel_id=@channelId)", new { minutes, channelId });
    }

    public async Task<int> MessageCountAsync(Guid tenantId, Guid? channelId, int minutes, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteScalarAsync<int>(
            "select count(*) from messages where received_at > now() - make_interval(mins => @minutes) and (@channelId::uuid is null or channel_id=@channelId)", new { minutes, channelId });
    }

    public async Task<int> QueuedOlderThanAsync(Guid tenantId, Guid? channelId, int minutes, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteScalarAsync<int>(
            """
            select count(*) from message_destinations d join messages m on m.id = d.message_id
            where d.status in ('QUEUED','RETRY') and d.created_at < now() - make_interval(mins => @minutes) and (@channelId::uuid is null or m.channel_id=@channelId)
            """, new { minutes, channelId });
    }
}

public sealed class ScheduleRepo(Db db)
{
    private const string Cols = "s.id, s.tenant_id, s.name, s.channel_id, s.cron, s.timezone, s.enabled, s.last_run_at, s.last_status, c.name as channel_name";

    public async Task<List<ScheduleRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ScheduleRow>($"select {Cols} from schedules s join channels c on c.id = s.channel_id order by s.name")).ToList();
    }

    public async Task<List<ScheduleRow>> ListEnabledAllTenantsAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<ScheduleRow>($"select {Cols} from schedules s join channels c on c.id = s.channel_id where s.enabled")).ToList();
    }

    public async Task<ScheduleRow> SaveAsync(Guid tenantId, ScheduleRow s, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var id = s.Id;
        if (id == Guid.Empty)
            id = await c.ExecuteScalarAsync<Guid>("insert into schedules(tenant_id, name, channel_id, cron, timezone, enabled) values (@tenantId, @Name, @ChannelId, @Cron, @Timezone, @Enabled) returning id",
                new { tenantId, s.Name, s.ChannelId, s.Cron, s.Timezone, s.Enabled });
        else
            await c.ExecuteAsync("update schedules set name=@Name, channel_id=@ChannelId, cron=@Cron, timezone=@Timezone, enabled=@Enabled where id=@Id", s);
        return await c.QuerySingleAsync<ScheduleRow>($"select {Cols} from schedules s join channels c on c.id = s.channel_id where s.id=@id", new { id });
    }

    public async Task<bool> DeleteAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from schedules where id=@id", new { id }) > 0;
    }

    public async Task MarkRunAsync(Guid tenantId, Guid id, string status, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update schedules set last_run_at=now(), last_status=@status where id=@id", new { id, status });
    }
}

public sealed class KbRow
{
    public Guid Id { get; set; }
    public Guid? TenantId { get; set; }
    public string Title { get; set; } = "";
    public string Source { get; set; } = "";
    public string Content { get; set; } = "";
    public double Rank { get; set; }
}

public sealed class KbRepo(Db db)
{
    public async Task<List<KbRow>> SearchAsync(Guid tenantId, string query, int limit, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(query)) return [];
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<KbRow>(
            """
            select id, tenant_id, title, source, content, ts_rank(tsv, q) as rank
            from kb_documents, websearch_to_tsquery('english', @query) q
            where tsv @@ q order by rank desc limit @limit
            """, new { query, limit = Math.Clamp(limit, 1, 20) })).ToList();
    }

    public async Task<List<KbRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<KbRow>("select id, tenant_id, title, source, left(content, 300) as content, 0::float8 as rank from kb_documents order by tenant_id nulls first, title")).ToList();
    }

    public async Task<Guid> AddAsync(Guid? tenantId, string title, string source, string content, CancellationToken ct = default)
    {
        await using var c = tenantId is null ? await db.OpenSystemAsync(ct) : await db.OpenTenantAsync(tenantId.Value, ct);
        return await c.ExecuteScalarAsync<Guid>("insert into kb_documents(tenant_id, title, source, content) values (@tenantId, @title, @source, @content) returning id",
            new { tenantId, title, source, content });
    }

    public async Task<bool> DeleteAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from kb_documents where id=@id and tenant_id=@tenantId", new { id, tenantId }) > 0;
    }

    public async Task<int> CountGlobalAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return await c.ExecuteScalarAsync<int>("select count(*) from kb_documents where tenant_id is null and source = 'builtin'");
    }
}
