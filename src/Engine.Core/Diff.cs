using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
namespace Engine.Core;
/// <summary>Line differences between two texts (longest common subsequence), for version and release diffs.</summary>
public static class LineDiff
{
    public sealed record Line(char Kind, string Text);   // ' ' same, '-' removed, '+' added
    public static List<Line> Compute(string a, string b)
    {
        var x = a.Replace("\r\n", "\n").Split('\n'); var y = b.Replace("\r\n", "\n").Split('\n');
        // trim the common start and end, so large files with a small change stay cheap
        int s = 0; while (s < x.Length && s < y.Length && x[s] == y[s]) s++;
        int e = 0; while (e < x.Length - s && e < y.Length - s && x[^(e + 1)] == y[^(e + 1)]) e++;
        var res = x.Take(s).Select(t => new Line(' ', t)).ToList();
        var xm = x[s..(x.Length - e)]; var ym = y[s..(y.Length - e)];
        if ((long)xm.Length * ym.Length > 4_000_000) { res.AddRange(xm.Select(t => new Line('-', t))); res.AddRange(ym.Select(t => new Line('+', t))); }
        else
        {
            var L = new int[xm.Length + 1, ym.Length + 1];
            for (var i = xm.Length - 1; i >= 0; i--) for (var j = ym.Length - 1; j >= 0; j--) L[i, j] = xm[i] == ym[j] ? L[i + 1, j + 1] + 1 : Math.Max(L[i + 1, j], L[i, j + 1]);
            int p = 0, q = 0;
            while (p < xm.Length && q < ym.Length)
            {
                if (xm[p] == ym[q]) { res.Add(new(' ', xm[p])); p++; q++; }
                else if (L[p + 1, q] >= L[p, q + 1]) res.Add(new('-', xm[p++]));
                else res.Add(new('+', ym[q++]));
            }
            while (p < xm.Length) res.Add(new('-', xm[p++]));
            while (q < ym.Length) res.Add(new('+', ym[q++]));
        }
        res.AddRange(x[(x.Length - e)..].Select(t => new Line(' ', t)));
        return res;
    }
    public static bool Same(string a, string b) => a.Replace("\r\n", "\n") == b.Replace("\r\n", "\n");
}

/// <summary>Stable JSON: keys sorted, two-space indent, LF line endings. The same content always gives the same text (Git, hashes).</summary>
public static class StableJson
{
    public static string Write(JsonNode? node)
    {
        var sorted = Sort(node);
        return (sorted?.ToJsonString(new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }) ?? "null").Replace("\r\n", "\n") + "\n";
    }
    public static string Write(string json) => Write(JsonNode.Parse(json));
    public static string Write<T>(T value, JsonSerializerOptions? o = null) => Write(JsonSerializer.SerializeToNode(value, o ?? new JsonSerializerOptions(JsonSerializerDefaults.Web)));
    private static JsonNode? Sort(JsonNode? n) => n switch
    {
        JsonObject o => new JsonObject(o.OrderBy(kv => kv.Key, StringComparer.Ordinal).Select(kv => KeyValuePair.Create(kv.Key, Sort(kv.Value)))),
        JsonArray a => new JsonArray(a.Select(Sort).ToArray()),
        null => null,
        _ => n.DeepClone()
    };
    public static string Hash(string text) => Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(text.Replace("\r\n", "\n")))).ToLowerInvariant()[..16];
}
