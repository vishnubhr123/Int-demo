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
        while (true)
        {
            var rows = (await c.QueryAsync<ArchivedMessage>(
                """
                select m.id, m.tenant_id, m.channel_id, ch.name as channel_name, m.received_at, m.status, m.correlation_id, m.error
                from messages m join channels ch on ch.id = m.channel_id
                where m.received_at < now() - make_interval(days => @retentionDays) and m.status in ('SENT','FILTERED','PROCESSED','ERROR')
                  and (@tenantId::uuid is null or m.tenant_id = @tenantId)
                order by m.received_at limit @batch
                """, new { retentionDays, tenantId, batch })).ToList();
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
}