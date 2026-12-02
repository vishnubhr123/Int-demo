using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using Engine.Core;
using Microsoft.Extensions.Logging;

namespace Engine.Runtime.Connectors;

public static class Glob
{
    public static bool IsMatch(string name, string pattern)
    {
        if (string.IsNullOrWhiteSpace(pattern) || pattern == "*" || pattern == "*.*") return true;
        var rx = "^" + Regex.Escape(pattern).Replace("\\*", ".*").Replace("\\?", ".") + "$";
        return Regex.IsMatch(name, rx, RegexOptions.IgnoreCase);
    }
}

/// <summary>Base for sources that poll on an interval.</summary>
public abstract class PollingSource(ConnectorContext ctx) : ISourceConnector
{
    protected ConnectorContext Ctx => ctx;
    private CancellationTokenSource? _cts;
    private Task? _loop;

    protected abstract Task PollAsync(MessageSink sink, CancellationToken ct);

    public Task StartAsync(MessageSink sink, CancellationToken ct)
    {
        var interval = TimeSpan.FromSeconds(Math.Max(1, ctx.Config.GetInt("pollSeconds", 5)));
        _cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var token = _cts.Token;
        _loop = Task.Run(async () =>
        {
            while (!token.IsCancellationRequested)
            {
                try { await PollAsync(sink, token); }
                catch (OperationCanceledException) when (token.IsCancellationRequested) { break; }
                catch (Exception ex) { ctx.Logger.LogWarning(ex, "Poll failed for channel {Channel}", ctx.ChannelName); }
                try { await Task.Delay(interval, token); } catch (OperationCanceledException) { break; }
            }
        }, token);
        return Task.CompletedTask;
    }

    public async ValueTask DisposeAsync()
    {
        _cts?.Cancel();
        if (_loop is not null) { try { await _loop; } catch { /* stopping */ } }
        _cts?.Dispose();
    }
}

public static class ConnectorFactory
{
    public static ISourceConnector CreateSource(ConnectorContext c) => c.Config.Type.ToLowerInvariant() switch
    {
        "file" => new FileSource(c),
        "sftp" => new SftpSource(c),
        "ftp" or "ftps" => new FtpSource(c),
        "http" => new HttpSource(c),
        "mllp" => new MllpSource(c),
        "kafka" => new KafkaSource(c),
        "db" or "postgres" => new DbSource(c),
        _ => throw new ArgumentException($"Unknown source connector type '{c.Config.Type}'.")
    };

    public static IDestinationConnector CreateDestination(ConnectorContext c) => c.Config.Type.ToLowerInvariant() switch
    {
        "file" => new FileDestination(c),
        "sftp" => new SftpDestination(c),
        "ftp" or "ftps" => new FtpDestination(c),
        "http" => new HttpDestination(c),
        "mllp" => new MllpDestination(c),
        "kafka" => new KafkaDestination(c),
        "db" or "postgres" => new DbDestination(c),
        "channel" => new ChannelDestination(c),
        _ => throw new ArgumentException($"Unknown destination connector type '{c.Config.Type}'.")
    };

    public static readonly string[] SourceTypes = ["file", "sftp", "ftp", "http", "mllp", "kafka", "db"];
    public static readonly string[] DestinationTypes = ["file", "sftp", "ftp", "http", "mllp", "kafka", "db", "channel"];
}
