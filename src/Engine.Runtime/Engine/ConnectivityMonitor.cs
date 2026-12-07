using System.Collections.Concurrent;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Connectors;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
namespace Engine.Runtime.Engine;

public sealed record ConnectionStatus(Guid TenantId, Guid ChannelId, string Channel, string Connector, string Role, string Type, string Target,
    bool Ok, string Message, long Milliseconds, DateTime CheckedAt, int FailuresInARow, DateTime? DownSince);

/// <summary>
/// Checks every switched-on channel's network connectors on a timer, so a broken SFTP password or a firewall change
/// shows up (and alerts) before messages start to pile up. Results are kept in memory on each engine node.
/// </summary>
public sealed class ConnectivityMonitor(ChannelRepo channels, EngineOptions options, ILogger<ConnectivityMonitor> log, ConfigRepo? configValues = null) : BackgroundService
{
    private static readonly HashSet<string> Network = new(StringComparer.OrdinalIgnoreCase)
        { "sftp", "ftp", "ftps", "http", "api", "soap", "fhir", "mllp", "kafka", "db", "postgres", "smtp", "email", "s3", "dicom", "jms", "as2" };
    private readonly ConcurrentDictionary<(Guid Channel, string Connector), ConnectionStatus> _status = new();

    public IReadOnlyList<ConnectionStatus> For(Guid tenantId) =>
        _status.Values.Where(s => s.TenantId == tenantId).OrderBy(s => s.Ok).ThenBy(s => s.Channel).ThenBy(s => s.Connector).ToList();

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        if (!options.RunEngine || options.ConnectivityCheckMinutes <= 0) return;
        try { await Task.Delay(TimeSpan.FromSeconds(20), ct); } catch (OperationCanceledException) { return; }
        while (!ct.IsCancellationRequested)
        {
            try { await CheckAllAsync(ct); }
            catch (OperationCanceledException) { break; }
            catch (Exception ex) { log.LogError(ex, "Connectivity check failed"); }
            try { await Task.Delay(TimeSpan.FromMinutes(options.ConnectivityCheckMinutes), ct); } catch (OperationCanceledException) { break; }
        }
    }

    public async Task CheckAllAsync(CancellationToken ct)
    {
        var rows = await channels.ListEnabledAllTenantsAsync(ct);
        var work = new List<(ChannelRow Row, string Name, string Role, ConnectorConfig Cfg)>();
        foreach (var row in rows)
        {
            var cfg = row.ParseConfig();
            // listeners (HTTP, MLLP, DICOM sources) wait for others to connect, so there is nothing to reach out to
            if (Network.Contains(cfg.Source.Type) && cfg.Source.Type.ToLowerInvariant() is not ("http" or "mllp" or "dicom" or "soap" or "as2")) work.Add((row, "Source", "source", cfg.Source));
            foreach (var d in cfg.Destinations.Where(d => d.Enabled && Network.Contains(d.Type))) work.Add((row, d.Name, "destination", d));
        }
        // {{cfg.KEY}} settings are filled from each tenant's Configuration page, as the channel does when it starts
        var values = new Dictionary<Guid, IReadOnlyDictionary<string, string>>();
        if (configValues is not null) foreach (var t in work.Select(w => w.Row.TenantId).Distinct()) values[t] = await configValues.MapAsync(t, ct);
        work = work.Select(w => values.TryGetValue(w.Row.TenantId, out var v) ? (w.Row, w.Name, w.Role, CfgTokens.Apply(w.Cfg, v)) : w).ToList();
        var seen = work.Select(w => (w.Row.Id, w.Name)).ToHashSet();
        await Parallel.ForEachAsync(work, new ParallelOptions { MaxDegreeOfParallelism = 8, CancellationToken = ct }, async (w, token) =>
        {
            var r = await ConnectionTester.TestAsync(w.Cfg, options, token, w.Row.TenantId, w.Role);
            var key = (w.Row.Id, w.Name);
            _status.TryGetValue(key, out var prev);
            var fails = r.Ok ? 0 : (prev?.FailuresInARow ?? 0) + 1;
            DateTime? downSince = r.Ok ? null : prev?.DownSince ?? DateTime.UtcNow;
            _status[key] = new ConnectionStatus(w.Row.TenantId, w.Row.Id, w.Row.Name, w.Name, w.Role, w.Cfg.Type, Describe(w.Cfg), r.Ok, r.Message, r.Milliseconds, DateTime.UtcNow, fails, downSince);
            if (!r.Ok && fails == 1) log.LogWarning("Connection check failed for {Channel}/{Connector}: {Message}", w.Row.Name, w.Name, r.Message);
        });
        foreach (var k in _status.Keys.Where(k => !seen.Contains(k)).ToList()) _status.TryRemove(k, out _);
    }

    /// <summary>Where the connector points, without any secret.</summary>
    public static string Describe(ConnectorConfig c)
    {
        string S(string k) => c.Get(k);
        return c.Type.ToLowerInvariant() switch
        {
            "sftp" or "ftp" or "ftps" => $"{S("host")}:{(S("port") is { Length: > 0 } p ? p : c.Type == "sftp" ? "22" : "21")}",
            "http" or "api" or "soap" => Uri.TryCreate(S("url"), UriKind.Absolute, out var u) ? u.GetLeftPart(UriPartial.Authority) : "",
            "fhir" => Uri.TryCreate(S("baseUrl"), UriKind.Absolute, out var f) ? f.GetLeftPart(UriPartial.Authority) : "",
            "mllp" or "dicom" => $"{S("host")}:{S("port")}",
            "smtp" or "email" => $"{S("host")}:{S("port")}",
            "kafka" => S("bootstrapServers"),
            "s3" => "s3://" + S("bucket"),
            "db" or "postgres" => Db(c),
            _ => ""
        };
    }
    private static string Db(ConnectorConfig c)
    {
        try { var b = new System.Data.Common.DbConnectionStringBuilder { ConnectionString = c.Get("connectionString") }; foreach (var k in new[] { "Host", "Server", "Data Source" }) if (b.TryGetValue(k, out var v)) return $"{c.Get("dbType", "postgres")} {v}"; }
        catch { }
        return c.Get("dbType", "postgres");
    }
}
