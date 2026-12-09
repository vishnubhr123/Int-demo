using System.Collections.Concurrent;
using System.Diagnostics;
using System.Diagnostics.Metrics;
using Engine.Data;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
namespace Engine.Runtime.Cluster;

/// <summary>
/// Metrics ("NexBridge" meter) and traces ("NexBridge" activity source). Labels are bounded on purpose: tenant id,
/// channel name, destination name, node, kind and result. Never message ids or file names (those go on trace spans).
/// </summary>
public static class NbTelemetry
{
    public const string Name = "NexBridge";
    public static readonly Meter Meter = new(Name, "1.0");
    public static readonly ActivitySource Traces = new(Name, "1.0");
    public static readonly Counter<long> Received = Meter.CreateCounter<long>("nexbridge.messages.received", "{message}", "Messages received, per tenant and channel.");
    public static readonly Counter<long> Filtered = Meter.CreateCounter<long>("nexbridge.messages.filtered", "{message}", "Messages filtered out.");
    public static readonly Counter<long> Errored = Meter.CreateCounter<long>("nexbridge.messages.errored", "{message}", "Messages that failed while being processed.");
    public static readonly Counter<long> Sent = Meter.CreateCounter<long>("nexbridge.deliveries.sent", "{delivery}", "Deliveries sent, per tenant, channel and destination.");
    public static readonly Counter<long> DeliveryFailed = Meter.CreateCounter<long>("nexbridge.deliveries.failed", "{delivery}", "Delivery attempts that failed (final = no more retries).");
    public static readonly Histogram<double> DeliveryDuration = Meter.CreateHistogram<double>("nexbridge.delivery.duration", "s", "Time to send one delivery.");
    public static readonly Counter<long> ScheduleRuns = Meter.CreateCounter<long>("nexbridge.schedule.runs", "{run}", "Schedule runs by result (started, skipped).");
    public static readonly Counter<long> AlertsFired = Meter.CreateCounter<long>("nexbridge.alerts.fired", "{alert}", "Alerts fired, by kind.");
    public static readonly Counter<long> QuotaHits = Meter.CreateCounter<long>("nexbridge.quota.exceeded", "{event}", "Tenant limits hit, by kind.");

    private static readonly ConcurrentDictionary<Guid, (long Depth, double OldestSeconds)> Queue = new();
    private static readonly ConcurrentDictionary<Guid, string> TenantNames = new();
    private static Func<int>? _sourcesHere;
    private static string _node = "";
    static NbTelemetry()
    {
        Meter.CreateObservableGauge("nexbridge.queue.depth", () => Queue.Select(kv => new Measurement<long>(kv.Value.Depth, new KeyValuePair<string, object?>("tenant", kv.Key.ToString()))), "{delivery}", "Deliveries waiting (queued, retry, waiting), per tenant.");
        Meter.CreateObservableGauge("nexbridge.queue.oldest", () => Queue.Select(kv => new Measurement<double>(kv.Value.OldestSeconds, new KeyValuePair<string, object?>("tenant", kv.Key.ToString()))), "s", "Age of the oldest waiting delivery, per tenant.");
        Meter.CreateObservableGauge("nexbridge.sources.read", () => new Measurement<int>(_sourcesHere?.Invoke() ?? 0, new KeyValuePair<string, object?>("node", _node)), "{source}", "Polling sources this server reads (holds the lease of).");
        Meter.CreateObservableGauge("nexbridge.tenant.info", () => TenantNames.Select(kv => new Measurement<int>(1, new KeyValuePair<string, object?>("tenant", kv.Key.ToString()), new KeyValuePair<string, object?>("name", kv.Value))), null, "Tenant id to name, for dashboards.");
    }
    public static void SetQueue(IReadOnlyDictionary<Guid, (long, double)> q) { Queue.Clear(); foreach (var (k, v) in q) Queue[k] = v; }
    public static void SetTenants(IReadOnlyDictionary<Guid, string> names) { foreach (var (k, v) in names) TenantNames[k] = v; }
    public static void SetSources(string node, Func<int> count) { _node = node; _sourcesHere = count; }
    public static KeyValuePair<string, object?> T(string key, object? value) => new(key, value);
}

/// <summary>Reads the queue depth per tenant every 15 seconds for the gauges (one query, not per scrape).</summary>
public sealed class QueueMetrics(Db db, TenantRepo tenants, Engine.EngineManager engine, ILogger<QueueMetrics> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        NbTelemetry.SetSources(engine.Node, () => engine.Running.Count(r => r.NeedsLease && r.SourceRunning));
        while (!ct.IsCancellationRequested)
        {
            try
            {
                await using var c = await db.OpenSystemAsync(ct);
                var rows = await Dapper.SqlMapper.QueryAsync<(Guid T, long N, double Oldest)>(c, """
                    select tenant_id, count(*), coalesce(extract(epoch from now() - min(created_at)), 0)::float8
                    from message_destinations where status in ('QUEUED','RETRY','WAITING') group by tenant_id
                    """);
                NbTelemetry.SetQueue(rows.ToDictionary(r => r.T, r => (r.N, r.Oldest)));
                NbTelemetry.SetTenants((await tenants.ListAsync()).ToDictionary(t => t.Id, t => t.Name));
            }
            catch (OperationCanceledException) { break; }
            catch (Exception ex) { log.LogDebug(ex, "queue metrics"); }
            try { await Task.Delay(TimeSpan.FromSeconds(15), ct); } catch (OperationCanceledException) { break; }
        }
    }
}
