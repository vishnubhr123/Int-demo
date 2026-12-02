using System.Reflection;

namespace Engine.Formats.X12;

public sealed record ElementDef(int Pos, string Code, string Type, bool Required, int Min, int Max, string Name);

public sealed class SegmentDef(string id, string name, List<ElementDef> elements)
{
    public string Id { get; } = id;
    public string Name { get; } = name;
    public List<ElementDef> Elements { get; } = elements;
}

public abstract class StructItem
{
    public bool Required { get; set; }
    /// <summary>int.MaxValue means unbounded.</summary>
    public int Max { get; set; } = 1;
    public abstract string Key { get; }
}

public sealed class SegItem(SegmentDef def) : StructItem
{
    public SegmentDef Def { get; } = def;
    public override string Key => Def.Id;
}

/// <summary>A repeating group. The first item is the trigger segment that starts each iteration.</summary>
public sealed class LoopItem(string id, List<StructItem> items) : StructItem
{
    public string Id { get; } = id;
    public List<StructItem> Items { get; } = items;
    public override string Key => Id;
}

public sealed class CountCheck(string totalElement, string countedSegment)
{
    public string TotalElement { get; } = totalElement;
    public string CountedSegment { get; } = countedSegment;
}

public sealed class TransactionSetDef(string code, string name, string functionalId, string version)
{
    public string Code { get; } = code;
    public string Name { get; } = name;
    public string FunctionalId { get; } = functionalId;
    public string Version { get; } = version;
    public List<StructItem> Items { get; } = new();
    public List<CountCheck> Checks { get; } = new();
}

/// <summary>
/// Schemas are plain text (see Schemas/*.txt) so a new transaction set is a data change, not new code.
/// Sets that have no schema still parse, convert and acknowledge in generic mode.
/// </summary>
public sealed class X12Schemas
{
    public Dictionary<string, SegmentDef> Segments { get; } = new(StringComparer.OrdinalIgnoreCase);
    public Dictionary<string, TransactionSetDef> Sets { get; } = new(StringComparer.OrdinalIgnoreCase);

    private static readonly Lazy<X12Schemas> DefaultLazy = new(() =>
    {
        var s = new X12Schemas();
        var asm = typeof(X12Schemas).Assembly;
        foreach (var name in asm.GetManifestResourceNames().Where(n => n.EndsWith("segments.txt")))
            using (var r = new StreamReader(asm.GetManifestResourceStream(name)!)) s.LoadSegments(r.ReadToEnd());
        foreach (var name in asm.GetManifestResourceNames().Where(n => n.EndsWith("sets.txt")))
            using (var r = new StreamReader(asm.GetManifestResourceStream(name)!)) s.LoadSets(r.ReadToEnd());
        return s;
    });

    public static X12Schemas Default => DefaultLazy.Value;

    public TransactionSetDef? Set(string code) => Sets.GetValueOrDefault(code);
    public SegmentDef? Segment(string id) => Segments.GetValueOrDefault(id);

    /// <summary>Format: ID|Name|01:TYPE:M|O|X:min:max:Element name;02:...</summary>
    public void LoadSegments(string text)
    {
        foreach (var raw in text.Split('\n'))
        {
            var line = raw.Trim();
            if (line.Length == 0 || line[0] == '#') continue;
            var parts = line.Split('|');
            var id = parts[0].Trim();
            var els = new List<ElementDef>();
            if (parts.Length > 2)
                foreach (var e in parts[2].Split(';', StringSplitOptions.RemoveEmptyEntries))
                {
                    var f = e.Split(':');
                    var pos = int.Parse(f[0]);
                    els.Add(new ElementDef(pos, id + pos.ToString("00"), f[1], f[2] == "M", int.Parse(f[3]), int.Parse(f[4]), f.Length > 5 ? f[5] : ""));
                }
            Segments[id] = new SegmentDef(id, parts.Length > 1 ? parts[1].Trim() : id, els);
        }
    }

    /// <summary>
    /// SET 810|Invoice|IN|004010, then lines "SEG M|O max" and "LOOP SEG M|O max" ... "END", and "CHECK CTT01 COUNT IT1".
    /// </summary>
    public void LoadSets(string text)
    {
        TransactionSetDef? cur = null;
        var stack = new Stack<List<StructItem>>();
        var loops = new Stack<LoopItem>();
        foreach (var raw in text.Split('\n'))
        {
            var line = raw.Trim();
            if (line.Length == 0 || line[0] == '#') continue;
            var t = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (t[0] == "SET")
            {
                var h = line[4..].Split('|');
                cur = new TransactionSetDef(h[0].Trim(), h[1].Trim(), h[2].Trim(), h[3].Trim());
                Sets[cur.Code] = cur;
                stack.Clear(); loops.Clear();
                stack.Push(cur.Items);
            }
            else if (cur is null) continue;
            else if (t[0] == "END") { stack.Pop(); loops.Pop(); }
            else if (t[0] == "CHECK") cur.Checks.Add(new CountCheck(t[1], t[3]));
            else if (t[0] == "LOOP")
            {
                var items = new List<StructItem>();
                var loop = new LoopItem(t[1], items) { Required = t[2] == "M", Max = ParseMax(t[3]) };
                stack.Peek().Add(loop);
                stack.Push(items); loops.Push(loop);
            }
            else
            {
                var def = Segments.GetValueOrDefault(t[0]) ?? (Segments[t[0]] = new SegmentDef(t[0], t[0], new()));
                stack.Peek().Add(new SegItem(def) { Required = t[1] == "M", Max = ParseMax(t[2]) });
            }
        }
    }

    private static int ParseMax(string s) => s == ">1" || s == "*" ? int.MaxValue : int.Parse(s);
}
