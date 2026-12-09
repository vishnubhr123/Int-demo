using System.Collections.Concurrent;
using System.Diagnostics;
using Engine.Core;
using Engine.Runtime.Scripting;

namespace Engine.Runtime.Engine;

/// <summary>One step of a debugger run: what the message, the maps and the logs looked like right after the step.</summary>
public sealed record DebugStep(
    string Id, string Name, string Kind, string? Destination, string Status, string Message,
    Dictionary<string, string> ChannelMap, Dictionary<string, string> SourceMap, List<string> Logs, string? Error, long Millis);

/// <summary>What a destination would have been sent. Nothing is delivered.</summary>
/// <summary>What a destination would have been sent: the payload, and the file or message its template builds from it (null = no template).</summary>
public sealed record DebugDelivery(string Destination, string Status, string Payload, string? Sent = null);

public sealed record DebugResult(string Status, string? Error, List<DebugStep> Steps, List<DebugDelivery> Deliveries);

/// <summary>
/// Stands in for every destination during a debugger run. It only remembers what would have been sent;
/// no connector is created, so nothing can be delivered.
/// </summary>
public sealed class DryRunDestinationStub
{
    private readonly List<DebugDelivery> _calls = [];
    public IReadOnlyList<DebugDelivery> Calls => _calls;
    public void Capture(string destination, string status, string payload, string? sent = null) => _calls.Add(new DebugDelivery(destination, status, payload, sent));
}

public sealed partial class ChannelRuntime
{
    /// <summary>
    /// Runs one message through the channel step by step and records every step. The message is not stored, control numbers
    /// are not used, the tenant's global map is copied, no destination connector is created and nothing is delivered.
    /// Scripts run on the same <see cref="ScriptRunner"/> with the same time and memory limits as in production.
    /// </summary>
    public async Task<DebugResult> DryRunAsync(string message, IReadOnlyDictionary<string, string>? sourceMap, DryRunDestinationStub stub, CancellationToken ct)
    {
        var steps = new List<DebugStep>();
        var extra = new Dictionary<string, string>();
        var logged = 0;
        string status = MessageStatus.Processed;
        string? error = null;

        DebugStep Snapshot(string name, string kind, string? dest, string st, string? err, long ms, ScriptContext c)
        {
            var logs = c.Logs.Skip(logged).ToList();
            logged = c.Logs.Count;
            return new DebugStep($"s{steps.Count + 1}", name, kind, dest, st, c.Msg,
                c.ChannelMap.ToDictionary(k => k.Key, k => k.Value?.ToString() ?? ""),
                c.SourceMap.ToDictionary(k => k.Key, k => k.Value?.ToString() ?? ""), logs, err, ms);
        }

        // returns true to go on, false when the step stopped the message (filtered or failed)
        async Task<bool> Step(string name, string kind, string? dest, ScriptContext c, Func<Task<bool>> body)
        {
            var sw = Stopwatch.StartNew();
            try
            {
                var go = await body();
                steps.Add(Snapshot(name, kind, dest, go ? "ok" : "filtered", null, sw.ElapsedMilliseconds, c));
                if (!go) status = MessageStatus.Filtered;
                return go;
            }
            catch (OperationCanceledException) { throw; }
            catch (Exception ex)
            {
                steps.Add(Snapshot(name, kind, dest, "error", ex.Message, sw.ElapsedMilliseconds, c));
                status = MessageStatus.Error;
                error = $"{name}: {ex.Message}";
                return false;
            }
        }

        DebugResult Done() => new(status, error, steps, stub.Calls.ToList());

        if (message.Length > _options.MaxMessageBytes) return new DebugResult(MessageStatus.Error, "Message exceeds the maximum allowed size.", steps, []);

        if (_settingsRepo is not null) _tenantSettings = await _settingsRepo.TenantAsync(TenantId, ct);
        var library = await _library.GetAsync(TenantId, ct);
        // a copy: a script that writes to the global map must not change the running channels
        var globals = new ConcurrentDictionary<string, object?>(_globalMap);
        var cfg = await ConfigAsync(ct);
        void NoRoute(string name, string _) => throw new InvalidOperationException($"routeMessage to '{name}' is not run in the debugger.");
        var ctx = new ScriptContext
        {
            Msg = message, Library = library, Route = NoRoute, TenantId = TenantId, Config = cfg, GlobalMap = globals,
            SourceMap = (sourceMap ?? new Dictionary<string, string>()).ToDictionary(k => k.Key, k => (object?)k.Value),
            Destinations = new DestinationSet(Config.Destinations.Select(d => d.Name))
        };
        steps.Add(Snapshot("Received message", "input", null, "ok", null, 0, ctx));

        if (_tenantSettings.GlobalPreprocessor is { Enabled: true } gpre
            && !await Step("Global preprocessor", "preprocessor", null, ctx, async () => { ctx.Msg = await _scripts.TransformAsync(gpre, ctx, ct); return true; })) return Done();
        if (Config.Preprocessor is { } pre
            && !await Step("Preprocessor", "preprocessor", null, ctx, async () => { ctx.Msg = await _scripts.TransformAsync(pre, ctx, ct); return true; })) return Done();

        string? ackText = null;
        if (Config.X12 is { Enabled: true } x12)
        {
            if (!await Step("X12 validation", "x12", null, ctx, async () =>
            {
                string? err;
                (ackText, err) = await ValidateX12Async(ctx.Msg, x12, extra, ct, dryRun: true);
                if (err is not null) throw new ProcessingException(err);
                return true;
            })) return Done();
        }

        if (Config.Filter is { } filter
            && !await Step("Filter", "filter", null, ctx, async () => await _scripts.FilterAsync(filter, ctx, ct))) return Done();

        List<global::Engine.Canonical.CanonicalInvoice>? canonical = null;
        if (Config.Profile is { Enabled: true } pref)
        {
            var held = false;
            if (!await Step("Vendor profile", "profile", null, ctx, async () =>
            {
                var (json, _, isHeld, reason, docs) = await RunProfileAsync(pref, ctx.Msg, Guid.Empty, extra, ct, dryRun: true);
                canonical = docs;
                ctx.Msg = json;
                held = isHeld;
                if (isHeld) { status = MessageStatus.Held; error = reason; }
                return true;
            })) return Done();
            if (held) return Done();
        }
        if (Config.InvoiceRule is { Enabled: true } ir
            && !await Step("Invoice rule", "invoice", null, ctx, async () => { ctx.Msg = await Task.Run(() => InvoiceRuleStep.Apply(ir, ctx.Msg, extra), ct); return true; })) return Done();
        if (Config.Mapping is { Enabled: true } mr
            && !await Step("Mapping", "mapping", null, ctx, async () => { ctx.Msg = await RunMappingAsync(mr, ctx.Msg, ct, dryRun: true); return true; })) return Done();
        if (Config.Transformer is { } tr
            && !await Step("Transformer", "transformer", null, ctx, async () => { ctx.Msg = await _scripts.TransformAsync(tr, ctx, ct); return true; })) return Done();

        var transformed = ctx.Msg;
        var queued = 0;
        foreach (var d in Config.Destinations.Where(d => d.Enabled))
        {
            if (d.SendsAck)
            {
                if (ackText is not null) { stub.Capture(d.Name, DestStatus.Queued, ackText); queued++; }
                continue;
            }
            if (ctx.Destinations.IsRemoved(d.Name)) { stub.Capture(d.Name, DestStatus.Filtered, ""); continue; }
            var routed = transformed;
            if (d.Route is { Values.Count: > 0 } route && canonical is not null)
            {
                var mine = canonical.Where(x => route.Values.Contains(RouteValue(x, route.Field), StringComparer.OrdinalIgnoreCase)).ToList();
                if (mine.Count == 0) { stub.Capture(d.Name, DestStatus.Filtered, ""); continue; }
                routed = mine.Count == canonical.Count ? transformed : global::Engine.Canonical.CanonicalJson.Write(mine);
            }
            var dctx = new ScriptContext
            {
                Msg = routed, Library = library, Route = NoRoute, TenantId = TenantId, Config = cfg, GlobalMap = globals, SourceMap = ctx.SourceMap, ChannelMap = ctx.ChannelMap
            };
            logged = 0;
            var filtered = false;
            if (d.Filter is { } df)
            {
                if (!await Step($"{d.Name}: filter", "destination-filter", d.Name, dctx, async () => await _scripts.FilterAsync(df, dctx, ct)))
                {
                    if (status == MessageStatus.Error) return Done();
                    status = MessageStatus.Processed; // one destination filtering does not stop the others
                    stub.Capture(d.Name, DestStatus.Filtered, "");
                    filtered = true;
                }
            }
            if (filtered) continue;
            if (d.Mapping is { Enabled: true } dm
                && !await Step($"{d.Name}: mapping", "destination-mapping", d.Name, dctx, async () => { dctx.Msg = await RunMappingAsync(dm, dctx.Msg, ct, dryRun: true); return true; })) return Done();
            var payload = dctx.Msg;
            if (d.Transformer is { } dt
                && !await Step($"{d.Name}: transformer", "destination-transformer", d.Name, dctx, async () => { dctx.Msg = payload = await _scripts.TransformAsync(dt, dctx, ct); return true; })) return Done();
            // the destination's template (File content, Message to send), as the real connector would build it
            string? sent = null;
            if (d.Get("template") is { Length: > 0 } tpl)
            {
                var outbound = new OutboundMessage(Guid.Empty, Guid.Empty, d.Name, payload,
                    dctx.SourceMap.ToDictionary(k => k.Key, k => k.Value?.ToString() ?? ""), dctx.ChannelMap.ToDictionary(k => k.Key, k => k.Value?.ToString() ?? ""));
                sent = Templates.Render(tpl.Replace("{{content}}", payload), outbound, Name);
            }
            stub.Capture(d.Name, DestStatus.Queued, payload, sent);
            queued++;
        }

        if (status == MessageStatus.Processed && queued > 0) status = MessageStatus.Queued;
        else if (status == MessageStatus.Processed && Config.Destinations.Any(d => d.Enabled) && queued == 0) status = MessageStatus.Filtered;
        return Done();
    }
}
