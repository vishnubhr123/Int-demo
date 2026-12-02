using System.Text;
using System.Text.RegularExpressions;

namespace Engine.Runtime.Scripting;

/// <summary>
/// Read and change an HL7 v2 message by position. Paths: PID.5.1 (first PID, field 5, component 1), OBX[2].5 (third OBX),
/// PID.3[1].1 (second repetition of field 3), PID.5.1.2 (sub-component). Used from scripts as <c>var h = Hl7.parse(msg)</c>.
/// </summary>
public sealed class Hl7Message
{
    private readonly List<List<string>> _segments = new();   // segment i: element 0 = id, then fields
    private readonly char _field, _comp, _rep, _sub;

    private Hl7Message(string text)
    {
        var lines = text.Replace("\r\n", "\r").Replace('\n', '\r').Split('\r', StringSplitOptions.RemoveEmptyEntries);
        if (lines.Length == 0 || !lines[0].StartsWith("MSH") || lines[0].Length < 8) throw new ArgumentException("This is not an HL7 message: it must start with an MSH segment.");
        _field = lines[0][3]; _comp = lines[0][4]; _rep = lines[0][5]; _sub = lines[0][7];
        foreach (var l in lines)
        {
            var parts = l.Split(_field).ToList();
            if (parts[0] == "MSH") parts.Insert(1, _field.ToString());   // MSH-1 is the field separator itself
            _segments.Add(parts);
        }
    }

    public static Hl7Message Parse(string text) => new(text);

    private static readonly Regex Part = new(@"^(?<name>[A-Za-z0-9]+)(\[(?<i>\d+)\])?$", RegexOptions.Compiled);

    private (int Seg, int Field, int Rep, int Comp, int Sub) Locate(string path, bool create)
    {
        var tokens = path.Split('.');
        var m = Part.Match(tokens[0]);
        if (!m.Success) throw new ArgumentException($"'{path}' is not a valid HL7 path. Example: PID.5.1");
        var id = m.Groups["name"].Value;
        var wanted = m.Groups["i"].Success ? int.Parse(m.Groups["i"].Value) : 0;
        var seg = -1; var seen = 0;
        for (var i = 0; i < _segments.Count; i++)
            if (_segments[i][0] == id) { if (seen == wanted) { seg = i; break; } seen++; }
        if (seg < 0 && create)
        {
            while (seen <= wanted) { _segments.Add([id]); seg = _segments.Count - 1; seen++; }
        }
        int Idx(int n, int dflt)
        {
            if (n >= tokens.Length) return dflt;
            var pm = Part.Match(tokens[n]);
            if (!pm.Success) throw new ArgumentException($"'{path}' is not a valid HL7 path.");
            return int.Parse(pm.Groups["name"].Value);
        }
        int Rep(int n) => n < tokens.Length && Part.Match(tokens[n]) is { Success: true } pm && pm.Groups["i"].Success ? int.Parse(pm.Groups["i"].Value) : 0;
        return (seg, Idx(1, 0), Rep(1), Idx(2, 0), Idx(3, 0));
    }

    private static string At(string[] a, int i) => i >= 0 && i < a.Length ? a[i] : "";

    /// <summary>Returns the value, or an empty string when it is not there.</summary>
    public string Get(string path)
    {
        var (seg, field, rep, comp, sub) = Locate(path, false);
        if (seg < 0) return "";
        if (field == 0) return string.Join(_field, _segments[seg]);
        if (field >= _segments[seg].Count) return "";
        var reps = _segments[seg][field].Split(_rep);
        var r = At(reps, rep);
        if (comp == 0) return r;
        var c = At(r.Split(_comp), comp - 1);
        return sub == 0 ? c : At(c.Split(_sub), sub - 1);
    }

    public bool Has(string path) => Get(path).Length > 0;

    /// <summary>Number of segments with this id.</summary>
    public int Count(string segmentId) => _segments.Count(s => s[0] == segmentId);

    /// <summary>Changes a value, creating the segment, field or component when needed.</summary>
    public void Set(string path, string value)
    {
        var (seg, field, rep, comp, sub) = Locate(path, true);
        if (field == 0) throw new ArgumentException("Give a field, for example PID.5.");
        var s = _segments[seg];
        if (s[0] == "MSH" && field == 1) throw new ArgumentException("MSH-1 is the field separator and cannot be changed.");
        while (s.Count <= field) s.Add("");
        var reps = s[field].Split(_rep).ToList();
        while (reps.Count <= rep) reps.Add("");
        if (comp == 0) reps[rep] = value;
        else
        {
            var comps = reps[rep].Split(_comp).ToList();
            while (comps.Count < comp) comps.Add("");
            if (sub == 0) comps[comp - 1] = value;
            else
            {
                var subs = comps[comp - 1].Split(_sub).ToList();
                while (subs.Count < sub) subs.Add("");
                subs[sub - 1] = value;
                comps[comp - 1] = string.Join(_sub, subs);
            }
            reps[rep] = string.Join(_comp, comps);
        }
        s[field] = string.Join(_rep, reps);
    }

    /// <summary>Deletes one segment (index 0 = first) or every segment with that id when index is negative.</summary>
    public void Remove(string segmentId, int index = -1)
    {
        var seen = 0;
        for (var i = 0; i < _segments.Count; i++)
        {
            if (_segments[i][0] != segmentId) continue;
            if (index < 0 || seen == index) { _segments.RemoveAt(i); i--; if (index >= 0) return; }
            seen++;
        }
    }

    /// <summary>Appends a segment written as text, for example "NTE|1||Called back".</summary>
    public void AddSegment(string text)
    {
        var parts = text.Split(_field).ToList();
        if (parts[0].Length != 3) throw new ArgumentException("A segment starts with a three letter id.");
        _segments.Add(parts);
    }

    public string ToText()
    {
        var sb = new StringBuilder();
        foreach (var s in _segments)
        {
            sb.Append(s[0] == "MSH" ? string.Join(_field, new[] { "MSH" }.Concat(s.Skip(2))) : string.Join(_field, s)).Append('\r');
        }
        return sb.ToString().TrimEnd('\r');
    }
}

/// <summary>Entry point handed to JavaScript as <c>Hl7.parse(text)</c>.</summary>
public sealed class Hl7Factory
{
    public Hl7Message Parse(string text) => Hl7Message.Parse(text);
}

/// <summary>Converts the common patterns of Mirth's XML script syntax (E4X) into calls on <see cref="Hl7Message"/>.</summary>
public static class E4xConverter
{
    public sealed record Result(string Code, bool Complete, List<string> Left);

    // msg['PID']['PID.5']['PID.5.1']  or  tmp["OBX"][2]["OBX.5"]
    private static readonly Regex Chain = new(@"\b(?:msg|tmp)(?<items>(?:\[(?:'[^']*'|""[^""]*""|\d+)\])+)(?<tail>(?:\.toString\(\)|\.text\(\)|\.toXMLString\(\))?)", RegexOptions.Compiled);
    private static readonly Regex Item = new(@"\[(?:'(?<s>[^']*)'|""(?<s>[^""]*)""|(?<n>\d+))\]", RegexOptions.Compiled);
    private static readonly Regex LengthCall = new(@"\b(?:msg|tmp)\[(?:'(?<id>[A-Z0-9]{3})'|""(?<id>[A-Z0-9]{3})"")\]\.length\(\)", RegexOptions.Compiled);
    private static readonly Regex Delete = new(@"delete\s+(?<c>(?:msg|tmp)(?:\[(?:'[^']*'|""[^""]*""|\d+)\])+)\s*;", RegexOptions.Compiled);
    private static readonly Regex Assign = new(@"(?<c>\b(?:msg|tmp)(?:\[(?:'[^']*'|""[^""]*""|\d+)\])+)\s*=(?!=)\s*(?<v>[^;\n]+);", RegexOptions.Compiled);
    private static readonly Regex Leftover = new(@"\b(?:msg|tmp)\s*(\[|\.)|\bXML\s*\(|\bnew\s+XML|\bXMLList|\bfor\s+each\b|\bPackages\.|\bjava\.|\bSerializerFactory|\bcreateSegment|\bgetArrayOrXmlLength", RegexOptions.Compiled);

    /// <summary>Path for the bracket chain, for example ['OBX'][2]['OBX.5']['OBX.5.1'] gives OBX[2].5.1. Null when the chain is not a plain HL7 path.</summary>
    private static string? ToPath(string items)
    {
        var parts = Item.Matches(items).Select(m => (S: m.Groups["s"].Success ? m.Groups["s"].Value : null, N: m.Groups["n"].Success ? m.Groups["n"].Value : null)).ToList();
        if (parts.Count == 0 || parts[0].S is null || !Regex.IsMatch(parts[0].S!, "^[A-Z][A-Z0-9]{2}$")) return null;
        var seg = parts[0].S!;
        var i = 1;
        var path = seg;
        if (i < parts.Count && parts[i].N is not null) { path += $"[{parts[i].N}]"; i++; }
        if (i == parts.Count) return path;
        // field name looks like OBX.5, component OBX.5.1
        var levels = new List<string>();
        for (; i < parts.Count; i++)
        {
            if (parts[i].S is { } s)
            {
                var m = Regex.Match(s, "^" + seg + @"\.(\d+)(?:\.(\d+))?(?:\.(\d+))?$");
                if (!m.Success) return null;
                levels.Clear();
                for (var g = 1; g <= 3; g++) if (m.Groups[g].Success) levels.Add(m.Groups[g].Value);
                path = (path.Contains('.') ? path[..path.IndexOf('.')] : path);
                path += "." + string.Join(".", levels);
            }
            else if (parts[i].N is { } n)
            {
                // repetition index belongs to the field just named
                var dot = path.IndexOf('.');
                if (dot < 0) return null;
                var segPart = path[..dot]; var rest = path[(dot + 1)..].Split('.');
                rest[0] += $"[{n}]";
                path = segPart + "." + string.Join(".", rest);
            }
        }
        return path;
    }

    public static Result Convert(string code)
    {
        var used = false;
        var bad = new List<string>();
        var text = code;

        text = Delete.Replace(text, m =>
        {
            var p = ToPath(m.Groups["c"].Value[3..]);
            if (p is null) return m.Value;
            used = true;
            if (p.Contains('.')) return $"h.set('{p}', '');";
            var sm = Regex.Match(p, @"^([A-Z0-9]{3})(?:\[(\d+)\])?$");
            return sm.Groups[2].Success ? $"h.remove('{sm.Groups[1].Value}', {sm.Groups[2].Value});" : $"h.remove('{sm.Groups[1].Value}');";
        });
        text = LengthCall.Replace(text, m => { used = true; return $"h.count('{m.Groups["id"].Value}')"; });
        text = Assign.Replace(text, m =>
        {
            var chain = m.Groups["c"].Value;
            var p = ToPath(chain[3..]);
            if (p is null || !p.Contains('.')) return m.Value;
            used = true;
            return $"h.set('{p}', String({m.Groups["v"].Value.Trim()}));";
        });
        text = Chain.Replace(text, m =>
        {
            var p = ToPath(m.Groups["items"].Value);
            if (p is null) return m.Value;
            used = true;
            return $"h.get('{p}')";
        });

        foreach (Match m in Leftover.Matches(text)) bad.Add(m.Value.Trim());
        var complete = bad.Count == 0;
        if (!complete) return new Result(code, false, bad.Distinct().ToList());
        if (!used) return new Result(code, true, []);
        var hasReturn = Regex.IsMatch(text, @"\breturn\b");
        var body = "var h = Hl7.parse(msg);\n" + text.TrimEnd() + (hasReturn ? "" : "\nmsg = h.toString();\nreturn msg;");
        return new Result("// Converted automatically from Mirth's XML syntax. Please read it once before relying on it.\n" + body, true, []);
    }
}
