using Dapper;

namespace Engine.Data;

public sealed class ArchivedDestination
{
    public string Name { get; set; } = "";
    public string Status { get; set; } = "";
    public int Attempts { get; set; }
    public string? LastError { get; set; }
    public DateTime? SentAt { get; set; }
}

public sealed class ArchivedMessage
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public Guid ChannelId { get; set; }
    public string ChannelName { get; set; } = "";
    public DateTime ReceivedAt { get; set; }
    public string Status { get; set; } = "";
    public string? CorrelationId { get; set; }
    public string? Error { get; set; }
    public Dictionary<string, string> Content { get; set; } = new();
    public List<ArchivedDestination> Destinations { get; set; } = new();
    /// <summary>The channel's own "archive before removing" choice; null = the server setting.</summary>
    [System.Text.Json.Serialization.JsonIgnore] public bool? ArchiveFlag { get; set; }
}

public sealed class ArchiveRepo(Db db, IBlobStore? blobs = null)
{
    /// <summary>
    /// Hands finished messages older than the retention period to <paramref name="archive"/> in batches and deletes each batch only after
    /// the archive call returned. If archiving fails nothing is deleted. Returns the number of messages removed.
    /// </summary>
    public async Task<int> ArchiveAndPruneAsync(int retentionDays, Func<IReadOnlyList<ArchivedMessage>, CancellationToken, Task> archive, Guid? tenantId = null, int batch = 500, CancellationToken ct = default)
    {
        var total = 0;
        await using var c = await db.OpenSystemAsync(ct);
        // channels may keep messages for less (or more) time than the server setting; 0 means never remove
        var minDays = await c.ExecuteScalarAsync<int?>(
            """
            select min(d) from (
              select coalesce((config->>'retentionDays')::int, @retentionDays) as d from channels where (@tenantId::uuid is null or tenant_id = @tenantId)
            ) x where d <> 0
            """, new { retentionDays, tenantId });
        if (minDays is null) return 0;
        while (true)
        {
            var rows = (await c.QueryAsync<ArchivedMessage>(
                $"""
                select m.id, m.tenant_id, m.channel_id, ch.name as channel_name, m.received_at, m.status, m.correlation_id, m.error,
                       (ch.config->>'archiveBeforePrune')::boolean as archive_flag
                from messages m join channels ch on ch.id = m.channel_id
                where m.received_at < now() - make_interval(days => @minDays)
                  and m.received_at < now() - make_interval(days => coalesce((ch.config->>'retentionDays')::int, @retentionDays))
                  and coalesce((ch.config->>'retentionDays')::int, @retentionDays) <> 0
                  and m.status in ('SENT','FILTERED','PROCESSED','ERROR','REJECTED')
                  and (@tenantId::uuid is null or m.tenant_id = @tenantId)
                  and not {LegalHoldRepo.HeldSql("m")}
                order by m.received_at limit @batch
                """, new { retentionDays, tenantId, batch, minDays })).ToList();
            if (rows.Count == 0) return total;
            var ids = rows.Select(r => r.Id).ToArray();
            var byId = rows.ToDictionary(r => r.Id);
            foreach (var x in await c.QueryAsync<(Guid MessageId, string Kind, string Content)>("select message_id, kind, content from message_content where message_id = any(@ids)", new { ids }))
                byId[x.MessageId].Content[x.Kind] = await Blob.UnpackAsync(blobs, byId[x.MessageId].TenantId, x.Content, ct);
            foreach (var x in await c.QueryAsync<(Guid MessageId, string Name, string Status, int Attempts, string? LastError, DateTime? SentAt)>(
                         "select message_id, destination_name, status, attempts, last_error, sent_at from message_destinations where message_id = any(@ids) order by created_at", new { ids }))
                byId[x.MessageId].Destinations.Add(new ArchivedDestination { Name = x.Name, Status = x.Status, Attempts = x.Attempts, LastError = x.LastError, SentAt = x.SentAt });
            await archive(rows, ct);
            total += await c.ExecuteAsync("delete from messages where id = any(@ids)", new { ids });
        }
    }

    /// <summary>
    /// Removes the bodies (raw, transformed, sent) of finished messages in channels that set contentRetentionDays, keeping the message
    /// row, its status and delivery history (Mirth's "prune content only"). Returns the number of messages whose content was removed.
    /// </summary>
    public async Task<int> PruneContentAsync(Guid? tenantId = null, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return await c.ExecuteAsync(
            $"""
            with old as (
              select m.id from messages m join channels ch on ch.id = m.channel_id
              where (ch.config->>'contentRetentionDays')::int > 0
                and m.received_at < now() - make_interval(days => (ch.config->>'contentRetentionDays')::int)
                and m.status in ('SENT','FILTERED','PROCESSED','ERROR','REJECTED')
                and (@tenantId::uuid is null or m.tenant_id = @tenantId)
                and exists (select 1 from message_content mc where mc.message_id = m.id)
                and not {LegalHoldRepo.HeldSql("m")}
              limit 5000
            ), gone as (delete from message_content mc using old where mc.message_id = old.id returning mc.message_id)
            select count(distinct message_id) from gone
            """, new { tenantId });
    }
}