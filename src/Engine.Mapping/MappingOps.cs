namespace Engine.Mapping;

/// <summary>One line in the visual mapper: full source path(s) to a full target path, with its settings.</summary>
public sealed class LinkView
{
    public string Id { get; set; } = "";
    /// <summary>Full paths such as body.IT1[].IT1.IT102, or special values such as $index, $now:yyyyMMdd, $const:text.</summary>
    public List<string> Sources { get; set; } = new();
    public string Target { get; set; } = "";
    public string? Constant { get; set; }
    public string Join { get; set; } = "";
    public List<Step> Steps { get; set; } = new();
    public string? Default { get; set; }
    public Condition? When { get; set; }
    public string? Note { get; set; }
    /// <summary>Plain-English sentence for this line.</summary>
    public string Summary { get; set; } = "";
}

/// <summary>Edits a mapping the way the visual mapper does: by links between full paths. Groups for repeating data are created and removed automatically.</summary>
public static class MappingOps
{
    // ---------------- read ----------------

    public static List<LinkView> Links(MappingDef def)
    {
        var list = new List<LinkView>();
        Walk(def.Rules, def.Groups, "", "", list);
        return list;
    }

    private static void Walk(List<MapRule> rules, List<RepeatGroup> groups, string sPrefix, string tPrefix, List<LinkView> output)
    {
        foreach (var r in rules)
        {
            var v = new LinkView
            {
                Id = r.Id,
                Target = Join(tPrefix, r.Target),
                Constant = r.Constant, Join = r.Join, Default = r.Default, Note = r.Note,
                Steps = r.Steps.Select(s => new Step { Op = s.Op, Args = new Dictionary<string, string>(s.Args) }).ToList(),
                Sources = r.Sources.Select(s => FullSource(s, sPrefix)).ToList(),
                When = r.When is null ? null : new Condition { Source = FullSource(r.When.Source, sPrefix), Op = r.When.Op, Value = r.When.Value }
            };
            v.Summary = Describe(v);
            output.Add(v);
        }
        foreach (var g in groups)
            Walk(g.Rules, g.Groups, Chain(sPrefix, g.SourcePath), Chain(tPrefix, g.TargetPath), output);
    }

    private static string Chain(string prefix, string seg)
    {
        if (string.IsNullOrEmpty(seg)) return prefix;
        return (prefix.Length == 0 ? seg : prefix + "." + seg) + "[]";
    }

    private static string Join(string prefix, string rel) => prefix.Length == 0 ? rel : prefix + "." + rel;

    private static string FullSource(string s, string prefix)
    {
        if (s.StartsWith('$') && !s.StartsWith("$root.")) return s;       // $index, $now:..., $const:...
        if (s.StartsWith("$root.")) return s[6..];
        return Join(prefix, s);
    }

    public static string Describe(LinkView v)
    {
        var src = v.Constant is not null && v.Sources.Count == 0 ? $"the fixed value \"{v.Constant}\"" : string.Join(" + ", v.Sources.Select(s => $"\"{s}\""));
        var text = $"\"{v.Target}\" = {src}";
        if (v.Steps.Count > 0) text += ", then " + string.Join(", then ", v.Steps.Select(Steps.Describe));
        if (v.Default is not null) text += $"; if empty use \"{v.Default}\"";
        if (v.When is not null) text += $"; only when \"{v.When.Source}\" {v.When.Op} \"{v.When.Value}\"";
        return text;
    }

    // ---------------- write ----------------

    public static MappingDef Clone(MappingDef def) => MappingDef.FromJson(def.ToJson());

    public static MappingDef Add(MappingDef def, LinkView link)
    {
        var d = Clone(def);
        Insert(d, link);
        return d;
    }

    public static MappingDef AddMany(MappingDef def, IEnumerable<(string Source, string Target, List<Step>? Steps)> pairs)
    {
        var d = Clone(def);
        foreach (var (s, t, steps) in pairs)
        {
            if (Links(d).Any(l => l.Target == t && l.Sources.SequenceEqual([s]))) continue;
            Insert(d, new LinkView { Sources = [s], Target = t, Steps = steps ?? new() });
        }
        return d;
    }

    public static MappingDef Remove(MappingDef def, string id)
    {
        var d = Clone(def);
        if (!RemoveRule(d.Rules, d.Groups, id)) throw new ArgumentException("That line no longer exists.");
        return d;
    }

    public static MappingDef Update(MappingDef def, string id, LinkView next)
    {
        var d = Clone(def);
        var existing = Links(d).FirstOrDefault(l => l.Id == id) ?? throw new ArgumentException("That line no longer exists.");
        RemoveRule(d.Rules, d.Groups, id);
        next.Id = id;
        if (string.IsNullOrWhiteSpace(next.Target)) next.Target = existing.Target;
        Insert(d, next);
        return d;
    }

    private static bool RemoveRule(List<MapRule> rules, List<RepeatGroup> groups, string id)
    {
        var i = rules.FindIndex(r => r.Id == id);
        if (i >= 0) { rules.RemoveAt(i); return true; }
        foreach (var g in groups.ToList())
        {
            if (!RemoveRule(g.Rules, g.Groups, id)) continue;
            if (g.Rules.Count == 0 && g.Groups.Count == 0) groups.Remove(g);   // tidy up empty repeats
            return true;
        }
        return false;
    }

    private static string[] Split(string path) => path.Split("[]");

    private static void Insert(MappingDef d, LinkView v)
    {
        if (string.IsNullOrWhiteSpace(v.Target)) throw new ArgumentException("Choose a target field.");
        var first = v.Sources.FirstOrDefault(s => !s.StartsWith('$'));
        var sParts = first is null ? [""] : Split(first);
        var tParts = Split(v.Target);
        var sChain = sParts.Take(sParts.Length - 1).Select(x => x.TrimStart('.')).ToList();
        var tChain = tParts.Take(tParts.Length - 1).Select(x => x.TrimStart('.')).ToList();
        var depth = Math.Max(sChain.Count, tChain.Count);

        var rules = d.Rules; var groups = d.Groups;
        var usedSource = new List<string>();
        for (var i = 0; i < depth; i++)
        {
            var sSeg = i < sChain.Count ? sChain[i] : "";
            var tSeg = i < tChain.Count ? tChain[i] : "";
            var g = groups.FirstOrDefault(x => x.SourcePath == sSeg && x.TargetPath == tSeg);
            // a field from outside any list, written into a list: join the list that already exists for that target
            if (g is null && sSeg.Length == 0 && tSeg.Length > 0)
                g = groups.OrderByDescending(x => x.SourcePath.Length).FirstOrDefault(x => x.TargetPath == tSeg);
            if (g is null) { g = new RepeatGroup { SourcePath = sSeg, TargetPath = tSeg }; groups.Add(g); }
            if (g.SourcePath.Length > 0) usedSource.Add(g.SourcePath);
            rules = g.Rules; groups = g.Groups;
        }

        string Rel(string src)
        {
            if (src.StartsWith('$')) return src;
            var p = Split(src);
            var chain = p.Take(p.Length - 1).Select(x => x.TrimStart('.')).ToList();
            var leaf = p[^1].TrimStart('.');
            if (chain.SequenceEqual(usedSource)) return leaf;
            if (chain.Count == 0) return depth == 0 ? leaf : "$root." + leaf;
            throw new ArgumentException($"\"{src}\" is in a different repeating list than the first field. Combine fields only from the same list, or from outside any list.");
        }

        rules.Add(new MapRule
        {
            Id = string.IsNullOrEmpty(v.Id) ? Guid.NewGuid().ToString("N")[..8] : v.Id,
            Target = tParts[^1].TrimStart('.'),
            Sources = v.Sources.Select(Rel).ToList(),
            Constant = v.Constant, Join = v.Join ?? "", Default = v.Default, Note = v.Note,
            Steps = v.Steps,
            When = v.When is null ? null : new Condition { Source = Rel(v.When.Source), Op = v.When.Op, Value = v.When.Value }
        });
    }
}
