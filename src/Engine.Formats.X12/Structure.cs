using System.Text.Json.Nodes;

namespace Engine.Formats.X12;

/// <summary>Turns a flat segment list into a nested JSON tree using a transaction set schema, and back.</summary>
public static class X12Structure
{
    public const string Extra = "_extra";
    public const string GenericKey = "_segments";

    public static JsonObject SegmentToJson(X12Segment seg, SegmentDef? def, X12Delimiters d)
    {
        var o = new JsonObject();
        for (var i = 0; i < seg.Elements.Count; i++)
        {
            var v = seg.Elements[i];
            if (v.Length == 0) continue;
            var key = seg.Id + (i + 1).ToString("00");
            if (v.Contains(d.SubElement)) o[key] = new JsonArray(v.Split(d.SubElement).Select(x => (JsonNode?)JsonValue.Create(x)).ToArray());
            else o[key] = v;
        }
        return o;
    }

    public static X12Segment JsonToSegment(string id, JsonObject o, X12Delimiters d)
    {
        var els = new List<string>();
        foreach (var kv in o)
        {
            if (!kv.Key.StartsWith(id, StringComparison.Ordinal) || kv.Key.Length <= id.Length) continue;
            if (!int.TryParse(kv.Key.AsSpan(id.Length), out var n) || n < 1) continue;
            while (els.Count < n) els.Add("");
            els[n - 1] = kv.Value switch
            {
                JsonArray a => string.Join(d.SubElement, a.Select(x => x?.ToString() ?? "")),
                null => "",
                _ => kv.Value.ToString()
            };
        }
        return new X12Segment(id, els);
    }

    // ---------- segments -> JSON ----------

    public static JsonObject Build(TransactionSetDef? def, IList<X12Segment> body, X12Delimiters d, List<X12Issue>? issues = null)
    {
        if (def is null) return BuildGeneric(body, d);
        var pos = 0;
        var root = ParseLevel(def.Items, body, ref pos, null, d, issues, isTop: true);
        if (pos < body.Count)
        {
            var extra = new JsonArray();
            for (; pos < body.Count; pos++)
            {
                var s = body[pos];
                var j = SegmentToJson(s, null, d);
                j["id"] = s.Id;
                extra.Add(j);
            }
            root[Extra] = extra;
        }
        return root;
    }

    private static JsonObject BuildGeneric(IList<X12Segment> body, X12Delimiters d)
    {
        var arr = new JsonArray();
        foreach (var s in body)
        {
            var j = SegmentToJson(s, null, d);
            j["id"] = s.Id;
            arr.Add(j);
        }
        return new JsonObject { [GenericKey] = arr };
    }

    private static int FindItem(IReadOnlyList<StructItem> items, string id, int last)
    {
        for (var i = Math.Max(last, 0); i < items.Count; i++) if (Matches(items[i], id)) return i;
        for (var i = 0; i < Math.Min(last, items.Count); i++) if (Matches(items[i], id)) return i;
        return -1;
    }

    private static bool Matches(StructItem it, string id) => it.Key.Equals(id, StringComparison.Ordinal);

    private static JsonObject ParseLevel(List<StructItem> items, IList<X12Segment> segs, ref int pos, string? loopTrigger,
        X12Delimiters d, List<X12Issue>? issues, bool isTop)
    {
        var obj = new JsonObject();
        var counts = new int[items.Count];
        var last = -1;
        var firstInLoop = true;
        while (pos < segs.Count)
        {
            var s = segs[pos];
            if (!firstInLoop && loopTrigger is not null && s.Id == loopTrigger) break;
            var idx = FindItem(items, s.Id, last);
            if (idx < 0) break;
            var item = items[idx];
            if (idx < last && counts[idx] == 0 && !firstInLoop)
                issues?.Add(new X12Issue { Level = IssueLevel.Segment, Code = 2, IsError = false, SegmentId = s.Id, SegmentPosition = s.Position, Message = $"Segment {s.Id} appears out of the standard order." });
            // an item whose Max is used up cannot take more; let a later item of the same id (or the parent) take it
            if (counts[idx] >= item.Max)
            {
                issues?.Add(new X12Issue { Level = IssueLevel.Segment, Code = 5, SegmentId = s.Id, SegmentPosition = s.Position, Message = $"Segment {s.Id} occurs more than the {item.Max} time(s) allowed." });
                if (item is SegItem) { pos++; firstInLoop = false; continue; }
            }
            last = Math.Max(last, idx);
            counts[idx]++;
            if (item is SegItem si)
            {
                var j = SegmentToJson(s, si.Def, d);
                pos++;
                if (si.Max == 1) obj[si.Key] = j;
                else (obj[si.Key] as JsonArray ?? (JsonArray)(obj[si.Key] = new JsonArray())).Add(j);
            }
            else if (item is LoopItem li)
            {
                var iter = ParseLevel(li.Items, segs, ref pos, li.Id, d, issues, false);
                (obj[li.Key] as JsonArray ?? (JsonArray)(obj[li.Key] = new JsonArray())).Add(iter);
            }
            firstInLoop = false;
        }
        for (var i = 0; i < items.Count; i++)
            if (items[i].Required && counts[i] == 0)
            {
                var near = pos < segs.Count ? segs[pos].Position : (segs.Count > 0 ? segs[^1].Position + 1 : 2);
                issues?.Add(new X12Issue
                {
                    Level = IssueLevel.Segment, Code = 3, SegmentId = items[i].Key, SegmentPosition = near,
                    Message = $"Mandatory {(items[i] is LoopItem ? "loop" : "segment")} {items[i].Key} is missing."
                });
            }
        return obj;
    }

    // ---------- JSON -> segments ----------

    public static List<X12Segment> Flatten(TransactionSetDef? def, JsonObject body, X12Delimiters d)
    {
        var list = new List<X12Segment>();
        if (body[GenericKey] is JsonArray g)
        {
            foreach (var n in g)
                if (n is JsonObject o && o["id"]?.ToString() is { Length: > 0 } id) list.Add(JsonToSegment(id, o, d));
            return list;
        }
        if (def is null) throw new InvalidOperationException("No schema for this transaction set. Provide the generic _segments form.");
        FlattenLevel(def.Items, body, list, d);
        if (body[Extra] is JsonArray ex)
            foreach (var n in ex)
                if (n is JsonObject o && o["id"]?.ToString() is { Length: > 0 } id) list.Add(JsonToSegment(id, o, d));
        return list;
    }

    private static void FlattenLevel(List<StructItem> items, JsonObject obj, List<X12Segment> output, X12Delimiters d)
    {
        foreach (var item in items)
        {
            var node = obj[item.Key];
            if (node is null) continue;
            var seq = node is JsonArray a ? a.Select(x => x as JsonObject) : [node as JsonObject];
            foreach (var o in seq)
            {
                if (o is null) continue;
                if (item is SegItem si) output.Add(JsonToSegment(si.Key, o, d));
                else if (item is LoopItem li) FlattenLevel(li.Items, o, output, d);
            }
        }
    }
}
