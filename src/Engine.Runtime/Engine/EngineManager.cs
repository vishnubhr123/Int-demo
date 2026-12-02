using System.Collections.Concurrent;
using System.Text.Json;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Connectors;
using Engine.Runtime.Scripting;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Engine.Runtime.Engine;

public sealed record ChannelState(string State, string? Error, DateTime? DeployedAt, long Received, long Errors);

/// <summary>Deploys channels, runs the destination dispatcher (retry queue), and prunes old messages.</summary>
public sealed class EngineManager(
    ChannelRepo channels, MessageRepo messages, ScriptRunner scripts, EngineOptions options, ILogger<EngineManager> log)
    : BackgroundService, IChannelRouter
{
    private readonly ConcurrentDictionary<Guid, ChannelRuntime> _running = new();
    private readonly ConcurrentDictionary<Guid, string> _failures = new();
    private readonly ConcurrentDictionary<Guid, ConcurrentDictionary<string, object?>> _globals = new();
    private readonly SemaphoreSlim _deployLock = new(1, 1);
    private CancellationToken _stopping;

    public ChannelRuntime? Get(Guid channelId) => _running.TryGetValue(channelId, out var r) ? r : null;

    public ChannelState StateOf(Guid channelId)
    {
        if (_running.TryGetValue(channelId, out var r)) return new("DEPLOYED", null, r.DeployedAt, r.Received, r.Errors);
        if (_failures.TryGetValue(channelId, out var e)) return new("FAILED", e, null, 0, 0);
        return new("UNDEPLOYED", null, null, 0, 0);
    }

    public async Task DeployAsync(ChannelRow row, CancellationToken ct = default)
    {
        await _deployLock.WaitAsync(ct);
        try
        {
            if (_running.TryRemove(row.Id, out var old)) await old.DisposeAsync();
            _failures.TryRemove(row.Id, out _);
            var globals = _globals.GetOrAdd(row.TenantId, _ => new());
            var rt = new ChannelRuntime(row, messages, scripts, options, log, globals);
            try
            {
                await rt.StartAsync(this, _stopping == default ? ct : _stopping);
                _running[row.Id] = rt;
                log.LogInformation("Deployed channel {Name} ({Id})", row.Name, row.Id);
            }
            catch (Exception ex)
            {
                _failures[row.Id] = ex.Message;
                log.LogWarning(ex, "Deploy failed for channel {Name}", row.Name);
                throw;
            }
        }
        finally { _deployLock.Release(); }
    }

    public async Task UndeployAsync(Guid channelId)
    {
        await _deployLock.WaitAsync();
        try
        {
            _failures.TryRemove(channelId, out _);
            if (_running.TryRemove(channelId, out var rt)) await rt.DisposeAsync();
        }
        finally { _deployLock.Release(); }
    }

    public async Task<SinkResult> SubmitAsync(Guid tenantId, string channelName, InboundMessage message, CancellationToken ct)
    {
        var rt = _running.Values.FirstOrDefault(r => r.TenantId == tenantId && r.Name.Equals(channelName, StringComparison.OrdinalIgnoreCase))
                 ?? throw new InvalidOperationException($"Channel '{channelName}' is not deployed.");
        return await rt.ReceiveAsync(message, ct);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _stopping = stoppingToken;
        try
        {
            foreach (var row in await channels.ListEnabledAllTenantsAsync(stoppingToken))
            {
                try { await DeployAsync(row, stoppingToken); }
                catch (Exception) { /* recorded in _failures */ }
            }
        }
        catch (Exception ex) { log.LogError(ex, "Could not load channels at startup"); }

        var lastPrune = DateTime.MinValue;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var sent = await DispatchOnceAsync(stoppingToken);
                if (DateTime.UtcNow - lastPrune > TimeSpan.FromHours(1))
                {
                    lastPrune = DateTime.UtcNow;
                    var n = await messages.PruneAsync(options.RetentionDays, stoppingToken);
                    if (n > 0) log.LogInformation("Pruned {Count} messages older than {Days} days", n, options.RetentionDays);
                }
                if (sent == 0) await Task.Delay(TimeSpan.FromMilliseconds(500), stoppingToken);
            }
            catch (OperationCanceledException) { break; }
            catch (Exception ex)
            {
                log.LogError(ex, "Dispatcher loop error");
                try { await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken); } catch (OperationCanceledException) { break; }
            }
        }

        foreach (var id in _running.Keys.ToList()) await UndeployAsync(id);
    }

    /// <summary>Claims due destination rows and sends them. Returns the number processed.</summary>
    public async Task<int> DispatchOnceAsync(CancellationToken ct)
    {
        var ids = _running.Keys.ToArray();
        var due = await messages.ClaimDueAsync(ids, options.DispatcherBatchSize, ct);
        if (due.Count == 0) return 0;
        await Parallel.ForEachAsync(due, new ParallelOptions { MaxDegreeOfParallelism = options.DispatcherParallelism, CancellationToken = ct },
            async (d, token) => await SendOneAsync(d, token));
        return due.Count;
    }

    private async Task SendOneAsync(DueDestination d, CancellationToken ct)
    {
        _running.TryGetValue(d.ChannelId, out var rt);
        try
        {
            if (rt is null || !rt.Destinations.TryGetValue(d.DestinationName, out var connector))
                throw new InvalidOperationException("Destination is not deployed.");
            var map = Deserialize(d.Map);
            var src = Deserialize(d.SourceMap);
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromMinutes(4));
            await connector.SendAsync(new OutboundMessage(d.MessageId, d.Id, d.DestinationName, d.Payload, src, map), timeout.Token);
            await messages.MarkSentAsync(d, CancellationToken.None);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            var cfg = rt?.Config;
            var max = cfg?.MaxRetries ?? 3;
            var backoff = cfg?.RetryBackoffSeconds ?? 5;
            var attemptNo = d.Attempts + 1;
            var final = attemptNo > max;
            var delay = TimeSpan.FromSeconds(Math.Min(900, backoff * Math.Pow(2, Math.Min(d.Attempts, 10))));
            log.LogWarning("Send failed for {Dest} (attempt {N}/{Max}): {Error}", d.DestinationName, attemptNo, max + 1, ex.Message);
            await messages.MarkFailedAsync(d, ex.Message, final, DateTime.UtcNow + delay, CancellationToken.None);
        }
    }

    private static Dictionary<string, string> Deserialize(string json)
        => JsonSerializer.Deserialize<Dictionary<string, string>>(json) ?? new();
}
