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
    /// <summary>Alert groups that are told when the rule fires (on top of the rule's own e-mails and webhook).</summary>
    public Guid[] GroupIds { get; set; } = [];
    /// <summary>Escalation: when nobody acknowledges the alert within this many minutes, the escalation groups are told. Null = no escalation.</summary>
    public int? EscalateMinutes { get; set; }
    public Guid[] EscalateGroupIds { get; set; } = [];
    /// <summary>Errors alert only: one e-mail per failed message (Mirth style) instead of a count.</summary>
    public bool EachError { get; set; }
    /// <summary>Subject and body templates with ${channelName}, ${connectorName}, ${error}... Empty = the defaults.</summary>
    public string EmailSubject { get; set; } = "";
    public string EmailBody { get; set; } = "";
    /// <summary>Only errors whose text matches this regular expression (Mirth alert "regex"). Empty = all.</summary>
    public string ErrorMatch { get; set; } = "";
    /// <summary>Attach the message (or the payload the destination tried to send) to the e-mail.</summary>
    public bool AttachMessage { get; set; }
    /// <summary>Errors up to this time were mailed already.</summary>
    public DateTime? ErrorWatermark { get; set; }
    public DateTime CreatedAt { get; set; }
}
/// <summary>A failed message or a delivery that failed for good, for error e-mails.</summary>
public sealed class ErrorEventRow
{
    public Guid MessageId { get; set; }
    public Guid ChannelId { get; set; }
    public string ChannelName { get; set; } = "";
    public DateTime At { get; set; }
    public string Error { get; set; } = "";
    /// <summary>Null when the message failed while being processed; otherwise the destination that failed.</summary>
    public string? Destination { get; set; }
    public string? CorrelationId { get; set; }
    public string SourceMap { get; set; } = "{}";
}

public sealed class AlertEventRow
{
    public long Id { get; set; }
    public Guid TenantId { get; set; }
    public Guid? RuleId { get; set; }
    public string RuleName { get; set; } = "";
    public DateTime At { get; set; }
    public string Message { get; set; } = "";
    public string Delivered { get; set; } = "";
    public string? AckedBy { get; set; }
    public DateTime? AckedAt { get; set; }
    public string AckNote { get; set; } = "";
    public DateTime? EscalatedAt { get; set; }
}

/// <summary>Mirth alert groups: a named list of people (e-mail) and a chat or webhook address, used by many alert rules.</summary>
public sealed class AlertGroupRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    public string Emails { get; set; } = "";
    public string WebhookUrl { get; set; } = "";
    public DateTime UpdatedAt { get; set; }
}

public sealed class AlertGroupRepo(Db db)
{
    private const string Cols = "id, tenant_id, name, description, emails, webhook_url, updated_at";
    public async Task<List<AlertGroupRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<AlertGroupRow>($"select {Cols} from alert_groups order by name")).ToList();
    }
    public async Task<AlertGroupRow> SaveAsync(Guid tenantId, AlertGroupRow g, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        if (g.Id == Guid.Empty)
            return await c.QuerySingleAsync<AlertGroupRow>($"insert into alert_groups(tenant_id, name, description, emails, webhook_url) values (@tenantId, @Name, @Description, @Emails, @WebhookUrl) returning {Cols}",
                new { tenantId, g.Name, g.Description, g.Emails, g.WebhookUrl });
        return await c.QuerySingleAsync<AlertGroupRow>($"update alert_groups set name=@Name, description=@Description, emails=@Emails, webhook_url=@WebhookUrl, updated_at=now() where id=@Id returning {Cols}", g);
    }
    public async Task<bool> DeleteAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update alert_rules set group_ids = array_remove(group_ids, @id), escalate_group_ids = array_remove(escalate_group_ids, @id)", new { id });
        return await c.ExecuteAsync("delete from alert_groups where id=@id", new { id }) > 0;
    }
    /// <summary>Rules that use the group (shown before deleting it).</summary>
    public async Task<List<string>> UsedByAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<string>("select name from alert_rules where @id = any(group_ids) or @id = any(escalate_group_ids) order by name", new { id })).ToList();
    }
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
    /// <summary>Run once at start-up when a time was missed while no server was running (within 24 hours).</summary>
    public bool CatchUp { get; set; }
    public DateTime? LastDueAt { get; set; }
    /// <summary>Filled by the API, not stored.</summary>
    public DateTime? NextRunAt { get; set; }
}
public sealed class ScheduleRunRow
{
    public Guid Id { get; set; }
    public Guid ScheduleId { get; set; }
    public DateTime DueAt { get; set; }
    public DateTime StartedAt { get; set; }
    public string Node { get; set; } = "";
    /// <summary>scheduled, missed (catch-up) or manual (Run now).</summary>
    public string Kind { get; set; } = "";
    public string Result { get; set; } = "";
    public long LateMs { get; set; }
}

public sealed class AlertRepo(Db db)
{
    private const string RuleCols = "id, tenant_id, name, kind, channel_id, threshold, window_minutes, cooldown_minutes, check_cron, timezone, webhook_url, emails, enabled, last_fired_at, group_ids, escalate_minutes, escalate_group_ids, each_error, email_subject, email_body, error_match, attach_message, error_watermark, created_at";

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
                insert into alert_rules(tenant_id, name, kind, channel_id, threshold, window_minutes, cooldown_minutes, check_cron, timezone, webhook_url, emails, enabled, group_ids, escalate_minutes, escalate_group_ids, each_error, email_subject, email_body, error_match, attach_message)
                values (@tenantId, @Name, @Kind, @ChannelId, @Threshold, @WindowMinutes, @CooldownMinutes, @CheckCron, @Timezone, @WebhookUrl, @Emails, @Enabled, @GroupIds, @EscalateMinutes, @EscalateGroupIds, @EachError, @EmailSubject, @EmailBody, @ErrorMatch, @AttachMessage)
                returning {RuleCols}
                """, new { tenantId, r.Name, r.Kind, r.ChannelId, r.Threshold, r.WindowMinutes, r.CooldownMinutes, r.CheckCron, r.Timezone, r.WebhookUrl, r.Emails, r.Enabled, r.GroupIds, r.EscalateMinutes, r.EscalateGroupIds, r.EachError, r.EmailSubject, r.EmailBody, r.ErrorMatch, r.AttachMessage });
        return await c.QuerySingleAsync<AlertRuleRow>(
            $"""
            update alert_rules set name=@Name, kind=@Kind, channel_id=@ChannelId, threshold=@Threshold, window_minutes=@WindowMinutes, cooldown_minutes=@CooldownMinutes,
                check_cron=@CheckCron, timezone=@Timezone, webhook_url=@WebhookUrl, emails=@Emails, enabled=@Enabled,
                group_ids=@GroupIds, escalate_minutes=@EscalateMinutes, escalate_group_ids=@EscalateGroupIds,
                each_error=@EachError, email_subject=@EmailSubject, email_body=@EmailBody, error_match=@ErrorMatch, attach_message=@AttachMessage where id=@Id returning {RuleCols}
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

    public async Task<long> AddEventAsync(Guid tenantId, Guid? ruleId, string ruleName, string message, string delivered, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteScalarAsync<long>("insert into alert_events(tenant_id, rule_id, rule_name, message, delivered) values (@tenantId, @ruleId, @ruleName, @message, @delivered) returning id",
            new { tenantId, ruleId, ruleName, message, delivered });
    }

    private const string EventCols = "id, tenant_id, rule_id, rule_name, at, message, delivered, acked_by, acked_at, ack_note, escalated_at";

    public async Task<List<AlertEventRow>> EventsAsync(Guid tenantId, int limit, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<AlertEventRow>($"select {EventCols} from alert_events order by at desc limit @limit", new { limit = Math.Clamp(limit, 1, 500) })).ToList();
    }

    /// <summary>Someone has seen the alert and is on it: it is not escalated any more.</summary>
    public async Task<bool> AcknowledgeAsync(Guid tenantId, long id, string by, string note, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("update alert_events set acked_by=@by, acked_at=now(), ack_note=@note where id=@id and acked_at is null", new { id, by, note }) > 0;
    }

    /// <summary>Alerts nobody acknowledged within the rule's escalation time, not escalated yet.</summary>
    public async Task<List<(AlertEventRow Event, AlertRuleRow Rule)>> DueEscalationsAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        var rows = await c.QueryAsync<AlertEventRow, AlertRuleRow, (AlertEventRow, AlertRuleRow)>(
            $"""
            select e.id, e.tenant_id, e.rule_id, e.rule_name, e.at, e.message, e.delivered, e.acked_by, e.acked_at, e.ack_note, e.escalated_at,
                   r.id, r.tenant_id, r.name, r.kind, r.channel_id, r.threshold, r.window_minutes, r.cooldown_minutes, r.check_cron, r.timezone, r.webhook_url, r.emails, r.enabled, r.last_fired_at, r.group_ids, r.escalate_minutes, r.escalate_group_ids
            from alert_events e join alert_rules r on r.id = e.rule_id
            where e.acked_at is null and e.escalated_at is null and r.escalate_minutes is not null and r.enabled
              and e.at < now() - make_interval(mins => r.escalate_minutes) and e.at > now() - interval '7 days'
            order by e.at limit 100
            """, (e, r) => (e, r), splitOn: "id");
        return rows.ToList();
    }

    public async Task MarkEscalatedAsync(Guid tenantId, long id, string delivered, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update alert_events set escalated_at=now(), delivered = delivered || '; escalated: ' || @delivered where id=@id", new { id, delivered });
    }

    /// <summary>Failed messages and deliveries that failed for good after the given time, oldest first.</summary>
    public async Task<List<ErrorEventRow>> ErrorsSinceAsync(Guid tenantId, Guid? channelId, DateTime since, int limit, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ErrorEventRow>(
            """
            select * from (
              select m.id as message_id, m.channel_id, ch.name as channel_name, m.processed_at as at, m.error, null::text as destination, m.correlation_id, m.source_map::text as source_map
              from messages m join channels ch on ch.id = m.channel_id
              where m.status = 'ERROR' and m.error is not null and m.processed_at > @since and (@channelId::uuid is null or m.channel_id = @channelId)
              union all
              select d.message_id, m.channel_id, ch.name, d.failed_at, coalesce(d.last_error, ''), d.destination_name, m.correlation_id, m.source_map::text
              from message_destinations d join messages m on m.id = d.message_id join channels ch on ch.id = m.channel_id
              where d.status = 'ERROR' and d.failed_at > @since and (@channelId::uuid is null or m.channel_id = @channelId)
                and coalesce(d.last_error, '') not like 'Not sent:%'
            ) x order by at limit @limit
            """, new { channelId, since, limit })).ToList();
    }
    /// <summary>
    /// Moves the watermark from old to at, only when nobody else moved it first. Returns false when another node
    /// (or another round) already took these errors, so each error is mailed once.
    /// </summary>
    public async Task<bool> ClaimErrorWatermarkAsync(Guid tenantId, Guid ruleId, DateTime? old, DateTime at, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("update alert_rules set error_watermark=@at, last_fired_at=now() where id=@ruleId and error_watermark is not distinct from @old", new { ruleId, at, old }) == 1;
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
    private const string Cols = "s.id, s.tenant_id, s.name, s.channel_id, s.cron, s.timezone, s.enabled, s.last_run_at, s.last_status, c.name as channel_name, s.catch_up, s.last_due_at";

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
            id = await c.ExecuteScalarAsync<Guid>("insert into schedules(tenant_id, name, channel_id, cron, timezone, enabled, catch_up) values (@tenantId, @Name, @ChannelId, @Cron, @Timezone, @Enabled, @CatchUp) returning id",
                new { tenantId, s.Name, s.ChannelId, s.Cron, s.Timezone, s.Enabled, s.CatchUp });
        else
            await c.ExecuteAsync("update schedules set name=@Name, channel_id=@ChannelId, cron=@Cron, timezone=@Timezone, enabled=@Enabled, catch_up=@CatchUp where id=@Id", s);
        return await c.QuerySingleAsync<ScheduleRow>($"select {Cols} from schedules s join channels c on c.id = s.channel_id where s.id=@id", new { id });
    }

    public async Task<bool> DeleteAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from schedules where id=@id", new { id }) > 0;
    }

    /// <summary>
    /// Claims one run of a schedule. With several servers only the first claim of a due time wins, so a run happens once.
    /// Returns false when another server already claimed it.
    /// </summary>
    public async Task<bool> ClaimRunAsync(Guid tenantId, Guid scheduleId, DateTime dueAt, string node, string kind, string result, long lateMs, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var n = await c.ExecuteAsync("""
            insert into schedule_runs(tenant_id, schedule_id, due_at, node, kind, result, late_ms)
            select @tenantId, @scheduleId, @dueAt, @node, @kind, @result, @lateMs where exists (select 1 from schedules where id = @scheduleId)
            on conflict (schedule_id, due_at) do nothing
            """, new { tenantId, scheduleId, dueAt, node, kind, result, lateMs });
        if (n == 0) return false;
        await c.ExecuteAsync("update schedules set last_run_at=now(), last_status=@status, last_due_at=greatest(coalesce(last_due_at, @dueAt), @dueAt) where id=@scheduleId",
            new { scheduleId, dueAt, status = result.StartsWith("Started", StringComparison.Ordinal) ? "Started" : result });
        // keep the last 500 runs per schedule
        await c.ExecuteAsync("delete from schedule_runs where schedule_id=@scheduleId and id not in (select id from schedule_runs where schedule_id=@scheduleId order by due_at desc limit 500)", new { scheduleId });
        return true;
    }
    public async Task<List<ScheduleRunRow>> RunsAsync(Guid tenantId, Guid scheduleId, int limit, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ScheduleRunRow>("select id, schedule_id, due_at, started_at, node, kind, result, late_ms from schedule_runs where schedule_id=@scheduleId order by due_at desc limit @limit",
            new { scheduleId, limit = Math.Clamp(limit, 1, 500) })).ToList();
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
