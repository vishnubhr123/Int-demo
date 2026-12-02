using System.Globalization;
using System.Text.RegularExpressions;
using System.Text.Json.Nodes;
using Engine.Formats.X12;

namespace Engine.Mapping;

public sealed class MappingRunOptions
{
    public Func<int>? NextControl { get; set; }
    public X12Schemas? Schemas { get; set; }
    public DateTime? Now { get; set; }
}

public sealed class MappingResult
{
    public string Output { get; set; } = "";
    public List<JsonNode> Documents { get; set; } = new();
    public List<string> Warnings { get; set; } = new();
    public int InputDocuments { get; set; }
}

public static class MappingEngine
{
    /// <summary>Text in the source format to text in the target format.</summary>
    public static MappingResult Run(MappingDef m, string input, MappingRunOptions? run = null)
    {
        run ??= new MappingRunOptions();
        var errors = m.Validate();
        if (errors.Count > 0) throw new FormatException2("The mapping is not valid: " + string.Join(" ", errors));
        var docs = FormatIO.Parse(m.SourceFormat, input, m.Source, run.Schemas);
        var result = new MappingResult { InputDocuments = docs.Count };
        var sc = new StepContext { Lookups = m.Lookups, Now = run.Now ?? DateTime.UtcNow };
        foreach (var d in docs)
        {
            var target = Execute(m, d, sc, result.Warnings);
            if (m.TargetFormat == "x12" && target["setId"] is null) target["setId"] = m.Target.SetId;
            result.Documents.Add(target);
        }
        // X12 targets take the body only; wrap so Write sees { setId, body }
        var toWrite = m.TargetFormat == "x12"
            ? result.Documents.Select(t => (JsonNode)new JsonObject { ["setId"] = m.Target.SetId, ["body"] = ((JsonObject)t).DeepClone() }).ToList()
            : result.Documents;
        result.Output = FormatIO.Write(m.TargetFormat, toWrite, m.Target, run.NextControl, run.Schemas);
        return result;
    }

    /// <summary>Applies the rules to one parsed document.</summary>
    public static JsonObject Execute(MappingDef m, JsonNode source, StepContext sc, List<string>? warnings = null)
    {
        var target = new JsonObject();
        var ctx = Ctx.ForRoot(source);
        Apply(m.Rules, m.Groups, ctx, target, sc, warnings);
        return target;
    }

    private static void Apply(List<MapRule> rules, List<RepeatGroup> groups, Ctx ctx, JsonObject target, StepContext sc, List<string>? warnings)
    {
        foreach (var r in rules)
        {
            if (r.When is not null && !Evaluate(r.When, ctx)) continue;
            var v = EvaluateRule(r, ctx, sc, warnings);
            if (v is null) continue;
            PathEval.Set(target, r.Target, ToNode(v));
        }
        foreach (var g in groups)
        {
            var items = PathEval.Select(ctx, g.SourcePath).Where(n => n is not null).ToList();
            var idx = 0;
            foreach (var item in items)
            {
                idx++;
                var ic = ctx.Child(item, idx, items.Count);
                if (g.When is not null && !Evaluate(g.When, ic)) continue;
                var itemTarget = new JsonObject();
                Apply(g.Rules, g.Groups, ic, itemTarget, sc, warnings);
                if (string.IsNullOrWhiteSpace(g.TargetPath))
                    foreach (var kv in itemTarget.ToList()) { itemTarget.Remove(kv.Key); target[kv.Key] = kv.Value; }
                else PathEval.Append(target, g.TargetPath, itemTarget);
            }
        }
    }

    private static object? EvaluateRule(MapRule r, Ctx ctx, StepContext sc, List<string>? warnings)
    {
        object? value;
        if (r.Constant is not null && r.Sources.Count == 0) value = r.Constant;
        else
        {
            var parts = new List<string>();
            foreach (var s in r.Sources)
            {
                var v = Source(s, ctx, sc);
                if (!string.IsNullOrEmpty(v)) parts.Add(v);
            }
            value = parts.Count == 0 ? null : r.Sources.Count > 1 ? string.Join(r.Join, parts) : parts[0];
        }
        foreach (var step in r.Steps)
        {
            try { value = Steps.Apply(step, value, sc); }
            catch (Exception ex) when (ex is RegexMatchTimeoutException or ArgumentException)
            {
                warnings?.Add($"{r.Target}: step '{step.Op}' failed ({ex.Message}).");
            }
        }
        if (value is null || (value is string s2 && s2.Length == 0)) return r.Default;
        return value;
    }

    private static string? Source(string s, Ctx ctx, StepContext sc)
    {
        if (s == "$index") return ctx.Index.ToString();
        if (s == "$count") return ctx.Count.ToString();
        if (s.StartsWith("$count:")) return PathEval.Select(ctx, s[7..]).Count.ToString();
        if (s.StartsWith("$sum:")) return SumOf(ctx, s[5..]).ToString(CultureInfo.InvariantCulture);
        if (s.StartsWith("$sumproduct:"))
        {
            // $sumproduct:rows.qty|rows.price  = sum over the rows of qty * price
            var parts = s[12..].Split('|');
            var a = PathEval.Select(ctx, parts[0]).Select(PathEval.Scalar).Select(ToDec).ToList();
            var b = parts.Length > 1 ? PathEval.Select(ctx, parts[1]).Select(PathEval.Scalar).Select(ToDec).ToList() : a.Select(_ => 1m).ToList();
            return a.Zip(b, (x, y) => x * y).Sum().ToString(CultureInfo.InvariantCulture);
        }
        if (s == "$uuid") return Guid.NewGuid().ToString();
        if (s == "$now") return sc.Now.ToString("yyyy-MM-ddTHH:mm:ss");
        if (s.StartsWith("$now:")) return sc.Now.ToString(s[5..], CultureInfo.InvariantCulture);
        if (s.StartsWith("$const:")) return s[7..];
        return PathEval.FirstScalar(ctx, s);
    }

    private static decimal ToDec(string? s) => decimal.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var d) ? d : 0m;
    private static decimal SumOf(Ctx ctx, string path) => PathEval.Select(ctx, path).Select(PathEval.Scalar).Select(ToDec).Sum();

    private static JsonNode? ToNode(object v) => v switch
    {
        string s => JsonValue.Create(s),
        decimal d => JsonValue.Create(d),
        bool b => JsonValue.Create(b),
        _ => JsonValue.Create(v.ToString())
    };

    public static bool Evaluate(Condition c, Ctx ctx)
    {
        var vals = c.Source.StartsWith("$") ? [Source(c.Source, ctx, new StepContext())] : PathEval.Select(ctx, c.Source).Select(PathEval.Scalar).ToList();
        var v = vals.FirstOrDefault(x => x is not null) ?? "";
        switch (c.Op)
        {
            case "exists": return vals.Any(x => x is not null);
            case "empty": return v.Length == 0;
            case "notEmpty": return v.Length > 0;
            case "equals": return string.Equals(v, c.Value, StringComparison.OrdinalIgnoreCase);
            case "notEquals": return !string.Equals(v, c.Value, StringComparison.OrdinalIgnoreCase);
            case "contains": return v.Contains(c.Value, StringComparison.OrdinalIgnoreCase);
            case "startsWith": return v.StartsWith(c.Value, StringComparison.OrdinalIgnoreCase);
            case "endsWith": return v.EndsWith(c.Value, StringComparison.OrdinalIgnoreCase);
            case "matches": return Regex.IsMatch(v, c.Value, RegexOptions.None, TimeSpan.FromSeconds(1));
            case "gt": return Num(v, out var a) && Num(c.Value, out var b) && a > b;
            case "lt": return Num(v, out var a2) && Num(c.Value, out var b2) && a2 < b2;
            default: return false;
        }
    }

    private static bool Num(string s, out decimal d) => decimal.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out d);
}
