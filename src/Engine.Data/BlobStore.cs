using System.IO.Compression;
using System.Text;
namespace Engine.Data;

/// <summary>Holds large message bodies outside PostgreSQL. The database keeps a short reference instead.</summary>
public interface IBlobStore
{
    Task<string> PutAsync(Guid tenantId, string text, CancellationToken ct);
    Task<string> GetAsync(Guid tenantId, string key, CancellationToken ct);
    /// <summary>Removes bodies older than the given number of days. Returns how many were removed.</summary>
    Task<int> PruneAsync(int olderThanDays, CancellationToken ct);
}

public sealed class BlobOptions
{
    /// <summary>Bodies longer than this many characters are stored outside the database.</summary>
    public int InlineLimit { get; set; } = 512 * 1024;
    public string Root { get; set; } = "data";
}

/// <summary>gzip files under DataRoot/blobs/tenant/yyyy/MM/dd. Point DataRoot at shared storage (EFS, NFS) when several nodes run.</summary>
public sealed class FileBlobStore(BlobOptions o) : IBlobStore
{
    private string Root => Path.GetFullPath(Path.Combine(o.Root, "_blobs"));

    public async Task<string> PutAsync(Guid tenantId, string text, CancellationToken ct)
    {
        var key = $"{tenantId:N}/{DateTime.UtcNow:yyyy/MM/dd}/{Guid.NewGuid():N}.gz";
        var path = Path.Combine(Root, key.Replace('/', Path.DirectorySeparatorChar));
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var tmp = path + ".tmp";
        await using (var fs = File.Create(tmp))
        await using (var gz = new GZipStream(fs, CompressionLevel.Fastest))
        await using (var w = new StreamWriter(gz, new UTF8Encoding(false)))
            await w.WriteAsync(text.AsMemory(), ct);
        File.Move(tmp, path);
        return key;
    }

    public async Task<string> GetAsync(Guid tenantId, string key, CancellationToken ct)
    {
        // a key always starts with its tenant, so one tenant cannot read another's bodies
        if (!key.StartsWith(tenantId.ToString("N") + "/", StringComparison.Ordinal) || key.Contains("..")) throw new UnauthorizedAccessException("Not this tenant's message body.");
        var path = Path.Combine(Root, key.Replace('/', Path.DirectorySeparatorChar));
        if (!File.Exists(path)) return $"(the message body was removed: {key})";
        await using var fs = File.OpenRead(path);
        await using var gz = new GZipStream(fs, CompressionMode.Decompress);
        using var r = new StreamReader(gz, Encoding.UTF8);
        return await r.ReadToEndAsync(ct);
    }

    public Task<int> PruneAsync(int olderThanDays, CancellationToken ct)
    {
        var n = 0;
        if (!Directory.Exists(Root)) return Task.FromResult(0);
        var cutoff = DateTime.UtcNow.Date.AddDays(-olderThanDays);
        foreach (var tenant in Directory.EnumerateDirectories(Root))
            foreach (var y in Directory.EnumerateDirectories(tenant))
                foreach (var m in Directory.EnumerateDirectories(y))
                    foreach (var d in Directory.EnumerateDirectories(m))
                    {
                        if (!DateTime.TryParse($"{Path.GetFileName(y)}-{Path.GetFileName(m)}-{Path.GetFileName(d)}", out var day) || day >= cutoff) continue;
                        n += Directory.EnumerateFiles(d).Count();
                        Directory.Delete(d, true);
                    }
        return Task.FromResult(n);
    }
}

/// <summary>Stores a body outside the database when it is large, and reads it back.</summary>
public static class Blob
{
    public const string Marker = "\u0001nb-blob:";
    public static bool IsRef(string? s) => s is not null && s.StartsWith(Marker, StringComparison.Ordinal);

    public static async Task<string> PackAsync(IBlobStore? store, BlobOptions? o, Guid tenantId, string text, CancellationToken ct)
        => store is null || o is null || text.Length <= o.InlineLimit ? text : Marker + await store.PutAsync(tenantId, text, ct);

    public static async Task<string> UnpackAsync(IBlobStore? store, Guid tenantId, string text, CancellationToken ct)
        => store is not null && IsRef(text) ? await store.GetAsync(tenantId, text[Marker.Length..], ct) : text;
}
