using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Engine.Mapping;

public sealed class Ctx
{
    public JsonNode? Node { get; init; }
    public Ctx? Parent { get; init; }
    public Ctx Root { get; set; } = null!;
    public int Index { get; init; } = 1;
    public int Count { get; init; } = 1;

    public static Ctx ForRoot(JsonNode? node)
    {
        var c = new Ctx { Node = node };
        c.Root = c;
        return c;
    }

    public Ctx Child(JsonNode? node, int index, int count) => new() { Node = node, Parent = this, Root = Root, Index = index, Count = count };
}

/// <summary>Dotted paths with optional [n] or [*]. Arrays met in the middle of a path are walked automatically.</summary>
public static class PathEval
{
    private static readonly Regex Seg = new(@"^(?<name>[^\[\]]+)(\[(?<idx>\*|\d+)\])?$", RegexOptions.Compiled);

    public static List<JsonNode?> Select(Ctx ctx, string path)
    {
        var p = path.Trim();
        while (p.StartsWith("^.")) { ctx = ctx.Parent ?? ctx; p = p[2..]; }
        if (p.StartsWith("$root.")) { ctx = ctx.Root; p = p[6..]; }
        else if (p == "$root") return [ctx.Root.Node];
        if (p.Length == 0 || p == ".") return Flatten([ctx.Node]);

        var cur = new List<JsonNode?> { ctx.Node };
        foreach (var raw in p.Split('.'))
        {
            var m = Seg.Match(raw);
            if (!m.Success) return [];
            var name = m.Groups["name"].Value;
            var idx = m.Groups["idx"].Success ? m.Groups["idx"].Value : null;
            var next = new List<JsonNode?>();
            foreach (var n in cur)
                foreach (var item in n is JsonArray a ? a.ToList() : [n])
                {
                    // HL7 style: a field without components is a plain value, so ".1" on it means the value itself
                    if (item is JsonValue && name == "1" && idx is null) { next.Add(item); continue; }
                    if (item is not JsonObject o || !o.TryGetPropertyValue(name, out var v) || v is null) continue;
                    if (idx is null) next.Add(v);
                    else if (v is JsonArray arr)
                    {
                        if (idx == "*") next.AddRange(arr);
                        else if (int.Parse(idx) < arr.Count) next.Add(arr[int.Parse(idx)]);
                    }
                    else if (idx is "*" or "0") next.Add(v);
                }
            cur = next;
            if (cur.Count == 0) break;
        }
        return Flatten(cur);
    }

    private static List<JsonNode?> Flatten(List<JsonNode?> nodes)
    {
        var r = new List<JsonNode?>();
        foreach (var n in nodes)
            if (n is JsonArray a) r.AddRange(a); else r.Add(n);
        return r;
    }

    public static string? Scalar(JsonNode? n) => n switch
    {
        null => null,
        JsonValue v => v.TryGetValue<string>(out var s) ? s : v.ToString(),
        _ => null
    };

    public static string? FirstScalar(Ctx ctx, string path) => Select(ctx, path).Select(Scalar).FirstOrDefault(s => s is not null);

    // ---------- writing ----------

    public static void Set(JsonObject target, string path, JsonNode? value)
    {
        var parts = path.Split('.');
        JsonNode cur = target;
        for (var i = 0; i < parts.Length; i++)
        {
            var m = Seg.Match(parts[i].Replace("[]", ""));
            if (!m.Success) throw new ArgumentException($"Invalid target path '{path}'.");
            var name = m.Groups["name"].Value;
            var idx = m.Groups["idx"].Success && m.Groups["idx"].Value != "*" ? int.Parse(m.Groups["idx"].Value) : (int?)null;
            var last = i == parts.Length - 1;
            var o = (JsonObject)cur;
            if (idx is null)
            {
                if (last) { o[name] = value; return; }
                cur = o[name] as JsonObject ?? (JsonObject)(o[name] = new JsonObject())!;
            }
            else
            {
                var arr = o[name] as JsonArray ?? (JsonArray)(o[name] = new JsonArray())!;
                while (arr.Count <= idx) arr.Add(last ? null : new JsonObject());
                if (last) { arr[idx.Value] = value; return; }
                cur = arr[idx.Value] as JsonObject ?? (JsonObject)(arr[idx.Value] = new JsonObject())!;
            }
        }
    }

    /// <summary>Appends a node to the array at path (creating it).</summary>
    public static void Append(JsonObject target, string path, JsonNode? item)
    {
        var parts = path.Split('.');
        JsonObject o = target;
        for (var i = 0; i < parts.Length - 1; i++)
            o = o[parts[i]] as JsonObject ?? (JsonObject)(o[parts[i]] = new JsonObject())!;
        var name = parts[^1].Replace("[]", "");
        var arr = o[name] as JsonArray ?? (JsonArray)(o[name] = new JsonArray())!;
        arr.Add(item);
    }
}
