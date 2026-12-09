using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
namespace Engine.Formats.X12.Guides;

/// <summary>Who an overlay is for. Every filled field must match; an overlay with no field filled is refused.</summary>
public sealed class OverlayPartner
{
    public string IsaSender { get; init; } = "";
    public string IsaReceiver { get; init; } = "";
    public string GsSender { get; init; } = "";
    public string GsReceiver { get; init; } = "";
    public string As2Id { get; init; } = "";
    public bool IsEmpty => IsaSender.Length + IsaReceiver.Length + GsSender.Length + GsReceiver.Length + As2Id.Length == 0;
    /// <summary>ISA06/ISA08 (trimmed), GS02/GS03 and the AS2 id the file came from (empty when not AS2).</summary>
    public bool Matches(string isa06, string isa08, string gs02, string gs03, string as2From)
    {
        static bool Eq(string want, string have) => want.Length == 0 || string.Equals(want.Trim(), have.Trim(), StringComparison.OrdinalIgnoreCase);
        return !IsEmpty && Eq(IsaSender, isa06) && Eq(IsaReceiver, isa08) && Eq(GsSender, gs02) && Eq(GsReceiver, gs03) && Eq(As2Id, as2From);
    }
}

/// <summary>An element tightened by an overlay. Path = loop path to the segment plus /NN or /NN-S, for example 2300/CLM/05-1.</summary>
public sealed class OverlayElement
{
    public string Path { get; init; } = "";
    public string? Usage { get; init; }
    public HashSet<string>? Codes { get; init; }
    public string? Pattern { get; init; }
    public int? MinLength { get; init; }
    public int? MaxLength { get; init; }
    public string? Check { get; init; }
    public string Text { get; init; } = "";
}

/// <summary>A tenant's partner overlay: a companion guide on top of a shipped pack. It can only make the guide stricter.</summary>
public sealed class GuideOverlay
{
    public required RulePack Rules { get; init; }
    public List<OverlayElement> Elements { get; init; } = [];
    public string Guide => Rules.Guide;
}

public sealed class OverlayException(IReadOnlyList<string> problems) : Exception(string.Join(" ", problems))
{
    public IReadOnlyList<string> Problems { get; } = problems;
}

/// <summary>
/// Reads, checks and applies partner overlays. An overlay never loosens the guide: a required element stays required,
/// a not-used element stays not used, code lists only shrink, lengths only narrow, patterns and checks are added on top.
/// </summary>
public static class GuideOverlays
{
    public const string ElementRulePrefix = "overlay:";
    private static readonly Regex PathRx = new(@"^(?<seg>(?:.+/)?[A-Z][A-Z0-9]{1,2})/(?<pos>\d{2})(-(?<sub>\d{1,2}))?$", RegexOptions.Compiled);
    private static readonly HashSet<string> Checks = ["npi", "date", "amount"];

    /// <summary>Parses overlay JSON: {"guide","version","base","rules","codeLists","elements"}. Throws RulePackException with the JSON path.</summary>
    public static GuideOverlay Parse(string json, string name = "overlay")
    {
        JsonObject o;
        try { o = JsonNode.Parse(json, documentOptions: new JsonDocumentOptions { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true }) as JsonObject ?? throw new RulePackException(name, "$", "the overlay must be a JSON object."); }
        catch (JsonException ex) { throw new RulePackException(name, $"line {ex.LineNumber + 1}", "not valid JSON: " + ex.Message); }
        if (o["base"] is null) o["base"] = o["guide"]?.GetValue<string>() ?? "";
        if (o["version"] is null) o["version"] = "1";
        var rules = RulePackLoader.Load(o.ToJsonString(), name);
        var elements = new List<OverlayElement>();
        if (o["elements"] is JsonArray ea)
            for (var i = 0; i < ea.Count; i++)
            {
                var p = $"$.elements[{i}]";
                if (ea[i] is not JsonObject e) throw new RulePackException(name, p, "must be an object.");
                var path = e["path"]?.GetValue<string>()?.Trim() ?? "";
                if (!PathRx.IsMatch(path)) throw new RulePackException(name, p + ".path", "must be a segment path with an element, for example 2300/CLM/05-1.");
                var usage = e["usage"]?.GetValue<string>();
                if (usage is not (null or "R" or "S" or "N")) throw new RulePackException(name, p + ".usage", "must be R, S or N.");
                var check = e["check"]?.GetValue<string>();
                if (check is not null && !Checks.Contains(check)) throw new RulePackException(name, p + ".check", "must be npi, date or amount.");
                var pattern = e["pattern"]?.GetValue<string>();
                if (pattern is not null)
                    try { _ = new Regex(pattern, RegexOptions.None, TimeSpan.FromMilliseconds(50)); }
                    catch (ArgumentException ex) { throw new RulePackException(name, p + ".pattern", "is not a valid regular expression: " + ex.Message); }
                HashSet<string>? codes = null;
                if (e["codes"] is JsonArray ca) codes = new HashSet<string>(ca.Select(x => x?.ToString() ?? ""), StringComparer.Ordinal);
                elements.Add(new OverlayElement
                {
                    Path = path, Usage = usage, Codes = codes, Pattern = pattern, Check = check, Text = e["text"]?.GetValue<string>() ?? "",
                    MinLength = e["minLength"]?.GetValue<int>(), MaxLength = e["maxLength"]?.GetValue<int>()
                });
            }
        return new GuideOverlay { Rules = rules, Elements = elements };
    }

    /// <summary>The base pack with the overlay applied, ready to compile. Throws OverlayException listing everything that would loosen the guide.</summary>
    public static CompiledGuide Apply(RulePack pack, GuideOverlay overlay)
    {
        var problems = new List<string>();
        if (!string.Equals(overlay.Guide, pack.Guide, StringComparison.Ordinal)) problems.Add($"The overlay is for {overlay.Guide}, not {pack.Guide}.");
        // named code lists may only shrink
        var lists = new Dictionary<string, HashSet<string>>(pack.CodeLists, StringComparer.Ordinal);
        foreach (var (name, codes) in overlay.Rules.CodeLists)
        {
            if (!pack.CodeLists.TryGetValue(name, out var baseCodes)) { problems.Add($"Code list {name} is not in {pack.Guide}; an overlay can only narrow existing lists."); continue; }
            var extra = codes.Except(baseCodes).ToList();
            if (extra.Count > 0) problems.Add($"Code list {name}: {string.Join(", ", extra.Take(10))} would be allowed although the guide does not allow it. An overlay can only remove codes.");
            lists[name] = codes;
        }
        var used = new HashSet<OverlayElement>();
        var items = Rebuild(pack.Items, "", pack, overlay, lists, problems, used);
        foreach (var e in overlay.Elements.Where(e => !used.Contains(e)))
            problems.Add($"{e.Path}: no such segment in {pack.Guide}. Use the loop path shown on the Guides page, for example 2300/CLM/05-1.");
        var merged = new RulePack
        {
            Guide = pack.Guide, Standard = pack.Standard, Version = pack.Version, Set = pack.Set, FunctionalId = pack.FunctionalId, Title = pack.Title,
            Status = pack.Status, Source = pack.Source, Covered = pack.Covered, NotCovered = pack.NotCovered, CodeLists = lists,
            ExternalCodeLists = pack.ExternalCodeLists, SegmentDefs = pack.SegmentDefs, Items = items, Rules = pack.Rules
        };
        var dup = overlay.Rules.Rules.Select(r => r.Id).Intersect(pack.Rules.Select(r => r.Id)).ToList();
        if (dup.Count > 0) problems.Add("Rule id(s) already used by the guide: " + string.Join(", ", dup) + ".");
        CompiledGuide? compiled = null;
        try { compiled = new CompiledGuide(merged, overlay.Rules); }
        catch (ArgumentException ex) { problems.Add(ex.Message); }
        if (problems.Count > 0) throw new OverlayException(problems);
        return compiled!;
    }

    private static List<PackItem> Rebuild(List<PackItem> items, string prefix, RulePack pack, GuideOverlay overlay, Dictionary<string, HashSet<string>> lists, List<string> problems, HashSet<OverlayElement> used)
    {
        var list = new List<PackItem>(items.Count);
        var seenSeg = new HashSet<string>(StringComparer.Ordinal);
        foreach (var it in items)
        {
            if (it.IsLoop)
            {
                var path = prefix + it.Loop;
                list.Add(Copy(it, Rebuild(it.Items, path + "/", pack, overlay, lists, problems, used), it.Elements));
                continue;
            }
            var segPath = prefix + it.Seg;
            // the first slot of a segment in a loop is the one a path names (as for rules); the path may leave out leading loops
            var mine = seenSeg.Add(it.Seg!) ? overlay.Elements.Where(e => EndsWithPath(segPath, PathRx.Match(e.Path).Groups["seg"].Value)).ToList() : [];
            if (mine.Count == 0) { list.Add(it); continue; }
            var els = it.Elements.ToList();
            foreach (var oe in mine)
            {
                used.Add(oe);
                var m = PathRx.Match(oe.Path);
                var pos = int.Parse(m.Groups["pos"].Value, CultureInfo.InvariantCulture);
                var sub = m.Groups["sub"].Success ? int.Parse(m.Groups["sub"].Value, CultureInfo.InvariantCulture) : 0;
                var i = els.FindIndex(x => x.Pos == pos && x.Sub == sub);
                var baseEl = i >= 0 ? els[i] : null;
                var tightened = Tighten(baseEl, oe, pos, sub, lists, problems);
                if (i >= 0) els[i] = tightened; else els.Add(tightened);
            }
            list.Add(Copy(it, it.Items, els));
        }
        return list;
    }

    private static bool EndsWithPath(string full, string tail) => full == tail || full.EndsWith("/" + tail, StringComparison.Ordinal);

    private static PackItem Copy(PackItem it, List<PackItem> children, List<PackElement> elements) => new()
    {
        Seg = it.Seg, Loop = it.Loop, Name = it.Name, Usage = it.Usage, Min = it.Min, Max = it.Max, Variant = it.Variant,
        Elements = elements, Syntax = it.Syntax, Hl = it.Hl, Items = children
    };

    private static PackElement Tighten(PackElement? b, OverlayElement o, int pos, int sub, Dictionary<string, HashSet<string>> lists, List<string> problems)
    {
        var where = o.Path;
        var baseUsage = b?.Usage ?? "S";
        var usage = o.Usage ?? baseUsage;
        if (baseUsage == "R" && usage != "R") problems.Add($"{where}: the guide requires this element; an overlay cannot make it {(usage == "N" ? "not used" : "optional")}.");
        if (baseUsage == "N" && usage != "N") problems.Add($"{where}: the guide says this element is not used; an overlay cannot allow it.");
        // codes: what the guide allows (inline codes and the named list, both must hold)
        HashSet<string>? allowed = b?.Codes is { } bc ? [.. bc] : null;
        if (b?.CodeList is { } ln && lists.TryGetValue(ln, out var lc)) allowed = allowed is null ? [.. lc] : [.. allowed.Intersect(lc)];
        if (o.Codes is { } oc && allowed is not null && oc.Except(allowed).ToList() is { Count: > 0 } extra)
            problems.Add($"{where}: {string.Join(", ", extra.Take(10))} would be allowed although the guide does not allow it. An overlay can only remove codes.");
        if (o.MaxLength is { } omx && b?.MaxLength is { } bmx && omx > bmx) problems.Add($"{where}: the maximum length {omx} is longer than the guide's {bmx}.");
        if (o.MinLength is { } omn && b?.MinLength is { } bmn && omn < bmn) problems.Add($"{where}: the minimum length {omn} is shorter than the guide's {bmn}.");
        if (o.Check is { } ock && b?.Check is { } bck && ock != bck) problems.Add($"{where}: the guide already checks this as {bck}; an overlay cannot replace it.");
        Regex? rx = b?.Pattern;
        if (o.Pattern is { } op)
            // both must match: the guide's pattern stays, the overlay's comes on top
            rx = new Regex((b?.Pattern is { } bp ? "(?=" + bp + ")" : "") + "^(?:" + op + ")$", RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(50));
        return new PackElement
        {
            Pos = pos, Sub = sub, Ref = b?.Ref ?? 0, Name = b?.Name ?? "", Usage = usage,
            Codes = o.Codes ?? b?.Codes, CodeList = b?.CodeList, Check = o.Check ?? b?.Check, Pattern = rx,
            MinLength = o.MinLength is { } mn ? Math.Max(mn, b?.MinLength ?? 0) : b?.MinLength,
            MaxLength = o.MaxLength is { } mx ? Math.Min(mx, b?.MaxLength ?? int.MaxValue) : b?.MaxLength,
            RuleId = ElementRulePrefix + o.Path, Text = o.Text.Length > 0 ? o.Text : b?.Text
        };
    }
}
