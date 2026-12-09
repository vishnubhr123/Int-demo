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

/// <summary>A source that can be asked to check for data right now (Run now button, schedules).</summary>
public interface ITriggerable
{
    void Trigger();
}

/// <summary>
/// Base for sources that poll. Settings: pollSeconds (0 = only when triggered), cron + timezone (poll at those times instead).
/// </summary>
public abstract class PollingSource(ConnectorContext ctx) : ISourceConnector, ITriggerable
{
    protected ConnectorContext Ctx => ctx;
    private CancellationTokenSource? _cts;
    private Task? _loop;
    private readonly SemaphoreSlim _trigger = new(0, 1);

    protected abstract Task PollAsync(MessageSink sink, CancellationToken ct);

    public void Trigger() { try { _trigger.Release(); } catch (SemaphoreFullException) { /* already pending */ } }
    /// <summary>True while the source is looking for new data.</summary>
    public bool Polling { get; private set; }
    public string? LastError { get; private set; }

    public Task StartAsync(MessageSink sink, CancellationToken ct)
    {
        var cfg = ctx.Config;
        var seconds = cfg.GetInt("pollSeconds", 5);
        CronExpression? cron = null;
        TimeZoneInfo tz = TimeZoneInfo.Utc;
        if (!string.IsNullOrWhiteSpace(cfg.Get("cron")))
        {
            cron = CronExpression.Parse(cfg.Get("cron"));
            tz = CronExpression.Zone(cfg.Get("timezone"));
        }
        var interval = seconds <= 0 ? (TimeSpan?)null : TimeSpan.FromSeconds(Math.Max(1, seconds));
        if (string.IsNullOrWhiteSpace(cfg.Get("cron")) && !string.IsNullOrWhiteSpace(cfg.Get("timezone"))) tz = CronExpression.Zone(cfg.Get("timezone"));
        // pollOnStart: check at once when the channel starts (default for an interval) or wait for the first interval / schedule time
        var onStart = cfg.Get("pollOnStart") is { Length: > 0 } os ? os.Equals("true", StringComparison.OrdinalIgnoreCase) : cron is null && interval is not null;
        var window = PollWindow.From(cfg);
        _cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var token = _cts.Token;
        _loop = Task.Run(async () =>
        {
            var firstRun = true;
            while (!token.IsCancellationRequested)
            {
                var triggered = false;
                if (!(firstRun && onStart))
                {
                    TimeSpan? wait = cron is not null
                        ? (cron.Next(DateTime.UtcNow, tz) is { } n ? n - DateTime.UtcNow : null)
                        : interval;
                    try
                    {
                        if (wait is null) { await _trigger.WaitAsync(token); triggered = true; }
                        else triggered = await _trigger.WaitAsync(wait.Value < TimeSpan.Zero ? TimeSpan.Zero : wait.Value, token);
                    }
                    catch (OperationCanceledException) { break; }
                }
                firstRun = false;
                // outside the active days / hours only "Run now" and schedules (a trigger) check for data
                if (!triggered && !window.IsActive(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz))) continue;
                Polling = true;
                try { await PollAsync(sink, token); }
                catch (OperationCanceledException) when (token.IsCancellationRequested) { break; }
                catch (Exception ex) { LastError = ex.Message; ctx.Logger.LogWarning(ex, "Poll failed for channel {Channel}", ctx.ChannelName); }
                finally { Polling = false; }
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
        "http" or "soap" => new HttpSource(c),
        "mllp" => new MllpSource(c),
        "kafka" => new KafkaSource(c),
        "db" or "postgres" => new DbSource(c),
        "api" => new ApiSource(c),
        "s3" => new S3Source(c),
        "dicom" => new DicomSource(c),
        "dicom-qr" => new DicomQrSource(c),
        "channel" => new ChannelSource(c),
        "jms" => new JmsSource(c),
        "imap" => new EmailSource(c),
        "fhir" => new HttpSource(c),
        "as2" => new HttpSource(c),
        "astm" => new AstmSource(c),
        "serial" => new SerialSource(c),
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
        "script" => new ScriptDestination(c),
        "smtp" or "email" => new SmtpDestination(c),
        "soap" => new SoapDestination(c),
        "fhir" => new FhirDestination(c),
        "s3" => new S3Destination(c),
        "dicom" => new DicomDestination(c),
        "dicom-find" => new DicomFindDestination(c),
        "jms" => new JmsDestination(c),
        "document" => new DocumentDestination(c),
        "astm" => new AstmDestination(c),
        "serial" => new SerialDestination(c),
        "as2" => new As2Destination(c),
        _ => throw new ArgumentException($"Unknown destination connector type '{c.Config.Type}'.")
    };

    public static readonly string[] SourceTypes = ["file", "sftp", "ftp", "http", "mllp", "kafka", "db", "api", "s3", "dicom", "dicom-qr", "channel", "script", "soap", "jms", "imap", "fhir", "astm", "serial", "as2"];
    public static readonly string[] DestinationTypes = ["file", "sftp", "ftp", "http", "mllp", "kafka", "db", "channel", "smtp", "s3", "dicom", "dicom-find", "soap", "fhir", "script", "jms", "document", "astm", "serial", "as2"];
}
