using System.Globalization;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Engine.Formats.X12.Guides;

/// <summary>
/// One implementation guide (for example 005010X222A1, the professional claim) as data: loops, segments, element rules,
/// code lists and situational rules. Packs are JSON files (see rule-pack.schema.json) so a guide is a data change, not code.
/// </summary>
public sealed class RulePack
{
    public string Guide { get; init; } = "";
    public string Standard { get; init; } = "X12";
    public string Version { get; init; } = "";
    public string Set { get; init; } = "";
    public string FunctionalId { get; init; } = "";
    public string Title { get; init; } = "";
    /// <summary>active or retired.</summary>
    public string Status { get; init; } = "active";
    public string Source { get; init; } = "";
    public List<string> Covered { get; init; } = [];
    public List<string> NotCovered { get; init; } = [];
    public Dictionary<string, HashSet<string>> CodeLists { get; init; } = new(StringComparer.Ordinal);
    /// <summary>Code lists that are only checked when their data is installed (for example ICD-10).</summary>
    public HashSet<string> ExternalCodeLists { get; init; } = new(StringComparer.Ordinal);
    /// <summary>Segments the base catalogue does not define: id to element count (for range checks) and names.</summary>
    public Dictionary<string, PackSegmentDef> SegmentDefs { get; init; } = new(StringComparer.Ordinal);
    /// <summary>The transaction root: segments and loops in order (ST and SE are not listed).</summary>
    public List<PackItem> Items { get; init; } = [];
    public List<PackRule> Rules { get; init; } = [];
    /// <summary>For overlays: the base pack (guide@version) and the partner it applies to.</summary>
    public string? Base { get; init; }
    public string? Partner { get; init; }
    public string Id => $"{Guide}@{Version}";
}

public sealed class PackSegmentDef
{
    public string Name { get; init; } = "";
    public int Elements { get; init; }
}

/// <summary>A segment or a loop. A loop's first item is its trigger segment; the trigger's variant tells which loop it starts.</summary>
public sealed class PackItem
{
    public string? Seg { get; init; }
    public string? Loop { get; init; }
    public string Name { get; init; } = "";
    /// <summary>R required, S situational (optional unless a rule says otherwise), N not used.</summary>
    public string Usage { get; init; } = "S";
    public int Min { get; init; }
    /// <summary>int.MaxValue = unbounded.</summary>
    public int Max { get; init; } = 1;
    /// <summary>Qualifier filter: element (for example NM101) to allowed values. Two items of the same segment differ by it.</summary>
    public Dictionary<string, HashSet<string>>? Variant { get; init; }
    public List<PackElement> Elements { get; init; } = [];
    /// <summary>X12 syntax notes such as P0304, R0203, E0102, C0506, L010203.</summary>
    public List<string> Syntax { get; init; } = [];
    public PackHl? Hl { get; init; }
    public List<PackItem> Items { get; init; } = [];
    public bool IsLoop => Loop is not null;
    public string Key => Loop ?? Seg ?? "";
}

public sealed class PackHl
{
    /// <summary>HL03 level code of this loop, for example 20 (information source / billing provider).</summary>
    public string Level { get; init; } = "";
    /// <summary>Allowed HL03 of the parent (HL02); empty = top level (HL02 empty).</summary>
    public HashSet<string> Parents { get; init; } = [];
}

public sealed class PackElement
{
    public int Pos { get; init; }
    /// <summary>Component position inside a composite, 0 = the whole element.</summary>
    public int Sub { get; init; }
    /// <summary>Data element reference number (for IK402), for example 98.</summary>
    public int Ref { get; init; }
    public string Name { get; init; } = "";
    public string Usage { get; init; } = "S";
    public HashSet<string>? Codes { get; init; }
    public string? CodeList { get; init; }
    /// <summary>npi, date (CCYYMMDD), amount.</summary>
    public string? Check { get; init; }
    public Regex? Pattern { get; init; }
    public int? MinLength { get; init; }
    public int? MaxLength { get; init; }
    /// <summary>Set when a partner overlay added or tightened this element; its issues then carry Source = overlay.</summary>
    public string? RuleId { get; init; }
    /// <summary>The overlay's reason, shown in the error text.</summary>
    public string? Text { get; init; }
}

/// <summary>A situational rule: when the condition is true, the target is required (R) or not used (N).</summary>
public sealed class PackRule
{
    public string Id { get; init; } = "";
    /// <summary>Loop path ending in a loop, a segment or an element, for example 2000B/2010BA/N3 or 2300/CLM/05.</summary>
    public string Path { get; init; } = "";
    public string Usage { get; init; } = "R";
    public PackCondition When { get; init; } = new();
    public string Text { get; init; } = "";
}

/// <summary>The closed condition language: no scripts, so a pack cannot run code.</summary>
public sealed class PackCondition
{
    public string? SegmentPresent { get; init; }
    public string? SegmentAbsent { get; init; }
    /// <summary>Element reference such as SBR02 or CLM05-1.</summary>
    public string? Element { get; init; }
    public string? Eq { get; init; }
    public HashSet<string>? In { get; init; }
    public bool Present { get; init; }
    public bool Absent { get; init; }
    public List<PackCondition>? And { get; init; }
    public List<PackCondition>? Or { get; init; }
    public PackCondition? Not { get; init; }
}

public sealed class RulePackException(string file, string path, string reason) : Exception($"{file}: {path}: {reason}")
{
    public string File { get; } = file;
    public string JsonPath { get; } = path;
    public string Reason { get; } = reason;
}

/// <summary>Reads rule packs with precise errors (file, JSON path, reason) and refuses anything it cannot check.</summary>
public static class RulePackLoader
{
    private static readonly HashSet<string> Usages = ["R", "S", "N"];
    private static readonly HashSet<string> Checks = ["npi", "date", "amount"];
    private static readonly Regex ElementRef = new(@"^(?<seg>[A-Z][A-Z0-9]{1,2})(?<pos>\d{2})(-(?<sub>\d{1,2}))?$", RegexOptions.Compiled);

    public static RulePack Load(string json, string file, X12Schemas? catalogue = null)
    {
        try { return LoadCore(json, file, catalogue); }
        catch (Exception ex) when (ex is InvalidOperationException or FormatException) { throw new RulePackException(file, "$", "a value has the wrong type: " + ex.Message); }
    }

    private static RulePack LoadCore(string json, string file, X12Schemas? catalogue)
    {
        catalogue ??= X12Schemas.Default;
        JsonNode? root;
        try { root = JsonNode.Parse(json, documentOptions: new JsonDocumentOptions { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true }); }
        catch (JsonException ex) { throw new RulePackException(file, $"line {ex.LineNumber + 1}", "not valid JSON: " + ex.Message); }
        if (root is not JsonObject o) throw new RulePackException(file, "$", "the pack must be a JSON object.");
        var ctx = new Ctx(file, catalogue);

        string Req(JsonObject obj, string key, string path) =>
            obj[key] is JsonValue v && v.TryGetValue<string>(out var s) && s.Trim().Length > 0 ? s.Trim() : throw ctx.Err($"{path}.{key}", "is required (text).");
        string Opt(JsonObject obj, string key, string def = "") => obj[key] is JsonValue v && v.TryGetValue<string>(out var s) ? s : def;

        var overlayBase = Opt(o, "base");
        _ = Req(o, "guide", "$"); _ = Req(o, "version", "$");
        if (overlayBase.Length == 0) _ = Req(o, "set", "$");
        var standard = Opt(o, "standard", "X12");
        if (standard is not ("X12" or "EDIFACT")) throw ctx.Err("$.standard", "must be X12 or EDIFACT.");
        var status = Opt(o, "status", "active");
        if (status is not ("active" or "retired")) throw ctx.Err("$.status", "must be active or retired.");

        // segment definitions first: items and rules refer to them
        if (o["segmentDefs"] is JsonObject defs)
            foreach (var (id, node) in defs)
            {
                if (!Regex.IsMatch(id, "^[A-Z][A-Z0-9]{1,2}$")) throw ctx.Err($"$.segmentDefs.{id}", "is not a segment id.");
                if (node is not JsonObject d) throw ctx.Err($"$.segmentDefs.{id}", "must be an object.");
                var n = d["elements"] is JsonValue ev && ev.TryGetValue<int>(out var ec) && ec is > 0 and <= 99 ? ec : throw ctx.Err($"$.segmentDefs.{id}.elements", "must be a number from 1 to 99.");
                ctx.Defs[id] = new PackSegmentDef { Name = Opt(d, "name", id), Elements = n };
            }
        if (o["codeLists"] is JsonObject lists)
            foreach (var (name, node) in lists)
                ctx.Lists[name] = node is JsonArray a ? Strings(a, $"$.codeLists.{name}", ctx) : throw ctx.Err($"$.codeLists.{name}", "must be a list of codes.");
        if (o["loopTemplates"] is JsonObject tpls)
            foreach (var (name, node) in tpls)
                ctx.Templates[name] = node as JsonObject ?? throw ctx.Err($"$.loopTemplates.{name}", "must be a loop object.");
        if (o["externalCodeLists"] is JsonArray ext)
            foreach (var s in Strings(ext, "$.externalCodeLists", ctx)) ctx.External.Add(s);

        var items = o["items"] is JsonArray ia ? Items(ia, "$.items", ctx, 0) : overlayBase.Length > 0 ? [] : throw ctx.Err("$.items", "is required (the transaction's segments and loops).");
        if (items.Count == 0 && overlayBase.Length == 0) throw ctx.Err("$.items", "must not be empty.");
        var tree = new Dictionary<string, PackItem>(StringComparer.Ordinal);
        Index(items, "", tree);
        var rules = new List<PackRule>();
        if (o["rules"] is JsonArray ra)
            for (var i = 0; i < ra.Count; i++)
            {
                var p = $"$.rules[{i}]";
                if (ra[i] is not JsonObject r) throw ctx.Err(p, "must be an object.");
                var path = Req(r, "path", p);
                var usage = Opt(r, "usage", "R");
                if (usage is not ("R" or "N")) throw ctx.Err(p + ".usage", "must be R or N.");
                if (overlayBase.Length == 0) CheckPath(path, tree, ctx, p + ".path");
                // in an overlay a rule without "when" always applies (for example: REF*G1 is always required by this payer)
                var cond = r["when"] is JsonObject w ? Condition(w, p + ".when", ctx, 0) : overlayBase.Length > 0 ? new PackCondition { And = [] } : throw ctx.Err(p + ".when", "is required.");
                rules.Add(new PackRule { Id = Req(r, "id", p), Path = path, Usage = usage, When = cond, Text = Opt(r, "text") });
            }
        if (rules.Select(r => r.Id).GroupBy(x => x).FirstOrDefault(g => g.Count() > 1) is { } dup) throw ctx.Err("$.rules", $"rule id '{dup.Key}' is used twice.");

        var cov = o["coverage"] as JsonObject;
        return new RulePack
        {
            Guide = Req(o, "guide", "$"), Version = Req(o, "version", "$"), Set = overlayBase.Length > 0 ? Opt(o, "set") : Req(o, "set", "$"),
            Standard = standard, FunctionalId = Opt(o, "functionalId"), Title = Opt(o, "title"), Status = status, Source = Opt(o, "source"),
            Covered = cov?["covered"] is JsonArray c1 ? [.. Strings(c1, "$.coverage.covered", ctx)] : [],
            NotCovered = cov?["notCovered"] is JsonArray c2 ? [.. Strings(c2, "$.coverage.notCovered", ctx)] : [],
            CodeLists = ctx.Lists, ExternalCodeLists = ctx.External, SegmentDefs = ctx.Defs, Items = items, Rules = rules,
            Base = overlayBase.Length > 0 ? overlayBase : null, Partner = Opt(o, "partner") is { Length: > 0 } pt ? pt : null
        };
    }

    private sealed class Ctx(string file, X12Schemas catalogue)
    {
        public string File { get; } = file;
        public X12Schemas Catalogue { get; } = catalogue;
        public Dictionary<string, PackSegmentDef> Defs { get; } = new(StringComparer.Ordinal);
        public Dictionary<string, HashSet<string>> Lists { get; } = new(StringComparer.Ordinal);
        public HashSet<string> External { get; } = new(StringComparer.Ordinal);
        public Dictionary<string, JsonObject> Templates { get; } = new(StringComparer.Ordinal);
        public RulePackException Err(string path, string reason) => new(File, path, reason);
        /// <summary>Number of elements of a segment, or -1 when unknown.</summary>
        public int ElementCount(string seg) => Defs.TryGetValue(seg, out var d) ? d.Elements : Catalogue.Segment(seg) is { } s ? (s.Elements.Count == 0 ? 99 : s.Elements.Max(e => e.Pos)) : -1;
    }

    private static HashSet<string> Strings(JsonArray a, string path, Ctx ctx)
    {
        var set = new HashSet<string>(StringComparer.Ordinal);
        for (var i = 0; i < a.Count; i++)
            set.Add(a[i] is JsonValue v && v.TryGetValue<string>(out var s) ? s : a[i] is JsonValue n && n.TryGetValue<int>(out var x) ? x.ToString(CultureInfo.InvariantCulture) : throw ctx.Err($"{path}[{i}]", "must be text."));
        return set;
    }

    private static int Max(JsonNode? n, string path, Ctx ctx, int def)
    {
        if (n is null) return def;
        if (n is JsonValue v && v.TryGetValue<int>(out var i) && i >= 1) return i;
        if (n is JsonValue s && s.TryGetValue<string>(out var t) && t is "unbounded" or ">1") return int.MaxValue;
        throw ctx.Err(path, "must be a number of at least 1 or \"unbounded\".");
    }

    private static List<PackItem> Items(JsonArray a, string path, Ctx ctx, int depth)
    {
        if (depth > 12) throw ctx.Err(path, "loops are nested more than 12 deep.");
        var list = new List<PackItem>();
        var siblingLoops = new HashSet<string>(StringComparer.Ordinal);
        for (var i = 0; i < a.Count; i++)
        {
            var p = $"{path}[{i}]";
            if (a[i] is not JsonObject o0) throw ctx.Err(p, "must be an object.");
            var o = o0;
            if (o0["use"] is JsonValue useV && useV.TryGetValue<string>(out var use))
            {
                if (!ctx.Templates.TryGetValue(use, out var tpl)) throw ctx.Err(p + ".use", $"loop template '{use}' is not defined in loopTemplates.");
                o = (JsonObject)tpl.DeepClone();
                foreach (var key in new[] { "usage", "max", "min", "loop", "name" }) if (o0[key] is { } v) o[key] = v.DeepClone();
                p = $"{p}(use {use})";
            }
            var seg = o["seg"]?.GetValue<string>();
            var loop = o["loop"]?.GetValue<string>();
            if ((seg is null) == (loop is null)) throw ctx.Err(p, "must have exactly one of \"seg\" or \"loop\".");
            var usage = o["usage"] is JsonValue uv && uv.TryGetValue<string>(out var u) ? u : "S";
            if (!Usages.Contains(usage)) throw ctx.Err(p + ".usage", "must be R, S or N.");
            var max = Max(o["max"], p + ".max", ctx, 1);
            var min = o["min"] is JsonValue mv && mv.TryGetValue<int>(out var mi) ? mi : usage == "R" ? 1 : 0;
            if (min < 0 || min > max) throw ctx.Err(p + ".min", "must be between 0 and max.");
            if (loop is not null)
            {
                if (!Regex.IsMatch(loop, @"^[A-Za-z0-9_\-]{1,20}$")) throw ctx.Err(p + ".loop", "is not a loop id.");
                if (!siblingLoops.Add(loop)) throw ctx.Err(p + ".loop", $"loop id {loop} is used twice at the same level.");
                var sub = o["items"] is JsonArray si ? Items(si, p + ".items", ctx, depth + 1) : throw ctx.Err(p + ".items", "a loop needs items.");
                if (sub.Count == 0 || sub[0].IsLoop) throw ctx.Err(p + ".items[0]", "the first item of a loop must be its trigger segment.");
                PackHl? hl = null;
                if (o["hl"] is JsonObject h)
                {
                    if (sub[0].Seg != "HL") throw ctx.Err(p + ".hl", "only a loop that starts with HL can have an hl block.");
                    hl = new PackHl
                    {
                        Level = h["level"] is JsonValue lv && lv.TryGetValue<string>(out var l) && l.Length > 0 ? l : throw ctx.Err(p + ".hl.level", "is required."),
                        Parents = h["parents"] is JsonArray pa ? Strings(pa, p + ".hl.parents", ctx) : []
                    };
                }
                list.Add(new PackItem { Loop = loop, Name = o["name"]?.GetValue<string>() ?? loop, Usage = usage, Min = min, Max = max, Items = sub, Hl = hl });
                continue;
            }
            var count = ctx.ElementCount(seg!);
            if (count < 0) throw ctx.Err(p + ".seg", $"segment {seg} is not in the catalogue; add it to segmentDefs.");
            Dictionary<string, HashSet<string>>? variant = null;
            if (o["variant"] is JsonObject vo)
            {
                variant = new(StringComparer.Ordinal);
                foreach (var (k, vn) in vo)
                {
                    var m = ElementRef.Match(k);
                    if (!m.Success || m.Groups["seg"].Value != seg) throw ctx.Err($"{p}.variant.{k}", $"must name an element of {seg}, for example {seg}01.");
                    variant[k] = vn is JsonArray va ? Strings(va, $"{p}.variant.{k}", ctx) : throw ctx.Err($"{p}.variant.{k}", "must be a list of values.");
                }
            }
            var els = new List<PackElement>();
            if (o["elements"] is JsonArray ea)
                for (var j = 0; j < ea.Count; j++)
                {
                    var ep = $"{p}.elements[{j}]";
                    if (ea[j] is not JsonObject e) throw ctx.Err(ep, "must be an object.");
                    var pos = e["pos"] is JsonValue pv && pv.TryGetValue<int>(out var pi) && pi >= 1 ? pi : throw ctx.Err(ep + ".pos", "must be a number of at least 1.");
                    if (pos > count) throw ctx.Err(ep + ".pos", $"{seg} has {count} element(s).");
                    var eu = e["usage"] is JsonValue euv && euv.TryGetValue<string>(out var eus) ? eus : "S";
                    if (!Usages.Contains(eu)) throw ctx.Err(ep + ".usage", "must be R, S or N.");
                    var list2 = e["codeList"]?.GetValue<string>();
                    if (list2 is not null && !ctx.Lists.ContainsKey(list2) && !ctx.External.Contains(list2)) throw ctx.Err(ep + ".codeList", $"code list '{list2}' is not defined in codeLists or externalCodeLists.");
                    var check = e["check"]?.GetValue<string>();
                    if (check is not null && !Checks.Contains(check)) throw ctx.Err(ep + ".check", "must be npi, date or amount.");
                    Regex? rx = null;
                    if (e["pattern"]?.GetValue<string>() is { } pat)
                    {
                        try { rx = new Regex("^(?:" + pat + ")$", RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(50)); }
                        catch (ArgumentException ex) { throw ctx.Err(ep + ".pattern", "is not a valid pattern: " + ex.Message); }
                    }
                    els.Add(new PackElement
                    {
                        Pos = pos, Sub = e["sub"] is JsonValue sv && sv.TryGetValue<int>(out var s1) ? s1 : 0, Ref = e["ref"] is JsonValue rv && rv.TryGetValue<int>(out var r1) ? r1 : 0,
                        Name = e["name"]?.GetValue<string>() ?? "", Usage = eu, Codes = e["codes"] is JsonArray ca ? Strings(ca, ep + ".codes", ctx) : null, CodeList = list2,
                        Check = check, Pattern = rx,
                        MinLength = e["minLength"] is JsonValue a1 && a1.TryGetValue<int>(out var n1) ? n1 : null, MaxLength = e["maxLength"] is JsonValue a2 && a2.TryGetValue<int>(out var n2) ? n2 : null
                    });
                }
            var syntax = o["syntax"] is JsonArray sa ? Strings(sa, p + ".syntax", ctx).ToList() : [];
            foreach (var s in syntax)
                if (!Regex.IsMatch(s, @"^[PRECL](\d{2}){2,}$")) throw ctx.Err(p + ".syntax", $"'{s}' is not a syntax note (for example P0304 or C0506).");
            list.Add(new PackItem { Seg = seg, Name = o["name"]?.GetValue<string>() ?? seg!, Usage = usage, Min = min, Max = max, Variant = variant, Elements = els, Syntax = syntax });
        }
        return list;
    }

    private static void Index(List<PackItem> items, string prefix, Dictionary<string, PackItem> tree)
    {
        foreach (var it in items)
        {
            if (it.IsLoop) { var lp = prefix + it.Loop; tree.TryAdd(lp, it); Index(it.Items, lp + "/", tree); }
            else tree.TryAdd(prefix + it.Seg, it);
        }
    }

    /// <summary>A rule path names a loop, a segment in a loop, or an element (two digits) of a segment.</summary>
    private static void CheckPath(string path, Dictionary<string, PackItem> tree, Ctx ctx, string jsonPath)
    {
        path = Regex.Replace(path, @"(?<=[A-Z0-9])\*[A-Z0-9]{1,3}(?=/|$)", "");
        if (tree.ContainsKey(path)) return;
        var cut = path.LastIndexOf('/');
        if (cut > 0 && Regex.IsMatch(path[(cut + 1)..], @"^\d{2}(-\d{1,2})?$") && tree.TryGetValue(path[..cut], out var seg) && !seg.IsLoop) return;
        throw ctx.Err(jsonPath, $"'{path}' is not a loop, segment or element of this pack.");
    }

    private static PackCondition Condition(JsonObject w, string path, Ctx ctx, int depth)
    {
        if (depth > 8) throw ctx.Err(path, "conditions are nested more than 8 deep.");
        List<PackCondition>? Many(string key) =>
            w[key] is JsonArray a ? a.Select((n, i) => n is JsonObject c ? Condition(c, $"{path}.{key}[{i}]", ctx, depth + 1) : throw ctx.Err($"{path}.{key}[{i}]", "must be a condition object.")).ToList() : null;
        string? Seg(string key)
        {
            var s = w[key]?.GetValue<string>();
            if (s is not null && ctx.ElementCount(s) < 0) throw ctx.Err($"{path}.{key}", $"segment {s} is not known.");
            return s;
        }
        var el = w["element"]?.GetValue<string>();
        if (el is not null)
        {
            var m = ElementRef.Match(el);
            if (!m.Success) throw ctx.Err(path + ".element", $"'{el}' is not an element reference (for example SBR02 or CLM05-1).");
            if (ctx.ElementCount(m.Groups["seg"].Value) < 0) throw ctx.Err(path + ".element", $"segment {m.Groups["seg"].Value} is not known.");
        }
        var c = new PackCondition
        {
            SegmentPresent = Seg("segmentPresent"), SegmentAbsent = Seg("segmentAbsent"), Element = el, Eq = w["eq"]?.GetValue<string>(),
            In = w["in"] is JsonArray ia ? Strings(ia, path + ".in", ctx) : null, Present = w["present"]?.GetValue<bool>() ?? false, Absent = w["absent"]?.GetValue<bool>() ?? false,
            And = Many("and"), Or = Many("or"), Not = w["not"] is JsonObject n ? Condition(n, path + ".not", ctx, depth + 1) : null
        };
        if (c.SegmentPresent is null && c.SegmentAbsent is null && c.Element is null && c.And is null && c.Or is null && c.Not is null)
            throw ctx.Err(path, "is empty: use segmentPresent, segmentAbsent, element, and, or, or not.");
        if (c.Element is not null && c.Eq is null && c.In is null && !c.Present && !c.Absent) throw ctx.Err(path, "an element condition needs eq, in, present or absent.");
        return c;
    }
}

/// <summary>The packs shipped with NexBridge (embedded) and any added at run time, by guide id and version.</summary>
public sealed class GuideRegistry
{
    private readonly Dictionary<string, List<RulePack>> _byGuide = new(StringComparer.OrdinalIgnoreCase);
    private readonly object _lock = new();

    private static readonly Lazy<GuideRegistry> DefaultLazy = new(() =>
    {
        var r = new GuideRegistry();
        var asm = typeof(GuideRegistry).Assembly;
        foreach (var name in asm.GetManifestResourceNames().Where(n => n.Contains(".Guides.") && n.EndsWith(".json") && !n.EndsWith(".schema.json")).OrderBy(n => n))
        {
            using var s = new StreamReader(asm.GetManifestResourceStream(name)!);
            r.Add(RulePackLoader.Load(s.ReadToEnd(), name));
        }
        return r;
    });
    public static GuideRegistry Default => DefaultLazy.Value;

    public void Add(RulePack pack)
    {
        if (pack.Base is not null) throw new ArgumentException("Overlays are not added to the guide registry.");
        lock (_lock)
        {
            if (!_byGuide.TryGetValue(pack.Guide, out var list)) _byGuide[pack.Guide] = list = [];
            list.RemoveAll(p => p.Version == pack.Version && p.Set == pack.Set);
            list.Add(pack);
            list.Sort((a, b) => CompareVersions(b.Version, a.Version));
        }
    }

    public IReadOnlyList<RulePack> All { get { lock (_lock) return _byGuide.Values.SelectMany(v => v).ToList(); } }

    /// <summary>"005010X222A1" (newest active) or "005010X222A1@2026.1" (that version); with <paramref name="set"/> for guides that cover two sets (270/271).</summary>
    public RulePack? Resolve(string guide, string? set = null)
    {
        var at = guide.IndexOf('@');
        var id = at < 0 ? guide.Trim() : guide[..at].Trim();
        var ver = at < 0 ? null : guide[(at + 1)..].Trim();
        lock (_lock)
        {
            if (!_byGuide.TryGetValue(id, out var list)) return null;
            var bySet = set is null ? list : list.Where(p => p.Set == set);
            return ver is null ? bySet.FirstOrDefault(p => p.Status == "active") : bySet.FirstOrDefault(p => p.Version == ver);
        }
    }

    /// <summary>The guide for a transaction: ST03, else GS08, matched to a pack of the same set.</summary>
    public RulePack? ForTransaction(string setId, string? st03, string? gs08)
    {
        foreach (var g in new[] { st03, gs08 })
            if (!string.IsNullOrWhiteSpace(g) && Resolve(g.Trim(), setId) is { } p) return p;
        // non-HIPAA sets (846, 850 and others): guide id is "<GS08>-<set>", for example 004010-846
        return string.IsNullOrWhiteSpace(gs08) ? null : Resolve($"{gs08.Trim()}-{setId}", setId);
    }

    /// <summary>Numeric parts compared as numbers: 2026.10 is newer than 2026.9.</summary>
    public static int CompareVersions(string a, string b)
    {
        var pa = a.Split('.', '-'); var pb = b.Split('.', '-');
        for (var i = 0; i < Math.Max(pa.Length, pb.Length); i++)
        {
            var x = i < pa.Length ? pa[i] : "0"; var y = i < pb.Length ? pb[i] : "0";
            var c = int.TryParse(x, out var xi) && int.TryParse(y, out var yi) ? xi.CompareTo(yi) : string.CompareOrdinal(x, y);
            if (c != 0) return c;
        }
        return 0;
    }
}
