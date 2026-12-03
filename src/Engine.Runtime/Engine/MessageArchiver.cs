using System.IO.Compression;
using System.Text.Json;
using Amazon.S3;
using Amazon.S3.Model;
using Engine.Core;
using Engine.Data;
using Microsoft.Extensions.Logging;

namespace Engine.Runtime.Engine;

/// <summary>
/// Keeps a copy of every message before it is removed from the database. One compressed JSON-lines file per company and day
/// (folder: DataRoot/&lt;company&gt;/archive), or objects in an S3 bucket when Engine:ArchiveBucket is set.
/// </summary>
public sealed class MessageArchiver(ArchiveRepo repo, EngineOptions options, ILogger<MessageArchiver> log)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<int> RunAsync(Guid? tenantId = null, CancellationToken ct = default)
    {
        // each channel may override the server setting for archiving
        var removed = await repo.ArchiveAndPruneAsync(options.RetentionDays, (batch, token) =>
        {
            var keep = batch.Where(m => m.ArchiveFlag ?? options.ArchiveBeforePrune).ToList();
            return keep.Count == 0 ? Task.CompletedTask : WriteBatchAsync(keep, token);
        }, tenantId, 500, ct);
        var emptied = await repo.PruneContentAsync(tenantId, ct);
        if (emptied > 0) log.LogInformation("Removed the content of {Count} message(s) past their channel's content retention", emptied);
        return removed;
    }

    private async Task WriteBatchAsync(IReadOnlyList<ArchivedMessage> batch, CancellationToken ct)
    {
        foreach (var group in batch.GroupBy(m => (m.TenantId, Day: m.ReceivedAt.ToString("yyyy-MM-dd"))))
        {
            await using var ms = new MemoryStream();
            await using (var gz = new GZipStream(ms, CompressionLevel.Optimal, leaveOpen: true))
            await using (var w = new StreamWriter(gz))
                foreach (var m in group) await w.WriteLineAsync(JsonSerializer.Serialize(m, Json));
            ms.Position = 0;
            if (!string.IsNullOrWhiteSpace(options.ArchiveBucket))
            {
                using var s3 = new AmazonS3Client(Amazon.RegionEndpoint.GetBySystemName(options.ArchiveRegion));
                var key = $"archive/{group.Key.TenantId:N}/{group.Key.Day}/{Guid.NewGuid():N}.jsonl.gz";
                await s3.PutObjectAsync(new PutObjectRequest { BucketName = options.ArchiveBucket, Key = key, InputStream = ms, ServerSideEncryptionMethod = ServerSideEncryptionMethod.AES256 }, ct);
            }
            else
            {
                var dir = Path.Combine(Path.GetFullPath(options.DataRoot), group.Key.TenantId.ToString("N"), "archive");
                Directory.CreateDirectory(dir);
                // gzip allows several members in one file, so a day can be appended to
                await using var fs = new FileStream(Path.Combine(dir, group.Key.Day + ".jsonl.gz"), FileMode.Append, FileAccess.Write, FileShare.Read);
                await ms.CopyToAsync(fs, ct);
            }
            log.LogInformation("Archived {Count} message(s) for {Tenant} ({Day})", group.Count(), group.Key.TenantId, group.Key.Day);
        }
    }
}