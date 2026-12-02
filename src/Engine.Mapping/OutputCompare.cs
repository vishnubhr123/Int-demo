using System.Text.Json.Nodes;
using Engine.Formats.X12;

namespace Engine.Mapping;

/// <summary>Compares a mapping's actual output with the expected text from a saved test, ignoring values that change every run.</summary>
public static class OutputCompare
{
    public static bool Equal(string expected, string actual) => Normalize(expected) == Normalize(actual);

    public static string Normalize(string text)
    {
        var t = text.Trim();
        if (t.StartsWith("ISA")) return NormalizeX12(t);
        if (t.StartsWith('{') || t.StartsWith('['))
        {
            try { return Sort(JsonNode.Parse(t)).ToJsonString(); } catch (System.Text.Json.JsonException) { }
        }
        return string.Join("\n", t.Replace("\r\n", "\n").Split('\n').Select(l => l.TrimEnd()));
    }

    private static JsonNode? Sort(JsonNode? n)
    {
        switch (n)
        {
            case JsonObject o:
                var r = new JsonObject();
                foreach (var kv in o.OrderBy(k => k.Key, StringComparer.Ordinal)) r[kv.Key] = Sort(kv.Value);
                return r;
            case JsonArray a: return new JsonArray(a.Select(Sort).ToArray());
            case JsonValue v when v.TryGetValue<decimal>(out var d): return JsonValue.Create(d / 1.000000000000000000000000000m);
            default: return n?.DeepClone();
        }
    }

    private static string NormalizeX12(string text)
    {
        try
        {
            var ics = X12Parser.Parse(text);
            var sb = new System.Text.StringBuilder();
            foreach (var ic in ics)
            {
                void Blank(X12Segment s, params int[] pos) { foreach (var p in pos) if (p <= s.Elements.Count) s.Elements[p - 1] = "#"; }
                Blank(ic.Isa, 9, 10, 13);
                if (ic.Iea is not null) Blank(ic.Iea, 2);
                foreach (var g in ic.Groups)
                {
                    Blank(g.Gs, 4, 5, 6);
                    if (g.Ge is not null) Blank(g.Ge, 2);
                }
                var segs = new List<X12Segment> { ic.Isa };
                foreach (var g in ic.Groups) { segs.Add(g.Gs); foreach (var t in g.Transactions) { segs.Add(t.St); segs.AddRange(t.Body); if (t.Se is not null) segs.Add(t.Se); } if (g.Ge is not null) segs.Add(g.Ge); }
                if (ic.Iea is not null) segs.Add(ic.Iea);
                sb.Append(X12Json.Render(segs, ic.Delimiters, false));
            }
            return sb.ToString();
        }
        catch (X12ParseException) { return text.Trim(); }
    }
}
