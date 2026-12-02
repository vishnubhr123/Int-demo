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
    public bool Complete => Unsupported.Count == 0 && Warnings.Count == 0;
}

/// <summary>
/// Converts exported Mirth Connect channel XML (3.x to 5.x) to NexBridge channels.
/// Connector settings are converted. Mirth JavaScript is imported but switched off when it uses Mirth's XML (E4X) objects,
/// because those work on a different message model; the original code is kept in a comment for a person to port.
/// </summary>
public static class MirthImporter
{
    public static List<MirthImportResult> Import(string xml)
    {
        XDocument doc;
        try { doc = XDocument.Parse(xml); }
        catch (System.Xml.XmlException ex) { throw new FormatException("The file is not valid XML: " + ex.Message); }
        var channels = doc.Descendants("channel").Where(c => c.Element("sourceConnector") is not null).ToList();
        if (channels.Count == 0) throw new FormatException("No Mirth channel was found. Export a channel from Mirth (Channels > Export Channel) and upload that file.");
        return channels.Select(ImportChannel).ToList();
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
            r.Config.Preprocessor = Port("preprocessor", pre, r, wrapMessage: true);
        if (ScriptOf(ch.Element("postprocessingScript")?.Value) is not null) r.Warnings.Add("The postprocessor script was not imported. Use a second channel or destination to do work after delivery.");
        if (ScriptOf(ch.Element("deployScript")?.Value) is not null || ScriptOf(ch.Element("undeployScript")?.Value) is not null)
            r.Warnings.Add("Deploy/undeploy scripts are not supported. Use globalMap values set in a transformer instead.");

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
                cfg.Type = "http";
                r.Unsupported.Add("Channel Reader source: in NexBridge the sending channel uses a 'Another channel' destination that points at this channel by name. Set that up on the sender and give this channel an HTTP or file source.");
                break;
            case "JavaScriptReceiverProperties":
                cfg.Type = "api";
                r.Unsupported.Add("JavaScript Reader source. Rebuild it as a REST/API source, or a scheduled database source.");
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
        switch (T(poll, "pollingType"))
        {
            case "INTERVAL":
                var ms = long.TryParse(T(poll, "pollingFrequency"), out var f) ? f : 5000;
                cfg.Settings["pollSeconds"] = Math.Max(1, ms / 1000).ToString();
                break;
            case "TIME":
                cfg.Settings["cron"] = $"{T(poll, "pollingMinute")} {T(poll, "pollingHour")} * * *";
                cfg.Settings["timezone"] = "UTC";
                r.Warnings.Add("Polling time was converted to a daily schedule in UTC. Set the correct time zone on the source.");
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
                d.Type = "channel";
                d.Settings["targetChannel"] = T(p!, "channelId");
                r.Warnings.Add($"Destination \"{d.Name}\" sends to another channel by Mirth id ({T(p!, "channelId")}). Replace it with that channel's name.");
                break;
            case "SmtpDispatcherProperties":
                d.Type = "smtp";
                d.Settings["host"] = T(p!, "smtpHost"); d.Settings["port"] = T(p!, "smtpPort");
                d.Settings["from"] = T(p!, "from"); d.Settings["to"] = T(p!, "to"); d.Settings["subject"] = MirthTokens(T(p!, "subject"));
                d.Settings["security"] = T(p!, "encryption") switch { "TLS" => "starttls", "SSL" => "ssl", _ => "none" };
                if (T(p!, "authentication") == "true") { d.Settings["username"] = T(p!, "username"); d.Settings["password"] = T(p!, "password"); }
                break;
            case "JavaScriptDispatcherProperties":
                r.Unsupported.Add($"Destination \"{d.Name}\" is a JavaScript Writer. Rebuild it with a transformer script on a normal destination.");
                return null;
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

    private static string ConvertJdbc(string url, string user, string pass, string driver, MirthImportResult r, ConnectorConfig? target = null)
    {
        var ms = Regex.Match(url, @"^jdbc:sqlserver://(?<host>[^:;/]+)(:(?<port>\d+))?;.*?(?:databaseName|database)=(?<db>[^;]+)", RegexOptions.IgnoreCase);
        if (ms.Success)
        {
            target?.Settings.TryAdd("dbType", "sqlserver");
            return $"Server={ms.Groups["host"].Value}{(ms.Groups["port"].Success ? "," + ms.Groups["port"].Value : "")};Database={ms.Groups["db"].Value};User Id={user};Password={pass};Encrypt=True;TrustServerCertificate=False";
        }
        var m = Regex.Match(url, @"^jdbc:postgresql://(?<host>[^:/]+)(:(?<port>\d+))?/(?<db>[^?]+)");
        if (!m.Success)
        {
            r.Unsupported.Add($"Database URL \"{url}\" is not PostgreSQL or SQL Server. Only those two are supported at the moment.");
            return "";
        }
        return $"Host={m.Groups["host"].Value};Port={(m.Groups["port"].Success ? m.Groups["port"].Value : "5432")};Database={m.Groups["db"].Value};Username={user};Password={pass}";
    }

    // ---------------- scripts ----------------

    private static (ScriptConfig? Filter, ScriptConfig? Transformer) ConvertScripts(XElement connector, string where, MirthImportResult r)
    {
        ScriptConfig? filter = null, transformer = null;

        var rules = connector.Element("filter")?.Element("elements")?.Elements().ToList() ?? [];
        var ruleScripts = new List<string>();
        foreach (var rule in rules.Where(x => T(x, "enabled") != "false"))
        {
            if (rule.Name.LocalName.Contains("JavaScript", StringComparison.OrdinalIgnoreCase)) ruleScripts.Add(T(rule, "script"));
            else r.Warnings.Add($"{where}: a filter rule of type {rule.Name.LocalName} (\"{T(rule, "name")}\") was not imported. Recreate it as a filter script.");
        }
        if (ruleScripts.Count > 0)
        {
            var body = string.Join("\n", ruleScripts.Select((s, i) => $"// rule {i + 1}\nvar rule{i + 1} = (function(){{\n{s}\n}})();\nif (rule{i + 1} === false) return false;")) + "\nreturn true;";
            filter = Port($"{where} filter", body, r, wrapMessage: true, filter: true);
        }

        var steps = connector.Element("transformer")?.Element("elements")?.Elements().ToList() ?? [];
        var parts = new List<string>();
        foreach (var step in steps.Where(x => T(x, "enabled") != "false"))
        {
            var cls = step.Name.LocalName;
            if (cls.Contains("JavaScriptStep", StringComparison.OrdinalIgnoreCase)) parts.Add($"// step: {T(step, "name")}\n{T(step, "script")}");
            else if (cls.Contains("MapperStep", StringComparison.OrdinalIgnoreCase))
            {
                var variable = T(step, "variable"); var mapping = T(step, "mapping");
                var scope = T(step, "scope");
                parts.Add($"// mapper step: {T(step, "name")}\n{(scope == "GLOBAL" ? "globalMap" : "channelMap")}.put('{variable}', {Regex.Replace(mapping, @"^msg\[.*", "''")});");
                r.Warnings.Add($"{where}: mapper step \"{T(step, "name")}\" reads message fields with Mirth XML syntax and was converted to a placeholder.");
            }
            else r.Warnings.Add($"{where}: transformer step of type {cls} (\"{T(step, "name")}\") was not imported. Recreate it in the Mapping Studio.");
        }
        if (parts.Count > 0) transformer = Port($"{where} transformer", string.Join("\n\n", parts) + "\nreturn msg;", r, wrapMessage: true);
        return (filter, transformer);
    }

    private static readonly Regex E4X = new(@"\bmsg\s*(\[|\.)|\btmp\b|\bXML\s*\(|\bnew\s+XML|\bXMLList|\bPackages\.|\bjava\.|\bSerializerFactory|\bHL7\b|\bresponseMap|\bconnectorMap|\bchannelId\b|\bDatabaseConnectionFactory|\bgetArrayOrXmlLength|\bFileUtil|\bHTTPUtil|\bSMTPConnectionFactory|\bAttachmentUtil", RegexOptions.Compiled);

    private static ScriptConfig? Port(string what, string code, MirthImportResult r, bool wrapMessage, bool filter = false)
    {
        if (string.IsNullOrWhiteSpace(code)) return null;
        // Mirth's "return message;" in preprocessors maps to returning msg
        var text = Regex.Replace(code, @"\breturn\s+message\s*;", "return msg;");
        var needsPort = E4X.Matches(text).Select(m => m.Value.Trim()).Distinct().ToList();
        if (needsPort.Count == 0)
        {
            return new ScriptConfig { Language = "javascript", Code = text, Enabled = true };
        }
        // common HL7 patterns (msg['PID']['PID.5'] and so on) are converted to the HL7 helper
        var conv = Scripting.E4xConverter.Convert(text);
        if (conv.Complete)
        {
            r.Warnings.Add($"The {what} script was converted automatically from Mirth's XML syntax to the HL7 helper. It is switched on; please read it once to confirm it does what you expect.");
            return new ScriptConfig { Language = "javascript", Code = conv.Code, Enabled = true };
        }
        r.Warnings.Add($"The {what} script uses Mirth-specific objects ({string.Join(", ", needsPort.Take(4))}). It was imported but switched OFF. Port it, or rebuild it in the Mapping Studio, then switch it on.");
        var commented = string.Join("\n", text.Split('\n').Select(l => "// " + l.TrimEnd('\r')));
        return new ScriptConfig
        {
            Language = "javascript", Enabled = false,
            Code = "// IMPORTED FROM MIRTH, NOT ACTIVE. Port this code, then enable the step.\n" + commented + "\n" + (filter ? "return true;" : "return msg;")
        };
    }

    // ---------------- helpers ----------------

    private static string? ScriptOf(string? s)
    {
        if (string.IsNullOrWhiteSpace(s)) return null;
        var t = Regex.Replace(s, @"//.*|/\*[\s\S]*?\*/", "").Trim();
        return Regex.IsMatch(t, @"^return\s+(message\s*)?;?$") || t.Length == 0 ? null : s;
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
