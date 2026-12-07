using System.Text.RegularExpressions;
using System.Xml.Linq;
using Engine.Core;

namespace Engine.Runtime.Migration;

public sealed class MirthImportResult
{
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    public string MirthId { get; set; } = "";
    public ChannelConfig Config { get; set; } = new();
    /// <summary>Things that were converted but need a person to check.</summary>
    public List<string> Warnings { get; set; } = new();
    /// <summary>Things that could not be converted at all.</summary>
    public List<string> Unsupported { get; set; } = new();
    /// <summary>Configuration values the channel needs (hosts, folders, passwords that came from Mirth properties).</summary>
    public List<string> ConfigKeys { get; set; } = new();
    public bool Complete => Unsupported.Count == 0 && Warnings.Count == 0;
}

/// <summary>
/// Converts exported Mirth Connect channel XML (3.x to 5.x) to NexBridge channels.
/// Connector settings are converted. Mirth JavaScript is imported but switched off when it uses Mirth's XML (E4X) objects,
/// because those work on a different message model; the original code is kept in a comment for a person to port.
/// </summary>
public static class MirthImporter
{
    public static List<MirthImportResult> Import(string xml, IReadOnlyDictionary<string, string>? namesById = null)
    {
        var channels = Parse(xml);
        var names = new Dictionary<string, string>(namesById ?? new Dictionary<string, string>());
        foreach (var c in channels) names[T(c, "id")] = T(c, "name");
        var results = channels.Select(ImportChannel).ToList();
        Resolve(results, names);
        return results;
    }

    /// <summary>Imports several export files together so Channel Writers that name a channel by Mirth id find the channel in another file.</summary>
    public static List<(string File, List<MirthImportResult> Channels, string? Error)> ImportMany(IEnumerable<(string File, string Xml)> files)
    {
        var list = files.ToList();
        var names = new Dictionary<string, string>();
        foreach (var f in list)
            try { foreach (var c in Parse(f.Xml)) names[T(c, "id")] = T(c, "name"); } catch (FormatException) { }
        var all = new List<(string, List<MirthImportResult>, string?)>();
        foreach (var f in list)
        {
            try { all.Add((f.File, Import(f.Xml, names), null)); }
            catch (FormatException ex) { all.Add((f.File, new List<MirthImportResult>(), ex.Message)); }
        }
        return all;
    }

    private static List<XElement> Parse(string xml)
    {
        XDocument doc;
        try { doc = XDocument.Parse(xml); }
        catch (System.Xml.XmlException ex) { throw new FormatException("The file is not valid XML: " + ex.Message); }
        var channels = doc.Descendants("channel").Where(c => c.Element("sourceConnector") is not null).ToList();
        if (channels.Count == 0) throw new FormatException("No Mirth channel was found. Export a channel from Mirth (Channels > Export Channel) and upload that file.");
        return channels;
    }

    private static void Resolve(List<MirthImportResult> results, Dictionary<string, string> names)
    {
        foreach (var r in results)
        {
            var missing = new List<string>();
            foreach (var d in r.Config.Destinations.Where(d => d.Type == "channel" && d.Settings.ContainsKey("mirthChannelId")))
            {
                var id = d.Settings["mirthChannelId"];
                d.Settings.Remove("mirthChannelId");
                if (names.TryGetValue(id, out var name)) d.Settings["targetChannel"] = name;
                else missing.Add(d.Name);
            }
            if (missing.Count > 0)
                r.Warnings.Add($"{missing.Count} destination(s) send to Mirth channels that are not in this import ({string.Join(", ", missing.Take(4))}{(missing.Count > 4 ? ", ..." : "")}). Set the channel name by hand, or import those channels together with this one.");
        }
    }
    // $props.getProperty('X'), ${X} and $X in connector settings are Mirth configuration references
    private static readonly Regex PropsRef = new(@"\$\{?props\.getProperty\(\s*['""](?<k>[^'""]+)['""]\s*\)\}?", RegexOptions.Compiled);
    private static readonly Regex BareRef = new(@"\$\{?(?<k>[A-Z][A-Z0-9_]{2,})\}?", RegexOptions.Compiled);
    private static readonly Regex ScriptRef = new(@"(?:getProperty|configurationMap\.get|\$cfg)\(\s*['""](?<k>[A-Za-z0-9_.\-]+)['""]", RegexOptions.Compiled);

    private static void ConfigReferences(MirthImportResult r)
    {
        var keys = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);
        void Fix(ConnectorConfig c)
        {
            foreach (var k in c.Settings.Keys.ToList())
            {
                var v = c.Settings[k];
                v = PropsRef.Replace(v, m => { keys.Add(m.Groups["k"].Value); return "{{cfg." + m.Groups["k"].Value + "}}"; });
                v = BareRef.Replace(v, m => { keys.Add(m.Groups["k"].Value); return "{{cfg." + m.Groups["k"].Value + "}}"; });
                // values the converters already turned into configuration references
                foreach (Match m in Regex.Matches(v, @"\{\{\s*cfg\.([^}\s]+)\s*\}\}")) keys.Add(m.Groups[1].Value);
                c.Settings[k] = v;
            }
        }
        Fix(r.Config.Source);
        foreach (var d in r.Config.Destinations) Fix(d);
        foreach (var s in r.Config.AllScripts())
            foreach (Match m in ScriptRef.Matches(s.Code)) keys.Add(m.Groups["k"].Value);
        r.ConfigKeys = keys.ToList();
        if (keys.Count > 0)
            r.Warnings.Add($"This channel reads {keys.Count} configuration value(s) that came from Mirth properties: {string.Join(", ", keys.Take(12))}{(keys.Count > 12 ? ", ..." : "")}. Enter them on the Configuration page before starting it.");
    }

    private static ScriptConfig? CombineScripts(ScriptConfig? a, ScriptConfig? b)
    {
        if (a is null) return b;
        if (b is null) return a;
        if (a.Enabled && b.Enabled && a.Language == b.Language)
        {
            var c = new ScriptConfig { Language = a.Language, Enabled = true, InType = a.InType, OutType = a.OutType, InSeparators = a.InSeparators, OutSeparators = a.OutSeparators, OutTemplate = a.OutTemplate };
            c.Code = a.Code + "\n" + b.Code;
            return c;
        }
        // one of them could not be ported: keep both, switched off, so nothing is silently dropped
        return new ScriptConfig { Language = "javascript", Enabled = false, Code = a.Code + "\n" + b.Code + "\nreturn msg;" };
    }
    private static MirthImportResult ImportChannel(XElement ch)
    {
        var r = new MirthImportResult
        {
            Name = T(ch, "name"), Description = T(ch, "description"), MirthId = T(ch, "id")
        };
        var src = ch.Element("sourceConnector")!;
        r.Config.Source = ConvertSource(src, r);
        (r.Config.Filter, r.Config.Transformer) = ConvertScripts(src, "source", r);

        if (ScriptOf(ch.Element("preprocessingScript")?.Value) is { } pre)
            // Mirth's preprocessor works on a variable named "message" (the raw text) and returns it
            r.Config.Preprocessor = Port("preprocessor", Regex.IsMatch(pre, @"\bmessage\b") ? "var message = String(msg);\n" + pre : pre, r, Types.Raw);
        if (ScriptOf(ch.Element("postprocessingScript")?.Value) is { } post)
            r.Config.Postprocessor = Port("postprocessor", post, r, Types.Raw, isTransformer: true);
        if (ScriptOf(ch.Element("deployScript")?.Value) is { } dep)
            r.Config.DeployScript = Port("deploy", dep, r, Types.Raw, isTransformer: true);
        if (ScriptOf(ch.Element("undeployScript")?.Value) is { } undep)
            r.Config.UndeployScript = Port("undeploy", undep, r, Types.Raw, isTransformer: true);

        var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var c in ch.Element("destinationConnectors")?.Elements("connector") ?? [])
        {
            var d = ConvertDestination(c, r);
            if (d is null) continue;
            var baseName = string.IsNullOrWhiteSpace(d.Name) ? "Destination" : d.Name;
            var n = baseName; var i = 2;
            while (!used.Add(n)) n = $"{baseName} {i++}";
            d.Name = n;
            r.Config.Destinations.Add(d);
        }
        if (r.Config.Destinations.Count == 0) r.Unsupported.Add("No destination could be converted, so the channel cannot be deployed. Add a destination.");
        ConfigReferences(r);
        if (T(c: ch, "properties", "messageStorageMode") is { Length: > 0 } mode && mode != "DEVELOPMENT")
            r.Warnings.Add($"Mirth message storage mode was {mode}. NexBridge always stores messages; set the retention in Settings.");
        return r;
    }

    // ---------------- source ----------------

    private static ConnectorConfig ConvertSource(XElement src, MirthImportResult r)
    {
        var p = src.Element("properties");
        var cls = p?.Attribute("class")?.Value ?? "";
        var kind = cls[(cls.LastIndexOf('.') + 1)..];
        var cfg = new ConnectorConfig();
        switch (kind)
        {
            case "FileReceiverProperties":
                {
                    FileLike(cfg, p!, true, r);
                    Poll(cfg, p!, r);
                    break;
                }
            case "HttpReceiverProperties":
                cfg.Type = "http";
                cfg.Settings["apiKey"] = "";
                r.Warnings.Add($"HTTP Listener: callers now POST to /ingest/<channel id> with an X-Api-Key header (set one). Mirth listened on port {Nested(p!, "listenerConnectorProperties", "port")} path \"{T(p!, "contextPath")}\".");
                break;
            case "TcpReceiverProperties":
                {
                    var mode = p!.Descendants("transmissionModeProperties").FirstOrDefault()?.Attribute("class")?.Value ?? "";
                    cfg.Type = "mllp";
                    cfg.Settings["port"] = Nested(p, "listenerConnectorProperties", "port");
                    cfg.Settings["bindAddress"] = Nested(p, "listenerConnectorProperties", "host") is { Length: > 0 } h ? h : "0.0.0.0";
                    if (!mode.Contains("MLLP", StringComparison.OrdinalIgnoreCase) && mode.Length > 0)
                        r.Warnings.Add("TCP Listener used a transmission mode other than MLLP. NexBridge reads MLLP-framed HL7 only.");
                    break;
                }
            case "DatabaseReceiverProperties":
                cfg.Type = "db";
                cfg.Settings["connectionString"] = ConvertJdbc(T(p!, "url"), T(p!, "username"), T(p!, "password"), T(p!, "driver"), r, cfg);
                cfg.Settings["query"] = T(p!, "select");
                if (T(p!, "update") is { Length: > 0 } up) cfg.Settings["updateStatement"] = Regex.Replace(up, @"\$\{([A-Za-z0-9_]+)\}", "@$1");
                Poll(cfg, p!, r);
                if (T(p!, "select").Contains("${")) r.Warnings.Add("The database query uses Mirth variables (${...}); edit it by hand.");
                break;
            case "VmReceiverProperties":
                cfg.Type = "channel";
                break;
            case "JavaScriptReceiverProperties":
                cfg.Type = "script";
                Poll(cfg, p!, r);
                r.Config.SourceScript = Port("JavaScript Reader", T(p!, "script"), r, Types.Raw, isTransformer: true);
                if (r.Config.SourceScript is null) r.Unsupported.Add("The JavaScript Reader has no script.");
                break;
            default:
                cfg.Type = "http";
                r.Unsupported.Add($"Source connector '{(kind.Length > 0 ? kind : src.Element("transportName")?.Value)}' has no equivalent yet.");
                break;
        }
        return cfg;
    }

    private static void Poll(ConnectorConfig cfg, XElement p, MirthImportResult r)
    {
        var poll = p.Element("pollConnectorProperties");
        if (poll is null) return;
        // advanced settings: inactiveDays has 8 flags, [1..7] = Sunday..Saturday, true = no polling that day; or one day of the month
        var adv = poll.Element("pollConnectorPropertiesAdvanced");
        string? days = null, dom = null, from = null, to = null;
        if (adv is not null)
        {
            if (T(adv, "weekly") == "false") dom = T(adv, "dayOfMonth") is { Length: > 0 } d ? d : null;
            else
            {
                var flags = adv.Element("inactiveDays")?.Elements("boolean").Select(b => b.Value == "true").ToList() ?? [];
                if (flags.Count >= 8)
                {
                    var active = Enumerable.Range(1, 7).Where(i => !flags[i]).Select(i => (i - 1).ToString()).ToList();
                    if (active.Count is > 0 and < 7) days = string.Join(",", active);
                }
            }
            if (T(adv, "allDay") == "false")
            {
                static string Hm(string h, string m) => $"{(int.TryParse(h, out var x) ? x : 0):00}:{(int.TryParse(m, out var y) ? y : 0):00}";
                from = Hm(T(adv, "startingHour"), T(adv, "startingMinute"));
                to = Hm(T(adv, "endingHour"), T(adv, "endingMinute"));
            }
        }
        if (T(poll, "pollOnStart") is "true" or "false") cfg.Settings["pollOnStart"] = T(poll, "pollOnStart");
        switch (T(poll, "pollingType"))
        {
            case "INTERVAL":
                var ms = long.TryParse(T(poll, "pollingFrequency"), out var f) ? f : 5000;
                cfg.Settings["pollSeconds"] = Math.Max(1, ms / 1000).ToString();
                if (days is not null) cfg.Settings["activeDays"] = days;
                if (dom is not null) cfg.Settings["activeDayOfMonth"] = dom;
                if (from is not null) { cfg.Settings["activeFrom"] = from; cfg.Settings["activeTo"] = to!; }
                if (days is not null || dom is not null || from is not null)
                {
                    cfg.Settings["timezone"] = "UTC";
                    r.Warnings.Add("Polling is limited to certain days or hours; they are read in UTC. Set the Mirth server's time zone on the source.");
                }
                break;
            case "TIME":
                cfg.Settings["cron"] = $"{T(poll, "pollingMinute")} {T(poll, "pollingHour")} {dom ?? "*"} * {(dom is null ? days ?? "*" : "*")}";
                cfg.Settings["timezone"] = "UTC";
                r.Warnings.Add("Polling time was converted to a schedule in UTC. Set the Mirth server's time zone on the source.");
                break;
            case "CRON":
                var jobs = poll.Descendants("string").Select(s => s.Value).Where(s => s.Length > 0).ToList();
                r.Warnings.Add("Polling uses a Quartz cron expression" + (jobs.Count > 0 ? $" ({string.Join(" | ", jobs)})" : "") + ". Re-enter it as a 5-field schedule on the source.");
                break;
        }
    }

    // ---------------- destinations ----------------

    private static DestinationConfig? ConvertDestination(XElement c, MirthImportResult r)
    {
        var p = c.Element("properties");
        var cls = p?.Attribute("class")?.Value ?? "";
        var kind = cls[(cls.LastIndexOf('.') + 1)..];
        var d = new DestinationConfig { Name = T(c, "name"), Enabled = !string.Equals(T(c, "enabled"), "false", StringComparison.OrdinalIgnoreCase) };
        switch (kind)
        {
            case "FileDispatcherProperties":
                FileLike(d, p!, false, r);
                d.Settings["fileName"] = MirthTokens(T(p!, "outputPattern"));
                if (T(p!, "outputAppend") == "true") d.Settings["append"] = "true";
                {
                    // the File Writer template (for example ${outInvoice}) is what Mirth writes; ${message.encodedData} alone is the message itself
                    var tpl = T(p!, "template").Trim();
                    if (tpl.Length > 0 && tpl != "${message.encodedData}") d.Settings["template"] = MirthTokens(tpl);
                }
                break;
            case "HttpDispatcherProperties":
                d.Type = "http";
                d.Settings["url"] = MirthTokens(T(p!, "host"));
                d.Settings["method"] = T(p!, "method") is { Length: > 0 } m ? m.ToUpperInvariant() : "POST";
                d.Settings["contentType"] = T(p!, "contentType") is { Length: > 0 } ct ? ct : "text/plain";
                if (T(p!, "username").Length > 0) { d.Settings["authType"] = "basic"; d.Settings["username"] = T(p!, "username"); d.Settings["password"] = T(p!, "password"); }
                var headers = p!.Element("headersVariable")?.Value.Length > 0 ? null : p!.Element("headers");
                var lines = new List<string>();
                foreach (var e in p!.Element("headers")?.Elements("entry") ?? [])
                {
                    var key = e.Element("string")?.Value;
                    var val = e.Descendants("string").Skip(1).FirstOrDefault()?.Value;
                    if (key is not null && val is not null) lines.Add($"{key}: {val}");
                }
                _ = headers;
                if (lines.Count > 0) d.Settings["headers"] = string.Join("\n", lines);
                TemplateWarning(d.Name, T(p!, "content"), r);
                break;
            case "TcpDispatcherProperties":
                d.Type = "mllp";
                d.Settings["host"] = T(p!, "remoteAddress");
                d.Settings["port"] = T(p!, "remotePort");
                d.Settings["waitForAck"] = T(p!, "ignoreResponse") == "true" ? "false" : "true";
                TemplateWarning(d.Name, T(p!, "template"), r);
                break;
            case "DatabaseDispatcherProperties":
                d.Type = "db";
                d.Settings["connectionString"] = ConvertJdbc(T(p!, "url"), T(p!, "username"), T(p!, "password"), T(p!, "driver"), r, d);
                d.Settings["statement"] = Regex.Replace(T(p!, "query"), @"\$\{message\.encodedData\}|\$\{message\.rawData\}", "@msg");
                if (Regex.IsMatch(d.Settings["statement"], @"\$\{")) r.Warnings.Add($"Destination \"{d.Name}\": the SQL still contains Mirth variables (${{...}}). Use @msg, @messageId, @map_<name> or @source_<name>.");
                break;
            case "VmDispatcherProperties":
                {
                    var target = T(p!, "channelId");
                    if (target is "none" or "")
                    {
                        // Mirth's "None": stays a Channel Writer without a target; the scripts route with router.routeMessage
                        d.Type = "channel";
                        d.Settings["targetChannel"] = "";
                        r.Warnings.Add($"Destination \"{d.Name}\" is a Channel Writer with no fixed target (None). Its script decides where messages go (router.routeMessage).");
                    }
                    else
                    {
                        d.Type = "channel";
                        d.Settings["targetChannel"] = target;
                        d.Settings["mirthChannelId"] = target;
                    }
                    break;
                }
            case "SmtpDispatcherProperties":
                d.Type = "smtp";
                d.Settings["host"] = T(p!, "smtpHost"); d.Settings["port"] = T(p!, "smtpPort");
                d.Settings["from"] = T(p!, "from"); d.Settings["to"] = T(p!, "to"); d.Settings["subject"] = MirthTokens(T(p!, "subject"));
                d.Settings["security"] = T(p!, "encryption") switch { "TLS" => "starttls", "SSL" => "ssl", _ => "none" };
                if (T(p!, "authentication") == "true") { d.Settings["username"] = T(p!, "username"); d.Settings["password"] = T(p!, "password"); }
                break;
            case "JavaScriptDispatcherProperties":
                {
                    // the writer's script runs for every message; nothing is delivered by the connector itself
                    d.Type = "script";
                    var js = Port($"destination \"{d.Name}\" JavaScript Writer", T(p!, "script"), r, Types.Raw, isTransformer: true);
                    (d.Filter, d.Transformer) = ConvertScripts(c, d.Name, r);
                    d.Transformer = CombineScripts(d.Transformer, js);
                    return d;
                }
            case "DICOMDispatcherProperties":
                d.Type = "dicom";
                d.Settings["host"] = T(p!, "host"); d.Settings["port"] = T(p!, "port");
                d.Settings["calledAE"] = T(p!, "applicationEntity");
                break;
            default:
                r.Unsupported.Add($"Destination \"{d.Name}\" uses connector '{(kind.Length > 0 ? kind : T(c, "transportName"))}', which has no equivalent yet.");
                return null;
        }
        (d.Filter, d.Transformer) = ConvertScripts(c, d.Name, r);
        return d;
    }

    private static void FileLike(ConnectorConfig cfg, XElement p, bool receiver, MirthImportResult r)
    {
        var scheme = T(p, "scheme").ToUpperInvariant();
        var host = T(p, "host");
        switch (scheme)
        {
            case "FILE":
                cfg.Type = "file";
                cfg.Settings["directory"] = host;
                r.Warnings.Add($"Folder \"{host}\" is now relative to the tenant's data folder. Copy files there or enable absolute paths on a trusted server.");
                break;
            case "SFTP":
            case "FTP":
                {
                    cfg.Type = scheme == "SFTP" ? "sftp" : "ftp";
                    var slash = host.IndexOf('/');
                    var hp = slash >= 0 ? host[..slash] : host;
                    cfg.Settings["remoteDirectory"] = slash >= 0 ? host[slash..] : "/";
                    var colon = hp.LastIndexOf(':');
                    if (colon > 0) { cfg.Settings["host"] = hp[..colon]; cfg.Settings["port"] = hp[(colon + 1)..]; } else cfg.Settings["host"] = hp;
                    cfg.Settings["username"] = T(p, "username");
                    cfg.Settings["password"] = T(p, "password");
                    if (scheme == "FTP" && T(p, "secure") == "true") { cfg.Type = "ftps"; }
                    break;
                }
            case "S3":
                cfg.Type = "s3";
                cfg.Settings["bucket"] = host;
                r.Warnings.Add("S3 settings: set region and credentials (or leave empty to use the server's IAM role).");
                break;
            default:
                cfg.Type = "file";
                r.Unsupported.Add($"File connector scheme '{scheme}' (SMB/WebDAV) has no equivalent yet.");
                break;
        }
        if (receiver)
        {
            var pattern = T(p, "fileFilter");
            cfg.Settings["pattern"] = pattern.Length > 0 ? pattern : "*";
            if (T(p, "regex") == "true") r.Warnings.Add($"The file filter \"{pattern}\" is a regular expression in Mirth; it is now a simple wildcard pattern. Check it.");
            cfg.Settings["afterRead"] = T(p, "afterProcessingAction") == "DELETE" ? "delete" : "move";
            if (T(p, "afterProcessingAction") == "NONE") r.Warnings.Add("Mirth left files in place after reading. NexBridge moves them to a 'processed' folder so they are not read twice.");
            if (T(p, "directoryRecursion") == "true") r.Warnings.Add("Directory recursion is not supported; only the top folder is read.");
        }
        else
        {
            cfg.Settings["fileName"] = MirthTokens(T(p, "outputPattern"));
            if (cfg.Settings.TryGetValue("directory", out _) || cfg.Type is "sftp" or "ftp" or "ftps") { }
        }
        if (T(p, "binary") == "true") cfg.Settings["contentMode"] = "base64";
    }

    /// <summary>A Mirth connector value that comes from configuration: $props.getProperty('x'), ${x} or $('x'). Returns {{cfg.x}} or null.</summary>
    private static string? PropRef(string s)
    {
        var m = Regex.Match(s.Trim(), @"^(?:\$props\.getProperty\(\s*['""](?<k>[\w.\-]+)['""]\s*\)|\$\{(?<k>[\w.\-]+)\}|\$\(\s*['""](?<k>[\w.\-]+)['""]\s*\)|configurationMap\.get\(\s*['""](?<k>[\w.\-]+)['""]\s*\))$");
        return m.Success ? "{{cfg." + m.Groups["k"].Value + "}}" : null;
    }

    private static string ConvertJdbc(string url, string user, string pass, string driver, MirthImportResult r, ConnectorConfig? target = null)
    {
        // the address is a configuration value: keep it as a JDBC address that is read when the channel starts
        if (PropRef(url) is { } urlRef)
        {
            if (target is not null)
            {
                target.Settings.TryAdd("dbType", driver.Contains("mysql", StringComparison.OrdinalIgnoreCase) || driver.Contains("mariadb", StringComparison.OrdinalIgnoreCase) ? "mysql"
                    : driver.Contains("oracle", StringComparison.OrdinalIgnoreCase) ? "oracle" : driver.Contains("sqlserver", StringComparison.OrdinalIgnoreCase) || driver.Contains("jtds", StringComparison.OrdinalIgnoreCase) ? "sqlserver" : "postgres");
                target.Settings["username"] = PropRef(user) ?? user;
                target.Settings["password"] = PropRef(pass) ?? pass;
                if (driver.Length > 0) target.Settings["driver"] = driver;
            }
            r.Warnings.Add($"The database address comes from the configuration value {urlRef[6..^2]}. Enter it on the Configuration page as the JDBC address (for example jdbc:mysql://host:3306/db); the user and password are read the same way.");
            return urlRef;
        }
        var ms = Regex.Match(url, @"^jdbc:sqlserver://(?<host>[^:;/]+)(:(?<port>\d+))?;.*?(?:databaseName|database)=(?<db>[^;]+)", RegexOptions.IgnoreCase);
        if (ms.Success)
        {
            target?.Settings.TryAdd("dbType", "sqlserver");
            return $"Server={ms.Groups["host"].Value}{(ms.Groups["port"].Success ? "," + ms.Groups["port"].Value : "")};Database={ms.Groups["db"].Value};User Id={user};Password={pass};Encrypt=True;TrustServerCertificate=False";
        }
        var my = Regex.Match(url, @"^jdbc:(mysql|mariadb)://(?<host>[^:/,]+)(:(?<port>\d+))?/(?<db>[^?;]+)", RegexOptions.IgnoreCase);
        if (my.Success)
        {
            target?.Settings.TryAdd("dbType", "mysql");
            return $"Server={my.Groups["host"].Value};Port={(my.Groups["port"].Success ? my.Groups["port"].Value : "3306")};Database={my.Groups["db"].Value};User ID={user};Password={pass}";
        }
        // jdbc:oracle:thin:@host:1521:SID, @host:1521/SERVICE or @//host:1521/SERVICE
        var ora = Regex.Match(url, @"^jdbc:oracle:thin:@(//)?(?<host>[^:/]+)(:(?<port>\d+))?[:/](?<svc>[^?]+)$", RegexOptions.IgnoreCase);
        if (ora.Success)
        {
            target?.Settings.TryAdd("dbType", "oracle");
            return $"User Id={user};Password={pass};Data Source={ora.Groups["host"].Value}:{(ora.Groups["port"].Success ? ora.Groups["port"].Value : "1521")}/{ora.Groups["svc"].Value}";
        }
        var m = Regex.Match(url, @"^jdbc:postgresql://(?<host>[^:/]+)(:(?<port>\d+))?/(?<db>[^?]+)");
        if (!m.Success)
        {
            r.Unsupported.Add($"Database URL \"{url}\" is not PostgreSQL, SQL Server, MySQL/MariaDB or Oracle.");
            return "";
        }
        return $"Host={m.Groups["host"].Value};Port={(m.Groups["port"].Success ? m.Groups["port"].Value : "5432")};Database={m.Groups["db"].Value};Username={user};Password={pass}";
    }

    // ---------------- scripts ----------------

    /// <summary>Data types and separators of one connector's transformer (what msg and tmp look like to its scripts).</summary>
    private sealed record Types(string In, string Out, string InSep, string OutSep, string OutTemplate)
    {
        public static readonly Types Raw = new("raw", "raw", "", "", "");
    }

    private static Types TypesOf(XElement connector)
    {
        var t = connector.Element("transformer");
        if (t is null) return Types.Raw;
        string Sep(string side)
        {
            var ser = t.Element(side)?.Element("serializationProperties");
            if (ser is null) return "";
            var e = T(ser, "elementDelimiter"); var s = T(ser, "subelementDelimiter"); var g = T(ser, "segmentDelimiter");
            if (e.Length == 1 && s.Length == 1 && g.Length >= 1) return e + s + g[0];
            var col = T(ser, "columnDelimiter");
            return col.Length == 1 ? col : "";
        }
        string Template()
        {
            var raw = T(t, "outboundTemplate").Trim();
            if (raw.Length == 0) return "";
            try { return System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(raw)); } catch { return raw; }
        }
        var inT = T(t, "inboundDataType"); var outT = T(t, "outboundDataType");
        return new Types(inT.Length > 0 ? inT : "raw", outT.Length > 0 ? outT : (inT.Length > 0 ? inT : "raw"), Sep("inboundProperties"), Sep("outboundProperties"), Template());
    }

    private static string Lit(string s) => "'" + s.Replace("\\", "\\\\").Replace("'", "\\'").Replace("\r", "\\r").Replace("\n", "\\n") + "'";

    /// <summary>One Rule Builder rule as a JavaScript boolean expression.</summary>
    private static string RuleExpression(XElement rule)
    {
        var field = T(rule, "field");
        var values = rule.Element("values")?.Elements("string").Select(v => v.Value).Where(v => v.Length > 0).ToList() ?? [];
        string Any(Func<string, string> f) => values.Count == 0 ? "false" : "(" + string.Join(" || ", values.Select(f)) + ")";
        string All(Func<string, string> f) => values.Count == 0 ? "true" : "(" + string.Join(" && ", values.Select(f)) + ")";
        return T(rule, "condition").ToUpperInvariant() switch
        {
            "EQUALS" => Any(v => $"String({field}) == {v}"),
            "NOT_EQUAL" => All(v => $"String({field}) != {v}"),
            "CONTAINS" => Any(v => $"String({field}).indexOf({v}) >= 0"),
            "NOT_CONTAIN" => All(v => $"String({field}).indexOf({v}) < 0"),
            "EXISTS" => $"(String({field}).length > 0)",
            "NOT_EXIST" => $"(String({field}).length == 0)",
            _ => "true"
        };
    }

    /// <summary>
    /// Mirth Mapper / Message Builder: the mapping and the default value are both JavaScript expressions. An empty mapping
    /// is the empty string; a mapping that throws gives the empty string (as Mirth's generated try/catch does); then the default applies.
    /// </summary>
    private static string DefaultWrap(string expr, string defaultValue)
    {
        var e = string.IsNullOrWhiteSpace(expr) ? "''" : expr.Trim().TrimEnd(';');
        var d = defaultValue.Trim().TrimEnd(';');
        return d.Length == 0 && !string.IsNullOrWhiteSpace(expr) ? e
            : $"(function(){{ var v; try {{ v = {e}; }} catch (__e) {{ v = ''; }} return (v === undefined || v === null || String(v) === '') ? {(d.Length == 0 ? "''" : d)} : v; }})()";
    }

    private static string MapRef(string scope) => scope.ToUpperInvariant() switch
    {
        "GLOBAL" => "globalMap", "GLOBAL_CHANNEL" => "globalChannelMap", "CONNECTOR" => "connectorMap", "RESPONSE" => "responseMap", _ => "channelMap"
    };

    private static (ScriptConfig? Filter, ScriptConfig? Transformer) ConvertScripts(XElement connector, string where, MirthImportResult r)
    {
        ScriptConfig? filter = null, transformer = null;
        var types = TypesOf(connector);
        // ----- filter: JavaScript rules and Rule Builder rules, combined with their AND / OR operators
        var rules = connector.Element("filter")?.Element("elements")?.Elements().Where(x => T(x, "enabled") != "false").ToList() ?? [];
        var terms = new List<(string Op, string Expr)>();
        foreach (var rule in rules)
        {
            var op = T(rule, "operator").ToUpperInvariant() == "OR" ? "||" : "&&";
            var kind = rule.Name.LocalName;
            if (kind.Contains("JavaScript", StringComparison.OrdinalIgnoreCase)) terms.Add((op, $"(function(){{\n{T(rule, "script")}\n}})() !== false"));
            else if (kind.Contains("RuleBuilder", StringComparison.OrdinalIgnoreCase)) terms.Add((op, RuleExpression(rule)));
            else r.Warnings.Add($"{where}: a filter rule of type {kind} (\"{T(rule, "name")}\") was not imported. Recreate it as a filter script.");
        }
        if (terms.Count > 0)
        {
            var body = "var __ok = " + terms[0].Expr + ";\n" + string.Join("\n", terms.Skip(1).Select(t => $"__ok = __ok {t.Op} {t.Expr};")) + "\nreturn __ok;";
            filter = Port($"{where} filter", body, r, types, filter: true);
        }
        // ----- transformer steps in order
        var steps = connector.Element("transformer")?.Element("elements")?.Elements().Where(x => T(x, "enabled") != "false").ToList() ?? [];
        var parts = new List<string>();
        foreach (var step in steps)
        {
            var cls = step.Name.LocalName;
            var name = T(step, "name").Replace("\r", " ").Replace("\n", " ");
            if (cls.Contains("JavaScriptStep", StringComparison.OrdinalIgnoreCase)) parts.Add($"// step: {name}\n{T(step, "script")}");
            else if (cls.Contains("MapperStep", StringComparison.OrdinalIgnoreCase))
                parts.Add($"// mapper step: {name}\n{MapRef(T(step, "scope"))}.put({Lit(T(step, "variable"))}, {DefaultWrap(T(step, "mapping"), T(step, "defaultValue"))});");
            else if (cls.Contains("MessageBuilderStep", StringComparison.OrdinalIgnoreCase))
                parts.Add($"// message builder: {name}\n{T(step, "messageSegment")} = {DefaultWrap(T(step, "mapping"), T(step, "defaultValue"))};");
            else r.Warnings.Add($"{where}: transformer step of type {cls} (\"{T(step, "name")}\") was not imported. Recreate it in the Mapping Studio.");
            if (step.Element("replacements")?.HasElements == true) r.Warnings.Add($"{where}: step \"{T(step, "name")}\" has regular-expression replacements that were not imported.");
        }
        if (parts.Count > 0) transformer = Port($"{where} transformer", string.Join("\n\n", parts), r, types, isTransformer: true);
        return (filter, transformer);
    }

    private static readonly Regex E4X = new(@"\bmsg\s*(\[|\.)|\btmp\b|\bXML\s*\(|\bnew\s+XML|\bXMLList|\bPackages\.|\bjava\.|\bSerializerFactory|\bHL7\b|\bresponseMap|\bconnectorMap|\bchannelId\b|\bDatabaseConnectionFactory|\bgetArrayOrXmlLength|\bFileUtil|\bHTTPUtil|\bSMTPConnectionFactory|\bAttachmentUtil", RegexOptions.Compiled);
    private static readonly Regex MirthOnly = new(@"\$\(|\$gc\(|\$co\(|\$r\(|\bglobalChannelMap\b|\bconnectorMap\b|\bresponseMap\b|\bconfigurationMap\b|\brouter\.|\bfor\s+each\b|\bDateUtil\.(getCurrentDate|formatDate|convertDate|getDate)\b|\bUUIDGenerator\b|\.equals\(|\.equalsIgnoreCase\(|\bimportPackage\b", RegexOptions.Compiled);

    private static ScriptConfig? Port(string what, string code, MirthImportResult r, Types types, bool filter = false, bool isTransformer = false)
    {
        if (string.IsNullOrWhiteSpace(code)) return null;
        // Mirth's "return message;" in preprocessors maps to returning msg, unless the script works on a "message" variable
        var text = code.Contains("var message = String(msg);") ? code : Regex.Replace(code, @"\breturn\s+message\s*;", "return msg;");
        var needsPort = E4X.Matches(text).Select(m => m.Value.Trim()).Distinct().ToList();
        var mirthStyle = needsPort.Count > 0 || MirthOnly.IsMatch(text) || isTransformer;
        if (!mirthStyle) return new ScriptConfig { Language = "javascript", Code = text, Enabled = true };
        var script = new ScriptConfig
        {
            Language = "mirth", Code = text, Enabled = true,
            InType = types.In, OutType = types.Out, InSeparators = types.InSep, OutSeparators = types.OutSep, OutTemplate = types.OutTemplate
        };
        var blockers = Scripting.MirthPrelude.Blockers(text);
        var syntax = Scripting.ScriptRunner.CheckMirthSyntax(text);
        if (blockers.Count == 0 && syntax is null)
        {
            if (needsPort.Count > 0 || isTransformer)
                r.Warnings.Add($"The {what} script is Mirth-style ({types.In}) and runs as it is. Test it with a real message before switching the channel on.");
            return script;
        }
        var why = blockers.Count > 0 ? "it uses " + string.Join(", ", blockers) : "it does not parse: " + syntax;
        r.Warnings.Add($"The {what} script was imported but switched OFF because {why}. Port it, or rebuild it in the Mapping Studio, then switch it on.");
        var commented = string.Join("\n", text.Split('\n').Select(l => "// " + l.TrimEnd('\r')));
        script.Enabled = false;
        script.Language = "javascript";
        script.Code = "// IMPORTED FROM MIRTH, NOT ACTIVE. Port this code, then enable the step.\n" + commented + "\n" + (filter ? "return true;" : "return msg;");
        return script;
    }
    // ---------------- helpers ----------------

    private static string? ScriptOf(string? s)
    {
        if (string.IsNullOrWhiteSpace(s)) return null;
        var t = Regex.Replace(s, @"//.*|/\*[\s\S]*?\*/", "").Trim();
        return Regex.IsMatch(t, @"^return(\s+message)?\s*;?$") || t.Length == 0 ? null : s;
    }

    private static string T(XElement e, string name) => e.Element(name)?.Value ?? "";
    private static string T(XElement c, string a, string b) => c.Element(a)?.Element(b)?.Value ?? "";
    private static string Nested(XElement e, string a, string b) => e.Element(a)?.Element(b)?.Value ?? "";

    private static string MirthTokens(string s)
        => Regex.Replace(s, @"\$\{(?<k>[^}]+)\}", m => m.Groups["k"].Value switch
        {
            "originalFilename" => "{{source.filename}}",
            "SYSTIME" => "{{timestamp}}",
            "DATE" => "{{date}}",
            "UUID" => "{{uuid}}",
            "message.messageId" or "messageId" => "{{messageId}}",
            "message.encodedData" => "{{content}}",
            var other => $"{{{{map.{other}}}}}"
        });

    private static void TemplateWarning(string dest, string template, MirthImportResult r)
    {
        if (template.Length > 0 && template.Trim() != "${message.encodedData}" && template.Trim() != "${message.rawData}")
            r.Warnings.Add($"Destination \"{dest}\" builds its payload from a template (\"{(template.Length > 60 ? template[..60] + "…" : template)}\"). NexBridge sends the transformed message as it is; use a destination transformer to build the payload.");
    }
}
