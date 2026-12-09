using System.Text.Json;
using System.Text.Json.Nodes;
using Dapper;
using Engine.Core;
using Npgsql;

namespace Engine.Data;

// One change to apply, by item kind. Names identify items across environments (ids differ).
public sealed record WsMappingOp(string Name, string Description, string Definition, bool Publish);
public sealed record WsCodeOp(string Name, string Description, string Code, bool Enabled);
public sealed record WsChannelOp(string Name, string Description, ChannelConfig Config, string? MappingName, string? ProfileName);
public sealed record WsAlertOp(AlertRuleRow Rule, string? ChannelName, string[] GroupNames, string[] EscalateGroupNames);
public sealed class WsOps
{
    public List<WsMappingOp> Mappings { get; } = [];
    public List<WsCodeOp> Code { get; } = [];
    public List<WsChannelOp> Channels { get; } = [];
    public List<WsAlertOp> Alerts { get; } = [];
    public int Count => Mappings.Count + Code.Count + Channels.Count + Alerts.Count;
}

/// <summary>The state of one item before an apply: the stored row (null when the apply created it).</summary>
public sealed record WsBefore(string Kind, string Name, JsonObject? Row);

public sealed class WorkspaceApplyRow
{
    public Guid Id { get; set; }
    public string Source { get; set; } = "";
    public string AppliedBy { get; set; } = "";
    public DateTime AppliedAt { get; set; }
    public string Items { get; set; } = "[]";
    public string Before { get; set; } = "[]";
    public DateTime? RolledBackAt { get; set; }
    public string? RolledBackBy { get; set; }
}

/// <summary>
/// Applies a set of workspace changes (channels, mappings, code library, alert rules) in one database transaction:
/// all items or none. Keeps the state before, so the apply can be rolled back in one action.
/// </summary>
public sealed class WorkspaceRepo(Db db)
{
    private const string ChannelCols = "id, tenant_id, name, description, enabled, config::text as config, revision, created_at, updated_at, group_name, tags, paused, stats_reset_at";
    private static readonly JsonSerializerOptions J = new(JsonSerializerDefaults.Web);

    /// <summary>The rows the ops will touch, as they are now (for the rollback record).</summary>
    public async Task<List<WsBefore>> SnapshotAsync(Guid tenantId, WsOps ops, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var res = new List<WsBefore>();
        foreach (var m in ops.Mappings)
            res.Add(new("mapping", m.Name, await RowAsync(c, "select name, description, definition, status, published_revision, published_definition from mappings where lower(name)=lower(@n) limit 1", m.Name)));
        foreach (var x in ops.Code)
            res.Add(new("code", x.Name, await RowAsync(c, "select name, description, code, enabled from code_templates where lower(name)=lower(@n) limit 1", x.Name)));
        foreach (var ch in ops.Channels)
            res.Add(new("channel", ch.Name, await RowAsync(c, "select name, description, config from channels where lower(name)=lower(@n) limit 1", ch.Name)));
        foreach (var a in ops.Alerts)
            res.Add(new("alert", a.Rule.Name, await RowAsync(c, "select * from alert_rules where lower(name)=lower(@n) limit 1", a.Rule.Name)));
        return res;
    }

    private static async Task<JsonObject?> RowAsync(NpgsqlConnection c, string sql, string n)
    {
        var json = await c.ExecuteScalarAsync<string?>($"select to_jsonb(r)::text from ({sql}) r", new { n });
        return json is null ? null : JsonNode.Parse(json)!.AsObject();
    }

    /// <summary>Applies everything in one transaction and records the state before. Returns the apply id.</summary>
    public async Task<Guid> ApplyAsync(Guid tenantId, WsOps ops, List<WsBefore> before, string source, string by, object items, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        foreach (var m in ops.Mappings) await UpsertMappingAsync(c, tx, tenantId, m.Name, m.Description, m.Definition, by, "Applied from " + source);
        foreach (var m in ops.Mappings.Where(m => m.Publish))
            await c.ExecuteAsync("update mappings set status='PUBLISHED', published_revision=revision, published_definition=definition, review_note=null where lower(name)=lower(@n)", new { n = m.Name }, tx);
        foreach (var x in ops.Code) await UpsertCodeAsync(c, tx, tenantId, x.Name, x.Description, x.Code, x.Enabled, by);
        foreach (var ch in ops.Channels)
        {
            if (ch.Config.Mapping is { } mr) mr.MappingId = ch.MappingName is null ? Guid.Empty : await c.ExecuteScalarAsync<Guid>("select id from mappings where lower(name)=lower(@n) limit 1", new { n = ch.MappingName }, tx);
            if (ch.Config.Profile is { } pr) pr.ProfileId = ch.ProfileName is null ? Guid.Empty : await c.ExecuteScalarAsync<Guid>("select id from vendor_profiles where lower(name)=lower(@n) limit 1", new { n = ch.ProfileName }, tx);
            await UpsertChannelAsync(c, tx, tenantId, ch.Name, ch.Description, ch.Config.ToStorageJson(), by);
        }
        foreach (var a in ops.Alerts) await UpsertAlertAsync(c, tx, tenantId, a.Rule, a.ChannelName, a.GroupNames, a.EscalateGroupNames);
        var id = await c.ExecuteScalarAsync<Guid>(
            "insert into workspace_applies(tenant_id, source, applied_by, before, items) values (@tenantId, @source, @by, @before::jsonb, @items::jsonb) returning id",
            new { tenantId, source, by, before = JsonSerializer.Serialize(before, J), items = JsonSerializer.Serialize(items, J) }, tx);
        await tx.CommitAsync(ct);
        return id;
    }

    public async Task<List<WorkspaceApplyRow>> AppliesAsync(Guid tenantId, int limit = 50, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<WorkspaceApplyRow>("select id, source, applied_by, applied_at, items::text as items, '[]' as before, rolled_back_at, rolled_back_by from workspace_applies order by applied_at desc limit @limit", new { limit })).ToList();
    }

    public async Task<WorkspaceApplyRow?> GetApplyAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<WorkspaceApplyRow>("select id, source, applied_by, applied_at, items::text as items, before::text as before, rolled_back_at, rolled_back_by from workspace_applies where id=@id", new { id });
    }

    /// <summary>
    /// Puts every item of an apply back as it was, in one transaction: changed items get their old content (as a new revision),
    /// items the apply created are removed. Returns the names of channels that were removed (the caller stops them first).
    /// </summary>
    public async Task<bool> RollbackAsync(Guid tenantId, Guid applyId, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var json = await c.ExecuteScalarAsync<string?>("select before::text from workspace_applies where id=@applyId and rolled_back_at is null for update", new { applyId }, tx);
        if (json is null) return false;
        var before = JsonSerializer.Deserialize<List<WsBefore>>(json, J) ?? [];
        // dependents first: alerts, channels, code, mappings
        string[] order = ["alert", "channel", "code", "mapping"];
        foreach (var b in before.OrderBy(b => Array.IndexOf(order, b.Kind)))
        {
            var r = b.Row;
            switch (b.Kind)
            {
                case "alert":
                    if (r is null) await c.ExecuteAsync("delete from alert_rules where lower(name)=lower(@n)", new { n = b.Name }, tx);
                    else
                    {
                        var rule = r.Deserialize<AlertRuleRow>(new JsonSerializerOptions { PropertyNameCaseInsensitive = true, PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower })!;
                        var ch = rule.ChannelId is { } cid ? await c.ExecuteScalarAsync<string?>("select name from channels where id=@cid", new { cid }, tx) : null;
                        var groups = await c.QueryAsync<string>("select name from alert_groups where id = any(@ids)", new { ids = rule.GroupIds }, tx);
                        var esc = await c.QueryAsync<string>("select name from alert_groups where id = any(@ids)", new { ids = rule.EscalateGroupIds }, tx);
                        await UpsertAlertAsync(c, tx, tenantId, rule, ch, groups.ToArray(), esc.ToArray());
                    }
                    break;
                case "channel":
                    if (r is null) await c.ExecuteAsync("delete from channels where lower(name)=lower(@n)", new { n = b.Name }, tx);
                    else await UpsertChannelAsync(c, tx, tenantId, b.Name, (string?)r["description"] ?? "", r["config"]!.ToJsonString(), by);
                    break;
                case "code":
                    if (r is null) await c.ExecuteAsync("delete from code_templates where lower(name)=lower(@n)", new { n = b.Name }, tx);
                    else await UpsertCodeAsync(c, tx, tenantId, b.Name, (string?)r["description"] ?? "", (string?)r["code"] ?? "", (bool?)r["enabled"] ?? false, by);
                    break;
                case "mapping":
                    if (r is null) await c.ExecuteAsync("delete from mappings where lower(name)=lower(@n)", new { n = b.Name }, tx);
                    else
                    {
                        await UpsertMappingAsync(c, tx, tenantId, b.Name, (string?)r["description"] ?? "", r["definition"]!.ToJsonString(), by, "Rolled back");
                        await c.ExecuteAsync("update mappings set status=@status, published_revision=@pr, published_definition=@pd::jsonb where lower(name)=lower(@n)",
                            new { n = b.Name, status = (string?)r["status"] ?? "DRAFT", pr = (int?)r["published_revision"], pd = r["published_definition"]?.ToJsonString() }, tx);
                    }
                    break;
            }
        }
        await c.ExecuteAsync("update workspace_applies set rolled_back_at=now(), rolled_back_by=@by where id=@applyId", new { applyId, by }, tx);
        await tx.CommitAsync(ct);
        return true;
    }

    private static async Task UpsertMappingAsync(NpgsqlConnection c, NpgsqlTransaction tx, Guid tenantId, string name, string description, string definition, string by, string note)
    {
        var id = await c.ExecuteScalarAsync<Guid?>("select id from mappings where lower(name)=lower(@name) limit 1", new { name }, tx);
        if (id is null)
        {
            var nid = await c.ExecuteScalarAsync<Guid>("insert into mappings(tenant_id, name, description, definition, created_by, updated_by) values (@tenantId, @name, @description, @definition::jsonb, @by, @by) returning id",
                new { tenantId, name, description, definition, by }, tx);
            await c.ExecuteAsync("insert into mapping_versions(tenant_id, mapping_id, revision, definition, changed_by, note) values (@tenantId, @nid, 1, @definition::jsonb, @by, @note)", new { tenantId, nid, definition, by, note }, tx);
            return;
        }
        var rev = await c.ExecuteScalarAsync<int>("update mappings set description=@description, definition=@definition::jsonb, revision=revision+1, status='DRAFT', review_note=null, updated_by=@by, updated_at=now() where id=@id returning revision",
            new { id, description, definition, by }, tx);
        await c.ExecuteAsync("insert into mapping_versions(tenant_id, mapping_id, revision, definition, changed_by, note) values (@tenantId, @id, @rev, @definition::jsonb, @by, @note)", new { tenantId, id, rev, definition, by, note }, tx);
    }

    private static async Task UpsertCodeAsync(NpgsqlConnection c, NpgsqlTransaction tx, Guid tenantId, string name, string description, string code, bool enabled, string by)
    {
        var n = await c.ExecuteAsync("update code_templates set description=@description, code=@code, enabled=@enabled, updated_by=@by, updated_at=now() where lower(name)=lower(@name)", new { name, description, code, enabled, by }, tx);
        if (n == 0) await c.ExecuteAsync("insert into code_templates(tenant_id, name, description, code, enabled, updated_by) values (@tenantId, @name, @description, @code, @enabled, @by)", new { tenantId, name, description, code, enabled, by }, tx);
    }

    private static async Task UpsertChannelAsync(NpgsqlConnection c, NpgsqlTransaction tx, Guid tenantId, string name, string description, string cfg, string by)
    {
        var row = await c.QuerySingleOrDefaultAsync<IdRev>(
            "update channels set description=@description, config=@cfg::jsonb, revision=revision+1, updated_at=now() where lower(name)=lower(@name) returning id, revision", new { name, description, cfg }, tx);
        row ??= await c.QuerySingleAsync<IdRev>("insert into channels(tenant_id, name, description, config) values (@tenantId, @name, @description, @cfg::jsonb) returning id, revision",
            new { tenantId, name, description, cfg }, tx);
        await c.ExecuteAsync("insert into channel_versions(tenant_id, channel_id, revision, config, changed_by) values (@tenantId, @id, @rev, @cfg::jsonb, @by)",
            new { tenantId, id = row.Id, rev = row.Revision, cfg, by }, tx);
    }

    private sealed class IdRev { public Guid Id { get; set; } public int Revision { get; set; } }

    private static async Task UpsertAlertAsync(NpgsqlConnection c, NpgsqlTransaction tx, Guid tenantId, AlertRuleRow r, string? channelName, string[] groups, string[] escalate)
    {
        var channelId = channelName is null ? null : await c.ExecuteScalarAsync<Guid?>("select id from channels where lower(name)=lower(@channelName) limit 1", new { channelName }, tx);
        var groupIds = (await c.QueryAsync<Guid>("select id from alert_groups where lower(name) = any(@g)", new { g = groups.Select(g => g.ToLowerInvariant()).ToArray() }, tx)).ToArray();
        var escIds = (await c.QueryAsync<Guid>("select id from alert_groups where lower(name) = any(@g)", new { g = escalate.Select(g => g.ToLowerInvariant()).ToArray() }, tx)).ToArray();
        var p = new
        {
            tenantId, r.Name, r.Kind, channelId, r.Threshold, r.WindowMinutes, r.CooldownMinutes, r.CheckCron, r.Timezone, r.WebhookUrl, r.Emails, r.Enabled,
            groupIds, r.EscalateMinutes, escIds, r.EachError, r.EmailSubject, r.EmailBody, r.ErrorMatch, r.AttachMessage
        };
        var n = await c.ExecuteAsync(
            """
            update alert_rules set kind=@Kind, channel_id=@channelId, threshold=@Threshold, window_minutes=@WindowMinutes, cooldown_minutes=@CooldownMinutes,
                check_cron=@CheckCron, timezone=@Timezone, webhook_url=@WebhookUrl, emails=@Emails, enabled=@Enabled, group_ids=@groupIds, escalate_minutes=@EscalateMinutes,
                escalate_group_ids=@escIds, each_error=@EachError, email_subject=@EmailSubject, email_body=@EmailBody, error_match=@ErrorMatch, attach_message=@AttachMessage
            where lower(name)=lower(@Name)
            """, p, tx);
        if (n == 0)
            await c.ExecuteAsync(
                """
                insert into alert_rules(tenant_id, name, kind, channel_id, threshold, window_minutes, cooldown_minutes, check_cron, timezone, webhook_url, emails, enabled, group_ids, escalate_minutes, escalate_group_ids, each_error, email_subject, email_body, error_match, attach_message)
                values (@tenantId, @Name, @Kind, @channelId, @Threshold, @WindowMinutes, @CooldownMinutes, @CheckCron, @Timezone, @WebhookUrl, @Emails, @Enabled, @groupIds, @EscalateMinutes, @escIds, @EachError, @EmailSubject, @EmailBody, @ErrorMatch, @AttachMessage)
                """, p, tx);
    }
}

public sealed class ReleaseRow
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    public string Note { get; set; } = "";
    public string Files { get; set; } = "{}";
    public string[] ConfigKeys { get; set; } = [];
    public string CreatedBy { get; set; } = "";
    public DateTime CreatedAt { get; set; }
}

public sealed class ReleasePromotionRow
{
    public Guid Id { get; set; }
    public Guid ReleaseId { get; set; }
    public string ReleaseName { get; set; } = "";
    public string TargetUrl { get; set; } = "";
    public string TargetToken { get; set; } = "";
    public string Plan { get; set; } = "{}";
    public string Status { get; set; } = "PENDING";
    public string RequestedBy { get; set; } = "";
    public DateTime RequestedAt { get; set; }
    public string? DecidedBy { get; set; }
    public DateTime? DecidedAt { get; set; }
    public Guid? TargetApplyId { get; set; }
    public string? Error { get; set; }
    public string? RolledBackBy { get; set; }
    public DateTime? RolledBackAt { get; set; }
}

/// <summary>Releases (a frozen set of workspace files) and their promotions to other environments.</summary>
public sealed class ReleaseRepo(Db db)
{
    private const string PCols = "p.id, p.release_id, r.name as release_name, p.target_url, p.target_token, p.plan::text as plan, p.status, p.requested_by, p.requested_at, p.decided_by, p.decided_at, p.target_apply_id, p.error, p.rolled_back_by, p.rolled_back_at";

    public async Task<ReleaseRow> CreateAsync(Guid tenantId, string name, string note, string files, string[] configKeys, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleAsync<ReleaseRow>(
            "insert into releases(tenant_id, name, note, files, config_keys, created_by) values (@tenantId, @name, @note, @files::jsonb, @configKeys, @by) returning id, name, note, files::text as files, config_keys, created_by, created_at",
            new { tenantId, name, note, files, configKeys, by });
    }

    public async Task<List<ReleaseRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ReleaseRow>("select id, name, note, files::text as files, config_keys, created_by, created_at from releases order by created_at desc")).ToList();
    }

    public async Task<ReleaseRow?> GetAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<ReleaseRow>("select id, name, note, files::text as files, config_keys, created_by, created_at from releases where id=@id", new { id });
    }

    public async Task<ReleasePromotionRow> RequestAsync(Guid tenantId, Guid releaseId, string url, string protectedToken, string plan, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var id = await c.ExecuteScalarAsync<Guid>("insert into release_promotions(tenant_id, release_id, target_url, target_token, plan, requested_by) values (@tenantId, @releaseId, @url, @protectedToken, @plan::jsonb, @by) returning id",
            new { tenantId, releaseId, url, protectedToken, plan, by });
        return (await GetPromotionAsync(tenantId, id, ct))!;
    }

    public async Task<List<ReleasePromotionRow>> PromotionsAsync(Guid tenantId, Guid? releaseId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ReleasePromotionRow>($"select {PCols} from release_promotions p join releases r on r.id = p.release_id where (@releaseId::uuid is null or p.release_id = @releaseId) order by p.requested_at desc limit 200", new { releaseId })).ToList();
    }

    public async Task<ReleasePromotionRow?> GetPromotionAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<ReleasePromotionRow>($"select {PCols} from release_promotions p join releases r on r.id = p.release_id where p.id=@id", new { id });
    }

    /// <summary>Moves a promotion from one status to the next; false when someone else changed it first.</summary>
    public async Task<bool> SetStatusAsync(Guid tenantId, Guid id, string from, string to, string by, Guid? applyId = null, string? error = null, string? plan = null, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var rollback = to == "ROLLED_BACK";
        return await c.ExecuteAsync(
            $"""
            update release_promotions set status=@to, error=@error,
                plan = coalesce(@plan::jsonb, plan),
                target_apply_id = coalesce(@applyId, target_apply_id),
                {(rollback ? "rolled_back_by=@by, rolled_back_at=now()" : "decided_by=coalesce(decided_by, @by), decided_at=coalesce(decided_at, now())")}
            where id=@id and status=@from
            """, new { id, from, to, by, applyId, error, plan }) > 0;
    }
}
