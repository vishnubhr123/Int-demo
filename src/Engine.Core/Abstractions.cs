using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Logging;

namespace Engine.Core;

public sealed class EngineOptions
{
    /// <summary>Root folder for tenant file connectors. Each tenant gets a sub-folder.</summary>
    public string DataRoot { get; set; } = Path.Combine(AppContext.BaseDirectory, "data");
    /// <summary>When false, file connectors may only use paths below DataRoot/tenantId.</summary>
    public bool AllowAbsolutePaths { get; set; }
    /// <summary>
    /// Shadow run next to the old system: every destination except channel-to-channel routing only captures what it would send
    /// (tenant folder _shadow/). Set it for the whole server (Engine__ShadowMode=true); feed the server copies of the traffic only.
    /// </summary>
    public bool ShadowMode { get; set; }
    /// <summary>When false, HTTP/SFTP/MLLP targets in private or loopback ranges are blocked.</summary>
    public bool AllowPrivateNetworkTargets { get; set; }
    public bool AllowCSharpScripts { get; set; } = true;
    /// <summary>Serial (RS-232) connectors open ports of the machine itself, so they are off unless the server is set up for devices.</summary>
    public bool AllowSerialPorts { get; set; }
    /// <summary>Set false on nodes that should serve the API only.</summary>
    public bool RunEngine { get; set; } = true;
    public int ScriptTimeoutSeconds { get; set; } = 10;
    public int MaxMessageBytes { get; set; } = 200 * 1024 * 1024;
    /// <summary>Bodies larger than this (characters) are kept outside PostgreSQL in the blob store.</summary>
    public int InlineContentLimit { get; set; } = 512 * 1024;
    /// <summary>S3 bucket for large bodies. Empty keeps them as gzip files under DataRoot (use shared storage with several nodes).</summary>
    public string BlobBucket { get; set; } = "";
    public string BlobRegion { get; set; } = "us-east-1";
    /// <summary>How many messages larger than InlineContentLimit one node processes at the same time (protects memory).</summary>
    public int LargeMessageParallelism { get; set; } = 2;
    /// <summary>How many files a file, SFTP or FTP source processes at the same time. 1 keeps the order the files arrived in.</summary>
    public int SourceParallelism { get; set; } = 4;
    /// <summary>This node's name for source leases. Empty uses the machine name and a random suffix.</summary>
    public string NodeName { get; set; } = "";
    public int RetentionDays { get; set; } = 30;
    /// <summary>Write messages to the archive before they are deleted after RetentionDays.</summary>
    public bool ArchiveBeforePrune { get; set; } = true;
    /// <summary>Set to archive to Amazon S3 instead of the local folder.</summary>
    public string ArchiveBucket { get; set; } = "";
    public string ArchiveRegion { get; set; } = "us-east-1";
    public int DispatcherBatchSize { get; set; } = 200;
    public int DispatcherParallelism { get; set; } = 16;
    /// <summary>How often every switched-on connector is tested (minutes). 0 turns the check off.</summary>
    public int ConnectivityCheckMinutes { get; set; } = 5;
}

public sealed record InboundMessage(string Content, IReadOnlyDictionary<string, string> SourceMap, string? CorrelationId = null, string? DedupKey = null)
{
    public static InboundMessage Of(string content, params (string Key, string Value)[] map)
        => new(content, map.ToDictionary(x => x.Key, x => x.Value));
}

public sealed record SinkResult(Guid MessageId, string Status, string? Error)
{
    public bool Failed => Status == MessageStatus.Error;
    /// <summary>"Respond from" a destination: what that destination answered (after its response transformer). Null = use the source's own reply.</summary>
    public string? Response { get; init; }
    /// <summary>The destination the source responds with failed or did not answer in time.</summary>
    public bool ResponseFailed { get; init; }
}

public delegate Task<SinkResult> MessageSink(InboundMessage message, CancellationToken ct);

public sealed record OutboundMessage(
    Guid MessageId,
    Guid DestinationRowId,
    string DestinationName,
    string Content,
    IReadOnlyDictionary<string, string> SourceMap,
    IReadOnlyDictionary<string, string> ChannelMap);

public interface IChannelRouter
{
    Task<SinkResult> SubmitAsync(Guid tenantId, string channelName, InboundMessage message, CancellationToken ct);
}

public sealed record ConnectorContext(
    Guid TenantId,
    Guid ChannelId,
    string ChannelName,
    ConnectorConfig Config,
    EngineOptions Options,
    ILogger Logger,
    IChannelRouter Router);

public interface ISourceConnector : IAsyncDisposable
{
    /// <summary>Starts background work and returns. Messages are pushed to <paramref name="sink"/>.</summary>
    Task StartAsync(MessageSink sink, CancellationToken ct);
}

public interface IDestinationConnector : IAsyncDisposable
{
    /// <summary>Throw on failure; the dispatcher retries with back-off.</summary>
    Task SendAsync(OutboundMessage message, CancellationToken ct);
}

/// <summary>A destination whose system answers (HTTP body, SOAP reply, HL7 ACK). The answer is stored, can be transformed, and a source can reply with it.</summary>
public interface IResponseDestination : IDestinationConnector
{
    Task<string?> SendForResponseAsync(OutboundMessage message, CancellationToken ct);
}

/// <summary>Replaces {{name}} tokens in file names, URLs, topics and SQL-free templates.</summary>
public static class Templates
{
    private static readonly Regex Token = new(@"\{\{\s*([\w\.\-]+)\s*\}\}", RegexOptions.Compiled);

    public static string Render(string template, OutboundMessage m, string channelName)
        => Token.Replace(template, match =>
        {
            var key = match.Groups[1].Value;
            var now = DateTime.UtcNow;
            switch (key.ToLowerInvariant())
            {
                case "messageid": return m.MessageId.ToString("N");
                case "channel": return channelName;
                case "timestamp": return now.ToString("yyyyMMddHHmmssfff");
                case "date": return now.ToString("yyyyMMdd");
                case "uuid": return Guid.NewGuid().ToString("N");
                case "destination": return m.DestinationName;
                // the name of the file the message came from (file, SFTP, FTP, S3 and e-mail sources)
                case "filename": return m.SourceMap.TryGetValue("originalFilename", out var fn) ? fn : m.SourceMap.TryGetValue("filename", out var fn2) ? fn2 : "";
            }
            if (key.StartsWith("source.", StringComparison.OrdinalIgnoreCase) && m.SourceMap.TryGetValue(key[7..], out var s)) return s;
            if (key.StartsWith("map.", StringComparison.OrdinalIgnoreCase) && m.ChannelMap.TryGetValue(key[4..], out var c)) return c;
            return "";
        });

    /// <summary>Makes a rendered value safe to use as a single file name.</summary>
    public static string SafeFileName(string name)
    {
        var f = Path.GetFileName(name.Replace('\\', '/'));
        foreach (var ch in Path.GetInvalidFileNameChars()) f = f.Replace(ch, '_');
        return string.IsNullOrWhiteSpace(f) ? "message.dat" : f;
    }
}

public static class PathGuard
{
    /// <summary>Resolves a connector folder. Relative paths live under DataRoot/tenantId and cannot escape it.</summary>
    public static string Resolve(EngineOptions o, Guid tenantId, string dir)
    {
        var root = Path.GetFullPath(Path.Combine(o.DataRoot, tenantId.ToString("N")));
        dir ??= "";
        // the same rules on every server: a setting written on Windows (C:\in, \\share\in, ..\..\etc) is not a harmless
        // file name on Linux, so drive and network paths count as absolute and \ separates folders everywhere
        var windowsAbsolute = System.Text.RegularExpressions.Regex.IsMatch(dir, @"^[A-Za-z]:[\\/]") || dir.StartsWith(@"\\", StringComparison.Ordinal);
        var path = OperatingSystem.IsWindows() ? dir : dir.Replace('\\', '/');
        if (windowsAbsolute || Path.IsPathRooted(path))
        {
            if (!o.AllowAbsolutePaths) throw new ArgumentException("Absolute paths are not allowed. Use a path relative to your tenant folder.");
            // a Windows drive path cannot be resolved on Linux; it is kept as written and fails where it is used
            return windowsAbsolute && !OperatingSystem.IsWindows() ? dir : Path.GetFullPath(path);
        }
        var full = Path.GetFullPath(Path.Combine(root, path));
        if (!full.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) && !string.Equals(full, root, StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Path escapes the tenant folder.");
        return full;
    }
}

public static class NetworkGuard
{
    /// <summary>Blocks link-local (cloud metadata) always, and private/loopback ranges unless allowed.</summary>
    public static async Task EnsureAllowedAsync(string host, EngineOptions o, CancellationToken ct)
    {
        IPAddress[] addrs;
        if (IPAddress.TryParse(host, out var ip)) addrs = [ip];
        else
        {
            try { addrs = await Dns.GetHostAddressesAsync(host, ct); }
            catch (SocketException) { throw new InvalidOperationException($"Host '{host}' could not be resolved."); }
        }
        foreach (var a in addrs)
        {
            if (IsLinkLocal(a)) throw new InvalidOperationException($"Target {host} is in a blocked range (link-local).");
            if (!o.AllowPrivateNetworkTargets && IsPrivateOrLoopback(a))
                throw new InvalidOperationException($"Target {host} is a private or loopback address and is not allowed.");
        }
    }

    private static bool IsLinkLocal(IPAddress a)
    {
        if (a.IsIPv6LinkLocal) return true;
        if (a.IsIPv4MappedToIPv6) a = a.MapToIPv4();
        var b = a.GetAddressBytes();
        return a.AddressFamily == AddressFamily.InterNetwork && b[0] == 169 && b[1] == 254;
    }

    private static bool IsPrivateOrLoopback(IPAddress a)
    {
        if (IPAddress.IsLoopback(a)) return true;
        if (a.IsIPv4MappedToIPv6) a = a.MapToIPv4();
        var b = a.GetAddressBytes();
        if (a.AddressFamily == AddressFamily.InterNetwork)
            return b[0] == 10 || (b[0] == 172 && b[1] is >= 16 and <= 31) || (b[0] == 192 && b[1] == 168) || b[0] == 0;
        return (b[0] & 0xFE) == 0xFC; // fc00::/7
    }
}

public static class PayloadCodec
{
    public static string Decode(byte[] bytes, string mode)
        => mode.Equals("base64", StringComparison.OrdinalIgnoreCase) ? Convert.ToBase64String(bytes) : Encoding.UTF8.GetString(bytes);

    public static byte[] Encode(string content, string mode)
        => mode.Equals("base64", StringComparison.OrdinalIgnoreCase) ? Convert.FromBase64String(content) : Encoding.UTF8.GetBytes(content);
}
