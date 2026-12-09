using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Engine.Formats.Edifact;

/// <summary>A message guide (for example ORDERS in D.96A and D.01B): segments, segment groups, element rules and count checks.</summary>
public sealed class EdiGuide
{
    public string Message { get; init; } = "";
    public string Title { get; init; } = "";
    public HashSet<string> Versions { get; init; } = new(StringComparer.OrdinalIgnoreCase);
    public string Version { get; init; } = "";
    public string Source { get; init; } = "";
    public List<string> Covered { get; init; } = [];
    public List<string> NotCovered { get; init; } = [];
    public List<EdiItem> Items { get; init; } = [];
    public List<EdiCount> Counts { get; init; } = [];
    public string Id => $"{Message}@{Version}";
}
public sealed class EdiItem
{
    public string? Seg { get; init; }
    /// <summary>A segment group, named after its trigger segment (the first item), for example "LIN group".</summary>
    public string? Group { get; init; }
    public string Name { get; init; } = "";
    /// <summary>M mandatory, C conditional (optional), N not used in this guide.</summary>
    public string Status { get; init; } = "C";
    public int Max { get; init; } = 1;
    public List<EdiElement> Elements { get; init; } = [];
    public List<EdiItem> Items { get; init; } = [];
    public bool IsGroup => Group is not null;
    public string Trigger => IsGroup ? Items[0].Trigger : Seg!;
}
public sealed class EdiElement
{
    public int Pos { get; init; }
    public int Sub { get; init; }
    public string Name { get; init; } = "";
    public string Status { get; init; } = "C";
    public HashSet<string>? Codes { get; init; }
    /// <summary>n = numeric (decimal mark . or ,), a = letters, an = any.</summary>
    public string Format { get; init; } = "an";
    public int? MaxLength { get; init; }
    public Regex? Pattern { get; init; }
    /// <summary>dtm: the DTM value must fit its format code (102 = CCYYMMDD, 203 = CCYYMMDDHHMM, 204 = with seconds).</summary>
    public string? Check { get; init; }
}
/// <summary>A control count, for example CNT 2 (number of line items) = number of LIN groups.</summary>
public sealed class EdiCount
{
    public string Segment { get; init; } = "CNT";
    public string Qualifier { get; init; } = "2";
    public string Of { get; init; } = "LIN";
    public string Text { get; init; } = "";
}
/// <summary>One problem, with the CONTRL syntax error code (UN/ECE code list 0085).</summary>
public sealed record EdiIssue(string MessageRef, int SegmentPosition, string SegmentId, int Element, int Component, int Code, string Message, string GroupPath);

public static class EdiErrorCodes
{
    public const int InvalidValue = 12, Missing = 13, NotSupportedHere = 15, TooManyRepetitions = 35, TooManyGroupRepetitions = 36, InvalidCharacters = 37, TooLong = 39;
}

/// <summary>The EDIFACT guides shipped with NexBridge (embedded EdifactGuides/*.json).</summary>
public sealed class EdiGuideRegistry
{
    private readonly List<EdiGuide> _all = [];
    private static readonly Lazy<EdiGuideRegistry> DefaultLazy = new(() =>
    {
        var r = new EdiGuideRegistry();
        var asm = typeof(EdiGuideRegistry).Assembly;
        foreach (var name in asm.GetManifestResourceNames().Where(n => n.Contains(".EdifactGuides.") && n.EndsWith(".json")).OrderBy(n => n))
        {
            using var s = new StreamReader(asm.GetManifestResourceStream(name)!);
            r._all.Add(EdiGuideLoader.Load(s.ReadToEnd(), name));
        }
        return r;
    });
    public static EdiGuideRegistry Default => DefaultLazy.Value;
    public IReadOnlyList<EdiGuide> All => _all;
    /// <summary>The guide for a message: UNH02 type and version (for example ORDERS, D, 96A), or null.</summary>
    public EdiGuide? For(EdifactMessage m)
    {
        var parts = EdifactMessage.Split(m.Unh.E(2), ':');
        var version = string.Concat(parts.Skip(1).Take(2)).ToUpperInvariant();   // D + 96A
        return _all.FirstOrDefault(g => g.Message.Equals(m.Type, StringComparison.OrdinalIgnoreCase) && g.Versions.Contains(version));
    }
}

public static class EdiGuideLoader
{
    public static EdiGuide Load(string json, string file)
    {
        var o = JsonNode.Parse(json, documentOptions: new JsonDocumentOptions { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true }) as JsonObject
                ?? throw new FormatException($"{file}: the guide must be a JSON object.");
        string S(JsonObject x, string k, string def = "") => x[k]?.GetValue<string>() ?? def;
        List<string> L(JsonNode? n) => n is JsonArray a ? a.Select(v => v!.GetValue<string>()).ToList() : [];
        List<EdiItem> Items(JsonArray a, string path) => a.Select((n, i) => Item(n as JsonObject ?? throw new FormatException($"{file}: {path}[{i}] must be an object."), $"{path}[{i}]")).ToList();
        EdiItem Item(JsonObject x, string path)
        {
            var max = x["max"]?.GetValue<int>() ?? 1;
            var status = S(x, "status", "C");
            if (status is not ("M" or "C" or "N")) throw new FormatException($"{file}: {path}.status must be M, C or N.");
            if (x["group"] is not null)
            {
                var items = x["items"] is JsonArray ia ? Items(ia, path + ".items") : throw new FormatException($"{file}: {path}.items is required for a group.");
                if (items.Count == 0 || items[0].IsGroup || items[0].Status != "M") throw new FormatException($"{file}: {path}: a group starts with its mandatory trigger segment.");
                return new EdiItem { Group = S(x, "group"), Name = S(x, "name", S(x, "group")), Status = status, Max = max, Items = items };
            }
            var seg = S(x, "seg");
            if (!Regex.IsMatch(seg, "^[A-Z]{3}$")) throw new FormatException($"{file}: {path}.seg must be a segment tag such as BGM.");
            var els = x["elements"] is JsonArray ea ? ea.Select((n, i) =>
            {
                var e = (JsonObject)n!;
                var pat = S(e, "pattern");
                return new EdiElement
                {
                    Pos = e["pos"]!.GetValue<int>(), Sub = e["sub"]?.GetValue<int>() ?? 0, Name = S(e, "name"), Status = S(e, "status", "C"),
                    Codes = e["codes"] is JsonArray ca ? new HashSet<string>(ca.Select(c => c!.GetValue<string>()), StringComparer.Ordinal) : null,
                    Format = S(e, "format", "an"), MaxLength = e["maxLength"]?.GetValue<int>(), Check = e["check"]?.GetValue<string>(),
                    Pattern = pat.Length > 0 ? new Regex("^(?:" + pat + ")$", RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(50)) : null
                };
            }).ToList() : [];
            return new EdiItem { Seg = seg, Name = S(x, "name", seg), Status = status, Max = max, Elements = els };
        }
        return new EdiGuide
        {
            Message = S(o, "message"), Title = S(o, "title"), Version = S(o, "version", "1"), Source = S(o, "source"),
            Versions = new HashSet<string>(L(o["versions"]), StringComparer.OrdinalIgnoreCase),
            Covered = L(o["coverage"]?["covered"]), NotCovered = L(o["coverage"]?["notCovered"]),
            Items = o["items"] is JsonArray items ? Items(items, "$.items") : throw new FormatException($"{file}: $.items is required."),
            Counts = o["counts"] is JsonArray cs ? cs.Select(c => new EdiCount { Segment = S((JsonObject)c!, "segment", "CNT"), Qualifier = S((JsonObject)c!, "qualifier"), Of = S((JsonObject)c!, "of"), Text = S((JsonObject)c!, "text") }).ToList() : []
        };
    }
}

/// <summary>Checks a message against its guide: segment order and groups, mandatory and not-used items, repeats, element rules and control counts.</summary>
public static class EdiGuideValidator
{
    private sealed class Frame(List<EdiItem> items, string path)
    {
        public List<EdiItem> Items { get; } = items;
        public string Path { get; } = path;
        public int Pos { get; set; }
        public int[] Counts { get; } = new int[items.Count];
    }

    public static List<EdiIssue> Validate(EdifactMessage m, EdiGuide g, EdifactDelimiters d)
    {
        var issues = new List<EdiIssue>();
        var stack = new Stack<Frame>();
        stack.Push(new Frame(g.Items, ""));
        var groupCounts = new Dictionary<string, int>(StringComparer.Ordinal);
        var position = 1;   // UNH is 1
        void Add(int pos, string seg, int el, int comp, int code, string msg) { if (issues.Count < 1000) issues.Add(new EdiIssue(m.Reference, pos, seg, el, comp, code, msg, stack.Peek().Path)); }
        void Close(Frame f, int pos, string seg)
        {
            for (var i = f.Pos; i < f.Items.Count; i++)
                if (f.Items[i].Status == "M" && f.Counts[i] == 0 && !(i == 0 && f.Path.Length > 0))
                    Add(pos, f.Items[i].Trigger, 0, 0, EdiErrorCodes.Missing, $"{Label(f.Items[i])} is mandatory{(f.Path.Length > 0 ? " in the " + f.Path.Split('/')[^1] : "")} but missing.");
        }
        foreach (var s in m.Body)
        {
            position++;
            while (true)
            {
                var f = stack.Peek();
                var i = -1;
                // inside a group the trigger segment again starts the next repeat of the group, so the search starts after it
                for (var k = f.Path.Length > 0 ? Math.Max(f.Pos, 1) : f.Pos; k < f.Items.Count; k++) if (f.Items[k].Trigger == s.Id) { i = k; break; }
                if (i < 0)
                {
                    if (stack.Count > 1) { Close(f, position, s.Id); stack.Pop(); continue; }
                    Add(position, s.Id, 0, 0, EdiErrorCodes.NotSupportedHere, $"Segment {s.Id} is not expected here in {g.Message} (wrong place or not part of this message).");
                    break;
                }
                // mandatory items skipped between the last one seen and this one
                for (var k = f.Pos; k < i; k++)
                    if (f.Items[k].Status == "M" && f.Counts[k] == 0 && !(k == 0 && f.Path.Length > 0))
                        Add(position, f.Items[k].Trigger, 0, 0, EdiErrorCodes.Missing, $"{Label(f.Items[k])} is mandatory but missing before {s.Id}.");
                var it = f.Items[i];
                f.Pos = i;
                f.Counts[i]++;
                if (it.Status == "N") Add(position, s.Id, 0, 0, EdiErrorCodes.NotSupportedHere, $"{Label(it)} is not used in this guide.");
                if (it.IsGroup)
                {
                    if (f.Counts[i] > it.Max) Add(position, s.Id, 0, 0, EdiErrorCodes.TooManyGroupRepetitions, $"The {it.Name} repeats {f.Counts[i]} times; at most {it.Max}.");
                    var path = (f.Path.Length > 0 ? f.Path + "/" : "") + it.Name;
                    var nf = new Frame(it.Items, path) { Pos = 0 };
                    nf.Counts[0] = 1;
                    stack.Push(nf);
                    groupCounts[it.Trigger] = groupCounts.GetValueOrDefault(it.Trigger) + 1;
                    Elements(s, it.Items[0], position, d, Add);
                }
                else
                {
                    if (f.Counts[i] > it.Max) Add(position, s.Id, 0, 0, EdiErrorCodes.TooManyRepetitions, $"Segment {s.Id} repeats {f.Counts[i]} times here; at most {it.Max}.");
                    Elements(s, it, position, d, Add);
                }
                break;
            }
        }
        while (stack.Count > 0) { Close(stack.Peek(), position + 1, "UNT"); if (stack.Count == 1) break; stack.Pop(); }
        // control counts, for example CNT+2 = number of line items (top-level LIN groups)
        foreach (var c in g.Counts)
        {
            var pos = 1;
            foreach (var s in m.Body)
            {
                pos++;
                if (s.Id != c.Segment) continue;
                var comps = EdifactParser.SplitUnescaped(s.E(1), d.Component, d.Release);
                if (comps.Count < 2 || comps[0] != c.Qualifier) continue;
                var expected = groupCounts.GetValueOrDefault(c.Of);
                if (!decimal.TryParse(comps[1], NumberStyles.Number, CultureInfo.InvariantCulture, out var v) || v != expected)
                    issues.Add(new EdiIssue(m.Reference, pos, s.Id, 1, 2, EdiErrorCodes.InvalidValue, $"{s.Id}01-2 says {comps[1]} but the message has {expected} {c.Of} group(s). {c.Text}".Trim(), ""));
            }
        }
        return issues;
    }

    private static string Label(EdiItem i) => i.IsGroup ? $"The {i.Name} ({i.Trigger})" : $"Segment {i.Seg}" + (i.Name != i.Seg ? $" ({i.Name})" : "");

    private static readonly Regex Numeric = new(@"^-?\d+([.,]\d+)?$", RegexOptions.Compiled);
    private static readonly Regex Alpha = new(@"^[A-Za-z ]+$", RegexOptions.Compiled);

    private static void Elements(EdifactSegment s, EdiItem item, int position, EdifactDelimiters d, Action<int, string, int, int, int, string> add)
    {
        foreach (var e in item.Elements)
        {
            var raw = s.E(e.Pos);
            var comps = EdifactParser.SplitUnescaped(raw, d.Component, d.Release);
            var v = EdifactParser.Unescape(e.Sub <= 0 ? raw : e.Sub <= comps.Count ? comps[e.Sub - 1] : "", d.Release);
            var label = $"{s.Id}{e.Pos:00}{(e.Sub > 0 ? "-" + e.Sub : "")}{(e.Name.Length > 0 ? " " + e.Name : "")}";
            if (v.Length == 0)
            {
                if (e.Status == "M") add(position, s.Id, e.Pos, e.Sub, EdiErrorCodes.Missing, $"{label} is mandatory but empty.");
                continue;
            }
            if (e.Status == "N") { add(position, s.Id, e.Pos, e.Sub, EdiErrorCodes.NotSupportedHere, $"{label} is not used in this guide."); continue; }
            if (e.MaxLength is { } mx && v.Length > mx) add(position, s.Id, e.Pos, e.Sub, EdiErrorCodes.TooLong, $"{label} is longer than {mx} characters.");
            if (e.Format == "n" && !Numeric.IsMatch(v)) add(position, s.Id, e.Pos, e.Sub, EdiErrorCodes.InvalidCharacters, $"{label} must be a number; '{v}' is not.");
            if (e.Format == "a" && !Alpha.IsMatch(v)) add(position, s.Id, e.Pos, e.Sub, EdiErrorCodes.InvalidCharacters, $"{label} must be letters only.");
            if (e.Codes is { } codes && !codes.Contains(v)) add(position, s.Id, e.Pos, e.Sub, EdiErrorCodes.InvalidValue, $"{label}: '{v}' is not a code this guide allows ({string.Join(", ", codes.Take(15))}).");
            if (e.Pattern is { } rx)
            {
                bool ok; try { ok = rx.IsMatch(v); } catch (RegexMatchTimeoutException) { ok = true; }
                if (!ok) add(position, s.Id, e.Pos, e.Sub, EdiErrorCodes.InvalidValue, $"{label}: '{v}' does not have the form this guide asks for.");
            }
            if (e.Check == "dtm" && comps.Count >= 3)
            {
                var fmt = comps[2] switch { "102" => "yyyyMMdd", "203" => "yyyyMMddHHmm", "204" => "yyyyMMddHHmmss", "101" => "yyMMdd", _ => null };
                if (fmt is not null && !DateTime.TryParseExact(EdifactParser.Unescape(comps[1], d.Release), fmt, CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
                    add(position, s.Id, e.Pos, 2, EdiErrorCodes.InvalidValue, $"{s.Id}01-2 '{comps[1]}' is not a valid date for format {comps[2]} ({fmt.ToUpperInvariant()}).");
            }
        }
    }

    /// <summary>
    /// CONTRL with details: UCI for the interchange, UCM per message (7 accepted, 4 rejected), and for each problem a UCS
    /// (segment position and error) followed by UCD (element position and error).
    /// </summary>
    public static string BuildContrl(EdifactInterchange ic, IReadOnlyList<string> envelopeIssues, IReadOnlyDictionary<string, List<EdiIssue>> byMessage, string controlRef, DateTime? now = null)
    {
        var d = ic.Delimiters;
        var t = now ?? DateTime.UtcNow;
        var segs = new List<string>
        {
            "UNH+1+CONTRL:D:3:UN",
            $"UCI+{ic.ControlReference}+{ic.Unb.E(2)}+{ic.Unb.E(3)}+{(envelopeIssues.Count == 0 ? 7 : 4)}"
        };
        foreach (var m in ic.Messages)
        {
            var list = byMessage.GetValueOrDefault(m.Reference) ?? [];
            var bad = list.Count > 0 || envelopeIssues.Any(i => i.Contains($"message {m.Reference} ", StringComparison.Ordinal));
            segs.Add($"UCM+{m.Reference}+{m.Unh.E(2)}+{(bad ? 4 : 7)}");
            foreach (var bySeg in list.GroupBy(i => (i.SegmentPosition, i.SegmentId)).OrderBy(x => x.Key.SegmentPosition).Take(99))
            {
                var segLevel = bySeg.FirstOrDefault(i => i.Element == 0);
                segs.Add($"UCS+{bySeg.Key.SegmentPosition}" + (segLevel is not null ? $"+{segLevel.Code}" : ""));
                foreach (var e in bySeg.Where(i => i.Element > 0).Take(99))
                    segs.Add($"UCD+{e.Code}+{e.Element}" + (e.Component > 0 ? $"{d.Component}{e.Component}" : ""));
            }
        }
        segs.Add($"UNT+{segs.Count + 1}+1");
        var sb = new StringBuilder("UNA:+.? '");
        sb.Append($"UNB+UNOC:3+{ic.Unb.E(3)}+{ic.Unb.E(2)}+{t:yyMMdd:HHmm}+{controlRef}'");
        foreach (var s in segs) sb.Append(s).Append('\'');
        sb.Append($"UNZ+1+{controlRef}'");
        return sb.ToString();
    }
}
