using Engine.Formats.X12.Guides;
using System.Collections.Concurrent;
using System.Text;
using System.Text.Json;
using Engine.Core;
using Engine.Data;
using Engine.Formats.X12;
using Engine.Mapping;
using Engine.Runtime.Connectors;
using Engine.Runtime.Scripting;
using Microsoft.Extensions.Logging;

namespace Engine.Runtime.Engine;

/// <summary>A deployed channel: one source connector, its destination connectors, and the processing pipeline.</summary>
public sealed partial class ChannelRuntime : IAsyncDisposable
{
    private readonly MessageRepo _messages;
    private readonly ScriptRunner _scripts;
    private readonly MappingResolver _mappings;
    private readonly ControlNumberRepo _controls;
    private readonly TemplateLibrary _library;
    private readonly EngineOptions _options;
    private readonly ILogger _log;
    private readonly IDictionary<string, object?> _globalMap;

    public Guid TenantId { get; }
    public Guid ChannelId { get; }
    public string Name { get; }
    public int Revision { get; }
    public ChannelConfig Config { get; }
    public ISourceConnector Source { get; private set; } = null!;
    public Dictionary<string, IDestinationConnector> Destinations { get; } = new(StringComparer.OrdinalIgnoreCase);
    public DateTime DeployedAt { get; } = DateTime.UtcNow;
    private long _received, _errors;
    public long Received => Interlocked.Read(ref _received);
    public long Errors => Interlocked.Read(ref _errors);

    public ChannelRuntime(ChannelRow row, MessageRepo messages, ScriptRunner scripts, MappingResolver mappings, ControlNumberRepo controls, TemplateLibrary library,
        EngineOptions options, ILogger log, IDictionary<string, object?> tenantGlobalMap, ConfigRepo? config = null, SettingsRepo? settings = null, ConnectionLog? connLog = null,
        VendorProfileRepo? profiles = null, DocumentRepo? documents = null, AttachmentRepo? attachments = null, CertificateRepo? certificates = null)
    {
        _attachments = attachments;
        _certificates = certificates;
        _profiles = profiles;
        _documents = documents;
        _configRepo = config;
        _settingsRepo = settings;
        _connLog = connLog;
        Paused = row.Paused;
        TenantId = row.TenantId;
        ChannelId = row.Id;
        Name = row.Name;
        Revision = row.Revision;
        Config = row.ParseConfig();
        _messages = messages;
        _scripts = scripts;
        _mappings = mappings;
        _controls = controls;
        _library = library;
        _options = options;
        _log = log;
        _globalMap = tenantGlobalMap;
    }

    private readonly ConfigRepo? _configRepo;
    private readonly AttachmentRepo? _attachments;
    private readonly CertificateRepo? _certificates;
    private readonly VendorProfileRepo? _profiles;
    private readonly DocumentRepo? _documents;
    private readonly SettingsRepo? _settingsRepo;
    private readonly ConnectionLog? _connLog;
    private TenantSettings _tenantSettings = new();
    /// <summary>Version of the tenant's global scripts this runtime started with.</summary>
    public string SettingsStamp { get; set; } = "";
    /// <summary>A person paused the source; queued deliveries continue.</summary>
    public bool Paused { get; set; }
    private int _receiving;
    public DateTime? LastReceivedAt { get; private set; }
    private readonly ConcurrentDictionary<string, int> _sending = new(StringComparer.OrdinalIgnoreCase);
    public void SendingChanged(string destination, int delta) => _sending.AddOrUpdate(destination, Math.Max(0, delta), (_, v) => Math.Max(0, v + delta));
    public void Log(string connector, string evt, string detail = "") => _connLog?.Add(TenantId, ChannelId, Name, connector, evt, detail);

    /// <summary>What the source is doing now, as on the Mirth dashboard.</summary>
    public string SourceStatus =>
        Paused ? "Paused"
        : NeedsLease && !SourceRunning ? "Standby"
        : Volatile.Read(ref _receiving) > 0 ? "Receiving"
        : Source is PollingSource { Polling: true } ? "Polling"
        : Source is PollingSource ? "Idle"
        : Config.Source.Type is "channel" or "script" ? "Idle" : "Listening";

    public Dictionary<string, string> DestinationStatus() => Config.Destinations.ToDictionary(d => d.Name,
        d => !d.Enabled ? "Disabled" : _sending.TryGetValue(d.Name, out var n) && n > 0 ? $"Sending ({n})" : "Idle", StringComparer.OrdinalIgnoreCase);
    private IReadOnlyDictionary<string, string> _config = new Dictionary<string, string>();
    private async Task<IReadOnlyDictionary<string, string>> ConfigAsync(CancellationToken ct)
        => _configRepo is null ? _config : (_config = await _configRepo.MapAsync(TenantId, ct));

    private static readonly System.Text.RegularExpressions.Regex CfgToken = new(@"\{\{\s*cfg\.([^}\s]+)\s*\}\}", System.Text.RegularExpressions.RegexOptions.Compiled);

    /// <summary>Replaces {{cfg.KEY}} in every connector setting with the tenant configuration value. A missing value stops the deploy.</summary>
    private void ResolveConfig(IReadOnlyDictionary<string, string> cfg)
    {
        var missing = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);
        void Fix(ConnectorConfig c)
        {
            foreach (var k in c.Settings.Keys.ToList())
                c.Settings[k] = CfgToken.Replace(c.Settings[k], m => cfg.TryGetValue(m.Groups[1].Value, out var v) ? v : (missing.Add(m.Groups[1].Value) ? "" : ""));
        }
        Fix(Config.Source);
        foreach (var d in Config.Destinations) Fix(d);
        if (missing.Count > 0) throw new InvalidOperationException($"These configuration values are not set: {string.Join(", ", missing)}. Add them on the Configuration page.");
    }

    /// <summary>
    /// Certificate store: a connector that names a stored certificate (clientCertificateName, trustedCaName) gets its content here,
    /// so a renewed certificate is changed in one place for every channel.
    /// </summary>
    private async Task ResolveCertificatesAsync(CancellationToken ct)
    {
        foreach (var c in new ConnectorConfig[] { Config.Source }.Concat(Config.Destinations))
        {
            if (c.Get("clientCertificateName") is { Length: > 0 } cn)
            {
                var row = (_certificates is null ? null : await _certificates.GetByNameAsync(TenantId, cn, ct)) ?? throw new InvalidOperationException($"There is no certificate called '{cn}' on the Certificates page.");
                if (row.Kind != "client") throw new InvalidOperationException($"Certificate '{cn}' is a CA certificate; choose a client certificate (with its private key).");
                c.Settings["clientCertificate"] = row.Content;
                c.Settings["clientCertificatePassword"] = row.Password;
            }
            // AS2: our certificate (PFX with key: sign, decrypt) and the partner's public certificate (PEM: encrypt, check signatures)
            if (c.Get("as2OwnCertificateName") is { Length: > 0 } own)
            {
                var row = (_certificates is null ? null : await _certificates.GetByNameAsync(TenantId, own, ct)) ?? throw new InvalidOperationException($"There is no certificate called '{own}' on the Certificates page.");
                if (row.Kind != "client") throw new InvalidOperationException($"Certificate '{own}' has no private key; for our AS2 certificate upload a PFX (client certificate).");
                c.Settings["as2OwnCertificate"] = row.Content;
                c.Settings["as2OwnCertificatePassword"] = row.Password;
            }
            if (c.Get("as2PartnerCertificateName") is { Length: > 0 } pc)
            {
                var row = (_certificates is null ? null : await _certificates.GetByNameAsync(TenantId, pc, ct)) ?? throw new InvalidOperationException($"There is no certificate called '{pc}' on the Certificates page.");
                c.Settings["as2PartnerCertificate"] = row.Kind == "ca" ? row.Content : throw new InvalidOperationException($"Certificate '{pc}' is a client certificate; add the partner's public certificate (PEM) as a CA certificate.");
            }
            if (c.Get("trustedCaName") is { Length: > 0 } ca)
            {
                var row = (_certificates is null ? null : await _certificates.GetByNameAsync(TenantId, ca, ct)) ?? throw new InvalidOperationException($"There is no certificate called '{ca}' on the Certificates page.");
                c.Settings["trustedCaCertificate"] = row.Kind == "ca" ? row.Content : throw new InvalidOperationException($"Certificate '{ca}' is a client certificate; choose a CA certificate.");
            }
        }
    }

    /// <summary>Attachment handler: puts the stored attachments back into a payload before a destination sends it.</summary>
    public async Task<string> ReattachAsync(Guid messageId, string destination, string payload, CancellationToken ct)
    {
        if (_attachments is null || !AttachmentHandler.HasTokens(payload)) return payload;
        var d = Config.Destinations.FirstOrDefault(x => x.Name.Equals(destination, StringComparison.OrdinalIgnoreCase));
        if (d is { Reattach: false }) return payload;
        var ids = AttachmentHandler.TokensIn(payload).ToArray();
        return AttachmentHandler.Reattach(payload, await _attachments.ContentsAsync(TenantId, messageId, ids, ct));
    }

    /// <summary>Mirth response transformer: msg is what the destination answered; the script's result is stored (and returned to the caller when the source responds from it).</summary>
    public async Task<string?> TransformResponseAsync(string destination, string? response, IReadOnlyDictionary<string, string> sourceMap, IReadOnlyDictionary<string, string> channelMap, CancellationToken ct)
    {
        var d = Config.Destinations.FirstOrDefault(x => x.Name.Equals(destination, StringComparison.OrdinalIgnoreCase));
        if (d?.ResponseTransformer is not { Enabled: true } rt || string.IsNullOrWhiteSpace(rt.Code)) return response;
        var ctx = await NewContextAsync(response ?? "", ct, channelMap.ToDictionary(k => k.Key, k => (object?)k.Value), sourceMap.ToDictionary(k => k.Key, k => (object?)k.Value));
        return await StepAsync(d.Name, "Response transformer", rt, ctx, ct);
    }

    /// <summary>"Respond from" a destination: waits until that destination was sent (or failed for good) and returns its response.</summary>
    private async Task<SinkResult> WithResponseAsync(SinkResult r, CancellationToken ct)
    {
        var from = Config.Source.Get("respondFrom");
        if (from is "" or "auto" or "none" || r.Status == "DUPLICATE") return r;
        if (r.Status is MessageStatus.Error or MessageStatus.Filtered or MessageStatus.Held) return r with { ResponseFailed = r.Status == MessageStatus.Error, Response = r.Error ?? $"The message was {r.Status.ToLowerInvariant()}." };
        var until = DateTime.UtcNow.AddSeconds(Math.Clamp(Config.Source.GetInt("responseTimeoutSeconds", 30), 1, 300));
        var delay = 50;
        while (DateTime.UtcNow < until)
        {
            var o = await _messages.DestinationOutcomeAsync(TenantId, r.MessageId, from, ct);
            if (o is null) return r with { ResponseFailed = true, Response = $"Destination '{from}' did not take this message (it was filtered or is switched off)." };
            switch (o.Value.Status)
            {
                case DestStatus.Sent: return r with { Response = o.Value.Response ?? "" };
                case DestStatus.Filtered: return r with { ResponseFailed = true, Response = $"Destination '{from}' filtered the message." };
                case DestStatus.Error: return r with { ResponseFailed = true, Response = o.Value.Error ?? $"Destination '{from}' failed." };
            }
            await Task.Delay(delay, ct);
            delay = Math.Min(500, delay * 2);
        }
        return r with { ResponseFailed = true, Response = $"Destination '{from}' did not answer within {Config.Source.GetInt("responseTimeoutSeconds", 30)} seconds. The message stays queued and will still be sent." };
    }

    private async Task<ScriptContext> NewContextAsync(string msg, CancellationToken ct, Dictionary<string, object?>? channelMap = null, Dictionary<string, object?>? sourceMap = null) => new()
    {
        Msg = msg, Library = await _library.GetAsync(TenantId, ct), Route = RouteFn(ct), GlobalMap = _globalMap, TenantId = TenantId,
        Config = await ConfigAsync(ct), ChannelMap = channelMap ?? new(), SourceMap = sourceMap ?? new()
    };

    private IChannelRouter? _router;
    private Action<string, string>? RouteFn(CancellationToken ct) => _router is null ? null : (name, text) =>
    {
        var res = _router.SubmitAsync(TenantId, name, new InboundMessage(text, new Dictionary<string, string> { ["source"] = "channel", ["sourceChannel"] = Name }, null), ct).GetAwaiter().GetResult();
        if (res.Failed) throw new InvalidOperationException($"Channel '{name}' failed: {res.Error}");
    };
    private ConnectorContext? _sourceCtx;
    private readonly SemaphoreSlim _sourceLock = new(1, 1);
    /// <summary>Sources that poll (files, SFTP, databases...) must run on one node only; listeners run on every node.</summary>
    public bool NeedsLease => Config.Source.Type.ToLowerInvariant() is "file" or "sftp" or "ftp" or "ftps" or "db" or "postgres" or "api" or "s3" or "script" or "imap" or "serial";
    public bool SourceRunning { get; private set; }
    /// <summary>Configuration version this runtime started with; a different one restarts the channel.</summary>
    public string ConfigStamp { get; set; } = "";
    /// <summary>Certificate store version this runtime started with; a renewed certificate restarts the channel.</summary>
    public string CertStamp { get; set; } = "";

    public async Task StartSourceAsync(CancellationToken ct)
    {
        await _sourceLock.WaitAsync(ct);
        try
        {
            if (SourceRunning || _sourceCtx is null) return;
            Source = Config.Source.Type == "script"
                ? new ScriptSource(_sourceCtx, async token => await _scripts.ReadAsync(Config.SourceScript!, await NewContextAsync("", token), token))
                : ConnectorFactory.CreateSource(_sourceCtx);
            await Source.StartAsync(BatchSinkAsync, ct);
            SourceRunning = true;
        }
        finally { _sourceLock.Release(); }
    }

    public async Task StopSourceAsync()
    {
        await _sourceLock.WaitAsync();
        try
        {
            if (!SourceRunning) return;
            SourceRunning = false;
            try { await Source.DisposeAsync(); } catch (Exception ex) { _log.LogDebug(ex, "source stop"); }
        }
        finally { _sourceLock.Release(); }
    }

    public Task StartAsync(IChannelRouter router, CancellationToken ct) => StartAsync(router, ct, startSource: true);

    public async Task StartAsync(IChannelRouter router, CancellationToken ct, bool startSource)
    {
        _router = router;
        var errors = Config.Validate();
        if (errors.Count > 0) throw new InvalidOperationException(string.Join(" ", errors));
        try
        {
            ResolveConfig(await ConfigAsync(ct));
            await ResolveCertificatesAsync(ct);
            if (_settingsRepo is not null) _tenantSettings = await _settingsRepo.TenantAsync(TenantId, ct);
            if (_tenantSettings.GlobalDeploy is { Enabled: true } gdeploy)
            {
                try { await _scripts.TransformAsync(gdeploy, await NewContextAsync("", ct), ct); }
                catch (ScriptException ex) { throw new InvalidOperationException("The global deploy script failed: " + ex.Message, ex); }
            }
            if (Config.DeployScript is { Enabled: true } deploy)
            {
                try { await _scripts.TransformAsync(deploy, await NewContextAsync("", ct), ct); }
                catch (ScriptException ex) { throw new InvalidOperationException("The deploy script failed: " + ex.Message, ex); }
            }
            // fail at deploy time, not at 3 a.m., when a referenced mapping is not published
            foreach (var m in new[] { Config.Mapping }.Concat(Config.Destinations.Select(d => d.Mapping)).Where(m => m is { Enabled: true }))
                await _mappings.GetPublishedAsync(TenantId, m!.MappingId, ct);
            foreach (var d in Config.Destinations.Where(d => d.Enabled))
            {
                var dctx = new ConnectorContext(TenantId, ChannelId, Name, d, _options, _log, router);
                // shadow mode: nothing leaves the server, every outside destination is captured instead
                Destinations[d.Name] = _options.ShadowMode && !d.Type.Equals("channel", StringComparison.OrdinalIgnoreCase)
                    ? new global::Engine.Runtime.Connectors.CaptureDestination(dctx, d.Type)
                    : ConnectorFactory.CreateDestination(dctx);
            }
            _sourceCtx = new ConnectorContext(TenantId, ChannelId, Name, Config.Source, _options, _log, router);
            if (startSource) await StartSourceAsync(ct);
        }
        catch
        {
            await DisposeAsync();
            throw;
        }
    }

    public Task<SinkResult> ReceiveAsync(InboundMessage m, CancellationToken ct) => ReceiveAsync(m, null, ct);

    /// <summary>Mirth batch processing: when the source is set to split, every part of the file becomes its own message.</summary>
    private async Task<SinkResult> BatchSinkAsync(InboundMessage m, CancellationToken ct)
    {
        var mode = Config.Source.Get("batchSplit", "none");
        if (mode is "" or "none") return await ReceiveAsync(m, ct);
        List<string> parts;
        try { parts = BatchSplitter.Split(mode, m.Content, Config.Source.Get("batchElement")); }
        catch (Exception ex) when (ex is System.Text.Json.JsonException or System.Xml.XmlException) { parts = [m.Content]; }
        if (parts.Count <= 1) return await ReceiveAsync(m, ct);
        SinkResult? last = null, firstError = null;
        for (var i = 0; i < parts.Count; i++)
        {
            var map = new Dictionary<string, string>(m.SourceMap) { ["batchIndex"] = (i + 1).ToString(), ["batchCount"] = parts.Count.ToString() };
            var r = await ReceiveAsync(new InboundMessage(parts[i], map, m.CorrelationId, m.DedupKey is null ? null : $"{m.DedupKey}#{i + 1}"), ct);
            last = r;
            if (r.Status == MessageStatus.Error && firstError is null) firstError = r;
        }
        Log("Source", "Batch", $"{parts.Count} messages from one {mode} file");
        return firstError ?? last!;
    }

    private (InboundMessage, List<ExtractedAttachment>) ExtractAttachments(InboundMessage m)
    {
        // reprocessed messages already carry their tokens; the attachments of the original are reused
        if (Config.Attachments is not { Mode: not ("" or "none") } o || _attachments is null) return (m, []);
        var (text, list) = AttachmentHandler.Extract(o, m.Content);
        return list.Count == 0 ? (m, list) : (m with { Content = text }, list);
    }

    private async Task SaveMetadataAsync(Guid id, string raw, string? transformed, CancellationToken ct)
    {
        if (Config.Metadata.Count == 0) return;
        var meta = MetadataExtractor.Extract(Config.Metadata, raw, transformed);
        if (meta.Count > 0) await _messages.SetMetadataAsync(TenantId, id, System.Text.Json.JsonSerializer.Serialize(meta), ct);
    }

    public async Task<SinkResult> ReceiveAsync(InboundMessage m, Guid? originalId, CancellationToken ct)
    {
        // tenant limits: listeners that can answer (HTTP, SOAP, FHIR, AS2) refuse with 429; other sources are slowed down
        if (originalId is null && global::Engine.Runtime.Cluster.QuotaService.Current is { } quotas)
            await quotas.IntakeAsync(TenantId, Config.Source.Type is "http" or "soap" or "fhir" or "as2", ct);
        Interlocked.Increment(ref _received);
        if (m.Content.Length > _options.MaxMessageBytes)
        {
            Interlocked.Increment(ref _errors);
            throw new InvalidOperationException("Message exceeds the maximum allowed size.");
        }
        // large bodies are processed a few at a time so a burst of big files cannot exhaust memory
        SinkResult r;
        if (m.Content.Length <= _options.InlineContentLimit) r = await ProcessAsync(m, originalId, ct);
        else
        {
            await LargeGate(_options).WaitAsync(ct);
            try { r = await ProcessAsync(m, originalId, ct); }
            finally { LargeGate(_options).Release(); }
        }
        // 997 / 999 from a partner: match it to the groups we sent
        if (X12AckTracking.Store is { } acks && m.Content.AsSpan().TrimStart().StartsWith("ISA") && (m.Content.Contains("FA", StringComparison.Ordinal) || m.Content.Contains("TA1", StringComparison.Ordinal)))
            await acks.RecordAckAsync(TenantId, ChannelId, r.MessageId, m.Content, ct);
        // reprocessing from the console never waits for a response
        return originalId is null ? await WithResponseAsync(r, ct) : r;
    }

    private static SemaphoreSlim? _largeGate;
    private static SemaphoreSlim LargeGate(EngineOptions o) => LazyInitializer.EnsureInitialized(ref _largeGate, () => new SemaphoreSlim(Math.Max(1, o.LargeMessageParallelism)));

    private async Task<SinkResult> ProcessAsync(InboundMessage m, Guid? originalId, CancellationToken ct)
    {
        Interlocked.Increment(ref _receiving);
        LastReceivedAt = DateTime.UtcNow;
        using var span = global::Engine.Runtime.Cluster.NbTelemetry.Traces.StartActivity("intake");
        span?.SetTag("nexbridge.tenant", TenantId); span?.SetTag("nexbridge.channel", Name); span?.SetTag("nexbridge.source", Config.Source.Type);
        try
        {
            var r = await ProcessCoreAsync(m, originalId, ct);
            span?.SetTag("nexbridge.message.id", r.MessageId); span?.SetTag("nexbridge.status", r.Status);
            var tags = new[] { global::Engine.Runtime.Cluster.NbTelemetry.T("tenant", TenantId.ToString()), global::Engine.Runtime.Cluster.NbTelemetry.T("channel", Name) };
            global::Engine.Runtime.Cluster.NbTelemetry.Received.Add(1, tags);
            if (r.Status == MessageStatus.Filtered) global::Engine.Runtime.Cluster.NbTelemetry.Filtered.Add(1, tags);
            else if (r.Status == MessageStatus.Error) { global::Engine.Runtime.Cluster.NbTelemetry.Errored.Add(1, tags); span?.SetStatus(System.Diagnostics.ActivityStatusCode.Error); }
            Log("Source", r.Status switch { "ERROR" => "Error", "FILTERED" => "Filtered", "DUPLICATE" => "Duplicate skipped", _ => "Received" },
                (m.SourceMap.TryGetValue("filename", out var fn) ? fn + " " : "") + (r.Error ?? $"{m.Content.Length:N0} characters"));
            return r;
        }
        finally { Interlocked.Decrement(ref _receiving); }
    }

    private async Task<SinkResult> ProcessCoreAsync(InboundMessage m, Guid? originalId, CancellationToken ct)
    {
        Guid id;
        // attachment handler: large parts are stored separately and the message keeps ${ATTACH:id} tokens
        List<ExtractedAttachment> attachments;
        try { (m, attachments) = ExtractAttachments(m); }
        catch (System.Text.RegularExpressions.RegexMatchTimeoutException) { attachments = []; _log.LogWarning("Attachment pattern of channel {Channel} took too long; the message is kept whole", Name); }
        // the trading partner (partner portal): uploader, AS2 id or X12 sender / receiver ids
        var partnerId = await global::Engine.Runtime.Portal.PartnerDirectory.RecognizeAsync(TenantId, m.SourceMap, m.Content, ct);
        try { id = await _messages.CreateAsync(TenantId, ChannelId, m.CorrelationId, m.SourceMap, m.Content, originalId, ct, originalId is null ? m.DedupKey : null, partnerId); }
        catch (DuplicateMessageException dup) { return new SinkResult(dup.ExistingId, "DUPLICATE", null); }
        if (attachments.Count > 0 && _attachments is not null)
            await _attachments.AddAsync(TenantId, id, attachments.Select(a => (a.Id, a.MimeType, a.Content)), ct);
        var extra = new Dictionary<string, string>();
        string? ackText = null;
        try
        {
            var library = await _library.GetAsync(TenantId, ct);
            var ctx = new ScriptContext
            {
                Msg = m.Content, Library = library, Route = RouteFn(ct), TenantId = TenantId, Config = await ConfigAsync(ct),
                GlobalMap = _globalMap,
                SourceMap = m.SourceMap.ToDictionary(k => k.Key, k => (object?)k.Value),
                Destinations = new DestinationSet(Config.Destinations.Select(d => d.Name))
            };
            if (_tenantSettings.GlobalPreprocessor is { Enabled: true } gpre) ctx.Msg = await StepAsync("Source", "Global preprocessor", gpre, ctx, ct);
            if (Config.Preprocessor is { } pre) ctx.Msg = await StepAsync("Source", "Preprocessor", pre, ctx, ct);

            string? x12Error = null;
            if (Config.X12 is { Enabled: true } x12)
            {
                (ackText, x12Error) = await ValidateX12Async(ctx.Msg, x12, extra, ct, as2From: m.SourceMap.GetValueOrDefault("as2From") ?? "");
                if (ackText is not null) extra["ack"] = ackText;
            }

            // an unreadable envelope is held (with a rejecting TA1 to the partner when the ISA could be read)
            if (extra.Remove(X12HoldKey, out var holdReason))
            {
                await _messages.CompleteAsync(TenantId, id, null, MessageStatus.Held, holdReason, AckOnly(ackText), ct, extra);
                return new SinkResult(id, MessageStatus.Held, holdReason);
            }
            if (x12Error is not null) throw new ProcessingException(x12Error);

            if (Config.Filter is { } filter && !await FilterStepAsync("Source", "Source filter", filter, ctx, ct))
            {
                await _messages.CompleteAsync(TenantId, id, null, MessageStatus.Filtered, null, AckOnly(ackText), ct, extra);
                return new SinkResult(id, MessageStatus.Filtered, null);
            }

            List<DocumentRow>? docRows = null;
            List<global::Engine.Canonical.CanonicalInvoice>? canonical = null;
            if (Config.Profile is { Enabled: true } pref)
            {
                var (json, rows, held, reason, docs) = await RunProfileAsync(pref, ctx.Msg, id, extra, ct);
                docRows = rows;
                canonical = docs;
                if (held)
                {
                    await _messages.CompleteAsync(TenantId, id, json, MessageStatus.Held, reason, AckOnly(ackText), ct, extra);
                    await SaveMetadataAsync(id, m.Content, json, ct);
                    if (_documents is not null && rows.Count > 0) await _documents.AddAsync(TenantId, rows, ct);
                    return new SinkResult(id, MessageStatus.Held, reason);
                }
                ctx.Msg = json;
            }
            if (Config.InvoiceRule is { Enabled: true } ir) ctx.Msg = await Task.Run(() => InvoiceRuleStep.Apply(ir, ctx.Msg, extra), ct);
            if (Config.Mapping is { Enabled: true } mr) ctx.Msg = await RunMappingAsync(mr, ctx.Msg, ct);
            if (Config.Transformer is { } tr) ctx.Msg = await StepAsync("Source", "Source transformer", tr, ctx, ct);
            var transformed = ctx.Msg;

            var dests = new List<NewDestination>();
            foreach (var d in Config.Destinations.Where(d => d.Enabled))
            {
                if (d.SendsAck)
                {
                    if (ackText is not null) dests.Add(new NewDestination(d.Name, DestStatus.Queued, ackText, "{}"));
                    continue;
                }
                if (ctx.Destinations.IsRemoved(d.Name))
                {
                    dests.Add(new NewDestination(d.Name, DestStatus.Filtered, "", "{}"));
                    continue;
                }
                var routed = transformed;
                if (d.Route is { Values.Count: > 0 } route && canonical is not null)
                {
                    // routing by configuration: this destination gets only the documents for its customers or platform
                    var mine = canonical.Where(x => route.Values.Contains(RouteValue(x, route.Field), StringComparer.OrdinalIgnoreCase)).ToList();
                    if (mine.Count == 0) { dests.Add(new NewDestination(d.Name, DestStatus.Filtered, "", "{}")); continue; }
                    routed = mine.Count == canonical.Count ? transformed : global::Engine.Canonical.CanonicalJson.Write(mine);
                }
                var dctx = new ScriptContext
                {
                    Msg = routed, Library = library, Route = RouteFn(ct), TenantId = TenantId, Config = _config, GlobalMap = _globalMap, SourceMap = ctx.SourceMap, ChannelMap = ctx.ChannelMap
                };
                if (d.Filter is { } df && !await FilterStepAsync(d.Name, "Destination filter", df, dctx, ct))
                {
                    dests.Add(new NewDestination(d.Name, DestStatus.Filtered, "", "{}"));
                    continue;
                }
                if (d.Mapping is { Enabled: true } dm) dctx.Msg = await RunMappingAsync(dm, dctx.Msg, ct);
                var payload = d.Transformer is { } dt ? await StepAsync(d.Name, d.Type == "script" ? "JavaScript Writer" : "Destination transformer", dt, dctx, ct) : dctx.Msg;
                // Mirth "Wait for previous destination": queued only after the deliveries above it are done
                var waits = d.WaitForPrevious && dests.Any(x => x.Status is DestStatus.Queued or DestStatus.Waiting);
                dests.Add(new NewDestination(d.Name, waits ? DestStatus.Waiting : DestStatus.Queued, payload, MapToJson(dctx.ChannelMap)));
            }

            var status = dests.Any(x => x.Status is DestStatus.Queued or DestStatus.Waiting) ? MessageStatus.Queued
                : dests.Count == 0 ? MessageStatus.Processed : MessageStatus.Filtered;
            await _messages.CompleteAsync(TenantId, id, transformed, status, null, dests, ct, extra);
            await SaveMetadataAsync(id, m.Content, transformed, ct);
            if (docRows is { Count: > 0 } && _documents is not null) await _documents.AddAsync(TenantId, docRows, ct);
            if (Config.Postprocessor is { Enabled: true } post)
            {
                // runs after the deliveries are queued; a failure here is logged and does not fail the message
                try { await _scripts.TransformAsync(post, new ScriptContext { Msg = transformed, Library = library, Route = RouteFn(ct), TenantId = TenantId, Config = _config, GlobalMap = _globalMap, ChannelMap = ctx.ChannelMap, SourceMap = ctx.SourceMap }, ct); }
                catch (ScriptException ex) { _log.LogWarning("Postprocessor of channel {Channel} failed for message {Id}: {Error}", Name, id, ex.Message); }
            }
            if (_tenantSettings.GlobalPostprocessor is { Enabled: true } gpost)
            {
                try { await _scripts.TransformAsync(gpost, new ScriptContext { Msg = transformed, Library = library, Route = RouteFn(ct), TenantId = TenantId, Config = _config, GlobalMap = _globalMap, ChannelMap = ctx.ChannelMap, SourceMap = ctx.SourceMap }, ct); }
                catch (ScriptException ex) { _log.LogWarning("Global postprocessor failed for channel {Channel} message {Id}: {Error}", Name, id, ex.Message); }
            }
            return new SinkResult(id, status, null);
        }
        catch (Exception ex) when (ex is ScriptException or ProcessingException or FormatException2 or X12ParseException)
        {
            Interlocked.Increment(ref _errors);
            // values in X12 validation errors can be patient data: they are not written to the log
            _log.LogWarning("Channel {Channel} message {Id} failed: {Error}", Name, id, ex is ProcessingException or X12ParseException ? ErrorReport.MaskValues(ex.Message) : ErrorReport.Summary(ex.Message));
            // the stored error is the full report (connector, script, line, source code, details); the first line is the summary
            var report = ex is ScriptException se ? ErrorReport.ForScript(Name, se) : ex.Message;
            await _messages.CompleteAsync(TenantId, id, null, MessageStatus.Error, report, AckOnly(ackText), CancellationToken.None, extra);
            try { await SaveMetadataAsync(id, m.Content, null, CancellationToken.None); } catch (Exception mex) { _log.LogDebug(mex, "metadata"); }
            return new SinkResult(id, MessageStatus.Error, ex.Message);
        }
    }

    /// <summary>Runs a script step and labels a failure with the connector and the script, for the error report.</summary>
    private async Task<string> StepAsync(string connector, string source, ScriptConfig script, ScriptContext ctx, CancellationToken ct)
    {
        using var span = global::Engine.Runtime.Cluster.NbTelemetry.Traces.StartActivity("script");
        span?.SetTag("nexbridge.connector", connector); span?.SetTag("nexbridge.script", source);
        try { return await _scripts.TransformAsync(script, ctx, ct); }
        catch (ScriptException ex) { ex.Connector ??= connector; ex.ScriptSource ??= source; throw; }
    }
    private async Task<bool> FilterStepAsync(string connector, string source, ScriptConfig script, ScriptContext ctx, CancellationToken ct)
    {
        try { return await _scripts.FilterAsync(script, ctx, ct); }
        catch (ScriptException ex) { ex.Connector ??= connector; ex.ScriptSource ??= source; throw; }
    }

    /// <summary>When a message fails, acknowledgment destinations still get their (rejecting) acknowledgment.</summary>
    private List<NewDestination> AckOnly(string? ack)
        => ack is null ? [] : Config.Destinations.Where(d => d.Enabled && d.SendsAck).Select(d => new NewDestination(d.Name, DestStatus.Queued, ack, "{}")).ToList();

    /// <summary>Vendor profile: map to the canonical document, run the routines, check. Returns the canonical JSON and whether anything is held.</summary>
    private static string RouteValue(global::Engine.Canonical.CanonicalInvoice d, string field) => field switch
    {
        "customer.customerCode" => d.Customer.CustomerCode, "customer.tenantId" => d.Customer.TenantId, "shipTo.id" => d.ShipTo.Id,
        "documentType" => d.DocumentType, _ => d.Customer.Platform
    };

    private async Task<(string Json, List<DocumentRow> Rows, bool Held, string? Reason, List<global::Engine.Canonical.CanonicalInvoice> Docs)> RunProfileAsync(ProfileRef pref, string content, Guid messageId, Dictionary<string, string> extra, CancellationToken ct, bool dryRun = false)
    {
        if (_profiles is null) throw new ProcessingException("Vendor profiles are not available on this server.");
        var approved = await _profiles.ApprovedAsync(TenantId, pref.ProfileId, ct)
            ?? throw new ProcessingException("The vendor profile of this channel has no approved version yet. Have it reviewed and approved on the Vendor profiles page.");
        var profile = global::Engine.Canonical.VendorProfile.FromJson(approved.Definition);
        var result = await Task.Run(() => global::Engine.Canonical.Pipeline.Run(profile, content), ct);
        // the same invoice from the same vendor is delivered once
        if (_documents is not null && !dryRun)
            foreach (var d in result.Documents.Where(d => !d.Held && d.InvoiceNumber.Length > 0))
                if (await _documents.SeenAsync(TenantId, pref.ProfileId, d.InvoiceNumber, messageId, ct))
                    d.Holds.Add(new global::Engine.Canonical.Hold { Code = "DUPLICATE", Message = $"Invoice {d.InvoiceNumber} from {profile.Vendor} was already delivered." });
        var json = global::Engine.Canonical.CanonicalJson.Write(result.Documents);
        var rows = result.Documents.Select(d => new DocumentRow
        {
            MessageId = messageId, ChannelId = ChannelId, ProfileId = pref.ProfileId, Vendor = profile.Vendor, DocType = d.DocumentType, InvoiceNumber = d.InvoiceNumber,
            PoNumber = d.PoNumber, TransactionId = d.TransactionId, CustomerCode = d.Customer.CustomerCode, Total = d.Summary.Total,
            Status = d.Held ? "HELD" : "READY", HoldCodes = string.Join(",", d.Holds.Select(h => h.Code).Distinct())
        }).ToList();
        extra["validation"] = $"Profile {approved.Name} v{approved.Version}: {result.Documents.Count(d => !d.Held)} ready, {result.Documents.Count(d => d.Held)} held." + (result.AnyHeld ? "\n" + result.HoldSummary : "");
        if (!result.AnyHeld) return (json, rows, false, null, result.Documents);
        var codes = string.Join(", ", result.HoldCodes);
        var first = result.FailedReason ?? result.Documents.First(d => d.Held).Holds[0].Message;
        return (json, rows, true, $"Held ({codes}): {first}", result.Documents);
    }

    private async Task<string> RunMappingAsync(MappingRef r, string input, CancellationToken ct, bool dryRun = false)
    {
        var (def, _) = await _mappings.GetPublishedAsync(TenantId, r.MappingId, ct);
        var controls = new Queue<int>();
        if (def.TargetFormat == "x12")
        {
            var first = dryRun ? 1 : await _controls.AllocateAsync(TenantId, "x12-out", 20, ct);
            for (var i = 0; i < 20; i++) controls.Enqueue(ControlNumberRepo.Wrap(first + i));
        }
        var result = await Task.Run(() => MappingEngine.Run(def, input, new MappingRunOptions { NextControl = () => controls.Count > 0 ? controls.Dequeue() : 1 }), ct);
        return result.Output;
    }

    private async Task<(string? Ack, string? Error)> ValidateX12Async(string text, X12Options x12, Dictionary<string, string> extra, CancellationToken ct, bool dryRun = false, string as2From = "")
    {
        List<X12Interchange> ics;
        try { ics = X12Parser.Parse(text); }
        catch (X12ParseException ex)
        {
            if (!text.AsSpan().TrimStart().StartsWith("ISA")) return (null, "Not a valid X12 file: " + ex.Message);
            extra[X12HoldKey] = "Held: the X12 envelope cannot be read (" + ex.Message + "). Fix the file or ask the partner to resend it, then reprocess.";
            return (null, null);
        }

        var schemas = X12Schemas.Default;
        // base checks (envelopes, structure, element syntax), then the implementation guide when the channel names one
        var perInterchange = ics.Select(ic => (Ic: ic, V: X12Validator.Validate(ic, schemas))).ToList();
        var used = new SortedSet<string>(StringComparer.Ordinal);
        var overlayNotes = new SortedSet<string>(StringComparer.Ordinal);
        // partner overlays (companion guides) of this tenant, matched by ISA06/ISA08, GS02/GS03 or the AS2 id
        var overlays = string.IsNullOrWhiteSpace(x12.Guide) ? [] : await X12OverlayCache.ForTenantAsync(TenantId, ct);
        if (!string.IsNullOrWhiteSpace(x12.Guide))
            foreach (var (ic, v) in perInterchange)
                IgValidator.Validate(ic, v, (g, t) =>
                {
                    var pack = x12.Guide.Equals("auto", StringComparison.OrdinalIgnoreCase)
                        ? GuideRegistry.Default.ForTransaction(t.SetId, t.St.E(3), g.Gs.E(8))
                        : GuideRegistry.Default.Resolve(x12.Guide, t.SetId);
                    if (pack is null) return null;
                    var overlay = overlays.FirstOrDefault(o => o.Row.Guide == pack.Guide && o.Partner.Matches(ic.Isa.E(6), ic.Isa.E(8), g.Gs.E(2), g.Gs.E(3), as2From));
                    if (overlay is not null)
                    {
                        var (og, err) = X12OverlayCache.Compile(pack, overlay);
                        if (og is not null) { lock (used) used.Add($"{pack.Id} with partner overlay {overlay.Row.Name} v{overlay.Row.Version}"); return og; }
                        lock (overlayNotes) overlayNotes.Add($"Partner overlay {overlay.Row.Name} v{overlay.Row.Version} was not applied: {err}");
                    }
                    lock (used) used.Add(pack.Id);
                    return CompiledGuides.GetOrAdd(pack.Set + ":" + pack.Id, _ => new CompiledGuide(pack));
                });
        var validation = new X12ValidationResult();
        foreach (var (_, v) in perInterchange) validation.Issues.AddRange(v.Issues);
        var lines = X12Ack.Describe(validation);
        if (!string.IsNullOrWhiteSpace(x12.Guide))
            lines.Insert(0, used.Count > 0 ? "Checked against implementation guide " + string.Join(", ", used) + "." : $"No implementation guide matched ({x12.Guide}); base X12 checks only.");
        lines.InsertRange(Math.Min(1, lines.Count), overlayNotes);
        if (lines.Count > 0) extra["validation"] = string.Join("\n", lines);
        var ackKind = x12.AckKind == "auto"
            ? (ics.SelectMany(i => i.Groups).Any(g => g.Gs.E(8).StartsWith("005010X", StringComparison.Ordinal)) ? "999" : "997")
            : x12.AckKind;

        string? ack = null;
        // TA1: when the partner asks for it (ISA14 = 1) or the envelope itself is wrong
        var ta1 = new StringBuilder();
        var envelopeBad = new List<string>();
        foreach (var (ic, v) in perInterchange)
        {
            var env = v.Issues.Concat(ic.ParseIssues).Where(i => i.Level == IssueLevel.Interchange && (i.IsError || i.Code == 0 && i.Message.Contains("missing", StringComparison.Ordinal))).ToList();
            if (ic.Isa.E(14) != "1" && env.Count == 0) continue;
            var note = env.Count == 0 ? "000" : env.Any(i => i.Message.Contains("IEA02", StringComparison.Ordinal)) ? "001" : env.Any(i => i.Message.Contains("IEA01", StringComparison.Ordinal)) ? "021"
                : env.Any(i => i.Message.Contains("IEA trailer is missing", StringComparison.Ordinal) || i.Message.Contains("no terminator", StringComparison.Ordinal)) ? "023" : "024";
            var ctl = dryRun ? 1 : await _controls.AllocateAsync(TenantId, "x12-ack", 1, ct);
            ta1.Append(X12Ack.BuildTa1(ic, env.Count == 0, note, () => ControlNumberRepo.Wrap(ctl))).Append('\n');
            if (env.Count > 0) envelopeBad.Add($"interchange {ic.Isa.E(13)}: TA1 R {note} ({Ta1Notes.Meaning(note)})");
        }
        if (envelopeBad.Count > 0) extra[X12HoldKey] = "Held: the X12 envelope is wrong (" + string.Join("; ", envelopeBad) + "). A rejecting TA1 was returned.";
        if (ackKind is "997" or "999")
        {
            var first = dryRun ? 1 : await _controls.AllocateAsync(TenantId, "x12-ack", ics.Count * 20, ct);
            var q = new Queue<int>();
            for (var i = 0; i < ics.Count * 20; i++) q.Enqueue(ControlNumberRepo.Wrap(first + i));
            var sb = new StringBuilder();
            foreach (var (ic, sub) in perInterchange)
            {
                sb.Append(X12Ack.Build(ic, sub, schemas, () => q.Dequeue(), new AckOptions { Kind = ackKind }));
                if (ics.Count > 1) sb.Append('\n');
            }
            ack = sb.ToString();
        }
        if (ta1.Length > 0) ack = ta1.ToString() + (ack ?? "");
        if (ack is not null) ack = ack.TrimEnd('\n');
        if (validation.HasErrors && x12.RejectInvalid)
        {
            var errs = validation.Issues.Where(i => i.IsError).Take(3).Select(i => i.Message);
            return (ack, "X12 validation failed: " + string.Join(" | ", errs));
        }
        return (ack, null);
    }

    private const string X12HoldKey = "__x12hold";
    /// <summary>Compiled implementation guides, shared by all channels (a pack version never changes once loaded).</summary>
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, CompiledGuide> CompiledGuides = new(StringComparer.Ordinal);
    private static string MapToJson(Dictionary<string, object?> map)
        => JsonSerializer.Serialize(map.ToDictionary(k => k.Key, k => k.Value?.ToString() ?? ""));

    private bool _disposed;
    public async ValueTask DisposeAsync()
    {
        if (_disposed) return;
        _disposed = true;
        if (_sourceCtx is not null && Config.UndeployScript is { Enabled: true } undeploy)
        {
            try { await _scripts.TransformAsync(undeploy, await NewContextAsync("", CancellationToken.None), CancellationToken.None); }
            catch (Exception ex) { _log.LogWarning("Undeploy script of channel {Channel} failed: {Error}", Name, ex.Message); }
        }
        if (_sourceCtx is not null && _tenantSettings.GlobalUndeploy is { Enabled: true } gundeploy)
        {
            try { await _scripts.TransformAsync(gundeploy, await NewContextAsync("", CancellationToken.None), CancellationToken.None); }
            catch (Exception ex) { _log.LogWarning("Global undeploy script failed for channel {Channel}: {Error}", Name, ex.Message); }
        }
        if (SourceRunning && Source is not null) { SourceRunning = false; try { await Source.DisposeAsync(); } catch (Exception ex) { _log.LogDebug(ex, "source dispose"); } }
        foreach (var d in Destinations.Values) { try { await d.DisposeAsync(); } catch (Exception ex) { _log.LogDebug(ex, "dest dispose"); } }
    }
}

public sealed class ProcessingException(string message) : Exception(message);
