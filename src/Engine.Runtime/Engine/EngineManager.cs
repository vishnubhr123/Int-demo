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
    ChannelRepo channels, MessageRepo messages, ScriptRunner scripts, MappingResolver mappings, ControlNumberRepo controls, TemplateLibrary library, MessageArchiver archiver,
    EngineOptions options, ILogger<EngineManager> log, ConfigRepo configRepo, LeaseRepo leases, SettingsRepo settingsRepo, ConnectionLog connLog,
    VendorProfileRepo? profileRepo = null, DocumentRepo? documentRepo = null, AttachmentRepo? attachmentRepo = null, CertificateRepo? certificateRepo = null)
    : BackgroundService, IChannelRouter
{
    private static readonly TimeSpan LeaseTtl = TimeSpan.FromSeconds(30);
    private volatile bool _draining;
    private int _inFlight;
    /// <summary>True once this server started to stop: it takes no new deliveries and reads no sources.</summary>
    public bool Draining => _draining;
    /// <summary>True once the first pass deployed this server's channels (or the engine is switched off here); until then the server is not ready.</summary>
    public bool Started { get; private set; }
    public int InFlight => Volatile.Read(ref _inFlight);
    /// <summary>
    /// Graceful stop: no new deliveries, sources stopped and their leases released (another server takes them within about
    /// 2 seconds), then waits for deliveries in progress up to <paramref name="timeout"/>.
    /// </summary>
    public async Task DrainAsync(TimeSpan timeout)
    {
        if (_draining) return;
        _draining = true;
        log.LogInformation("Node {Node} is draining: no new deliveries, releasing source leases", Node);
        foreach (var rt in _running.Values.ToList())
        {
            if (rt.SourceRunning) { try { await rt.StopSourceAsync(); } catch (Exception ex) { log.LogDebug(ex, "source stop"); } }
            if (rt.NeedsLease) { try { await leases.ReleaseAsync(rt.ChannelId, Node); } catch (Exception ex) { log.LogDebug(ex, "lease release"); } }
        }
        var until = DateTime.UtcNow + timeout;
        while (InFlight > 0 && DateTime.UtcNow < until) await Task.Delay(100);
        log.LogInformation("Node {Node} drained ({Left} delivery(ies) still running at the end)", Node, InFlight);
    }
    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        await DrainAsync(TimeSpan.FromSeconds(Math.Max(0, DrainSeconds)));
        await base.StopAsync(cancellationToken);
    }
    /// <summary>Set from Cluster:DrainSeconds.</summary>
    public int DrainSeconds { get; set; } = 30;
    /// <summary>Every 2 seconds: start the sources whose lease nobody holds (released by a draining server, or expired).</summary>
    private async Task FreeLeaseTickAsync(CancellationToken ct)
    {
        var waiting = _running.Values.Where(r => r.NeedsLease && !r.Paused && !r.SourceRunning).ToList();
        if (waiting.Count == 0) return;
        var owners = await leases.OwnersAsync(ct);
        foreach (var rt in waiting.Where(r => !owners.ContainsKey(r.ChannelId)))
        {
            if (!await leases.TryAcquireAsync(rt.ChannelId, Node, LeaseTtl, ct)) continue;
            try { await rt.StartSourceAsync(ct); log.LogInformation("Node {Node} took over the source of channel {Channel}", Node, rt.Name); }
            catch (Exception ex) when (ex is not OperationCanceledException) { log.LogWarning(ex, "Source start failed for {Channel}", rt.Name); }
        }
    }
    /// <summary>This node's name in source leases.</summary>
    public string Node { get; } = string.IsNullOrWhiteSpace(options.NodeName) ? $"{Environment.MachineName}-{Guid.NewGuid().ToString("N")[..6]}" : options.NodeName;

    /// <summary>Keeps this node's polling sources alive: renew leases it holds, take over leases another node let expire, stop sources it lost.</summary>
    private async Task LeaseTickAsync(CancellationToken ct)
    {
        if (_draining) return;
        foreach (var rt in _running.Values.Where(r => r.NeedsLease && !r.Paused).ToList())
        {
            bool ok;
            try { ok = await leases.TryAcquireAsync(rt.ChannelId, Node, LeaseTtl, ct); }
            catch (Exception ex) when (ex is not OperationCanceledException) { log.LogWarning(ex, "Lease renewal failed"); ok = false; }
            if (ok && !rt.SourceRunning)
            {
                try { await rt.StartSourceAsync(ct); log.LogInformation("Node {Node} now reads the source of channel {Channel}", Node, rt.Name); }
                catch (Exception ex) when (ex is not OperationCanceledException) { log.LogWarning(ex, "Source start failed for {Channel}", rt.Name); }
            }
            else if (!ok && rt.SourceRunning)
            {
                await rt.StopSourceAsync();
                log.LogWarning("Node {Node} lost the source lease of channel {Channel}; another node reads it now", Node, rt.Name);
            }
        }
    }

    /// <summary>Restarts this tenant's running channels on this node, so new configuration values reach connector settings.</summary>
    public async Task<int> RestartTenantAsync(Guid tenantId, CancellationToken ct = default)
    {
        var n = 0;
        foreach (var rt in _running.Values.Where(r => r.TenantId == tenantId).ToList())
        {
            var row = await channels.GetAsync(tenantId, rt.ChannelId, ct);
            if (row is null) continue;
            await UndeployAsync(rt.ChannelId);
            try { await DeployAsync(row, ct); n++; } catch (Exception ex) when (ex is not OperationCanceledException) { /* shown as FAILED in the UI */ }
        }
        return n;
    }

    /// <summary>Restarts the given running channels on this node (for example after a certificate they use was replaced).</summary>
    public async Task<int> RestartChannelsAsync(Guid tenantId, IEnumerable<Guid> channelIds, CancellationToken ct = default)
    {
        var n = 0;
        foreach (var id in channelIds.Distinct())
        {
            if (!_running.TryGetValue(id, out var rt) || rt.TenantId != tenantId) continue;
            var row = await channels.GetAsync(tenantId, id, ct);
            if (row is null) continue;
            await UndeployAsync(id);
            try { await DeployAsync(row, ct); n++; } catch (Exception ex) when (ex is not OperationCanceledException) { /* shown as FAILED in the UI */ }
        }
        return n;
    }
    private readonly ConcurrentDictionary<Guid, ChannelRuntime> _running = new();
    private readonly ConcurrentDictionary<Guid, string> _failures = new();
    private readonly ConcurrentDictionary<Guid, ConcurrentDictionary<string, object?>> _globals = new();
    private readonly SemaphoreSlim _deployLock = new(1, 1);
    private CancellationToken _stopping;

    public ChannelRuntime? Get(Guid channelId) => _running.TryGetValue(channelId, out var r) ? r : null;
    /// <summary>The tenant's globalMap and globalChannelMap values on this server (Mirth "Global Maps").</summary>
    public IReadOnlyDictionary<string, object?> GlobalsOf(Guid tenantId) => _globals.TryGetValue(tenantId, out var g) ? g : new Dictionary<string, object?>();

    public ChannelState StateOf(Guid channelId)
    {
        if (_running.TryGetValue(channelId, out var r)) return new("DEPLOYED", null, r.DeployedAt, r.Received, r.Errors);
        if (_failures.TryGetValue(channelId, out var e)) return new("FAILED", e, null, 0, 0);
        return new("UNDEPLOYED", null, null, 0, 0);
    }

    /// <summary>
    /// Runs one message through a channel's pipeline step by step without delivering it (channel debugger). The runtime built here is
    /// never started: no source, no destination connector, nothing stored.
    /// </summary>
    public async Task<DebugResult> DebugAsync(ChannelRow row, string message, IReadOnlyDictionary<string, string>? sourceMap, DryRunDestinationStub stub, CancellationToken ct)
    {
        var globals = _globals.GetOrAdd(row.TenantId, _ => new());
        var rt = new ChannelRuntime(row, messages, scripts, mappings, controls, library, options, log, globals, configRepo, settingsRepo, connLog, profileRepo, documentRepo, attachmentRepo, certificateRepo);
        return await rt.DryRunAsync(message, sourceMap, stub, ct);
    }
    public async Task DeployAsync(ChannelRow row, CancellationToken ct = default)
    {
        await _deployLock.WaitAsync(ct);
        try
        {
            if (_running.TryGetValue(row.Id, out var current) && current.Revision == row.Revision) return; // already running this version
            if (_running.TryRemove(row.Id, out var old)) await old.DisposeAsync();
            _failures.TryRemove(row.Id, out _);
            var globals = _globals.GetOrAdd(row.TenantId, _ => new());
            var rt = new ChannelRuntime(row, messages, scripts, mappings, controls, library, options, log, globals, configRepo, settingsRepo, connLog, profileRepo, documentRepo, attachmentRepo, certificateRepo);
            try
            {
                rt.ConfigStamp = await configRepo.StampAsync(row.TenantId, ct);
                if (certificateRepo is not null) rt.CertStamp = (await certificateRepo.AllStampsAsync(ct)).GetValueOrDefault(row.TenantId, "");
                rt.SettingsStamp = (await settingsRepo.TenantStampsAsync(ct)).GetValueOrDefault(row.TenantId, "");
                var leaseOk = !_draining && !rt.Paused && (!rt.NeedsLease || await leases.TryAcquireAsync(row.Id, Node, LeaseTtl, ct));
                await rt.StartAsync(this, _stopping == default ? ct : _stopping, startSource: leaseOk);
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

    /// <summary>True when this node reads the channel's source (holds its lease) and the source checks for data on request.</summary>
    public bool CanTrigger(Guid channelId) => _running.TryGetValue(channelId, out var rt) && rt.Source is ITriggerable && !rt.Paused && (!rt.NeedsLease || rt.SourceRunning);
    /// <summary>True while the channel's source is in the middle of a check.</summary>
    public bool IsBusy(Guid channelId) => _running.TryGetValue(channelId, out var rt) && rt.Source is Connectors.PollingSource p && p.Polling;
    public bool IsDeployedHere(Guid channelId) => _running.ContainsKey(channelId);
    /// <summary>Asks a polling source (file, SFTP, FTP, DB, API, S3) to check for data now.</summary>
    public bool Trigger(Guid channelId)
    {
        if (_running.TryGetValue(channelId, out var rt) && rt.Source is ITriggerable t) { t.Trigger(); return true; }
        return false;
    }

    public IReadOnlyCollection<ChannelRuntime> Running => _running.Values.ToList();

    public async Task UndeployAsync(Guid channelId)
    {
        await _deployLock.WaitAsync();
        try
        {
            _failures.TryRemove(channelId, out _);
            if (_running.TryRemove(channelId, out var rt))
            {
                await rt.DisposeAsync();
                if (rt.NeedsLease) { try { await leases.ReleaseAsync(channelId, Node); } catch (Exception ex) { log.LogDebug(ex, "lease release"); } }
            }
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
        if (!options.RunEngine) { Started = true; log.LogInformation("Engine is switched off on this node (Engine:RunEngine=false)."); return; }
        var lastPrune = DateTime.MinValue;
        var lastReconcile = DateTime.MinValue;
        var lastFreeLease = DateTime.MinValue;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (DateTime.UtcNow - lastReconcile > TimeSpan.FromSeconds(lastReconcile == DateTime.MinValue ? 0 : 10))
                {
                    lastReconcile = DateTime.UtcNow;
                    await ReconcileAsync(stoppingToken);
                    Started = true;
                    await LeaseTickAsync(stoppingToken);
                }
                if (!_draining && DateTime.UtcNow - lastFreeLease > TimeSpan.FromSeconds(2))
                {
                    lastFreeLease = DateTime.UtcNow;
                    await FreeLeaseTickAsync(stoppingToken);
                }
                var sent = await DispatchOnceAsync(stoppingToken);
                if (DateTime.UtcNow - lastPrune > TimeSpan.FromHours(1))
                {
                    lastPrune = DateTime.UtcNow;
                    var n = await archiver.RunAsync(null, stoppingToken);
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

    private readonly ConcurrentDictionary<Guid, int> _failedRevision = new();

    /// <summary>Makes the running channels match the database: starts new or changed ones, stops removed or disabled ones.</summary>
    private async Task ReconcileAsync(CancellationToken ct)
    {
        var wanted = await channels.ListEnabledAllTenantsAsync(ct);
        var ids = wanted.Select(w => w.Id).ToHashSet();
        // dependencies first (Mirth channel dependencies); channels with a missing or circular dependency are not started
        var (ordered, depProblems) = ChannelDependencies.Sort(wanted);
        foreach (var p in depProblems) log.LogWarning("Channel dependency: {Problem}", p);
        foreach (var row in ordered)
        {
            var running = _running.TryGetValue(row.Id, out var rt) ? rt : null;
            if (running is not null && running.Revision == row.Revision) continue;
            if (running is null && _failedRevision.TryGetValue(row.Id, out var bad) && bad == row.Revision) continue;
            try { await DeployAsync(row, ct); _failedRevision.TryRemove(row.Id, out _); }
            catch (OperationCanceledException) { throw; }
            catch (Exception) { _failedRevision[row.Id] = row.Revision; /* kept in _failures for the UI */ }
        }
        foreach (var id in _running.Keys.Where(k => !ids.Contains(k)).ToList()) await UndeployAsync(id);
        // a configuration change on any node restarts the channels that use it on every node
        var stamps = await configRepo.AllStampsAsync(ct);
        var sstamps = await settingsRepo.TenantStampsAsync(ct);
        var cstamps = certificateRepo is null ? new Dictionary<Guid, string>() : await certificateRepo.AllStampsAsync(ct);
        foreach (var rt in _running.Values.ToList())
        {
            // pause and resume made on any server
            var wantedRow = wanted.FirstOrDefault(w => w.Id == rt.ChannelId);
            if (wantedRow is not null && wantedRow.Paused != rt.Paused)
            {
                rt.Paused = wantedRow.Paused;
                if (rt.Paused) { await rt.StopSourceAsync(); if (rt.NeedsLease) await leases.ReleaseAsync(rt.ChannelId, Node, ct); rt.Log("Source", "Paused"); }
                else if (!rt.NeedsLease) { await rt.StartSourceAsync(ct); rt.Log("Source", "Resumed"); }
            }
            var now = stamps.GetValueOrDefault(rt.TenantId, "");
            if (now == rt.ConfigStamp && sstamps.GetValueOrDefault(rt.TenantId, "") == rt.SettingsStamp && cstamps.GetValueOrDefault(rt.TenantId, "") == rt.CertStamp) continue;
            var row = wanted.FirstOrDefault(w => w.Id == rt.ChannelId);
            if (row is null) continue;
            log.LogInformation("Configuration changed; restarting channel {Channel}", rt.Name);
            await UndeployAsync(rt.ChannelId);
            try { await DeployAsync(row, ct); } catch (Exception) { _failedRevision[row.Id] = row.Revision; }
        }
    }

    /// <summary>Claims due destination rows and sends them. Returns the number processed.</summary>
    public async Task<int> DispatchOnceAsync(CancellationToken ct)
    {
        if (_draining) return 0;
        var ids = _running.Keys.ToArray();
        // fair share between tenants; tenants over their delivery limit wait for the next round
        var quotas = global::Engine.Runtime.Cluster.QuotaService.Current;
        var tenants = _running.Values.Select(r => r.TenantId).Distinct().ToArray();
        var due = await messages.ClaimDueFairAsync(ids, tenants, quotas?.DeliveryThrottled() ?? [], options.DispatcherBatchSize, ct);
        if (due.Count == 0) return 0;
        if (quotas is not null)
        {
            var over = due.Where(d => !quotas.TakeDelivery(d.TenantId)).ToList();
            if (over.Count > 0)
            {
                await messages.ReleaseClaimedAsync(over.Select(d => d.Id).ToList(), TimeSpan.FromSeconds(2), CancellationToken.None);
                due = due.Except(over).ToList();
                if (due.Count == 0) return 0;
            }
        }
        var delivered = new ConcurrentBag<DueDestination>();
        try
        {
            await Parallel.ForEachAsync(due, new ParallelOptions { MaxDegreeOfParallelism = options.DispatcherParallelism, CancellationToken = ct },
                async (d, token) => { if (await SendOneAsync(d, token)) delivered.Add(d); });
        }
        finally
        {
            // one commit for the whole batch of successes, even when the server is stopping
            await messages.MarkSentBatchAsync(delivered, CancellationToken.None);
            // 997 / 999 reconciliation: remember the X12 groups that went out
            if (X12AckTracking.Store is { } acks)
                foreach (var d in delivered.Where(d => d.Payload.AsSpan().TrimStart().StartsWith("ISA")))
                    await acks.RecordSentAsync(d.TenantId, d.ChannelId, d.MessageId, d.DestinationName, d.Payload, CancellationToken.None);
        }
        return due.Count;
    }

    private async Task<bool> SendOneAsync(DueDestination d, CancellationToken ct)
    {
        _running.TryGetValue(d.ChannelId, out var rt);
        Interlocked.Increment(ref _inFlight);
        using var span = global::Engine.Runtime.Cluster.NbTelemetry.Traces.StartActivity("delivery");
        span?.SetTag("nexbridge.message.id", d.MessageId); span?.SetTag("nexbridge.destination", d.DestinationName); span?.SetTag("nexbridge.attempt", d.Attempts + 1);
        var tags = new[] { global::Engine.Runtime.Cluster.NbTelemetry.T("tenant", d.TenantId.ToString()), global::Engine.Runtime.Cluster.NbTelemetry.T("channel", rt?.Name ?? ""), global::Engine.Runtime.Cluster.NbTelemetry.T("destination", d.DestinationName) };
        var started = System.Diagnostics.Stopwatch.GetTimestamp();
        try
        {
            if (rt is null || !rt.Destinations.TryGetValue(d.DestinationName, out var connector))
                throw new InvalidOperationException("Destination is not deployed.");
            var map = Deserialize(d.Map);
            var src = Deserialize(d.SourceMap);
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromMinutes(4));
            rt.SendingChanged(d.DestinationName, 1);
            try
            {
                var payload = await rt.ReattachAsync(d.MessageId, d.DestinationName, d.Payload, timeout.Token);
                var outbound = new OutboundMessage(d.MessageId, d.Id, d.DestinationName, payload, src, map);
                if (connector is IResponseDestination rd)
                {
                    var response = await rd.SendForResponseAsync(outbound, timeout.Token);
                    // a failing response transformer fails the delivery, so it is retried and shown as an error
                    d.Response = await rt.TransformResponseAsync(d.DestinationName, response, src, map, timeout.Token);
                }
                else await connector.SendAsync(outbound, timeout.Token);
                // a File content template (Mirth's File Writer template) makes the file differ from the payload: keep what was sent
                if (rt.Config.Destinations.FirstOrDefault(x => x.Name == d.DestinationName) is { } dc && dc.Type.ToLowerInvariant() is "file" or "sftp" or "ftp" or "ftps" or "s3")
                {
                    // the file name, as the connector built it, so the console can show and download the file under the same name
                    d.SentName = Templates.SafeFileName(Templates.Render(dc.Get("fileName", "{{messageId}}.dat"), outbound, rt.Name));
                    if (dc.Get("template").Length > 0)
                    {
                        var sentText = global::Engine.Runtime.Connectors.FileBody.Of(new ConnectorContext(rt.TenantId, rt.ChannelId, rt.Name, dc, options, log, this), outbound);
                        if (sentText != payload) d.SentContent = sentText;
                    }
                }
            }
            finally { rt.SendingChanged(d.DestinationName, -1); }
            rt.Log(d.DestinationName, "Sent", $"{d.Payload.Length:N0} characters" + (d.Response is { Length: > 0 } rr ? $", answer {rr.Length:N0} characters" : ""));
            global::Engine.Runtime.Cluster.NbTelemetry.Sent.Add(1, tags);
            global::Engine.Runtime.Cluster.NbTelemetry.DeliveryDuration.Record(System.Diagnostics.Stopwatch.GetElapsedTime(started).TotalSeconds, tags);
            return true;
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            var cfg = rt?.Config;
            var max = cfg?.MaxRetries ?? 3;
            var backoff = cfg?.RetryBackoffSeconds ?? 5;
            var attemptNo = d.Attempts + 1;
            var final = attemptNo > max;
            global::Engine.Runtime.Cluster.NbTelemetry.DeliveryFailed.Add(1, [.. tags, global::Engine.Runtime.Cluster.NbTelemetry.T("final", final ? "true" : "false")]);
            span?.SetStatus(System.Diagnostics.ActivityStatusCode.Error, ErrorReport.Summary(ex.Message));
            var delay = TimeSpan.FromSeconds(Math.Min(900, backoff * Math.Pow(2, Math.Min(d.Attempts, 10))));
            log.LogWarning("Send failed for {Dest} (attempt {N}/{Max}): {Error}", d.DestinationName, attemptNo, max + 1, ex.Message);
            var dc = cfg?.Destinations.FirstOrDefault(x => x.Name.Equals(d.DestinationName, StringComparison.OrdinalIgnoreCase));
            var report = ErrorReport.ForDelivery(rt?.Name ?? "", d.DestinationName, dc?.Type ?? "", dc is null ? "" : ErrorReport.Target(dc), attemptNo, max + 1, final, ex);
            await messages.MarkFailedAsync(d, report, final, DateTime.UtcNow + delay, CancellationToken.None);
            rt?.Log(d.DestinationName, final ? "Failed" : "Will retry", ErrorReport.Summary(ex.Message));
            return false;
        }
        finally { Interlocked.Decrement(ref _inFlight); }
    }

    private static Dictionary<string, string> Deserialize(string json)
        => JsonSerializer.Deserialize<Dictionary<string, string>>(json) ?? new();
}
