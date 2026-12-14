using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Ai;
using Engine.Runtime.Connectors;
using Engine.Runtime.Engine;
using Engine.Runtime.Routing;
using InventoryOps = Engine.Runtime.Migration.Inventory;
namespace Engine.Api.Endpoints;

/// <summary>Copilot and monitor: live health findings, questions answered from the tenant's own data, and one-click suggestions.</summary>
public static class CopilotEndpoints
{
    public sealed record AskRequest(string? Question, List<CopilotTurn>? History);

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/copilot").RequireAuthorization(Policies.Viewer);
        g.MapGet("/status", (Copilot c, AiOptions o) => Results.Ok(new { available = c.Available, provider = c.ProviderName, masksData = !o.SendRealData }));
        g.MapGet("/monitor", async (HttpContext http, OpsMonitor monitor, CancellationToken ct) => Results.Ok(await monitor.CheckAsync(http.TenantId(), ct)));
        g.MapGet("/errors", async (Guid? channelId, int? hours, HttpContext http, OpsMonitor monitor, CancellationToken ct) =>
            Results.Ok(await monitor.ErrorGroupsAsync(http.TenantId(), channelId, hours ?? 24, ct)));
        g.MapPost("/ask", async (AskRequest req, HttpContext http, Copilot copilot, IServiceProvider sp, AuditRepo audit, CancellationToken ct) =>
        {
            var tools = new CopilotTools(http, sp);
            var history = (req.History ?? []).Where(h => h is { Text: not null }).TakeLast(10).Select(h => new CopilotTurn(h.Role == "user" ? "user" : "copilot", h.Text.Length > 2000 ? h.Text[..2000] : h.Text)).ToList();
            var reply = await copilot.AskAsync(tools, history, req.Question ?? "", ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "copilot.asked", "copilot", "",
                new { usedAi = reply.UsedAi, tools = reply.Trace, suggestions = reply.Actions.Select(a => a.Title) }, http.Ip(), ct);
            return Results.Ok(reply);
        });
    }
}

/// <summary>The Copilot's view of one tenant, with the caller's role. Suggestions are checked here exactly as the real API would check them.</summary>
public sealed class CopilotTools(HttpContext http, IServiceProvider sp) : ICopilotTools
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web) { WriteIndented = false };
    private Guid Tid => http.TenantId();
    private ChannelRepo Channels => sp.GetRequiredService<ChannelRepo>();
    private EngineManager Engine => sp.GetRequiredService<EngineManager>();
    private OpsMonitor Monitor => sp.GetRequiredService<OpsMonitor>();
    private AiOptions Ai => sp.GetRequiredService<AiOptions>();

    public IReadOnlyList<CopilotTool> Tools { get; } =
    [
        new("monitor", "read", "{}", "health check of every channel: failures, errors in the last hour, error spikes, unusual drops in volume, failing or waiting deliveries"),
        new("channels", "read", "{}", "every channel with its state, source, destinations and messages/errors of the last 24 hours"),
        new("channel", "read", """{"channel": "name or id"}""", "one channel in detail: source and destination settings (no passwords), steps, traffic, recent errors"),
        new("errors", "read", """{"channel": "name or id, optional", "hours": 24}""", "failed messages grouped by cause, with a plain-language explanation of each"),
        new("message", "read", """{"id": "message id"}""", "one message: status, error, each destination's status and last error, the start of its content (masked)"),
        new("classify", "read", """{"content": "file text"}""", "what a file is: format, document type (810, 855, INVOIC ...), sender, receiver, control number"),
        new("doc_types", "read", "{}", "document types the document router knows (x12:810, edifact:INVOIC, hl7:ORM^O01, xml:cXML-OrderRequest, json, csv ...)"),
        new("connectors", "read", "{}", "connector types for sources and destinations and their settings"),
        new("inventory_summary", "read", "{}", "the Mirth interface inventory: interfaces per server, types, partners, how many are already in NexBridge, disabled, hard-coded secrets"),
        new("inventory_search", "read", """{"q": "words, optional", "partner": "optional", "type": "optional", "direction": "Inbound|Outbound|Internal, optional"}""", "find Mirth interfaces by name, partner, document, purpose; each says whether it is already in NexBridge"),
        new("inventory_interface", "read", """{"name": "interface name"}""", "one Mirth interface in full: purpose, documents, process of connection, source, destinations, upstream and downstream channels, partner ids, notes"),
        new("create_router", "action", """{"router": {"name": "...", "format": "json|xml|csv|same", "acknowledge": true, "routes": [{"key": "x12:810", "label": "810 Invoice", "format": ""}], "vendors": [{"name": "...", "ids": ["ISA id"], "delivery": {"type": "file|sftp|http", "settings": {"directory": "..."}}}], "defaultVendor": "", "source": null}}""",
            "a document router: one intake, one channel per document type with the shared transform, one channel per vendor; created and started"),
        new("create_channel", "action", """{"name": "...", "description": "", "source": {"type": "file", "settings": {"directory": "in/x", "pattern": "*"}}, "destinations": [{"name": "...", "type": "file", "settings": {"directory": "out/x"}}], "transformer": "optional JavaScript returning msg", "deploy": true}""",
            "a new channel (no passwords: the user adds them in the editor)"),
        new("deploy_channel", "action", """{"channel": "name or id"}""", "start a channel"),
        new("stop_channel", "action", """{"channel": "name or id"}""", "stop a channel; files wait at the source"),
        new("reprocess_errors", "action", """{"channel": "name or id", "hours": 24}""", "run the channel's failed messages again (up to 100), for example after fixing the cause"),
    ];

    private async Task<ChannelRow> ResolveAsync(JsonObject args, CancellationToken ct)
    {
        var key = args["channel"]?.ToString()?.Trim() ?? "";
        if (key.Length == 0) throw new ArgumentException("Name the channel.");
        var all = await Channels.ListAsync(Tid, ct);
        var denied = await sp.GetRequiredService<ChannelAccessRepo>().DeniedAsync(http);
        all = all.Where(c => denied.CanView(c.Id)).ToList();
        if (Guid.TryParse(key, out var id) && all.FirstOrDefault(c => c.Id == id) is { } byId) return byId;
        var exact = all.Where(c => c.Name.Equals(key, StringComparison.OrdinalIgnoreCase)).ToList();
        if (exact.Count == 1) return exact[0];
        var part = all.Where(c => c.Name.Contains(key, StringComparison.OrdinalIgnoreCase)).ToList();
        if (part.Count == 1) return part[0];
        throw new KeyNotFoundException(part.Count == 0 ? $"There is no channel called '{key}'." : $"'{key}' matches several channels: {string.Join(", ", part.Take(8).Select(c => c.Name))}.");
    }

    public async Task<MonitorReport> MonitorAsync(CancellationToken ct) => await Monitor.CheckAsync(Tid, ct);

    public async Task<List<CopilotChannel>> ChannelsAsync(CancellationToken ct)
    {
        var denied = await sp.GetRequiredService<ChannelAccessRepo>().DeniedAsync(http);
        return (await Channels.ListAsync(Tid, ct)).Where(c => denied.CanView(c.Id)).Select(c => new CopilotChannel(c.Id, c.Name, Engine.StateOf(c.Id).State, c.Enabled)).ToList();
    }

    public Task<List<ErrorGroup>> ErrorGroupsAsync(Guid? channelId, int hours, CancellationToken ct) => Monitor.ErrorGroupsAsync(Tid, channelId, hours, ct);

    public async Task<IReadOnlyList<InventoryRow>> InventoryAsync(CancellationToken ct) => await sp.GetRequiredService<InventoryRepo>().ListAsync(Tid, ct);
    private async Task<HashSet<string>> ChannelNamesAsync(CancellationToken ct) => (await Channels.ListAsync(Tid, ct)).Select(c => c.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);

    private string Safe(string text, string format = "") => Ai.SendRealData ? text : DataMasker.Mask(format, PhiMasker.Mask(text));

    public async Task<string> ReadAsync(string name, JsonObject args, CancellationToken ct)
    {
        switch (name)
        {
            case "monitor":
                var rep = await MonitorAsync(ct);
                return JsonSerializer.Serialize(new { rep.Status, rep.Summary, rep.Channels, rep.Running, rep.Received24h, rep.Errors24h,
                    findings = rep.Findings.Select(f => new { f.Severity, f.Title, f.Detail, f.Channel, f.Hints }) }, Web);
            case "channels":
            {
                var traffic = (await sp.GetRequiredService<MonitorRepo>().TrafficAsync(Tid, ct)).ToDictionary(t => t.ChannelId);
                var denied = await sp.GetRequiredService<ChannelAccessRepo>().DeniedAsync(http);
                var rows = (await Channels.ListAsync(Tid, ct)).Where(c => denied.CanView(c.Id)).Select(c =>
                {
                    var cfg = c.ParseConfig();
                    var t = traffic.GetValueOrDefault(c.Id);
                    return new { c.Name, id = c.Id, state = Engine.StateOf(c.Id).State, c.Enabled, group = c.GroupName, source = cfg.Source.Type,
                        destinations = cfg.Destinations.Select(d => $"{d.Name} ({d.Type})"), received24h = t?.Received24h ?? 0, errors24h = t?.Errors24h ?? 0 };
                });
                return JsonSerializer.Serialize(rows, Web);
            }
            case "channel":
            {
                var c = await ResolveAsync(args, ct);
                var cfg = SecretMasker.MaskCopy(c.ParseConfig());
                var st = Engine.StateOf(c.Id);
                var t = (await sp.GetRequiredService<MonitorRepo>().TrafficAsync(Tid, ct)).FirstOrDefault(x => x.ChannelId == c.Id);
                var errs = await Monitor.ErrorGroupsAsync(Tid, c.Id, 24, ct);
                return JsonSerializer.Serialize(new
                {
                    c.Name, id = c.Id, c.Description, state = st.State, startError = st.Error, c.Enabled, c.Revision,
                    source = new { cfg.Source.Type, cfg.Source.Settings }, filter = cfg.Filter is not null, transformer = cfg.Transformer is not null, mapping = cfg.Mapping is not null,
                    x12 = cfg.X12?.Enabled == true ? cfg.X12.AckKind : "off", dependsOn = cfg.DependsOn,
                    destinations = cfg.Destinations.Select(d => new { d.Name, d.Type, d.Enabled, d.Settings, filter = d.Filter is not null, d.SendsAck }),
                    traffic24h = new { received = t?.Received24h ?? 0, errors = t?.Errors24h ?? 0, last = t?.LastReceivedAt },
                    errors = errs.Take(5).Select(e => new { e.Count, e.Error, e.Hints, example = e.ExampleMessageId })
                }, Web);
            }
            case "errors":
            {
                Guid? cid = args["channel"]?.ToString() is { Length: > 0 } ? (await ResolveAsync(args, ct)).Id : null;
                var hours = int.TryParse(args["hours"]?.ToString(), out var h) ? h : 24;
                var groups = await Monitor.ErrorGroupsAsync(Tid, cid, hours, ct);
                return JsonSerializer.Serialize(groups.Select(e => new { e.Channel, e.Count, e.Error, e.Hints, last = e.Last, example = e.ExampleMessageId }), Web);
            }
            case "message":
            {
                if (!Guid.TryParse(args["id"]?.ToString(), out var id)) throw new ArgumentException("Give the message id.");
                var (m, content, dests) = await sp.GetRequiredService<MessageRepo>().GetAsync(Tid, id, ct);
                if (m is null || !(await sp.GetRequiredService<ChannelAccessRepo>().DeniedAsync(http)).CanView(m.ChannelId)) throw new KeyNotFoundException("There is no such message.");
                var raw = content.GetValueOrDefault("raw") ?? "";
                return JsonSerializer.Serialize(new
                {
                    m.Id, channel = m.ChannelName, m.Status, m.Error, m.ReceivedAt, hints = AiAssistant.ErrorHints(m.Error),
                    document = Documents.Classify(raw).Name,
                    destinations = dests.Select(d => new { d.DestinationName, d.Status, d.Attempts, d.LastError }),
                    contentStart = Safe(raw.Length > 1500 ? raw[..1500] : raw)
                }, Web);
            }
            case "classify":
            {
                var info = Documents.Classify(args["content"]?.ToString() ?? "");
                return JsonSerializer.Serialize(Ai.SendRealData ? info : info with { Sender = Safe(info.Sender), Receiver = Safe(info.Receiver) }, Web);
            }
            case "inventory_summary":
            {
                var inv = await InventoryAsync(ct);
                if (inv.Count == 0) return "No interface inventory has been imported (Interface inventory page).";
                return JsonSerializer.Serialize(InventoryEndpoints.Summary(InventoryOps.Summarize(inv, await ChannelNamesAsync(ct))), Web);
            }
            case "inventory_search":
            {
                var inv = await InventoryAsync(ct);
                var found = InventoryOps.Search(inv, args["q"]?.ToString(), args["partner"]?.ToString(), args["type"]?.ToString(), args["direction"]?.ToString());
                return $"{found.Count} found" + (found.Count > 40 ? " (first 40)" : "") + ":\n" + InventoryOps.Brief(found, await ChannelNamesAsync(ct));
            }
            case "inventory_interface":
            {
                var iname = args["name"]?.ToString() ?? "";
                var rows = await sp.GetRequiredService<InventoryRepo>().FindAsync(Tid, iname, ct);
                if (rows.Count == 0)
                {
                    var near = InventoryOps.Search(await InventoryAsync(ct), iname).Take(5).Select(r => r.Name).ToList();
                    throw new KeyNotFoundException($"There is no interface called '{iname}'." + (near.Count > 0 ? " Close: " + string.Join(", ", near) : ""));
                }
                var names = await ChannelNamesAsync(ct);
                var text = InventoryOps.Describe(rows[0], InventoryOps.IsMigrated(rows[0], names)).ToJsonString();
                return text.Length > 12000 ? text[..12000] + "…" : text;
            }
            case "doc_types": return JsonSerializer.Serialize(Documents.CommonTypes().Select(t => new { t.Key, t.Name }), Web);
            case "connectors":
                return JsonSerializer.Serialize(ConnectorCatalog.All.Select(c => new { c.Type, c.Label, c.Role, settings = c.Fields.Where(f => f.Kind != "password").Take(12).Select(f => f.Key + (f.Required ? "*" : "")) }), Web);
            default: throw new ArgumentException($"Unknown tool {name}.");
        }
    }

    public async Task<(SuggestedAction? Action, string? Error)> ProposeAsync(string name, JsonObject args, CancellationToken ct)
    {
        if (http.Role() is Roles.Viewer) return (null, "Your role can only look; ask an editor or administrator to make changes.");
        try
        {
            switch (name)
            {
                case "create_router":
                {
                    var node = args["router"] as JsonObject ?? args;
                    var req = JsonSerializer.Deserialize<RouterRequest>(node.ToJsonString(), Web) ?? new RouterRequest();
                    var (errors, plan) = await RouterEndpoints.CheckAsync(req, http, Channels, sp.GetRequiredService<MappingRepo>(), ct);
                    if (errors.Count > 0 || plan is null) return (null, string.Join(" ", errors));
                    var body = JsonNode.Parse(JsonSerializer.Serialize(new { router = req, deploy = true }, Web));
                    return (new SuggestedAction($"Create and start the router \"{req.Name.Trim()}\" ({plan.Channels.Count} channels: {string.Join(", ", req.Routes.Select(r => r.Key))})", "POST", "/api/router", body, "create"), null);
                }
                case "create_channel":
                {
                    var chName = args["name"]?.ToString()?.Trim() ?? "";
                    if (chName.Length is 0 or > 100) return (null, "The channel needs a name of up to 100 characters.");
                    if ((await Channels.ListAsync(Tid, ct)).Any(c => c.Name.Equals(chName, StringComparison.OrdinalIgnoreCase))) return (null, $"A channel called {chName} already exists.");
                    var cfgNode = new JsonObject { ["source"] = args["source"]?.DeepClone(), ["destinations"] = args["destinations"]?.DeepClone() ?? new JsonArray() };
                    if (args["transformer"]?.ToString() is { Length: > 0 } code) cfgNode["transformer"] = new JsonObject { ["language"] = "javascript", ["code"] = code };
                    var cfg = ChannelConfig.FromJson(cfgNode.ToJsonString());
                    if (!ConnectorFactoryTypes.Source.Contains(cfg.Source.Type)) return (null, $"'{cfg.Source.Type}' is not a source type. Use one of: {string.Join(", ", ConnectorFactoryTypes.Source)}.");
                    foreach (var d in cfg.Destinations)
                        if (!ConnectorFactoryTypes.Destination.Contains(d.Type)) return (null, $"'{d.Type}' is not a destination type. Use one of: {string.Join(", ", ConnectorFactoryTypes.Destination)}.");
                    var (errs, csharp) = EngineEndpoints.CheckChannel(cfg, http.IsSuper(), null);
                    if (csharp) errs.Add(EngineEndpoints.CSharpNotAllowedText);
                    if (errs.Count > 0) return (null, string.Join(" ", errs));
                    var deploy = args["deploy"]?.GetValueKind() != JsonValueKind.False;
                    var body = JsonNode.Parse(JsonSerializer.Serialize(new { name = chName, description = args["description"]?.ToString() ?? "Made with Copilot.", config = cfg }, ChannelConfig.Json));
                    return (new SuggestedAction($"Create {(deploy ? "and start " : "")}the channel \"{chName}\" ({cfg.Source.Type} → {string.Join(", ", cfg.Destinations.Select(d => d.Type))})", "POST", "/api/channels", body, "create", deploy), null);
                }
                case "deploy_channel":
                {
                    var c = await ResolveAsync(args, ct);
                    return (new SuggestedAction($"Start {c.Name}", "POST", $"/api/channels/{c.Id}/deploy"), null);
                }
                case "stop_channel":
                {
                    var c = await ResolveAsync(args, ct);
                    if (Engine.StateOf(c.Id).State != "DEPLOYED") return (null, $"{c.Name} is not running.");
                    return (new SuggestedAction($"Stop {c.Name}", "POST", $"/api/channels/{c.Id}/undeploy", null, "stop"), null);
                }
                case "reprocess_errors":
                {
                    var c = await ResolveAsync(args, ct);
                    if (Engine.StateOf(c.Id).State != "DEPLOYED") return (null, $"{c.Name} is not running; start it first, then reprocess.");
                    var hours = int.TryParse(args["hours"]?.ToString(), out var h) ? h : 24;
                    var ids = (await sp.GetRequiredService<MonitorRepo>().ErrorsAsync(Tid, c.Id, hours, 100, ct)).Select(e => e.Id).ToList();
                    if (ids.Count == 0) return (null, $"{c.Name} has no failed messages in the last {hours} hours.");
                    return (new SuggestedAction($"Reprocess {ids.Count} failed message(s) of {c.Name}", "POST", "/api/messages/bulk-reprocess", new { ids }), null);
                }
                default: return (null, $"There is no action {name}.");
            }
        }
        catch (Exception ex) when (ex is ArgumentException or KeyNotFoundException or JsonException or FormatException or NotSupportedException) { return (null, ex.Message); }
    }
}

/// <summary>The connector types the engine can build.</summary>
internal static class ConnectorFactoryTypes
{
    public static readonly HashSet<string> Source = new(ConnectorFactory.SourceTypes, StringComparer.Ordinal);
    public static readonly HashSet<string> Destination = new(ConnectorFactory.DestinationTypes, StringComparer.Ordinal);
}
