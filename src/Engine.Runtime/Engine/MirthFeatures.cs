using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using Engine.Core;

namespace Engine.Runtime.Engine;

/// <summary>Custom metadata columns: pulls a value out of each message (HL7 field, X12 element, JSON or XML path, or a pattern).</summary>
public static class MetadataExtractor
{
    public const int MaxLength = 200;

    public static Dictionary<string, string> Extract(IEnumerable<MetadataColumn> cols, string raw, string? transformed)
    {
        var res = new Dictionary<string, string>();
        foreach (var c in cols)
        {
            var text = c.From == "transformed" ? transformed ?? raw : raw;
            string? v;
            try { v = Value(c.Kind, c.Path, text); } catch (Exception ex) when (ex is JsonException or System.Xml.XmlException or RegexMatchTimeoutException or FormatException) { v = null; }
            if (!string.IsNullOrEmpty(v)) res[c.Name] = v.Length > MaxLength ? v[..MaxLength] : v;
        }
        return res;
    }

    public static string? Value(string kind, string path, string text) => kind switch
    {
        "hl7" => Hl7(text, path),
        "x12" => X12(text, path),
        "json" => Json(text, path),
        "xml" => Xml(text, path),
        _ => Regex.Match(text, path, RegexOptions.None, TimeSpan.FromMilliseconds(500)) is { Success: true } m ? (m.Groups.Count > 1 ? m.Groups[1].Value : m.Value) : null,
    };

    /// <summary>PID.3.1 = segment PID, field 3, component 1 (first repetition). MSH fields are counted the HL7 way (MSH.10 = control id).</summary>
    private static string? Hl7(string text, string path)
    {
        var p = path.Split('.');
        if (p.Length < 2 || !int.TryParse(p[1], out var field)) return null;
        var seg = text.Replace("\r\n", "\r").Replace('\n', '\r').Split('\r').FirstOrDefault(s => s.StartsWith(p[0] + "|", StringComparison.Ordinal));
        if (seg is null) return null;
        var fs = seg.Split('|');
        var idx = p[0] == "MSH" ? field - 1 : field;
        if (idx < 0 || idx >= fs.Length) return null;
        var v = fs[idx].Split('~')[0];
        if (p.Length > 2 && int.TryParse(p[2], out var comp)) { var cs = v.Split('^'); v = comp - 1 < cs.Length && comp >= 1 ? cs[comp - 1] : ""; }
        if (p.Length > 3 && int.TryParse(p[3], out var sub)) { var ss = v.Split('&'); v = sub - 1 < ss.Length && sub >= 1 ? ss[sub - 1] : ""; }
        return v;
    }

    /// <summary>BIG02 (or BIG*02) = element 2 of the first BIG segment.</summary>
    private static string? X12(string text, string path)
    {
        var m = Regex.Match(path.Trim(), @"^([A-Z0-9]{2,3})\*?(\d{1,2})$", RegexOptions.IgnoreCase);
        if (!m.Success) return null;
        var t = text.TrimStart();
        char el = t.StartsWith("ISA") && t.Length > 3 ? t[3] : '*';
        char segT = t.StartsWith("ISA") && t.Length > 105 ? t[105] : '~';
        var seg = t.Split(segT).Select(s => s.Trim('\r', '\n', ' ')).FirstOrDefault(s => s.StartsWith(m.Groups[1].Value.ToUpperInvariant() + el, StringComparison.Ordinal));
        if (seg is null) return null;
        var es = seg.Split(el);
        var n = int.Parse(m.Groups[2].Value);
        return n < es.Length ? es[n] : null;
    }

    /// <summary>a.b[0].c</summary>
    private static string? Json(string text, string path)
    {
        JsonNode? n = JsonNode.Parse(text);
        foreach (var part in Regex.Split(path.Trim().TrimStart('$', '.'), @"\.(?![^\[]*\])"))
        {
            var m = Regex.Match(part, @"^([^\[]*)((\[\d+\])*)$");
            if (!m.Success) return null;
            if (m.Groups[1].Value.Length > 0) n = n is JsonObject o ? o[m.Groups[1].Value] : null;
            foreach (Match i in Regex.Matches(m.Groups[2].Value, @"\[(\d+)\]")) n = n is JsonArray a && int.Parse(i.Groups[1].Value) < a.Count ? a[int.Parse(i.Groups[1].Value)] : null;
            if (n is null) return null;
        }
        return n switch { JsonValue v => v.ToString(), null => null, _ => n.ToJsonString() };
    }

    /// <summary>Order/Header/Id or Order/@id, by element name without namespaces; the root name may be left out.</summary>
    private static string? Xml(string text, string path)
    {
        var x = XDocument.Parse(text).Root;
        if (x is null) return null;
        var parts = path.Trim('/').Split('/', StringSplitOptions.RemoveEmptyEntries).ToList();
        if (parts.Count > 0 && parts[0] == x.Name.LocalName) parts.RemoveAt(0);
        XElement? e = x;
        foreach (var p in parts)
        {
            if (p.StartsWith('@')) return e?.Attributes().FirstOrDefault(a => a.Name.LocalName == p[1..])?.Value;
            e = e?.Elements().FirstOrDefault(c => c.Name.LocalName == p) ?? e?.Descendants().FirstOrDefault(c => c.Name.LocalName == p);
        }
        return e?.Value.Trim();
    }
}

/// <summary>
/// Mirth batch processing: a source file that holds many messages becomes one message each.
/// Modes: lines, hl7 (one per MSH, batch headers dropped), x12 (one per ST..SE, each with its ISA/GS envelope),
/// csv (one per row, the header row repeated on each), xml (one per element with the configured name), json (one per array item).
/// </summary>
public static class BatchSplitter
{
    public static readonly string[] Modes = ["none", "lines", "hl7", "x12", "csv", "xml", "json"];

    public static List<string> Split(string mode, string text, string xmlElement = "")
    {
        switch (mode)
        {
            case "lines": return text.Replace("\r\n", "\n").Split('\n').Where(l => l.Trim().Length > 0).ToList();
            case "csv":
            {
                var lines = text.Replace("\r\n", "\n").Split('\n').Where(l => l.Trim().Length > 0).ToList();
                return lines.Count <= 1 ? lines : lines.Skip(1).Select(l => lines[0] + "\n" + l).ToList();
            }
            case "hl7":
            {
                var segs = text.Replace("\r\n", "\r").Replace('\n', '\r').Split('\r').Where(s => s.Length > 0 && !Regex.IsMatch(s, "^(FHS|BHS|BTS|FTS)\\|")).ToList();
                var res = new List<string>();
                foreach (var s in segs)
                {
                    if (s.StartsWith("MSH|", StringComparison.Ordinal) || res.Count == 0) res.Add(s);
                    else res[^1] += "\r" + s;
                }
                return res;
            }
            case "x12":
            {
                var t = text.TrimStart();
                if (!t.StartsWith("ISA") || t.Length < 106) return [text];
                char el = t[3], segT = t[105];
                var segs = t.Split(segT).Select(s => s.Trim('\r', '\n', ' ')).Where(s => s.Length > 0).ToList();
                var res = new List<string>();
                string isa = "", gs = ""; List<string>? cur = null;
                foreach (var s in segs)
                {
                    var id = s.Split(el)[0];
                    if (id == "ISA") isa = s;
                    else if (id == "GS") gs = s;
                    else if (id == "ST") cur = [s];
                    else if (id == "SE" && cur is not null)
                    {
                        cur.Add(s);
                        var isaCtl = isa.Split(el).ElementAtOrDefault(13) ?? "000000001";
                        var gsCtl = gs.Split(el).ElementAtOrDefault(6) ?? "1";
                        res.Add(string.Join(segT, new[] { isa, gs }.Concat(cur).Concat([$"GE{el}1{el}{gsCtl}", $"IEA{el}1{el}{isaCtl}"])) + segT);
                        cur = null;
                    }
                    else cur?.Add(s);
                }
                return res.Count == 0 ? [text] : res;
            }
            case "xml":
            {
                var root = XDocument.Parse(text).Root;
                if (root is null || xmlElement.Length == 0) return [text];
                return root.Descendants().Where(e => e.Name.LocalName == xmlElement).Select(e => e.ToString(SaveOptions.DisableFormatting)).ToList();
            }
            case "json":
                return JsonNode.Parse(text) is JsonArray a ? a.Select(i => i?.ToJsonString() ?? "null").ToList() : [text];
            default: return [text];
        }
    }
}

/// <summary>Mirth channel dependencies: a channel starts after the channels it depends on (same tenant, by name).</summary>
public static class ChannelDependencies
{
    /// <summary>Orders channels so each comes after its dependencies. Channels in a cycle, or that need a missing channel, are reported, not ordered.</summary>
    public static (List<Data.ChannelRow> Order, List<string> Problems) Sort(IReadOnlyList<Data.ChannelRow> rows)
    {
        var byKey = rows.GroupBy(r => (r.TenantId, r.Name.ToLowerInvariant())).ToDictionary(g => g.Key, g => g.First());
        var order = new List<Data.ChannelRow>(); var problems = new List<string>();
        var state = new Dictionary<Guid, int>();   // 1 = visiting, 2 = done
        bool Visit(Data.ChannelRow r, Stack<string> path)
        {
            if (state.TryGetValue(r.Id, out var s)) { if (s == 1) { problems.Add($"Channels depend on each other in a circle: {string.Join(" -> ", path.Reverse().Append(r.Name))}."); return false; } return true; }
            state[r.Id] = 1; path.Push(r.Name);
            var ok = true;
            foreach (var dep in r.ParseConfig().DependsOn)
            {
                if (!byKey.TryGetValue((r.TenantId, dep.Trim().ToLowerInvariant()), out var d)) { problems.Add($"{r.Name} depends on '{dep}', which is not switched on or does not exist."); ok = false; continue; }
                ok &= Visit(d, path);
            }
            path.Pop(); state[r.Id] = 2;
            if (ok) order.Add(r);
            return ok;
        }
        foreach (var r in rows) if (!state.ContainsKey(r.Id)) Visit(r, new Stack<string>());
        return (order, problems.Distinct().ToList());
    }
}
