using System.Text;
using System.Text.Json.Nodes;

namespace Engine.Formats.Edifact;

public sealed record EdifactDelimiters(char Component = ':', char Element = '+', char Decimal = '.', char Release = '?', char Segment = '\'');

public sealed class EdifactSegment(string id, List<string> elements)
{
    public string Id { get; } = id;
    /// <summary>Raw element text, component separators and release characters kept. Elements[0] is element 01.</summary>
    public List<string> Elements { get; } = elements;
    public string E(int n) => n >= 1 && n <= Elements.Count ? Elements[n - 1] : "";
}

public sealed class EdifactMessage
{
    public EdifactSegment Unh { get; set; } = null!;
    public EdifactSegment? Unt { get; set; }
    public List<EdifactSegment> Body { get; } = new();
    public string Reference => Unh.E(1);
    /// <summary>For example ORDERS, INVOIC, DESADV.</summary>
    public string Type => Split(Unh.E(2), ':').FirstOrDefault() ?? "";
    internal static List<string> Split(string s, char sep) => EdifactParser.SplitUnescaped(s, sep, '?');
}

public sealed class EdifactInterchange
{
    public EdifactDelimiters Delimiters { get; set; } = new();
    public bool HasUna { get; set; }
    public EdifactSegment Unb { get; set; } = null!;
    public EdifactSegment? Unz { get; set; }
    public List<EdifactMessage> Messages { get; } = new();
    public List<string> Problems { get; } = new();
    public string ControlReference => Unb.E(5);
}

public sealed class EdifactException(string message) : Exception(message);

public static class EdifactParser
{
    public static List<string> SplitUnescaped(string text, char sep, char release)
    {
        var parts = new List<string>();
        var sb = new StringBuilder();
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (c == release && i + 1 < text.Length) { sb.Append(c).Append(text[++i]); continue; }
            if (c == sep) { parts.Add(sb.ToString()); sb.Clear(); continue; }
            sb.Append(c);
        }
        parts.Add(sb.ToString());
        return parts;
    }

    public static string Unescape(string s, char release)
    {
        if (s.IndexOf(release) < 0) return s;
        var sb = new StringBuilder();
        for (var i = 0; i < s.Length; i++) { if (s[i] == release && i + 1 < s.Length) i++; sb.Append(s[i]); }
        return sb.ToString();
    }

    public static List<EdifactInterchange> Parse(string text)
    {
        var t = text.TrimStart('\uFEFF', ' ', '\r', '\n', '\t');
        if (t.Length == 0) throw new EdifactException("The file is empty.");
        var result = new List<EdifactInterchange>();
        var d = new EdifactDelimiters();
        var hasUna = false;
        if (t.StartsWith("UNA"))
        {
            if (t.Length < 9) throw new EdifactException("The UNA service string advice is too short.");
            d = new EdifactDelimiters(t[3], t[4], t[5], t[6], t[8]);
            hasUna = true;
            t = t[9..];
        }
        else if (!t.StartsWith("UNB")) throw new EdifactException("This does not look like EDIFACT: the file must start with UNA or UNB.");

        EdifactInterchange? ic = null; EdifactMessage? msg = null;
        foreach (var raw in SplitUnescaped(t, d.Segment, d.Release))
        {
            var seg = raw.Trim('\r', '\n', ' ', '\t');
            if (seg.Length == 0) continue;
            var parts = SplitUnescaped(seg, d.Element, d.Release);
            var s = new EdifactSegment(parts[0], parts.Skip(1).ToList());
            switch (s.Id)
            {
                case "UNA": break;
                case "UNB":
                    ic = new EdifactInterchange { Delimiters = d, HasUna = hasUna, Unb = s };
                    result.Add(ic); msg = null; break;
                case "UNH":
                    if (ic is null) throw new EdifactException("A UNH message header was found before any UNB interchange header.");
                    msg = new EdifactMessage { Unh = s }; ic.Messages.Add(msg); break;
                case "UNT":
                    if (msg is null) ic?.Problems.Add("UNT found without a matching UNH."); else { msg.Unt = s; msg = null; }
                    break;
                case "UNZ":
                    if (ic is null) throw new EdifactException("UNZ found before UNB."); ic.Unz = s; msg = null; break;
                default:
                    if (msg is null) ic?.Problems.Add($"Segment {s.Id} is outside a message."); else msg.Body.Add(s);
                    break;
            }
        }
        if (ic is null) throw new EdifactException("No UNB interchange header was found.");
        foreach (var i in result) if (i.Unz is null) i.Problems.Add("The UNZ interchange trailer is missing.");
        return result;
    }

    public static List<string> Validate(EdifactInterchange ic)
    {
        var issues = new List<string>(ic.Problems);
        if (string.IsNullOrWhiteSpace(ic.Unb.E(1))) issues.Add("UNB01 (syntax identifier) is missing.");
        if (string.IsNullOrWhiteSpace(ic.Unb.E(2))) issues.Add("UNB02 (sender) is missing.");
        if (string.IsNullOrWhiteSpace(ic.Unb.E(3))) issues.Add("UNB03 (recipient) is missing.");
        if (string.IsNullOrWhiteSpace(ic.ControlReference)) issues.Add("UNB05 (interchange control reference) is missing.");
        foreach (var m in ic.Messages)
        {
            var label = $"message {m.Reference} ({m.Type})";
            if (m.Unt is null) { issues.Add($"The UNT trailer of {label} is missing."); continue; }
            var count = m.Body.Count + 2;
            if (m.Unt.E(1) != count.ToString()) issues.Add($"UNT01 of {label} says {m.Unt.E(1)} segments but {count} found.");
            if (m.Unt.E(2) != m.Reference) issues.Add($"UNT02 of {label} does not match the UNH reference.");
            if (m.Unh.E(2).Length == 0) issues.Add($"UNH02 (message identifier) of {label} is missing.");
        }
        if (ic.Unz is not null)
        {
            if (ic.Unz.E(1) != ic.Messages.Count.ToString()) issues.Add($"UNZ01 says {ic.Unz.E(1)} message(s) but {ic.Messages.Count} found.");
            if (ic.Unz.E(2) != ic.ControlReference) issues.Add("UNZ02 does not match the UNB control reference.");
        }
        return issues;
    }

    // ---------- JSON ----------

    private static JsonObject SegJson(EdifactSegment s, EdifactDelimiters d)
    {
        var o = new JsonObject { ["id"] = s.Id };
        for (var i = 0; i < s.Elements.Count; i++)
        {
            var raw = s.Elements[i];
            if (raw.Length == 0) continue;
            var comps = SplitUnescaped(raw, d.Component, d.Release);
            var key = s.Id + (i + 1).ToString("00");
            o[key] = comps.Count == 1 ? Unescape(comps[0], d.Release) : new JsonArray(comps.Select(c => (JsonNode?)Unescape(c, d.Release)).ToArray());
        }
        return o;
    }

    /// <summary>One document per message: { UNB, UNH, messageType, body: { _segments: [ { id, BGM01, ... } ] } }.</summary>
    public static List<JsonObject> Documents(EdifactInterchange ic)
    {
        var d = ic.Delimiters;
        return ic.Messages.Select(m => new JsonObject
        {
            ["UNB"] = SegJson(ic.Unb, d), ["UNH"] = SegJson(m.Unh, d), ["messageType"] = m.Type,
            ["body"] = new JsonObject { ["_segments"] = new JsonArray(m.Body.Select(b => (JsonNode?)SegJson(b, d)).ToArray()) }
        }).ToList();
    }

    private static string Esc(string v, EdifactDelimiters d)
    {
        var sb = new StringBuilder();
        foreach (var c in v) { if (c == d.Component || c == d.Element || c == d.Segment || c == d.Release) sb.Append(d.Release); sb.Append(c); }
        return sb.ToString();
    }

    private static string SegText(JsonObject o, string id, EdifactDelimiters d)
    {
        var els = new List<string>();
        foreach (var kv in o)
        {
            if (!kv.Key.StartsWith(id) || kv.Key.Length <= id.Length || !int.TryParse(kv.Key.AsSpan(id.Length), out var n) || n < 1) continue;
            while (els.Count < n) els.Add("");
            els[n - 1] = kv.Value is JsonArray a ? string.Join(d.Component, a.Select(x => Esc(x?.ToString() ?? "", d))) : Esc(kv.Value?.ToString() ?? "", d);
        }
        while (els.Count > 0 && els[^1].Length == 0) els.RemoveAt(els.Count - 1);
        return id + string.Concat(els.Select(e => d.Element + e));
    }

    /// <summary>Builds a complete interchange from message documents. Counts and references are recomputed.</summary>
    public static string Write(IEnumerable<JsonObject> docs, string sender, string recipient, string controlRef, DateTime? now = null, bool newLines = false)
    {
        var d = new EdifactDelimiters();
        var t = now ?? DateTime.UtcNow;
        var nl = newLines ? "\n" : "";
        var sb = new StringBuilder("UNA:+.? '").Append(nl);
        sb.Append($"UNB+UNOC:3+{Esc(sender, d)}+{Esc(recipient, d)}+{t:yyMMdd:HHmm}+{Esc(controlRef, d)}'").Append(nl);
        var n = 0;
        foreach (var doc in docs)
        {
            n++;
            var segs = (doc["body"]?["_segments"] as JsonArray ?? []).OfType<JsonObject>().ToList();
            var unh = doc["UNH"] as JsonObject;
            var type = doc["messageType"]?.ToString() ?? "";
            var msgId = unh?["UNH02"] switch { JsonArray => string.Join(d.Component, ((JsonArray)unh["UNH02"]!).Select(x => Esc(x?.ToString() ?? "", d))), { } v => Esc(v.ToString(), d), _ => Esc(type, d) + ":D:96A:UN" };
            sb.Append($"UNH+{n}+{msgId}'").Append(nl);
            foreach (var s in segs) sb.Append(SegText(s, s["id"]?.ToString() ?? "", d)).Append('\'').Append(nl);
            sb.Append($"UNT+{segs.Count + 2}+{n}'").Append(nl);
        }
        sb.Append($"UNZ+{n}+{Esc(controlRef, d)}'");
        return sb.ToString();
    }

    /// <summary>CONTRL syntax acknowledgment: accepted (7) or rejected (4) for the interchange and each message.</summary>
    public static string BuildContrl(EdifactInterchange ic, IReadOnlyList<string> issues, string controlRef, DateTime? now = null)
    {
        var d = ic.Delimiters;
        var t = now ?? DateTime.UtcNow;
        var ok = issues.Count == 0;
        string Comp(string raw) => raw;   // sender/recipient groups are echoed as received, swapped below
        var sb = new StringBuilder("UNA:+.? '");
        sb.Append($"UNB+UNOC:3+{Comp(ic.Unb.E(3))}+{Comp(ic.Unb.E(2))}+{t:yyMMdd:HHmm}+{Esc(controlRef, d)}'");
        sb.Append("UNH+1+CONTRL:D:3:UN'");
        sb.Append($"UCI+{ic.ControlReference}+{Comp(ic.Unb.E(2))}+{Comp(ic.Unb.E(3))}+{(ok ? 7 : 4)}'");
        foreach (var m in ic.Messages)
        {
            var bad = issues.Any(i => i.Contains(m.Reference));
            sb.Append($"UCM+{m.Reference}+{m.Unh.E(2)}+{(bad ? 4 : 7)}'");
        }
        var segCount = 3 + ic.Messages.Count;
        sb.Append($"UNT+{segCount}+1'UNZ+1+{Esc(controlRef, d)}'");
        return sb.ToString();
    }
}
