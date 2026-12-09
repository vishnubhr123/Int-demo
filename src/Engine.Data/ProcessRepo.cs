using Dapper;
namespace Engine.Data;
/// <summary>Which stored messages business process tracking reads: X12 files with an order or claim document.</summary>
public static class ProcessTracking
{
    /// <summary>Switch tracking off (for example on a node that should not pay for it). On by default.</summary>
    public static bool Enabled { get; set; } = true;
    private static readonly string[] Sets = ["850", "855", "856", "810", "837", "277", "835"];
    public static bool IsDocument(string? content)
    {
        if (!Enabled || string.IsNullOrEmpty(content)) return false;
        var t = content.AsSpan().TrimStart();
        if (t.Length < 110 || !t.StartsWith("ISA")) return false;
        var sep = t[3];
        foreach (var s in Sets)
            if (t.IndexOf(("ST" + sep + s + sep).AsSpan(), StringComparison.Ordinal) >= 0) return true;
        return false;
    }
}
public sealed class ProcessDefinitionRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public string Name { get; set; } = "";
    public string Kind { get; set; } = "order";
    public string Definition { get; set; } = "{}";
    public int Version { get; set; }
    public bool Active { get; set; }
    public string UpdatedBy { get; set; } = "";
    public DateTime UpdatedAt { get; set; }
}
public sealed class ProcessInstanceRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public Guid DefinitionId { get; set; }
    public string DefinitionName { get; set; } = "";
    public string Kind { get; set; } = "";
    public string Key { get; set; } = "";
    public string Partner { get; set; } = "";
    public string Status { get; set; } = "open";
    public bool OutOfOrder { get; set; }
    public DateTime OpenedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public DateTime? CompletedAt { get; set; }
    public DateTime? LateSince { get; set; }
    public string Flags { get; set; } = "[]";
    public string Steps { get; set; } = "";
}
public sealed class ProcessDocumentRow
{
    public Guid Id { get; set; }
    public Guid InstanceId { get; set; }
    public string Step { get; set; } = "";
    public string DocType { get; set; } = "";
    public Guid MessageId { get; set; }
    public Guid? DestinationId { get; set; }
    public Guid ChannelId { get; set; }
    public string Direction { get; set; } = "";
    public string Control { get; set; } = "";
    public string Sender { get; set; } = "";
    public string Receiver { get; set; } = "";
    public DateTime ReceivedAt { get; set; }
    public int? LateMinutes { get; set; }
    public string Lines { get; set; } = "[]";
    public string? AckStatus { get; set; }
}
public sealed class ProcessOutboxRow
{
    public long Id { get; set; }
    public Guid TenantId { get; set; }
    public Guid MessageId { get; set; }
    public Guid? DestinationId { get; set; }
    public string Direction { get; set; } = "";
    public DateTime CreatedAt { get; set; }
}
public sealed class ProcessUnlinkedRow
{
    public long Id { get; set; }
    public Guid MessageId { get; set; }
    public Guid ChannelId { get; set; }
    public string DocType { get; set; } = "";
    public string Reason { get; set; } = "";
    public DateTime At { get; set; }
}
public sealed record ProcessSearch(string? Status, string? Key, string? Partner, Guid? DefinitionId, DateTime? From, DateTime? To, int Limit, int Offset);

/// <summary>Process definitions, instances, documents, the outbox and the not-linked queue (row-level security per tenant).</summary>
public sealed class ProcessRepo(Db db, IBlobStore? blobs = null)
{
    private const string DefCols = "id, tenant_id, name, kind, definition::text as definition, version, active, updated_by, updated_at";
    private const string InstCols = "i.id, i.tenant_id, i.definition_id, d.name as definition_name, d.kind, i.key, i.partner, i.status, i.out_of_order, i.opened_at, i.updated_at, i.completed_at, i.late_since, i.flags::text as flags, " +
                                    "coalesce((select string_agg(distinct x.step, ',') from process_documents x where x.instance_id = i.id), '') as steps";
    public async Task<List<ProcessDefinitionRow>> DefinitionsAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ProcessDefinitionRow>($"select {DefCols} from process_definitions order by name")).ToList();
    }
    public async Task<ProcessDefinitionRow> SaveDefinitionAsync(Guid tenantId, ProcessDefinitionRow r, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        if (r.Id == Guid.Empty)
            return await c.QuerySingleAsync<ProcessDefinitionRow>($"""
                insert into process_definitions(tenant_id, name, kind, definition, active, updated_by) values (@tenantId, @Name, @Kind, @Definition::jsonb, @Active, @by)
                on conflict (tenant_id, name) do nothing returning {DefCols}
                """, new { tenantId, r.Name, r.Kind, r.Definition, r.Active, by });
        return await c.QuerySingleAsync<ProcessDefinitionRow>($"""
            update process_definitions set name=@Name, kind=@Kind, active=@Active, updated_by=@by, updated_at=now(),
                version = case when definition = @Definition::jsonb then version else version + 1 end, definition=@Definition::jsonb
            where id=@Id returning {DefCols}
            """, new { r.Id, r.Name, r.Kind, r.Definition, r.Active, by });
    }
    /// <summary>Adds the built-in definitions when the tenant has none yet (they can then be edited or switched off).</summary>
    public async Task EnsureDefinitionsAsync(Guid tenantId, IEnumerable<(string Name, string Kind, string Json)> builtIns, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        if (await c.ExecuteScalarAsync<long>("select count(*) from process_definitions") > 0) return;
        foreach (var (name, kind, json) in builtIns)
            await c.ExecuteAsync("insert into process_definitions(tenant_id, name, kind, definition, updated_by) values (@tenantId, @name, @kind, @json::jsonb, 'built-in') on conflict do nothing", new { tenantId, name, kind, json });
    }
    /// <summary>Takes up to <paramref name="limit"/> outbox rows of any tenant; several servers never take the same row.</summary>
    public async Task<List<ProcessOutboxRow>> TakeOutboxAsync(int limit, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<ProcessOutboxRow>("""
            delete from process_outbox where id in (select id from process_outbox order by id for update skip locked limit @limit)
            returning id, tenant_id, message_id, destination_id, direction, created_at
            """, new { limit })).ToList();
    }
    /// <summary>The content of the document: the received file, or what a destination sent; the channel and the time.</summary>
    public async Task<(string? Content, Guid ChannelId, DateTime At)> DocumentAsync(Guid tenantId, Guid messageId, Guid? destinationId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        // one round trip: the received file, or what the destination sent
        var m = await c.QuerySingleOrDefaultAsync<(Guid ChannelId, DateTime At, string? Raw)>("""
            select m.channel_id,
                   coalesce((select d.sent_at from message_destinations d where d.id = @destinationId), m.received_at),
                   case when @destinationId::uuid is null then (select content from message_content where message_id = m.id and kind = 'raw')
                        else (select d.payload from message_destinations d where d.id = @destinationId) end
            from messages m where m.id = @messageId
            """, new { messageId, destinationId });
        if (m.ChannelId == Guid.Empty || m.Raw is null) return (null, Guid.Empty, DateTime.UtcNow);
        return (await Blob.UnpackAsync(blobs, tenantId, m.Raw, ct), m.ChannelId, DateTime.SpecifyKind(m.At, DateTimeKind.Utc));
    }
    public async Task<ProcessInstanceRow?> FindInstanceAsync(Guid tenantId, Guid definitionId, string key, string partner, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<ProcessInstanceRow>($"select {InstCols} from process_instances i join process_definitions d on d.id = i.definition_id where i.definition_id=@definitionId and i.key=@key and i.partner=@partner",
            new { definitionId, key, partner });
    }
    /// <summary>The instance for these keys, opened when there is none (one round trip). Returns its id, when it opened and whether this call opened it.</summary>
    public async Task<(Guid Id, DateTime OpenedAt, bool Created)> UpsertInstanceAsync(Guid tenantId, Guid definitionId, string key, string partner, bool outOfOrder, DateTime at, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleAsync<(Guid, DateTime, bool)>("""
            insert into process_instances(tenant_id, definition_id, key, partner, out_of_order, opened_at, updated_at) values (@tenantId, @definitionId, @key, @partner, @outOfOrder, @at, @at)
            on conflict (tenant_id, definition_id, key, partner) do update set updated_at = now()
            returning id, opened_at, (xmax = 0)
            """, new { tenantId, definitionId, key, partner, outOfOrder, at });
    }
    public async Task<ProcessInstanceRow> OpenInstanceAsync(Guid tenantId, Guid definitionId, string key, string partner, bool outOfOrder, DateTime at, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("""
            insert into process_instances(tenant_id, definition_id, key, partner, out_of_order, opened_at, updated_at) values (@tenantId, @definitionId, @key, @partner, @outOfOrder, @at, @at)
            on conflict (tenant_id, definition_id, key, partner) do nothing
            """, new { tenantId, definitionId, key, partner, outOfOrder, at });
        return (await FindInstanceAsync(tenantId, definitionId, key, partner, ct))!;
    }
    public async Task<bool> AddDocumentAsync(Guid tenantId, Guid instanceId, string step, string docType, Guid messageId, Guid? destinationId, Guid channelId, string direction,
        string control, string sender, string receiver, DateTime at, int? lateMinutes, string linesJson, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("""
            insert into process_documents(tenant_id, instance_id, step, doc_type, message_id, destination_id, channel_id, direction, control, sender, receiver, received_at, late_minutes, lines)
            values (@tenantId, @instanceId, @step, @docType, @messageId, @destinationId, @channelId, @direction, @control, @sender, @receiver, @at, @lateMinutes, @linesJson::jsonb)
            on conflict (instance_id, step, message_id, control) do nothing
            """, new { tenantId, instanceId, step, docType, messageId, destinationId, channelId, direction, control, sender, receiver, at, lateMinutes, linesJson }) > 0;
    }
    public async Task<List<ProcessDocumentRow>> DocumentsAsync(Guid tenantId, Guid instanceId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        // the 997/999 of the group a sent document was in
        return (await c.QueryAsync<ProcessDocumentRow>("""
            select p.id, p.instance_id, p.step, p.doc_type, p.message_id, p.destination_id, p.channel_id, p.direction, p.control, p.sender, p.receiver, p.received_at, p.late_minutes, p.lines::text as lines,
                   (select a.ack_status from x12_acks a where a.message_id = p.message_id and a.ack_status is not null order by a.ack_at desc limit 1) as ack_status
            from process_documents p where p.instance_id=@instanceId order by p.received_at, p.step
            """, new { instanceId })).ToList();
    }
    public async Task UpdateInstanceAsync(Guid tenantId, Guid id, string status, string flagsJson, DateTime? completedAt, DateTime? lateSince, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update process_instances set status=@status, flags=@flagsJson::jsonb, completed_at=@completedAt, late_since=@lateSince, updated_at=now() where id=@id",
            new { id, status, flagsJson, completedAt, lateSince });
    }
    public async Task AddUnlinkedAsync(Guid tenantId, Guid messageId, Guid channelId, string docType, string reason, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("insert into process_unlinked(tenant_id, message_id, channel_id, doc_type, reason) values (@tenantId, @messageId, @channelId, @docType, @reason)",
            new { tenantId, messageId, channelId, docType, reason = reason.Length > 500 ? reason[..500] : reason });
    }
    public async Task<List<ProcessUnlinkedRow>> UnlinkedAsync(Guid tenantId, int limit, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ProcessUnlinkedRow>("select id, message_id, channel_id, doc_type, reason, at from process_unlinked order by at desc limit @limit", new { limit = Math.Clamp(limit, 1, 500) })).ToList();
    }
    public async Task<(List<ProcessInstanceRow> Items, long Total)> SearchAsync(Guid tenantId, ProcessSearch q, CancellationToken ct = default)
    {
        var where = new List<string> { "true" };
        if (!string.IsNullOrWhiteSpace(q.Status) && q.Status != "all") where.Add("i.status = @Status");
        if (!string.IsNullOrWhiteSpace(q.Key)) where.Add("i.key ilike @key");
        if (!string.IsNullOrWhiteSpace(q.Partner)) where.Add("i.partner ilike @partner");
        if (q.DefinitionId is not null) where.Add("i.definition_id = @DefinitionId");
        if (q.From is not null) where.Add("i.opened_at >= @From");
        if (q.To is not null) where.Add("i.opened_at < @To");
        var sql = string.Join(" and ", where);
        var p = new { q.Status, key = "%" + (q.Key ?? "").Trim() + "%", partner = "%" + (q.Partner ?? "").Trim() + "%", q.DefinitionId, q.From, q.To, limit = Math.Clamp(q.Limit, 1, 500), offset = Math.Max(0, q.Offset) };
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var total = await c.ExecuteScalarAsync<long>($"select count(*) from process_instances i where {sql}", p);
        var items = (await c.QueryAsync<ProcessInstanceRow>($"select {InstCols} from process_instances i join process_definitions d on d.id = i.definition_id where {sql} order by i.opened_at desc limit @limit offset @offset", p)).ToList();
        return (items, total);
    }
    public async Task<ProcessInstanceRow?> GetInstanceAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<ProcessInstanceRow>($"select {InstCols} from process_instances i join process_definitions d on d.id = i.definition_id where i.id=@id", new { id });
    }
    public async Task<Dictionary<string, long>> CountsAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<(string Status, long N)>("select status, count(*) from process_instances group by status")).ToDictionary(x => x.Status, x => x.N);
    }
    /// <summary>Instances still open (for the deadline check), all tenants.</summary>
    public async Task<List<ProcessInstanceRow>> OpenInstancesAllTenantsAsync(int limit, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<ProcessInstanceRow>($"select {InstCols} from process_instances i join process_definitions d on d.id = i.definition_id where i.status <> 'complete' and i.opened_at > now() - interval '120 days' order by i.updated_at limit @limit", new { limit })).ToList();
    }
    /// <summary>Instances with a document whose X12 group the partner rejected (997/999 R or P), not flagged yet; all tenants.</summary>
    public async Task<List<(Guid TenantId, Guid InstanceId, string Step, string Status, string Detail)>> RejectedAllTenantsAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<(Guid, Guid, string, string, string)>("""
            select distinct p.tenant_id, p.instance_id, p.step, a.ack_status, a.ack_detail
            from process_documents p join x12_acks a on a.message_id = p.message_id and a.tenant_id = p.tenant_id
            join process_instances i on i.id = p.instance_id
            where a.ack_status in ('R','P') and a.ack_at > now() - interval '30 days'
              and not exists (select 1 from jsonb_array_elements(i.flags) f where f->>'kind' = 'rejected' and f->>'step' = p.step)
            limit 500
            """)).ToList();
    }
    /// <summary>For the alerts: instances with a flag of this kind raised in the window.</summary>
    public async Task<List<ProcessInstanceRow>> FlaggedSinceAsync(Guid tenantId, string kind, int minutes, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ProcessInstanceRow>($"""
            select {InstCols} from process_instances i join process_definitions d on d.id = i.definition_id
            where exists (select 1 from jsonb_array_elements(i.flags) f where f->>'kind' = @kind and (f->>'at')::timestamptz > now() - make_interval(mins => @minutes))
            order by i.updated_at desc limit 200
            """, new { kind, minutes })).ToList();
    }
    /// <summary>Per definition and partner: instances opened in the period, complete, and complete on time (no late flag).</summary>
    public async Task<List<(string Definition, string Partner, long Total, long Complete, long OnTime)>> OnTimeAsync(Guid tenantId, int days, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<(string, string, long, long, long)>("""
            select d.name, i.partner, count(*), count(*) filter (where i.completed_at is not null),
                   count(*) filter (where i.completed_at is not null and not exists (select 1 from jsonb_array_elements(i.flags) f where f->>'kind' = 'late'))
            from process_instances i join process_definitions d on d.id = i.definition_id
            where i.opened_at > now() - make_interval(days => @days)
            group by d.name, i.partner order by d.name, i.partner
            """, new { days })).ToList();
    }
}
