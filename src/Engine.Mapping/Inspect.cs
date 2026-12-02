using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Engine.Formats.X12;

namespace Engine.Mapping;

public sealed class FieldNode
{
    /// <summary>Path with [] marking each repeating level, e.g. body.IT1[].IT1.IT102</summary>
    public string Path { get; set; } = "";
    public string Name { get; set; } = "";
    public string? Label { get; set; }
    /// <summary>object, array or value</summary>
    public string Kind { get; set; } = "value";
    public string? Sample { get; set; }
    public string? Type { get; set; }
    public bool Required { get; set; }
    public List<FieldNode> Children { get; set; } = new();
}

public sealed class Suggestion
{
    public string SourcePath { get; set; } = "";
    public string TargetPath { get; set; } = "";
    public double Confidence { get; set; }
    public string Reason { get; set; } = "";
}

public static class Inspect
{
    // ---------- tree from a sample ----------

    public static FieldNode TreeFromDocument(JsonNode doc, string format, X12Schemas? schemas = null)
    {
        schemas ??= X12Schemas.Default;
        var root = new FieldNode { Name = "(document)", Kind = "object" };
        Walk(doc, "", root, format, schemas);
        return root;
    }

    private static void Walk(JsonNode? n, string path, FieldNode into, string format, X12Schemas schemas)
    {
        if (n is JsonObject o)
        {
            foreach (var kv in o)
            {
                if (kv.Key.StartsWith('_')) continue;
                var p = path.Length == 0 ? kv.Key : path + "." + kv.Key;
                var label = format == "x12" ? X12Label(kv.Key, schemas) : null;
                if (kv.Value is JsonArray arr)
                {
                    var node = new FieldNode { Path = p + "[]", Name = kv.Key, Label = label, Kind = "array" };
                    var merged = MergeItems(arr);
                    Walk(merged, p + "[]", node, format, schemas);
                    into.Children.Add(node);
                }
                else if (kv.Value is JsonObject)
                {
                    var node = new FieldNode { Path = p, Name = kv.Key, Label = label, Kind = "object" };
                    Walk(kv.Value, p, node, format, schemas);
                    into.Children.Add(node);
                }
                else
                {
                    var (type, req, name) = X12Element(kv.Key, schemas, format);
                    into.Children.Add(new FieldNode
                    {
                        Path = p, Name = kv.Key, Label = name ?? label, Kind = "value", Sample = PathEval.Scalar(kv.Value), Type = type, Required = req
                    });
                }
            }
        }
        else if (n is JsonValue v && into.Children.Count == 0 && path.EndsWith("[]"))
        {
            into.Children.Add(new FieldNode { Path = path + ".value", Name = "value", Kind = "value", Sample = PathEval.Scalar(v) });
        }
    }

    /// <summary>Union of the shapes of all items so a sample with several rows shows every field.</summary>
    private static JsonNode MergeItems(JsonArray arr)
    {
        if (arr.All(x => x is JsonValue)) return arr.FirstOrDefault() ?? JsonValue.Create("")!;
        var merged = new JsonObject();
        foreach (var item in arr.Take(50))
        {
            if (item is not JsonObject o) continue;
            foreach (var kv in o)
            {
                if (!merged.ContainsKey(kv.Key)) merged[kv.Key] = kv.Value?.DeepClone();
                else if (merged[kv.Key] is JsonObject mo && kv.Value is JsonObject io)
                    foreach (var k2 in io) if (!mo.ContainsKey(k2.Key)) mo[k2.Key] = k2.Value?.DeepClone();
                else if (merged[kv.Key] is JsonArray ma && kv.Value is JsonArray ia && ma.Count == 0) foreach (var x in ia) ma.Add(x?.DeepClone());
            }
        }
        return merged;
    }

    private static readonly Regex ElementKey = new(@"^([A-Z][A-Z0-9]{1,2})(\d{2})$", RegexOptions.Compiled);

    private static string? X12Label(string key, X12Schemas schemas)
    {
        if (key is "ISA" or "GS" or "ST" or "SE" or "GE" or "IEA" or "BIG") { }
        return schemas.Segment(key)?.Name;
    }

    private static (string? Type, bool Req, string? Name) X12Element(string key, X12Schemas schemas, string format)
    {
        if (format != "x12") return (null, false, null);
        var m = ElementKey.Match(key);
        if (!m.Success) return (null, false, null);
        var seg = schemas.Segment(m.Groups[1].Value);
        var e = seg?.Elements.FirstOrDefault(x => x.Pos == int.Parse(m.Groups[2].Value));
        return e is null ? (null, false, null) : (e.Type, e.Required, e.Name);
    }

    // ---------- skeleton for an X12 target ----------

    public static FieldNode X12Skeleton(string setId, X12Schemas? schemas = null)
    {
        schemas ??= X12Schemas.Default;
        var def = schemas.Set(setId) ?? throw new FormatException2($"No schema for transaction set {setId}. Use a sample file to build the target instead.");
        var root = new FieldNode { Name = $"{def.Code} {def.Name}", Kind = "object" };
        AddItems(def.Items, "", root);
        return root;
    }

    private static void AddItems(List<StructItem> items, string path, FieldNode into)
    {
        foreach (var it in items)
        {
            var p = path.Length == 0 ? it.Key : path + "." + it.Key;
            var repeats = it.Max > 1;
            if (it is SegItem si)
            {
                var node = new FieldNode { Path = repeats ? p + "[]" : p, Name = si.Key, Label = si.Def.Name, Kind = repeats ? "array" : "object", Required = it.Required };
                foreach (var e in si.Def.Elements)
                    node.Children.Add(new FieldNode { Path = node.Path + "." + e.Code, Name = e.Code, Label = e.Name, Type = e.Type, Required = e.Required });
                into.Children.Add(node);
            }
            else if (it is LoopItem li)
            {
                var node = new FieldNode { Path = p + "[]", Name = li.Id, Label = "Loop " + li.Id, Kind = "array", Required = it.Required };
                AddItems(li.Items, p + "[]", node);
                into.Children.Add(node);
            }
        }
    }

    // ---------- suggestions ----------

    private static readonly Dictionary<string, string> Synonyms = new()
    {
        ["inv"] = "invoice", ["no"] = "number", ["num"] = "number", ["nbr"] = "number", ["id"] = "id", ["qty"] = "quantity", ["quan"] = "quantity",
        ["dt"] = "date", ["amt"] = "amount", ["uom"] = "unit", ["desc"] = "description", ["descr"] = "description", ["po"] = "purchaseorder",
        ["sku"] = "product", ["upc"] = "product", ["item"] = "product", ["zip"] = "postal", ["postcode"] = "postal", ["st"] = "state", ["addr"] = "address",
        ["cust"] = "customer", ["vendor"] = "supplier", ["total"] = "total", ["tot"] = "total", ["price"] = "price", ["cost"] = "price",
    };

    private static List<string> Tokens(string name)
    {
        var s = Regex.Replace(name, "([a-z])([A-Z])", "$1 $2");
        s = Regex.Replace(s, @"[^A-Za-z0-9]+", " ").ToLowerInvariant();
        return s.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(t => Synonyms.GetValueOrDefault(t, t)).Where(t => t.Length > 0).ToList();
    }

    public static List<Suggestion> Suggest(FieldNode source, FieldNode target)
    {
        var src = Leaves(source).ToList();
        var result = new List<Suggestion>();
        var used = new HashSet<string>();
        foreach (var t in Leaves(target))
        {
            var tt = Tokens(t.Label ?? t.Name).Concat(Tokens(t.Name)).Distinct().ToList();
            if (tt.Count == 0) continue;
            FieldNode? best = null; double bestScore = 0; string why = "";
            foreach (var s in src)
            {
                var st = Tokens(s.Label ?? s.Name).Concat(Tokens(s.Name)).Distinct().ToList();
                if (st.Count == 0) continue;
                var common = tt.Intersect(st).Count();
                if (common == 0) continue;
                var score = 0.6 * common / tt.Count + 0.4 * common / st.Count;
                score -= 0.15 * Math.Abs(DepthOf(s.Path) - DepthOf(t.Path));
                if (string.Equals(s.Name, t.Name, StringComparison.OrdinalIgnoreCase)) score += 0.5;
                if (s.Type is not null && t.Type is not null && s.Type == t.Type) score += 0.1;
                if (LooksSame(s.Sample, t.Sample)) score += 0.15;
                if (score > bestScore) { bestScore = score; best = s; why = $"matching words: {string.Join(", ", tt.Intersect(st))}"; }
            }
            if (best is not null && bestScore >= 0.5 && used.Add(t.Path + "<-" + best.Path))
                result.Add(new Suggestion { SourcePath = best.Path, TargetPath = t.Path, Confidence = Math.Round(Math.Min(bestScore, 1.0), 2), Reason = why });
        }
        return result.OrderByDescending(r => r.Confidence).ToList();
    }

    private static int DepthOf(string path) => path.Split("[]").Length - 1;

    private static bool LooksSame(string? a, string? b)
    {
        if (a is null || b is null) return false;
        static string Shape(string x) => Regex.Replace(Regex.Replace(x, "[0-9]", "9"), "[A-Za-z]", "a");
        return Shape(a) == Shape(b);
    }

    public static IEnumerable<FieldNode> Leaves(FieldNode n)
    {
        if (n.Kind == "value") { yield return n; yield break; }
        foreach (var c in n.Children) foreach (var l in Leaves(c)) yield return l;
    }

    /// <summary>Builds a draft mapping from suggestions, grouping repeating fields.</summary>
    public static MappingDef Draft(MappingDef baseDef, IEnumerable<Suggestion> suggestions, FieldNode? sourceTree = null)
    {
        var m = new MappingDef { SourceFormat = baseDef.SourceFormat, TargetFormat = baseDef.TargetFormat, Source = baseDef.Source, Target = baseDef.Target, Lookups = baseDef.Lookups };
        foreach (var s in suggestions) AddPair(m, s.SourcePath, s.TargetPath, sourceTree);
        return m;
    }

    /// <summary>Adds one source-to-target link, creating repeat groups from the [] markers in the paths.</summary>
    public static void AddPair(MappingDef m, string sourcePath, string targetPath, FieldNode? sourceTree = null)
    {
        var sp = sourcePath.Split("[]");
        var tp = targetPath.Split("[]");
        var sArr = sp.Take(sp.Length - 1).ToList();
        var tArr = tp.Take(tp.Length - 1).ToList();
        var sLeaf = sp[^1].TrimStart('.');
        var tLeaf = tp[^1].TrimStart('.');
        var rules = m.Rules;
        var groups = m.Groups;
        var depth = Math.Max(sArr.Count, tArr.Count);
        for (var i = 0; i < depth; i++)
        {
            var sSeg = i < sArr.Count ? sArr[i].TrimStart('.') : "";
            var tSeg = i < tArr.Count ? tArr[i].TrimStart('.') : "";
            var g = groups.FirstOrDefault(x => x.SourcePath == sSeg && x.TargetPath == tSeg);
            if (g is null) { g = new RepeatGroup { SourcePath = sSeg, TargetPath = tSeg }; groups.Add(g); }
            rules = g.Rules;
            groups = g.Groups;
        }
        if (rules.Any(r => r.Target == tLeaf && r.Sources.SequenceEqual([sLeaf]))) return;
        rules.Add(new MapRule { Target = tLeaf, Sources = [sLeaf] });
    }

    // ---------- plain-English explanation ----------

    public static List<string> Explain(MappingDef m)
    {
        var lines = new List<string> { $"This mapping reads {m.SourceFormat.ToUpperInvariant()} and writes {m.TargetFormat.ToUpperInvariant()}." };
        void Rules(IEnumerable<MapRule> rules, string indent)
        {
            foreach (var r in rules)
            {
                var src = r.Constant is not null && r.Sources.Count == 0 ? $"the fixed value \"{r.Constant}\"" : string.Join(" and ", r.Sources.Select(s => $"\"{s}\""));
                var sb = new System.Text.StringBuilder($"{indent}Set \"{r.Target}\" from {src}");
                if (r.Sources.Count > 1) sb.Append($" joined with \"{r.Join}\"");
                if (r.Steps.Count > 0) sb.Append(": " + string.Join(", then ", r.Steps.Select(Steps.Describe)));
                if (r.Default is not null) sb.Append($". If empty, use \"{r.Default}\"");
                if (r.When is not null) sb.Append($". Only when \"{r.When.Source}\" {r.When.Op} \"{r.When.Value}\"");
                lines.Add(sb.Append('.').ToString());
            }
        }
        void Groups(IEnumerable<RepeatGroup> groups, string indent)
        {
            foreach (var g in groups)
            {
                lines.Add($"{indent}For every \"{g.SourcePath}\" in the input, create one item in \"{(g.TargetPath.Length == 0 ? "the current record" : g.TargetPath)}\":");
                Rules(g.Rules, indent + "  ");
                Groups(g.Groups, indent + "  ");
            }
        }
        Rules(m.Rules, "");
        Groups(m.Groups, "");
        if (m.Lookups.Count > 0) lines.Add($"Lookup tables used: {string.Join(", ", m.Lookups.Keys)}.");
        return lines;
    }
}
