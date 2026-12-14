using System.Text.RegularExpressions;
using Engine.Core;

namespace Engine.Runtime.Routing;

/// <summary>One document type the router sends to its own channel, for example x12:810, and how that channel transforms it.</summary>
public sealed class RouterRoute
{
    /// <summary>What the document must be: x12:810, edifact:INVOIC, hl7:ORM^O01, xml:cXML-OrderRequest, json, csv ... (see Documents.Classify).</summary>
    public string Key { get; set; } = "";
    /// <summary>Shown in the channel name, for example "810 Invoice". Empty = the key.</summary>
    public string Label { get; set; } = "";
    /// <summary>json, xml, csv or same. Empty = the router's output format.</summary>
    public string Format { get; set; } = "";
    /// <summary>A published mapping that converts this type instead of the common transform (for example 810 to the ERP's invoice JSON).</summary>
    public Guid? MappingId { get; set; }
}

/// <summary>A vendor (trading partner) channel: documents to or from these ids are delivered here.</summary>
public sealed class RouterVendor
{
    public string Name { get; set; } = "";
    /// <summary>The vendor's ids: ISA06/ISA08, UNB sender/recipient, MSH-4/MSH-6 or the cXML identity. A document matches when its sender or receiver is one of them.</summary>
    public List<string> Ids { get; set; } = [];
    /// <summary>file, sftp or http, with the usual settings of that connector (folder, host, URL ...).</summary>
    public ConnectorConfig Delivery { get; set; } = new() { Type = "file" };
}

public sealed class RouterRequest
{
    /// <summary>Start of every channel name, for example "Supply chain".</summary>
    public string Name { get; set; } = "Document router";
    /// <summary>Where all files come in. Default: the folder router/in of the tenant.</summary>
    public ConnectorConfig? Source { get; set; }
    /// <summary>json, xml, csv or same, for routes that do not choose their own.</summary>
    public string Format { get; set; } = "json";
    public List<RouterRoute> Routes { get; set; } = [];
    public List<RouterVendor> Vendors { get; set; } = [];
    /// <summary>Vendor that gets the documents no other vendor matches. Empty = they go to the folder &lt;base&gt;/no-vendor.</summary>
    public string DefaultVendor { get; set; } = "";
    /// <summary>X12 channels check each file and write the 997/999 to &lt;base&gt;/acks.</summary>
    public bool Acknowledge { get; set; }
    /// <summary>Folder under the tenant folder for unmatched files, acknowledgments and the default outputs. Empty = a folder named after the router.</summary>
    public string BaseFolder { get; set; } = "";
}

public sealed record RouterChannel(string Role, string Name, string Description, ChannelConfig Config);

public sealed record RouterPlan(string LibraryName, string LibraryCode, List<RouterChannel> Channels, List<string> Notes);

/// <summary>
/// Builds a document router out of ordinary channels, so each part can be seen, tested, debugged and changed in the channel editor:
/// one intake channel takes every file and recognises it by content; one channel per document type (810, 855 ...) transforms it with
/// the shared library function nbRouterTransform (or a mapping); one channel per vendor delivers it. Nothing existing is changed.
/// </summary>
public static class RouterBuilder
{
    public const string LibraryName = "Document router: common transform";
    public const string DescriptionTag = "Document router";
    private static readonly Regex KeyPattern = new(@"^(x12|edifact|hl7|xml|json|csv|text)(:[A-Za-z0-9^_\-\.]{1,40})?$", RegexOptions.Compiled);

    /// <summary>The shared transform every document-type channel calls. Saved once in the Code library; edit it there to change all of them.</summary>
    public const string LibraryCode = """
        // Document router: common transform, shared by every document-type channel of every router.
        // Change it here to change how all routed documents are transformed.
        //   nbRouterTransform(msg, format): format is json, xml, csv or same. Returns the text to send on.
        //   NbDoc.info(msg) tells what a document is; NbDoc.convert(msg, format) converts it.
        var NB_ROUTER_KEYS = ['docFormat', 'docType', 'docKey', 'docName', 'docVersion', 'docSender', 'docReceiver', 'docControl', 'fileName'];

        function nbRouterTransform(msg, format) {
          // the intake channel's findings arrive as map.<key>; keep them for the filters and the vendor channel
          for (var i = 0; i < NB_ROUTER_KEYS.length; i++) {
            var v = sourceMap.get('map.' + NB_ROUTER_KEYS[i]);
            if (v !== null && v !== undefined && !channelMap.containsKey(NB_ROUTER_KEYS[i])) channelMap.put(NB_ROUTER_KEYS[i], String(v));
          }
          if (!channelMap.containsKey('docKey')) {
            var d = NbDoc.info(msg);
            channelMap.put('docFormat', d.format); channelMap.put('docType', d.type); channelMap.put('docKey', d.key); channelMap.put('docName', d.name);
            channelMap.put('docVersion', d.version); channelMap.put('docSender', d.sender); channelMap.put('docReceiver', d.receiver); channelMap.put('docControl', d.control);
          }
          var f = String(format || 'same').toLowerCase();
          var out = (f === 'same' || f === 'mapping') ? String(msg) : NbDoc.convert(msg, f);
          channelMap.put('outFormat', f);
          channelMap.put('outFile', nbRouterFileName(out, f));
          return out;
        }

        // <type>_<sender>_<control>.<ext>, for example 810_5550001234_000035320.json
        function nbRouterFileName(out, format) {
          var ext = (format === 'same' || format === 'mapping') ? NbDoc.extension(NbDoc.info(out).format) : NbDoc.extension(format);
          var parts = [channelMap.get('docType') || 'document', channelMap.get('docSender') || '', channelMap.get('docControl') || ''];
          var name = parts.filter(function (p) { return String(p).length > 0; }).join('_').replace(/[^A-Za-z0-9_\-\.^]/g, '-').replace(/\^/g, '-');
          return name + '_' + DateUtil.now('yyyyMMddHHmmssfff') + '.' + ext;
        }
        """;

    /// <summary>The intake channel's transformer: records what each file is (it passes on unchanged).</summary>
    private const string IntakeScript = """
        // Document router intake: recognise the file by its content; the destinations route on map docKey.
        var d = NbDoc.info(msg);
        channelMap.put('docFormat', d.format); channelMap.put('docType', d.type); channelMap.put('docKey', d.key); channelMap.put('docName', d.name);
        channelMap.put('docVersion', d.version); channelMap.put('docSender', d.sender); channelMap.put('docReceiver', d.receiver); channelMap.put('docControl', d.control);
        channelMap.put('fileName', sourceMap.get('filename') || sourceMap.get('originalFilename') || '');
        logger.info('Recognised ' + d.name + (d.sender ? ' from ' + d.sender : '') + (d.receiver ? ' to ' + d.receiver : ''));
        return msg;
        """;

    public static List<string> Validate(RouterRequest r)
    {
        var e = new List<string>();
        if (string.IsNullOrWhiteSpace(r.Name) || r.Name.Trim().Length > 60) e.Add("Give the router a name of up to 60 characters.");
        if (!Documents.Formats.Contains((r.Format ?? "").ToLowerInvariant())) e.Add("Output format: choose json, xml, csv or same.");
        if (r.Routes.Count == 0) e.Add("Add at least one document type.");
        if (r.Routes.Count > 40) e.Add("At most 40 document types per router.");
        var keys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var x in r.Routes)
        {
            var k = (x.Key ?? "").Trim();
            if (!KeyPattern.IsMatch(k)) e.Add($"'{k}' is not a document type. Use for example x12:810, edifact:INVOIC, hl7:ORM^O01, xml:cXML-OrderRequest, json or csv.");
            else if (!keys.Add(k)) e.Add($"Document type {k} is listed twice.");
            if (x.Format.Length > 0 && !Documents.Formats.Contains(x.Format.ToLowerInvariant())) e.Add($"{k}: choose json, xml, csv or same.");
            if (x.Label.Length > 40) e.Add($"{k}: the label is at most 40 characters.");
        }
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var v in r.Vendors)
        {
            if (string.IsNullOrWhiteSpace(v.Name) || v.Name.Trim().Length > 40) { e.Add("Every vendor needs a name of up to 40 characters."); continue; }
            if (!names.Add(v.Name.Trim())) e.Add($"Vendor {v.Name} is listed twice.");
            if (v.Ids.Count(i => !string.IsNullOrWhiteSpace(i)) == 0 && !v.Name.Equals(r.DefaultVendor, StringComparison.OrdinalIgnoreCase)) e.Add($"Vendor {v.Name}: add at least one id (ISA, GS, UNB, MSH or cXML identity).");
            switch (v.Delivery.Type)
            {
                case "file": if (string.IsNullOrWhiteSpace(v.Delivery.Get("directory"))) e.Add($"Vendor {v.Name}: enter the folder."); break;
                case "sftp": if (string.IsNullOrWhiteSpace(v.Delivery.Get("host")) || string.IsNullOrWhiteSpace(v.Delivery.Get("username"))) e.Add($"Vendor {v.Name}: enter the SFTP host and user."); break;
                case "http": if (!Uri.TryCreate(v.Delivery.Get("url"), UriKind.Absolute, out var u) || u.Scheme is not ("http" or "https")) e.Add($"Vendor {v.Name}: enter an http(s) URL."); break;
                default: e.Add($"Vendor {v.Name}: deliver by file, sftp or http."); break;
            }
        }
        if (r.DefaultVendor.Length > 0 && !names.Contains(r.DefaultVendor)) e.Add($"The default vendor {r.DefaultVendor} is not in the vendor list.");
        if (r.BaseFolder.Length > 0 && (Path.IsPathRooted(r.BaseFolder) || r.BaseFolder.Contains("..", StringComparison.Ordinal))) e.Add("The folder must be relative to your tenant folder.");
        return e;
    }

    public static string Slug(string s)
    {
        var t = Regex.Replace(s.Trim().ToLowerInvariant(), @"[^a-z0-9]+", "-").Trim('-');
        return t.Length == 0 ? "router" : t.Length > 40 ? t[..40] : t;
    }

    private static string LabelOf(RouterRoute x)
    {
        if (x.Label.Trim().Length > 0) return x.Label.Trim();
        var k = x.Key.Trim();
        var i = k.IndexOf(':');
        return i < 0 ? k.ToUpperInvariant() : k[..i].ToUpperInvariant() + " " + k[(i + 1)..];
    }

    private static ScriptConfig Rules(params FilterRule[] rules) => new() { Language = "mirth", InType = "raw", Rules = [.. rules] };
    private static FilterRule Rule(string field, string condition, IEnumerable<string> values, string op = "AND") =>
        new() { Field = field, Condition = condition, Values = values.ToList(), Operator = op, IgnoreCase = true };

    public static RouterPlan Build(RouterRequest r)
    {
        var name = r.Name.Trim();
        var baseDir = r.BaseFolder.Trim().Trim('/', '\\');
        if (baseDir.Length == 0) baseDir = "router/" + Slug(name);
        var notes = new List<string>();
        var channels = new List<RouterChannel>();
        var vendorChannel = r.Vendors.ToDictionary(v => v.Name.Trim(), v => $"{name} - Vendor {v.Name.Trim()}", StringComparer.OrdinalIgnoreCase);
        var tag = $"{DescriptionTag} \"{name}\"";

        // 1. one channel per vendor: receives from the document channels and delivers
        foreach (var v in r.Vendors)
        {
            var d = new DestinationConfig { Name = "Deliver to " + v.Name.Trim(), Type = v.Delivery.Type, Settings = new(v.Delivery.Settings, StringComparer.OrdinalIgnoreCase) };
            if (d.Type is "file" or "sftp" && string.IsNullOrWhiteSpace(d.Get("fileName"))) d.Settings["fileName"] = "{{source.map.outFile}}";
            if (d.Type == "http" && string.IsNullOrWhiteSpace(d.Get("method"))) d.Settings["method"] = "POST";
            channels.Add(new RouterChannel("vendor", vendorChannel[v.Name.Trim()], $"{tag}: delivers documents for {v.Name.Trim()} (ids {string.Join(", ", v.Ids.Where(i => i.Trim().Length > 0))}).",
                new ChannelConfig { Source = new ConnectorConfig { Type = "channel" }, Destinations = [d] }));
        }

        // 2. one channel per document type: transform (shared script or a mapping), then send to the vendor it belongs to
        var routeChannel = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var x in r.Routes)
        {
            var key = x.Key.Trim();
            var label = LabelOf(x);
            var chName = $"{name} - {label}";
            routeChannel[key] = chName;
            var format = (x.Format.Length > 0 ? x.Format : r.Format).ToLowerInvariant();
            var cfg = new ChannelConfig
            {
                Source = new ConnectorConfig { Type = "channel" },
                Transformer = new ScriptConfig { Language = "javascript", Code = $"// shared transform from the Code library ({LibraryName})\nreturn nbRouterTransform(msg, '{(x.MappingId is null ? format : "mapping")}');" }
            };
            if (x.MappingId is { } mid) cfg.Mapping = new MappingRef { MappingId = mid };
            if (r.Acknowledge && key.StartsWith("x12:", StringComparison.OrdinalIgnoreCase))
            {
                cfg.X12 = new X12Options { Enabled = true, AckKind = "auto", RejectInvalid = true };
                cfg.Destinations.Add(new DestinationConfig { Name = "Acknowledgment", Type = "file", SendsAck = true, Settings = new() { ["directory"] = baseDir + "/acks", ["fileName"] = "{{source.map.docType}}_{{source.map.docSender}}_{{source.map.docControl}}_{{timestamp}}_ack.edi" } });
            }
            var others = new List<string>();
            foreach (var v in r.Vendors)
            {
                var ids = v.Ids.Select(i => i.Trim()).Where(i => i.Length > 0).ToList();
                if (ids.Count == 0) continue;
                others.AddRange(ids);
                cfg.Destinations.Add(new DestinationConfig
                {
                    Name = "To " + v.Name.Trim(), Type = "channel", Settings = new() { ["targetChannel"] = vendorChannel[v.Name.Trim()] },
                    Filter = Rules(Rule("map:docReceiver", "equals", ids), Rule("map:docSender", "equals", ids, "OR"))
                });
            }
            // documents no vendor id matches
            var rest = new List<FilterRule>();
            if (others.Count > 0) { rest.Add(Rule("map:docReceiver", "notEquals", others)); rest.Add(Rule("map:docSender", "notEquals", others)); }
            var fallback = r.DefaultVendor.Length > 0
                ? new DestinationConfig { Name = "To " + r.DefaultVendor.Trim() + " (default)", Type = "channel", Settings = new() { ["targetChannel"] = vendorChannel[r.DefaultVendor.Trim()] } }
                : new DestinationConfig { Name = "No vendor", Type = "file", Settings = new() { ["directory"] = $"{baseDir}/no-vendor/{Slug(label)}", ["fileName"] = "{{map.outFile}}" } };
            if (rest.Count > 0) fallback.Filter = Rules([.. rest]);
            cfg.Destinations.Add(fallback);
            cfg.DependsOn = cfg.Destinations.Where(d => d.Type == "channel").Select(d => d.Get("targetChannel")).Distinct().ToList();
            channels.Add(new RouterChannel("type", chName, $"{tag}: {label} documents ({key}), transformed to {(x.MappingId is null ? format : "the mapping's output")}.", cfg));
        }

        // 3. the intake: one place where every file arrives; each goes to the channel of its type
        var source = r.Source is { Type.Length: > 0 } s ? new ConnectorConfig { Type = s.Type, Settings = new(s.Settings, StringComparer.OrdinalIgnoreCase) }
            : new ConnectorConfig { Type = "file", Settings = new() { ["directory"] = baseDir + "/in", ["pattern"] = "*", ["pollSeconds"] = "5" } };
        var intake = new ChannelConfig
        {
            Source = source,
            Transformer = new ScriptConfig { Language = "javascript", Code = IntakeScript },
            DependsOn = routeChannel.Values.Concat(channels.Where(c => c.Role == "vendor").Select(c => c.Name)).Distinct().ToList()
        };
        foreach (var x in r.Routes)
            intake.Destinations.Add(new DestinationConfig
            {
                Name = "Route " + LabelOf(x), Type = "channel", Settings = new() { ["targetChannel"] = routeChannel[x.Key.Trim()] },
                Filter = Rules(Rule("map:docKey", "equals", [x.Key.Trim()]))
            });
        intake.Destinations.Add(new DestinationConfig
        {
            Name = "Unrecognised", Type = "file", Settings = new() { ["directory"] = baseDir + "/unmatched", ["fileName"] = "{{timestamp}}_{{filename}}" },
            Filter = Rules([.. r.Routes.Select(x => Rule("map:docKey", "notEquals", [x.Key.Trim()]))])
        });
        channels.Add(new RouterChannel("intake", $"{name} - Intake", $"{tag}: every file comes in here and goes to the channel of its document type.", intake));

        if (r.Source is null) notes.Add($"Drop files into the folder {baseDir}/in of your tenant, or change the intake channel's source (SFTP, HTTP, AS2 ...).");
        notes.Add($"Files of a type not listed go to {baseDir}/unmatched.");
        if (r.Vendors.Count == 0) notes.Add($"No vendors yet: documents are written to {baseDir}/no-vendor/<type>. Add vendors to deliver them.");
        else if (r.DefaultVendor.Length == 0) notes.Add($"Documents whose ids match no vendor are written to {baseDir}/no-vendor/<type>.");
        notes.Add($"Every document channel calls nbRouterTransform from the Code library entry \"{LibraryName}\". Edit it there to change the transform for all of them.");
        channels.Reverse();   // intake first in the plan; created last
        return new RouterPlan(LibraryName, LibraryCode, channels, notes);
    }
}
