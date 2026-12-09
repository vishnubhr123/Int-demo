using System.IO.Compression;
using System.Text;
using System.Text.Json;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Engine;
using Engine.Runtime.Migration;
using Engine.Runtime.Scripting;
namespace Engine.Api.Endpoints;

/// <summary>
/// One import for every kind of file: Mirth channel exports (one channel, a channel group or a whole server backup with its
/// code templates and alerts), Mirth code template libraries and alert exports, NexBridge channel files, NexBridge backups,
/// and ZIP files holding any of these. Each file is recognised by its content, not its name. Check first (nothing is created),
/// then create: channels come in switched off.
/// </summary>
public static class ImportEndpoints
{
    public const long MaxTotalBytes = 60L * 1024 * 1024;
    public const int MaxFiles = 500;

    private sealed record InFile(string Name, string Text);
    private sealed class FileReport
    {
        public string File { get; set; } = "";
        public string Kind { get; set; } = "";
        public string? Error { get; set; }
        public List<object> Channels { get; } = [];
        public List<object> Created { get; } = [];
        public List<string> Notes { get; } = [];
    }

    public static void Map(WebApplication app)
    {
        app.MapPost("/api/import/files", async (HttpRequest req, bool? create, HttpContext http, ChannelRepo channels, CodeTemplateRepo templates, TemplateLibrary cache,
            ScriptRunner runner, AlertRepo alerts, Db db, AuditRepo audit, CancellationToken ct) =>
        {
            if (!req.HasFormContentType) return Results.BadRequest(new { error = "Send the files as a form upload." });
            if (req.ContentLength > MaxTotalBytes) return Results.BadRequest(new { error = "The files are larger than 60 MB together. Import them in smaller groups." });
            var form = await req.ReadFormAsync(ct);
            if (form.Files.Count == 0) return Results.BadRequest(new { error = "Choose one or more files." });
            var doCreate = create == true;
            if (doCreate && http.Role() is Roles.Viewer) return Results.Forbid();

            // read every file (ZIP files are opened), and decode the text whatever its encoding
            var files = new List<InFile>();
            var reports = new List<FileReport>();
            long total = 0;
            foreach (var f in form.Files)
            {
                await using var s = f.OpenReadStream();
                using var ms = new MemoryStream();
                await s.CopyToAsync(ms, ct);
                var bytes = ms.ToArray();
                total += bytes.Length;
                if (IsZip(bytes))
                {
                    try
                    {
                        using var zip = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);
                        foreach (var e in zip.Entries.Where(e => e.Length > 0 && !e.FullName.EndsWith('/') && !e.FullName.Contains("__MACOSX")))
                        {
                            total += e.Length;
                            if (total > MaxTotalBytes * 3 || files.Count >= MaxFiles) return Results.BadRequest(new { error = "The ZIP file holds too much. Import it in smaller parts." });
                            using var es = e.Open(); using var em = new MemoryStream();
                            await es.CopyToAsync(em, ct);
                            files.Add(new InFile($"{f.FileName}/{e.FullName}", Decode(em.ToArray())));
                        }
                    }
                    catch (InvalidDataException) { reports.Add(new FileReport { File = f.FileName, Kind = "unknown", Error = "The ZIP file is damaged." }); }
                }
                else files.Add(new InFile(f.FileName, Decode(bytes)));
                if (files.Count > MaxFiles) return Results.BadRequest(new { error = $"At most {MaxFiles} files at once." });
            }

            var tid = http.TenantId();
            var createdCount = 0;
            var existing = (await channels.ListAsync(tid, ct)).Select(c => c.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
            string Unique(string name)
            {
                name = string.IsNullOrWhiteSpace(name) ? "Imported channel" : name.Trim();
                if (name.Length > 90) name = name[..90];
                var n = name;
                for (var i = 2; existing.Contains(n); i++) n = $"{name} (imported {i})";
                existing.Add(n);
                return n;
            }

            // 1. classify
            var mirthChannels = new List<InFile>();
            var mirthTemplates = new List<InFile>();
            var mirthAlerts = new List<InFile>();
            var nbChannels = new List<(InFile File, JsonElement Root)>();
            foreach (var f in files)
            {
                var t = f.Text.TrimStart('\uFEFF', ' ', '\t', '\r', '\n');
                if (t.StartsWith('<'))
                {
                    var any = false;
                    if (t.Contains("<sourceConnector", StringComparison.Ordinal)) { mirthChannels.Add(f); any = true; }
                    if (t.Contains("<codeTemplate", StringComparison.Ordinal)) { mirthTemplates.Add(f); any = true; }
                    if (t.Contains("<alertModel", StringComparison.Ordinal)) { mirthAlerts.Add(f); any = true; }
                    if (!any) reports.Add(new FileReport { File = f.Name, Kind = "xml", Error = "This XML file is not a Mirth channel, code template or alert export." });
                }
                else if (t.StartsWith('{') || t.StartsWith('['))
                {
                    try
                    {
                        using var doc = JsonDocument.Parse(t);
                        nbChannels.Add((f, doc.RootElement.Clone()));
                    }
                    catch (JsonException) { reports.Add(new FileReport { File = f.Name, Kind = "json", Error = "This file is not valid JSON." }); }
                }
                else reports.Add(new FileReport { File = f.Name, Kind = Sniff(t), Error = $"This is a {Sniff(t)} file, not a channel. Message files are sent into a channel with Send message, not imported." });
            }

            // 2. Mirth channels, all files together so channels that send to each other find each other
            if (mirthChannels.Count > 0)
            {
                foreach (var (file, results, error) in MirthImporter.ImportMany(mirthChannels.Select(f => (f.Name, f.Text))))
                {
                    var rep = new FileReport { File = file, Kind = "mirth-channels", Error = error };
                    foreach (var r in results)
                    {
                        rep.Channels.Add(new { r.Name, r.Complete, r.Warnings, r.Unsupported, r.ConfigKeys, source = r.Config.Source.Type, destinations = r.Config.Destinations.Select(d => $"{d.Name} ({d.Type})") });
                        if (!doCreate) continue;
                        if (r.Config.Destinations.Count == 0) { rep.Created.Add(new { name = r.Name, created = false, reason = "No destination could be converted." }); continue; }
                        var n = Unique(r.Name);
                        var row = await channels.CreateAsync(tid, n, r.Description, r.Config, http.Email(), ct);
                        await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.imported", "channel", row.Id.ToString(), new { from = "mirth", r.MirthId, file }, http.Ip(), ct);
                        rep.Created.Add(new { name = n, created = true, id = row.Id }); createdCount++;
                    }
                    reports.Add(rep);
                }
            }

            // 3. NexBridge channel files, lists of them, and NexBridge backups
            foreach (var (f, root) in nbChannels)
            {
                var rep = new FileReport { File = f.Name, Kind = "nexbridge" };
                var items = new List<(string Name, string Description, ChannelConfig Config)>();
                try
                {
                    if (root.ValueKind == JsonValueKind.Array) foreach (var e in root.EnumerateArray()) AddChannelFile(e, items);
                    else if (Str(root, "format") == "nexbridge-channel") AddChannelFile(root, items);
                    else if (root.TryGetProperty("channels", out var bc) && bc.ValueKind == JsonValueKind.Array)
                    {
                        rep.Kind = "nexbridge-backup";
                        foreach (var c in bc.EnumerateArray())
                            if (c.TryGetProperty("config", out var cfg) || c.TryGetProperty("Config", out cfg))
                                items.Add((Str(c, "name") ?? Str(c, "Name") ?? "Imported channel", Str(c, "description") ?? Str(c, "Description") ?? "", ChannelConfig.FromJson(cfg.GetRawText())));
                        if (root.TryGetProperty("mappings", out var bm) && bm.GetArrayLength() > 0) rep.Notes.Add($"The backup also holds {bm.GetArrayLength()} mapping(s) and its code library: restore those on the Backup page.");
                    }
                    else if (Str(root, "format") == "nexbridge-workspace") rep.Error = "This is a whole configuration export. Import it on the Environments page, which shows every difference first.";
                    else rep.Error = "This JSON file is not a NexBridge channel file.";
                }
                catch (JsonException ex) { rep.Error = "The channel file could not be read: " + ex.Message; }
                foreach (var (name, description, cfg) in items)
                {
                    // passwords and keys are not exported; they must be typed in again
                    var masked = new[] { cfg.Source }.Concat(cfg.Destinations).Sum(s => s.Settings.Count(kv => kv.Value == SecretMasker.Mask));
                    foreach (var s in new[] { cfg.Source }.Concat<ConnectorConfig>(cfg.Destinations)) foreach (var k in s.Settings.Where(kv => kv.Value == SecretMasker.Mask).Select(kv => kv.Key).ToList()) s.Settings[k] = "";
                    var (errors, csharp) = EngineEndpoints.CheckChannel(cfg, http.IsSuper(), null);
                    if (csharp) errors.Add(EngineEndpoints.CSharpNotAllowedText);
                    var warnings = masked > 0 ? new List<string> { $"Enter {masked} password(s) or key(s) again; they are not exported." } : [];
                    rep.Channels.Add(new { Name = name, Complete = errors.Count == 0, Warnings = warnings, Unsupported = errors, ConfigKeys = Array.Empty<string>(), source = cfg.Source.Type, destinations = cfg.Destinations.Select(d => $"{d.Name} ({d.Type})") });
                    if (!doCreate) continue;
                    if (errors.Count > 0) { rep.Created.Add(new { name, created = false, reason = string.Join(" ", errors) }); continue; }
                    var n = Unique(name);
                    var row = await channels.CreateAsync(tid, n, description, cfg, http.Email(), ct);
                    await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.imported", "channel", row.Id.ToString(), new { from = "nexbridge", file = f.Name, passwordsToEnter = masked }, http.Ip(), ct);
                    rep.Created.Add(new { name = n, created = true, id = row.Id }); createdCount++;
                }
                reports.Add(rep);
            }

            // 4. Mirth code templates (a server backup holds them next to its channels)
            foreach (var f in mirthTemplates)
            {
                var rep = new FileReport { File = f.Name, Kind = "mirth-code-templates" };
                try
                {
                    var items = MirthCodeTemplates.Import(f.Text, runner);
                    rep.Notes.Add($"{items.Count} code template(s) for the Code library.");
                    if (doCreate && items.Count > 0)
                    {
                        var have = (await templates.ListAsync(tid, ct)).Select(x => x.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
                        var made = 0;
                        foreach (var t in items)
                        {
                            var n = t.Name;
                            for (var i = 2; have.Contains(n); i++) n = $"{t.Name} (imported {i})";
                            have.Add(n);
                            await templates.SaveAsync(tid, Guid.Empty, n, t.Description, t.Code, t.Enabled, http.Email(), ct);
                            made++;
                        }
                        cache.Invalidate(tid);
                        await audit.WriteAsync(tid, http.UserId(), http.Email(), "library.imported", "code-template", "", new { created = made, from = "mirth", file = f.Name }, http.Ip(), ct);
                        rep.Notes.Add($"{made} code template(s) added to the Code library.");
                    }
                }
                catch (FormatException ex) { rep.Error = ex.Message; }
                reports.Add(rep);
            }

            // 5. Mirth alerts, after the channels so each alert finds the channels it watches
            foreach (var f in mirthAlerts)
            {
                var rep = new FileReport { File = f.Name, Kind = "mirth-alerts" };
                try
                {
                    var parsed = MirthAlertImporter.Parse(f.Text);
                    rep.Notes.Add($"{parsed.Count} alert(s): one e-mail per error.");
                    if (doCreate && parsed.Count > 0)
                    {
                        if (http.Role() is not (Roles.TenantAdmin or Roles.SuperAdmin)) rep.Notes.Add("Alerts are created by an administrator; they were not created.");
                        else
                        {
                            var made = await CreateMirthAlertsAsync(parsed, tid, http, channels, alerts, db, audit, ct);
                            rep.Notes.Add($"{made} alert rule(s) created.");
                        }
                    }
                }
                catch (FormatException ex) { rep.Error = ex.Message; }
                reports.Add(rep);
            }

            return Results.Ok(new
            {
                created = doCreate, channelsFound = reports.Sum(r => r.Channels.Count), channelsCreated = createdCount,
                files = reports.Select(r => new { file = r.File, kind = r.Kind, error = r.Error, channels = r.Channels, created = r.Created, notes = r.Notes })
            });
        }).RequireAuthorization(Policies.Editor).DisableAntiforgery();
    }

    private static void AddChannelFile(JsonElement e, List<(string, string, ChannelConfig)> items)
    {
        if (e.ValueKind != JsonValueKind.Object || Str(e, "format") != "nexbridge-channel" || !e.TryGetProperty("config", out var cfg))
            throw new JsonException("an item is not a NexBridge channel");
        items.Add((Str(e, "name") ?? "Imported channel", Str(e, "description") ?? "", ChannelConfig.FromJson(cfg.GetRawText())));
    }

    private static string? Str(JsonElement e, string p) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(p, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static bool IsZip(byte[] b) => b.Length > 4 && b[0] == 'P' && b[1] == 'K' && b[2] == 3 && b[3] == 4;

    /// <summary>Text in UTF-8 (with or without a byte order mark), UTF-16 or Windows-1252.</summary>
    public static string Decode(byte[] b)
    {
        if (b.Length >= 2 && b[0] == 0xFF && b[1] == 0xFE) return Encoding.Unicode.GetString(b, 2, b.Length - 2);
        if (b.Length >= 2 && b[0] == 0xFE && b[1] == 0xFF) return Encoding.BigEndianUnicode.GetString(b, 2, b.Length - 2);
        if (b.Length >= 3 && b[0] == 0xEF && b[1] == 0xBB && b[2] == 0xBF) return Encoding.UTF8.GetString(b, 3, b.Length - 3);
        try { return new UTF8Encoding(false, true).GetString(b); }
        catch (DecoderFallbackException) { return Encoding.Latin1.GetString(b); }
    }

    private static string Sniff(string t) =>
        t.StartsWith("ISA") ? "X12" : t.StartsWith("UNA") || t.StartsWith("UNB") ? "EDIFACT" : t.StartsWith("MSH") ? "HL7"
        : t.Length > 132 && t.AsSpan(128, 4).SequenceEqual("DICM") ? "DICOM" : t.Contains(',') && t.Contains('\n') ? "CSV" : "text";

    /// <summary>Mirth alerts as per-error e-mail alert rules on the channels imported before (found through the import audit entries).</summary>
    internal static async Task<int> CreateMirthAlertsAsync(List<MirthAlert> parsed, Guid tid, HttpContext http, ChannelRepo channels, AlertRepo alerts, Db db, AuditRepo audit, CancellationToken ct)
    {
        var byMirth = new Dictionary<string, (Guid Id, string Name)>(StringComparer.OrdinalIgnoreCase);
        await using (var c = await db.OpenTenantAsync(tid, ct))
        {
            var rows = await Dapper.SqlMapper.QueryAsync<(string MirthId, string EntityId)>(c,
                "select coalesce(detail->>'MirthId', detail->>'mirthId', '') as mirth_id, entity_id from audit_log where action = 'channel.imported' order by at");
            var live = (await channels.ListAsync(tid, ct)).ToDictionary(x => x.Id);
            foreach (var (mid, eid) in rows)
                if (mid.Length > 0 && Guid.TryParse(eid, out var g) && live.TryGetValue(g, out var ch)) byMirth[mid] = (ch.Id, ch.Name);
        }
        var made = 0;
        foreach (var a in parsed)
        {
            var targets = a.ChannelIds.Where(byMirth.ContainsKey).Select(id => ((Guid?)byMirth[id].Id, byMirth[id].Name)).ToList();
            var enabled = a.Enabled && (targets.Count > 0 || a.ChannelIds.Count == 0);
            if (targets.Count == 0) targets.Add((null, "every channel"));
            foreach (var (chId, chName) in targets)
            {
                var name = (targets.Count > 1 ? $"{a.Name} - {chName}" : a.Name) is { Length: > 0 } n ? (n.Length > 100 ? n[..100] : n) : "Mirth alert";
                var row = await alerts.SaveAsync(tid, new AlertRuleRow
                {
                    Name = name, Kind = AlertKinds.Errors, ChannelId = chId, Threshold = 1, WindowMinutes = 60, CooldownMinutes = 60, Timezone = "UTC",
                    Emails = a.Emails.Count > 0 ? string.Join(", ", a.Emails) : null, Enabled = enabled, EachError = true,
                    EmailSubject = a.Subject.Length > 500 ? a.Subject[..500] : a.Subject, EmailBody = a.Template.Length > 20_000 ? a.Template[..20_000] : a.Template, ErrorMatch = a.Regex
                }, ct);
                await audit.WriteAsync(tid, http.UserId(), http.Email(), "alert.imported", "alert", row.Id.ToString(), new { from = "mirth", a.Name }, http.Ip(), ct);
                made++;
            }
        }
        return made;
    }
}
