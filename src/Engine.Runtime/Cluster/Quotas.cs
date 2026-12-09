using System.Collections.Concurrent;
using Engine.Data;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
namespace Engine.Runtime.Cluster;

/// <summary>The tenant is over a limit. HTTP-type sources answer 429 (or 507 for storage) with this text.</summary>
public sealed class QuotaExceededException(string message, int status, int retryAfterSeconds) : Exception(message)
{
    public int Status { get; } = status;
    public int RetryAfterSeconds { get; } = retryAfterSeconds;
}

/// <summary>A token bucket: <c>perMinute</c> tokens, refilled evenly. Thread safe.</summary>
public sealed class TokenBucket(int perMinute)
{
    private readonly object _lock = new();
    private double _tokens = perMinute;
    private DateTime _at = DateTime.UtcNow;
    public int PerMinute { get; private set; } = perMinute;
    public void SetLimit(int perMinute) { lock (_lock) { PerMinute = perMinute; _tokens = Math.Min(_tokens, perMinute); } }
    private void Refill(DateTime now)
    {
        if (now <= _at) return;
        _tokens = Math.Min(PerMinute, _tokens + (now - _at).TotalSeconds * PerMinute / 60.0);
        _at = now;
    }
    public bool TryTake(DateTime? now = null) { lock (_lock) { Refill(now ?? DateTime.UtcNow); if (_tokens < 1) return false; _tokens -= 1; return true; } }
    public bool Empty(DateTime? now = null) { lock (_lock) { Refill(now ?? DateTime.UtcNow); return _tokens < 1; } }
    /// <summary>Seconds until the next token.</summary>
    public double WaitSeconds() { lock (_lock) { Refill(DateTime.UtcNow); return _tokens >= 1 ? 0 : (1 - _tokens) * 60.0 / Math.Max(1, PerMinute); } }
}

/// <summary>
/// Per-tenant limits on this server: messages received per minute, deliveries per minute and stored bytes. Limits are read
/// from the database every 30 seconds (storage every 5 minutes). Each limit that is hit is recorded once a minute per tenant.
/// </summary>
public sealed class QuotaService(QuotaRepo repo, AuditRepo audit, ILogger<QuotaService> log) : BackgroundService
{
    public static QuotaService? Current { get; set; }
    private readonly ConcurrentDictionary<Guid, TokenBucket> _intake = new(), _deliveries = new();
    private readonly ConcurrentDictionary<Guid, (long Used, long Limit)> _storage = new();
    private readonly ConcurrentDictionary<(Guid, string), DateTime> _recorded = new();
    private DateTime _nextStorage = DateTime.MinValue;

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        Current = this;
        while (!ct.IsCancellationRequested)
        {
            try { await RefreshAsync(ct); }
            catch (OperationCanceledException) { break; }
            catch (Exception ex) { log.LogWarning("Quota refresh failed: {Error}", ex.Message); }
            try { await Task.Delay(TimeSpan.FromSeconds(30), ct); } catch (OperationCanceledException) { break; }
        }
    }

    public async Task RefreshAsync(CancellationToken ct, bool storageNow = false)
    {
        var rows = await repo.ListAsync(ct);
        Apply(_intake, rows.ToDictionary(r => r.TenantId, r => r.IntakePerMinute));
        Apply(_deliveries, rows.ToDictionary(r => r.TenantId, r => r.DeliveriesPerMinute));
        if (storageNow || DateTime.UtcNow >= _nextStorage)
        {
            _nextStorage = DateTime.UtcNow.AddMinutes(5);
            var limited = rows.Where(r => r.StoredBytes is > 0).ToList();
            var used = await repo.StoredBytesAsync(limited.Select(r => r.TenantId).ToArray(), ct);
            _storage.Clear();
            foreach (var r in limited) _storage[r.TenantId] = (used.GetValueOrDefault(r.TenantId), r.StoredBytes!.Value);
        }
    }
    private static void Apply(ConcurrentDictionary<Guid, TokenBucket> buckets, Dictionary<Guid, int?> limits)
    {
        foreach (var (t, l) in limits)
        {
            if (l is not > 0) { buckets.TryRemove(t, out _); continue; }
            if (buckets.TryGetValue(t, out var b)) { if (b.PerMinute != l.Value) b.SetLimit(l.Value); }
            else buckets[t] = new TokenBucket(l.Value);
        }
        foreach (var t in buckets.Keys.Where(k => !limits.ContainsKey(k)).ToList()) buckets.TryRemove(t, out _);
    }

    /// <summary>
    /// Takes one message of intake. <paramref name="canRefuse"/> = an HTTP-type source (answers 429 / 507); polling
    /// sources are slowed instead: this waits for the next token.
    /// </summary>
    public async Task IntakeAsync(Guid tenantId, bool canRefuse, CancellationToken ct)
    {
        if (_storage.TryGetValue(tenantId, out var s) && s.Used >= s.Limit)
        {
            Record(tenantId, "storage", $"stored data {s.Used:N0} bytes reached the limit of {s.Limit:N0} bytes");
            if (canRefuse) throw new QuotaExceededException($"This tenant has used its storage limit ({s.Limit:N0} bytes). Ask the platform administrator, or let old messages be pruned.", 507, 300);
            await Task.Delay(TimeSpan.FromSeconds(30), ct);
            return;
        }
        if (!_intake.TryGetValue(tenantId, out var b)) return;
        while (!b.TryTake())
        {
            Record(tenantId, "intake", $"more than {b.PerMinute} messages per minute received");
            var wait = Math.Max(0.05, b.WaitSeconds());
            if (canRefuse) throw new QuotaExceededException($"Too many messages for this tenant: the limit is {b.PerMinute} per minute. Try again in {Math.Ceiling(wait)} s.", 429, (int)Math.Ceiling(wait));
            await Task.Delay(TimeSpan.FromSeconds(Math.Min(wait, 5)), ct);
        }
    }
    /// <summary>Tenants whose delivery bucket is empty right now (left out of the next claim).</summary>
    public Guid[] DeliveryThrottled() => _deliveries.Where(kv => kv.Value.Empty()).Select(kv => kv.Key).ToArray();
    /// <summary>Takes one delivery; false when the tenant is over its delivery limit.</summary>
    public bool TakeDelivery(Guid tenantId)
    {
        if (!_deliveries.TryGetValue(tenantId, out var b) || b.TryTake()) return true;
        Record(tenantId, "deliveries", $"more than {b.PerMinute} deliveries per minute");
        return false;
    }
    private void Record(Guid tenantId, string kind, string what)
    {
        var now = DateTime.UtcNow;
        if (_recorded.TryGetValue((tenantId, kind), out var last) && now - last < TimeSpan.FromMinutes(1)) return;
        _recorded[(tenantId, kind)] = now;
        NbTelemetry.QuotaHits.Add(1, NbTelemetry.T("kind", kind));
        log.LogWarning("Tenant {Tenant} is over its {Kind} limit: {What}", tenantId, kind, what);
        _ = Task.Run(async () =>
        {
            try { await audit.WriteAsync(tenantId, null, "system", "quota.exceeded", "tenant", tenantId.ToString(), new { kind, what }, ""); }
            catch (Exception ex) { log.LogDebug(ex, "quota audit"); }
        });
    }
}
