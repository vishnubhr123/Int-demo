using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Engine.Core;
using Engine.Data;
using Engine.Mapping;
using Engine.Runtime.Engine;
using Engine.Runtime.Scripting;

namespace Engine.Api.DevEx;

public sealed class WsPlanItem
{
    public string Path { get; set; } = "";
    public string Kind { get; set; } = "";
    public string Name { get; set; } = "";
    /// <summary>add, change or same.</summary>
    public string Action { get; set; } = "";
    public List<LineView>? Lines { get; set; }
}
public sealed record LineView(string Kind, string Text);

public sealed class WsPlan
{
    public List<WsPlanItem> Items { get; set; } = [];
    /// <summary>Items in this environment that the folder or release does not have. They are never removed.</summary>
    public List<WsPlanItem> OnlyHere { get; set; } = [];
    public List<string> Blocking { get; set; } = [];
    public List<string> Warnings { get; set; } = [];
    public List<string> MissingConfigKeys { get; set; } = [];
    /// <summary>Changes when anything the plan touches changes here; apply refuses a plan made on an older state.</summary>
    public string PlanHash { get; set; } = "";
    public int Changes => Items.Count(i => i.Action != "same");
    public bool CanApply => Blocking.Count == 0;
}

public sealed record WsApplyResult(Guid? ApplyId, int Applied, List<string> DeployErrors);

/// <summary>
/// A tenant's channels, mappings, code library and alert rules as a folder of JSON files: one file per item, stable key order,
/// LF line endings, no secrets, ids replaced by names. The same configuration always gives the same files (Git, hashes, diffs).
/// </summary>
public sealed class WorkspaceService(ChannelRepo channels, MappingRepo mappings, CodeTemplateRepo code, AlertRepo alerts, AlertGroupRepo groups,
    VendorProfileRepo profiles, ConfigRepo config, WorkspaceRepo repo, EngineManager engine, TemplateLibrary library, ScriptRunner runner)
{
    public const string Manifest = "nexbridge.json";
    public const string ConfigKeysFile = "config-keys.json";
    public static readonly Dictionary<string, string> Folders = new() { ["channel"] = "channels", ["mapping"] = "mappings", ["code"] = "code-library", ["alert"] = "alerts" };
    private static readonly Regex CfgToken = new(@"\{\{\s*cfg\.([^}\s]+)\s*\}\}", RegexOptions.Compiled);
    private static readonly Regex CfgScript = new(@"(?:configurationMap\.get|\$cfg)\(\s*['""]([A-Za-z0-9_.\-]+)['""]", RegexOptions.Compiled);

    private sealed record Item(string Kind, string Name, string Path, string Content, JsonObject Node);

    private sealed class State
    {
        public List<ChannelRow> Channels = [];
        public List<MappingRow> Mappings = [];
        public List<CodeTemplateRow> Code = [];
        public List<AlertRuleRow> Alerts = [];
        public List<AlertGroupRow> Groups = [];
        public List<VendorProfileRow> Profiles = [];
        public List<ConfigValue> Config = [];
        public List<Item> Items = [];
        public Item? Find(string kind, string name) => Items.FirstOrDefault(i => i.Kind == kind && i.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
    }

    // ---------------- export ----------------

    public async Task<SortedDictionary<string, string>> ExportAsync(Guid tenantId, CancellationToken ct = default)
    {
        var s = await LoadAsync(tenantId, ct);
        var files = new SortedDictionary<string, string>(StringComparer.Ordinal);
        foreach (var i in s.Items) files[i.Path] = i.Content;
        files[Manifest] = StableJson.Write(new JsonObject { ["format"] = "nexbridge-workspace", ["version"] = 1 });
        files[ConfigKeysFile] = StableJson.Write(new JsonObject
        {
            ["kind"] = "config-keys",
            ["keys"] = new JsonArray(s.Config.OrderBy(v => v.Key, StringComparer.Ordinal).Select(v => (JsonNode)new JsonObject { ["key"] = v.Key, ["secret"] = v.Secret, ["description"] = v.Description }).ToArray())
        });
        return files;
    }

    /// <summary>The export restricted to some items (by kind and name), for a release.</summary>
    public async Task<SortedDictionary<string, string>> ExportSomeAsync(Guid tenantId, Func<string, string, bool> include, CancellationToken ct = default)
    {
        var all = await ExportAsync(tenantId, ct);
        var res = new SortedDictionary<string, string>(StringComparer.Ordinal);
        foreach (var (path, content) in all)
        {
            if (path is Manifest) { res[path] = content; continue; }
            if (path is ConfigKeysFile) continue;
            var node = JsonNode.Parse(content)!.AsObject();
            if (include((string)node["kind"]!, (string)node["name"]!)) res[path] = content;
        }
        return res;
    }

    private async Task<State> LoadAsync(Guid tid, CancellationToken ct)
    {
        var s = new State
        {
            Channels = await channels.ListAsync(tid, ct), Mappings = await mappings.ListAsync(tid, ct), Code = await code.ListAsync(tid, ct),
            Alerts = await alerts.ListAsync(tid, ct), Groups = await groups.ListAsync(tid, ct), Profiles = await profiles.ListAsync(tid, ct), Config = await config.ListAsync(tid, ct)
        };
        var nodes = new List<(string Kind, string Name, JsonObject Node)>();
        foreach (var c in s.Channels) nodes.Add(("channel", c.Name, ChannelNode(c, s)));
        foreach (var m in s.Mappings) nodes.Add(("mapping", m.Name, MappingNode(m)));
        foreach (var t in s.Code) nodes.Add(("code", t.Name, new JsonObject { ["kind"] = "code", ["name"] = t.Name, ["description"] = t.Description, ["enabled"] = t.Enabled, ["code"] = t.Code }));
        foreach (var a in s.Alerts) nodes.Add(("alert", a.Name, AlertNode(a, s)));
        s.Items = WithPaths(nodes);
        return s;
    }

    private static List<Item> WithPaths(List<(string Kind, string Name, JsonObject Node)> nodes)
    {
        var res = new List<Item>();
        foreach (var g in nodes.GroupBy(n => n.Kind))
        {
            var used = new HashSet<string>(StringComparer.Ordinal);
            foreach (var n in g.OrderBy(n => n.Name, StringComparer.Ordinal))
            {
                var slug = Slug(n.Name);
                if (!used.Add(slug)) { slug += "-" + StableJson.Hash(n.Name)[..6]; used.Add(slug); }
                res.Add(new Item(n.Kind, n.Name, $"{Folders[n.Kind]}/{slug}.json", StableJson.Write(n.Node), n.Node));
            }
        }
        return res;
    }

    public static string Slug(string name)
    {
        var s = Regex.Replace(name.ToLowerInvariant(), "[^a-z0-9]+", "-").Trim('-');
        if (s.Length > 80) s = s[..80].TrimEnd('-');
        return s.Length == 0 ? "item" : s;
    }

    private static JsonObject ChannelNode(ChannelRow c, State s)
    {
        var cfg = SecretMasker.MaskCopy(c.ParseConfig());
        var node = JsonNode.Parse(cfg.ToJson())!.AsObject();
        string? mapping = null, profile = null;
        if (cfg.Mapping is { } m)
        {
            mapping = s.Mappings.FirstOrDefault(x => x.Id == m.MappingId)?.Name;
            node["mapping"]?.AsObject().Remove("mappingId");
        }
        if (cfg.Profile is { } p)
        {
            profile = s.Profiles.FirstOrDefault(x => x.Id == p.ProfileId)?.Name;
            node["profile"]?.AsObject().Remove("profileId");
        }
        return new JsonObject { ["kind"] = "channel", ["name"] = c.Name, ["description"] = c.Description, ["mapping"] = mapping, ["profile"] = profile, ["config"] = node };
    }

    private static JsonObject MappingNode(MappingRow m)
    {
        var d = MappingDef.FromJson(m.Definition);
        d.SourceSample = null; d.TargetSample = null;   // sample data stays in its environment
        return new JsonObject { ["kind"] = "mapping", ["name"] = m.Name, ["description"] = m.Description, ["published"] = m.Status == "PUBLISHED", ["definition"] = JsonNode.Parse(d.ToJson()) };
    }

    private static JsonObject AlertNode(AlertRuleRow a, State s)
    {
        JsonArray Names(Guid[] ids) => new(s.Groups.Where(g => ids.Contains(g.Id)).Select(g => g.Name).Order(StringComparer.Ordinal).Select(n => (JsonNode)n).ToArray());
        return new JsonObject
        {
            ["kind"] = "alert", ["name"] = a.Name, ["alertKind"] = a.Kind,
            ["channel"] = a.ChannelId is { } cid ? s.Channels.FirstOrDefault(c => c.Id == cid)?.Name : null,
            ["threshold"] = a.Threshold, ["windowMinutes"] = a.WindowMinutes, ["cooldownMinutes"] = a.CooldownMinutes, ["checkCron"] = a.CheckCron, ["timezone"] = a.Timezone,
            // webhook addresses often carry a key (Slack, Teams), so they are masked like passwords
            ["webhookUrl"] = string.IsNullOrEmpty(a.WebhookUrl) ? null : SecretMasker.Mask,
            ["emails"] = a.Emails, ["enabled"] = a.Enabled, ["groups"] = Names(a.GroupIds), ["escalateMinutes"] = a.EscalateMinutes, ["escalateGroups"] = Names(a.EscalateGroupIds),
            ["eachError"] = a.EachError, ["emailSubject"] = a.EmailSubject, ["emailBody"] = a.EmailBody, ["errorMatch"] = a.ErrorMatch, ["attachMessage"] = a.AttachMessage
        };
    }

    /// <summary>Configuration keys an item uses: {{cfg.KEY}} in settings, configurationMap.get('KEY') or $cfg('KEY') in scripts.</summary>
    public static IEnumerable<string> KeysUsed(string content) =>
        CfgToken.Matches(content).Select(m => m.Groups[1].Value).Concat(CfgScript.Matches(content).Select(m => m.Groups[1].Value));

    // ---------------- plan ----------------

    private sealed class Parsed
    {
        public List<Item> Items = [];
        public List<string> Problems = [];
        public List<string> Ignored = [];
        public List<string> KeysListed = [];
        /// <summary>A release lists the keys it needs: missing ones block it.</summary>
        public bool KeysRequired;
    }

    private static Parsed Parse(IDictionary<string, string> files)
    {
        var p = new Parsed();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var (rawPath, content) in files.OrderBy(f => f.Key, StringComparer.Ordinal))
        {
            var path = rawPath.Replace('\\', '/').TrimStart('/');
            if (path == Manifest) continue;
            if (!path.EndsWith(".json", StringComparison.OrdinalIgnoreCase)) { p.Ignored.Add(path); continue; }
            JsonObject node;
            try { node = JsonNode.Parse(content ?? "")?.AsObject() ?? throw new JsonException("empty"); }
            catch (Exception ex) when (ex is JsonException or InvalidOperationException) { p.Problems.Add($"{path}: not valid JSON."); continue; }
            var kind = (string?)node["kind"] ?? "";
            if (path == ConfigKeysFile || kind == "config-keys")
            {
                foreach (var k in node["keys"]?.AsArray() ?? []) if ((string?)k?["key"] is { Length: > 0 } key) p.KeysListed.Add(key);
                p.KeysRequired |= (bool?)node["required"] == true;
                continue;
            }
            if (!Folders.TryGetValue(kind, out var folder)) { p.Problems.Add($"{path}: unknown kind '{kind}'."); continue; }
            if (!path.StartsWith(folder + "/", StringComparison.Ordinal)) { p.Problems.Add($"{path}: a {kind} belongs in the {folder}/ folder."); continue; }
            var name = ((string?)node["name"] ?? "").Trim();
            if (name.Length is 0 or > 100) { p.Problems.Add($"{path}: a name is required (at most 100 characters)."); continue; }
            if (!seen.Add(kind + "\n" + name)) { p.Problems.Add($"{path}: there are two {kind} files named '{name}'."); continue; }
            p.Items.Add(new Item(kind, name, path, StableJson.Write(node), node));
        }
        return p;
    }

    public async Task<WsPlan> PlanAsync(Guid tenantId, IDictionary<string, string> files, bool isSuper, CancellationToken ct = default)
        => (await PlanCoreAsync(tenantId, files, isSuper, ct)).Plan;

    private async Task<(WsPlan Plan, WsOps Ops, State State)> PlanCoreAsync(Guid tid, IDictionary<string, string> files, bool isSuper, CancellationToken ct)
    {
        var s = await LoadAsync(tid, ct);
        var parsed = Parse(files);
        var plan = new WsPlan();
        var ops = new WsOps();
        plan.Blocking.AddRange(parsed.Problems);
        if (parsed.Ignored.Count > 0) plan.Warnings.Add("Ignored (not JSON): " + string.Join(", ", parsed.Ignored));
        var hashParts = new List<string>();
        var keysUsed = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var it in parsed.Items.OrderBy(i => Array.IndexOf(["mapping", "code", "channel", "alert"], i.Kind)).ThenBy(i => i.Name, StringComparer.Ordinal))
        {
            var here = s.Find(it.Kind, it.Name);
            hashParts.Add($"{it.Kind}\n{it.Name}\n{here?.Content ?? "-"}");
            // a masked secret where this environment has none is not a difference the files can fix
            var cmp = here is null ? it.Content : StableJson.Write(Unmask(it.Node, here.Node));
            var pi = new WsPlanItem { Path = it.Path, Kind = it.Kind, Name = it.Name, Action = here is null ? "add" : LineDiff.Same(here.Content, cmp) ? "same" : "change" };
            if (pi.Action == "change") pi.Lines = LineDiff.Compute(here!.Content, cmp).Select(l => new LineView(l.Kind.ToString(), l.Text)).ToList();
            plan.Items.Add(pi);
            if (it.Kind is "channel" or "code") keysUsed.UnionWith(KeysUsed(it.Content));
            if (pi.Action == "same") continue;
            try { await AddOpAsync(tid, it, s, parsed, ops, plan, isSuper, ct); }
            catch (Exception ex) when (ex is JsonException or InvalidOperationException or FormatException) { plan.Blocking.Add($"{it.Path}: {ex.Message}"); }
        }
        var have = s.Config.Select(v => v.Key).ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (parsed.KeysRequired) keysUsed.UnionWith(parsed.KeysListed);
        plan.MissingConfigKeys = keysUsed.Where(k => !have.Contains(k)).ToList();
        if (plan.MissingConfigKeys.Count > 0)
            plan.Blocking.Add($"Configuration keys missing in this environment: {string.Join(", ", plan.MissingConfigKeys)}. Add them on the Configuration page first (values are never copied).");
        var listedMissing = parsed.KeysListed.Where(k => !have.Contains(k) && !keysUsed.Contains(k)).ToList();
        if (listedMissing.Count > 0) plan.Warnings.Add($"Configuration keys of the other environment that this one does not have: {string.Join(", ", listedMissing)}.");
        var inFiles = parsed.Items.Select(i => i.Kind + "\n" + i.Name.ToLowerInvariant()).ToHashSet();
        plan.OnlyHere = s.Items.Where(i => !inFiles.Contains(i.Kind + "\n" + i.Name.ToLowerInvariant()))
            .Select(i => new WsPlanItem { Path = i.Path, Kind = i.Kind, Name = i.Name, Action = "keep" }).ToList();
        plan.PlanHash = StableJson.Hash(string.Join("\n\u0001", hashParts));
        return (plan, ops, s);
    }

    /// <summary>The file, with each masked value replaced by what this environment has at the same place when that is not a masked secret.</summary>
    private static JsonNode? Unmask(JsonNode? file, JsonNode? here)
    {
        switch (file)
        {
            case JsonObject o:
                var res = new JsonObject();
                foreach (var (k, v) in o) res[k] = Unmask(v, (here as JsonObject)?[k]);
                return res;
            case JsonArray a:
                return new JsonArray(a.Select((v, i) => Unmask(v, here is JsonArray h && i < h.Count ? h[i] : null)).ToArray());
            case JsonValue v when v.TryGetValue<string>(out var str) && str == SecretMasker.Mask:
                return here is JsonValue hv && hv.TryGetValue<string>(out var hs) && hs == SecretMasker.Mask ? v.DeepClone() : here?.DeepClone();
            default:
                return file?.DeepClone();
        }
    }

    private async Task AddOpAsync(Guid tid, Item it, State s, Parsed parsed, WsOps ops, WsPlan plan, bool isSuper, CancellationToken ct)
    {
        var n = it.Node;
        var description = (string?)n["description"] ?? "";
        bool InFiles(string kind, string name) => parsed.Items.Any(x => x.Kind == kind && x.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
        switch (it.Kind)
        {
            case "mapping":
            {
                var def = MappingDef.FromJson(n["definition"]?.ToJsonString() ?? throw new FormatException("the mapping has no definition."));
                var existing = s.Mappings.FirstOrDefault(m => m.Name.Equals(it.Name, StringComparison.OrdinalIgnoreCase));
                if (existing is not null)
                {
                    var old = MappingDef.FromJson(existing.Definition);
                    def.SourceSample = old.SourceSample; def.TargetSample = old.TargetSample;   // keep this environment's samples
                }
                var publish = (bool?)n["published"] == true;
                // publishing needs the saved tests to pass, as on the Mapping Studio
                if (publish && existing is not null)
                    foreach (var t in (await Endpoints.MappingEndpoints.RunTestsAsync(mappings, tid, existing, def, ct)).Where(t => !t.Passed))
                        plan.Blocking.Add($"Mapping '{it.Name}': saved test '{t.Name}' fails with the new version, so it cannot be published.");
                if (!publish) plan.Warnings.Add($"Mapping '{it.Name}' is not published in the source; it arrives as a draft.");
                ops.Mappings.Add(new WsMappingOp(it.Name, description, def.ToJson(), publish));
                break;
            }
            case "code":
                if (runner.CheckLibrary((string?)n["code"] ?? "") is { } problem) plan.Blocking.Add($"Code library '{it.Name}': the code has an error: {problem}");
                ops.Code.Add(new WsCodeOp(it.Name, description, (string?)n["code"] ?? "", (bool?)n["enabled"] ?? false));
                break;
            case "channel":
            {
                var cfg = ChannelConfig.FromJson(n["config"]?.ToJsonString() ?? throw new FormatException("the channel has no config."));
                var existing = s.Channels.FirstOrDefault(c => c.Name.Equals(it.Name, StringComparison.OrdinalIgnoreCase));
                SecretMasker.RestoreMasked(cfg, existing?.ParseConfig());
                var (errors, csharp) = Endpoints.EngineEndpoints.CheckChannel(cfg, isSuper, existing?.ParseConfig());
                plan.Blocking.AddRange(errors.Select(e => $"Channel '{it.Name}': {e}"));
                if (csharp) plan.Blocking.Add($"Channel '{it.Name}': {Endpoints.EngineEndpoints.CSharpNotAllowedText}");
                var mappingName = (string?)n["mapping"];
                if (cfg.Mapping is not null && mappingName is null) plan.Blocking.Add($"Channel '{it.Name}' uses a mapping, but the file does not name it.");
                if (mappingName is not null && !InFiles("mapping", mappingName) && s.Mappings.All(m => !m.Name.Equals(mappingName, StringComparison.OrdinalIgnoreCase)))
                    plan.Blocking.Add($"Channel '{it.Name}' uses mapping '{mappingName}', which is neither in the files nor in this environment.");
                var profileName = (string?)n["profile"];
                if (cfg.Profile is not null && (profileName is null || s.Profiles.All(p => !p.Name.Equals(profileName, StringComparison.OrdinalIgnoreCase))))
                    plan.Blocking.Add($"Channel '{it.Name}' uses vendor profile '{profileName}', which this environment does not have.");
                var masked = new[] { cfg.Source }.Concat(cfg.Destinations).SelectMany(c => c.Settings.Where(kv => kv.Value == SecretMasker.Mask).Select(kv => $"{(c == cfg.Source ? "source" : ((DestinationConfig)c).Name)}.{kv.Key}")).ToList();
                if (masked.Count > 0) plan.Warnings.Add($"Channel '{it.Name}': type these secrets in after importing (or use {{{{cfg.KEY}}}}): {string.Join(", ", masked)}.");
                foreach (var dep in cfg.DependsOn.Where(d => !InFiles("channel", d) && s.Channels.All(c => !c.Name.Equals(d, StringComparison.OrdinalIgnoreCase))))
                    plan.Warnings.Add($"Channel '{it.Name}' depends on channel '{dep}', which this environment does not have.");
                if (existing is { Enabled: true }) plan.Warnings.Add($"Channel '{it.Name}' is running here; it is redeployed with the new version.");
                ops.Channels.Add(new WsChannelOp(it.Name, description, cfg, mappingName, profileName));
                break;
            }
            case "alert":
            {
                var existing = s.Alerts.FirstOrDefault(a => a.Name.Equals(it.Name, StringComparison.OrdinalIgnoreCase));
                string[] Groups(string key)
                {
                    var names = (n[key]?.AsArray() ?? []).Select(x => (string?)x ?? "").Where(x => x.Length > 0).ToArray();
                    foreach (var g in names.Where(g => s.Groups.All(x => !x.Name.Equals(g, StringComparison.OrdinalIgnoreCase))))
                        plan.Blocking.Add($"Alert '{it.Name}' tells alert group '{g}', which this environment does not have.");
                    return names;
                }
                var channel = (string?)n["channel"];
                if (channel is not null && !InFiles("channel", channel) && s.Channels.All(c => !c.Name.Equals(channel, StringComparison.OrdinalIgnoreCase)))
                    plan.Blocking.Add($"Alert '{it.Name}' watches channel '{channel}', which is neither in the files nor in this environment.");
                var webhook = (string?)n["webhookUrl"];
                if (webhook == SecretMasker.Mask)
                {
                    webhook = existing?.WebhookUrl;
                    if (string.IsNullOrEmpty(webhook)) plan.Warnings.Add($"Alert '{it.Name}': type the webhook address in after importing.");
                }
                var rule = new AlertRuleRow
                {
                    Name = it.Name, Kind = (string?)n["alertKind"] ?? "errors", Threshold = (int?)n["threshold"] ?? 0, WindowMinutes = (int?)n["windowMinutes"] ?? 0,
                    CooldownMinutes = (int?)n["cooldownMinutes"] ?? 0, CheckCron = (string?)n["checkCron"], Timezone = (string?)n["timezone"] ?? "UTC",
                    WebhookUrl = webhook == SecretMasker.Mask ? null : webhook, Emails = (string?)n["emails"], Enabled = (bool?)n["enabled"] ?? false,
                    EscalateMinutes = (int?)n["escalateMinutes"], EachError = (bool?)n["eachError"] ?? false, EmailSubject = (string?)n["emailSubject"] ?? "",
                    EmailBody = (string?)n["emailBody"] ?? "", ErrorMatch = (string?)n["errorMatch"] ?? "", AttachMessage = (bool?)n["attachMessage"] ?? false
                };
                ops.Alerts.Add(new WsAlertOp(rule, channel, Groups("groups"), Groups("escalateGroups")));
                break;
            }
        }
    }

    // ---------------- apply and roll back ----------------

    /// <summary>Applies the files: everything in one transaction, or nothing. Throws <see cref="WsRefusedException"/> when the plan has blocking problems or is out of date.</summary>
    public async Task<(WsPlan Plan, WsApplyResult Result)> ApplyAsync(Guid tid, IDictionary<string, string> files, string? expectedHash, string source, string by, bool isSuper, CancellationToken ct = default)
    {
        var (plan, ops, _) = await PlanCoreAsync(tid, files, isSuper, ct);
        if (!plan.CanApply) throw new WsRefusedException(422, "The import has problems: " + string.Join(" ", plan.Blocking), plan);
        if (!string.IsNullOrEmpty(expectedHash) && expectedHash != plan.PlanHash)
            throw new WsRefusedException(409, "This environment changed after the preview. Preview again and check the differences.", plan);
        if (ops.Count == 0) return (plan, new WsApplyResult(null, 0, []));
        var before = await repo.SnapshotAsync(tid, ops, ct);
        var summary = plan.Items.Where(i => i.Action != "same").Select(i => new { i.Kind, i.Name, i.Action }).ToList();
        var id = await repo.ApplyAsync(tid, ops, before, source, by, summary, ct);
        if (ops.Code.Count > 0) library.Invalidate(tid);
        return (plan, new WsApplyResult(id, ops.Count, await RedeployAsync(tid, ops.Channels.Select(c => c.Name), ct)));
    }

    public async Task<(bool Done, List<string> DeployErrors)> RollbackAsync(Guid tid, Guid applyId, string by, CancellationToken ct = default)
    {
        var a = await repo.GetApplyAsync(tid, applyId, ct);
        if (a is null || a.RolledBackAt is not null) return (false, []);
        var before = JsonSerializer.Deserialize<List<WsBefore>>(a.Before, new JsonSerializerOptions(JsonSerializerDefaults.Web)) ?? [];
        // channels the apply created are removed: stop them first
        var all = await channels.ListAsync(tid, ct);
        foreach (var b in before.Where(b => b.Kind == "channel" && b.Row is null))
            if (all.FirstOrDefault(c => c.Name.Equals(b.Name, StringComparison.OrdinalIgnoreCase)) is { } ch) await engine.UndeployAsync(ch.Id);
        if (!await repo.RollbackAsync(tid, applyId, by, ct)) return (false, []);
        if (before.Any(b => b.Kind == "code")) library.Invalidate(tid);
        return (true, await RedeployAsync(tid, before.Where(b => b.Kind == "channel" && b.Row is not null).Select(b => b.Name), ct));
    }

    private async Task<List<string>> RedeployAsync(Guid tid, IEnumerable<string> names, CancellationToken ct)
    {
        var errors = new List<string>();
        var set = names.ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var row in (await channels.ListAsync(tid, ct)).Where(c => c.Enabled && set.Contains(c.Name)))
        {
            try { await engine.DeployAsync(row); } catch (Exception ex) { errors.Add($"{row.Name}: {ex.Message}"); }
        }
        return errors;
    }
}

public sealed class WsRefusedException(int status, string message, WsPlan plan) : Exception(message)
{
    public int Status { get; } = status;
    public WsPlan Plan { get; } = plan;
}
