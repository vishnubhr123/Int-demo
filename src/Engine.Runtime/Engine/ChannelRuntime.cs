using System.Collections.Concurrent;
using System.Text.Json;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Connectors;
using Engine.Runtime.Scripting;
using Microsoft.Extensions.Logging;

namespace Engine.Runtime.Engine;

/// <summary>A deployed channel: one source connector, its destination connectors, and the processing pipeline.</summary>
public sealed class ChannelRuntime : IAsyncDisposable
{
    private readonly MessageRepo _messages;
    private readonly ScriptRunner _scripts;
    private readonly EngineOptions _options;
    private readonly ILogger _log;
    private readonly IDictionary<string, object?> _globalMap;

    public Guid TenantId { get; }
    public Guid ChannelId { get; }
    public string Name { get; }
    public ChannelConfig Config { get; }
    public ISourceConnector Source { get; private set; } = null!;
    public Dictionary<string, IDestinationConnector> Destinations { get; } = new(StringComparer.OrdinalIgnoreCase);
    public DateTime DeployedAt { get; } = DateTime.UtcNow;
    private long _received, _errors;
    public long Received => Interlocked.Read(ref _received);
    public long Errors => Interlocked.Read(ref _errors);

    public ChannelRuntime(ChannelRow row, MessageRepo messages, ScriptRunner scripts, EngineOptions options,
        ILogger log, IDictionary<string, object?> tenantGlobalMap)
    {
        TenantId = row.TenantId;
        ChannelId = row.Id;
        Name = row.Name;
        Config = row.ParseConfig();
        _messages = messages;
        _scripts = scripts;
        _options = options;
        _log = log;
        _globalMap = tenantGlobalMap;
    }

    public async Task StartAsync(IChannelRouter router, CancellationToken ct)
    {
        var errors = Config.Validate();
        if (errors.Count > 0) throw new InvalidOperationException(string.Join(" ", errors));
        try
        {
            foreach (var d in Config.Destinations.Where(d => d.Enabled))
                Destinations[d.Name] = ConnectorFactory.CreateDestination(
                    new ConnectorContext(TenantId, ChannelId, Name, d, _options, _log, router));
            Source = ConnectorFactory.CreateSource(new ConnectorContext(TenantId, ChannelId, Name, Config.Source, _options, _log, router));
            await Source.StartAsync(ReceiveAsync, ct);
        }
        catch
        {
            await DisposeAsync();
            throw;
        }
    }

    public Task<SinkResult> ReceiveAsync(InboundMessage m, CancellationToken ct) => ReceiveAsync(m, null, ct);

    public async Task<SinkResult> ReceiveAsync(InboundMessage m, Guid? originalId, CancellationToken ct)
    {
        Interlocked.Increment(ref _received);
        if (m.Content.Length > _options.MaxMessageBytes)
        {
            Interlocked.Increment(ref _errors);
            throw new InvalidOperationException("Message exceeds the maximum allowed size.");
        }
        var id = await _messages.CreateAsync(TenantId, ChannelId, m.CorrelationId, m.SourceMap, m.Content, originalId, ct);
        try
        {
            var ctx = new ScriptContext
            {
                Msg = m.Content,
                GlobalMap = _globalMap,
                SourceMap = m.SourceMap.ToDictionary(k => k.Key, k => (object?)k.Value)
            };

            if (Config.Preprocessor is { } pre) ctx.Msg = await _scripts.TransformAsync(pre, ctx, ct);

            if (Config.Filter is { } filter && !await _scripts.FilterAsync(filter, ctx, ct))
            {
                await _messages.CompleteAsync(TenantId, id, null, MessageStatus.Filtered, null, [], ct);
                return new SinkResult(id, MessageStatus.Filtered, null);
            }

            if (Config.Transformer is { } tr) ctx.Msg = await _scripts.TransformAsync(tr, ctx, ct);
            var transformed = ctx.Msg;

            var dests = new List<NewDestination>();
            foreach (var d in Config.Destinations.Where(d => d.Enabled))
            {
                var dctx = new ScriptContext
                {
                    Msg = transformed, GlobalMap = _globalMap, SourceMap = ctx.SourceMap, ChannelMap = ctx.ChannelMap
                };
                if (d.Filter is { } df && !await _scripts.FilterAsync(df, dctx, ct))
                {
                    dests.Add(new NewDestination(d.Name, DestStatus.Filtered, "", "{}"));
                    continue;
                }
                var payload = d.Transformer is { } dt ? await _scripts.TransformAsync(dt, dctx, ct) : transformed;
                dests.Add(new NewDestination(d.Name, DestStatus.Queued, payload, MapToJson(dctx.ChannelMap)));
            }

            var status = dests.Any(x => x.Status == DestStatus.Queued) ? MessageStatus.Queued
                : dests.Count == 0 ? MessageStatus.Processed : MessageStatus.Filtered;
            await _messages.CompleteAsync(TenantId, id, transformed, status, null, dests, ct);
            return new SinkResult(id, status, null);
        }
        catch (ScriptException ex)
        {
            Interlocked.Increment(ref _errors);
            _log.LogWarning("Channel {Channel} message {Id} failed: {Error}", Name, id, ex.Message);
            await _messages.CompleteAsync(TenantId, id, null, MessageStatus.Error, ex.Message, [], CancellationToken.None);
            return new SinkResult(id, MessageStatus.Error, ex.Message);
        }
    }

    private static string MapToJson(Dictionary<string, object?> map)
        => JsonSerializer.Serialize(map.ToDictionary(k => k.Key, k => k.Value?.ToString() ?? ""));

    public async ValueTask DisposeAsync()
    {
        if (Source is not null) { try { await Source.DisposeAsync(); } catch (Exception ex) { _log.LogDebug(ex, "source dispose"); } }
        foreach (var d in Destinations.Values) { try { await d.DisposeAsync(); } catch (Exception ex) { _log.LogDebug(ex, "dest dispose"); } }
    }
}
