using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Engine.Core;

namespace Engine.Runtime.Scripting;

/// <summary>
/// Mirth Rule Builder: filter rules made without code become one Mirth-style JavaScript expression.
/// Values are written as JSON strings, so nothing a user types can change the script.
/// </summary>
public static class FilterRules
{
    public static readonly string[] Conditions = ["exists", "notExists", "equals", "notEquals", "contains", "notContains", "startsWith", "matches", "greaterThan", "lessThan", "empty", "notEmpty"];
    private static readonly Regex Segment = new(@"^[A-Za-z_][\w\-]*$", RegexOptions.Compiled);

    /// <summary>Checks the rules; returns the problem or null.</summary>
    public static string? Validate(IReadOnlyList<FilterRule>? rules)
    {
        if (rules is null) return null;
        if (rules.Count > 50) return "A filter can have at most 50 rules.";
        for (var i = 0; i < rules.Count; i++)
        {
            var r = rules[i];
            var n = $"Rule {i + 1}";
            if (!Conditions.Contains(r.Condition)) return $"{n}: unknown condition '{r.Condition}'.";
            if (r.Operator is not ("AND" or "OR")) return $"{n}: the operator is AND or OR.";
            if (r.Values.Count > 50) return $"{n}: at most 50 values.";
            if (r.Values.Any(v => v.Length > 1000)) return $"{n}: values are at most 1,000 characters.";
            if (r.Condition is "equals" or "notEquals" or "contains" or "notContains" or "startsWith" or "matches" or "greaterThan" or "lessThan" && r.Values.Count == 0) return $"{n}: add at least one value.";
            if (r.Condition is "greaterThan" or "lessThan" && !double.TryParse(r.Values[0], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out _)) return $"{n}: '{r.Values[0]}' is not a number.";
            if (r.Condition == "matches")
                foreach (var v in r.Values) { try { _ = new Regex(v, RegexOptions.None, TimeSpan.FromMilliseconds(200)); } catch (ArgumentException ex) { return $"{n}: '{v}' is not a valid pattern: {ex.Message}"; } }
            if (Path(r.Field) is null) return $"{n}: '{r.Field}' is not a field path. Use for example BIG.02, PID.5.1, order/id or map:key.";
        }
        return null;
    }

    /// <summary>The JavaScript to read the field, or null when the path is not valid.</summary>
    private static string? Path(string field)
    {
        var f = (field ?? "").Trim();
        if (f.Length == 0) return "String(msg)";
        if (f.StartsWith("map:", StringComparison.OrdinalIgnoreCase))
        {
            var key = f[4..].Trim();
            return key.Length is > 0 and <= 100 ? $"$({JsonSerializer.Serialize(key)})" : null;
        }
        var parts = f.Split('/', StringSplitOptions.RemoveEmptyEntries);
        var sb = new StringBuilder("msg");
        foreach (var p in parts)
        {
            // X12 and HL7 fields: BIG.02 is msg['BIG']['BIG.02'], PID.5.1 is msg['PID']['PID.5']['PID.5.1']
            if (parts.Length == 1 && Regex.IsMatch(p, @"^[A-Z][A-Z0-9]{1,2}(\.\d{1,3}){1,3}$"))
            {
                var seg = p.Split('.');
                sb.Append($"[{JsonSerializer.Serialize(seg[0])}]");
                for (var k = 1; k < seg.Length; k++) sb.Append($"[{JsonSerializer.Serialize(string.Join('.', seg[..(k + 1)]))}]");
                return sb.ToString();
            }
            var name = p; var index = "";
            var m = Regex.Match(p, @"^(.+)\[(\d{1,4})\]$");
            if (m.Success) { name = m.Groups[1].Value; index = m.Groups[2].Value; }
            if (!Segment.IsMatch(name) && !Regex.IsMatch(name, @"^[A-Z][A-Z0-9]{1,2}(\.\d{1,3}){1,3}$")) return null;
            sb.Append($"[{JsonSerializer.Serialize(name)}]");
            if (index.Length > 0) sb.Append($"[{index}]");
        }
        return sb.ToString();
    }

    /// <summary>The filter script: true when the message passes.</summary>
    public static string ToScript(IReadOnlyList<FilterRule> rules)
    {
        var active = rules.Where(r => r.Enabled).ToList();
        if (active.Count == 0) return "return true;";
        var sb = new StringBuilder();
        // a field with sub-elements (X12 ST.01 holds ST.01.1) compares by its text, not its XML
        sb.AppendLine("function __val(f){ try { var x = f(); if (x === undefined || x === null) return null; if (typeof x === 'object' && typeof x.hasComplexContent === 'function') { if (x.__len() === 0) return null; if (x.hasComplexContent()) return String(x.text()); } return String(x); } catch (e) { return null; } }");
        sb.AppendLine("function __has(f){ try { var x = f(); if (x === undefined || x === null) return false; if (typeof x === 'object' && typeof x.length === 'function') return x.length() > 0 && String(x) !== ''; return String(x) !== ''; } catch (e) { return false; } }");
        sb.Append("return ");
        for (var i = 0; i < active.Count; i++)
        {
            var r = active[i];
            if (i > 0) sb.Append(r.Operator == "OR" ? "\n  || " : "\n  && ");
            sb.Append('(').Append(One(r)).Append(')');
        }
        sb.AppendLine(";");
        return sb.ToString();
    }

    private static string One(FilterRule r)
    {
        var read = $"function(){{ return {Path(r.Field) ?? "undefined"}; }}";
        var v = $"__val({read})";
        string Cmp(string op)
        {
            var vals = JsonSerializer.Serialize(r.Values.Select(x => r.IgnoreCase ? x.ToLowerInvariant() : x));
            var lhs = r.IgnoreCase ? "s.toLowerCase()" : "s";
            return op switch
            {
                "equals" => $"(function(s, a){{ if (s === null) return false; s = {lhs}; return a.indexOf(s) >= 0 || a.indexOf(s.trim()) >= 0; }})({v}, {vals})",
                "contains" => $"(function(s, a){{ if (s === null) return false; s = {lhs}; for (var i = 0; i < a.length; i++) if (s.indexOf(a[i]) >= 0) return true; return false; }})({v}, {vals})",
                "startsWith" => $"(function(s, a){{ if (s === null) return false; s = {lhs}; for (var i = 0; i < a.length; i++) if (s.indexOf(a[i]) === 0) return true; return false; }})({v}, {vals})",
                "matches" => $"(function(s, a){{ if (s === null) return false; for (var i = 0; i < a.length; i++) if (new RegExp(a[i]{(r.IgnoreCase ? ", 'i'" : "")}).test(s)) return true; return false; }})({v}, {JsonSerializer.Serialize(r.Values)})",
                _ => "false"
            };
        }
        var num = r.Values.Count > 0 ? r.Values[0] : "0";
        return r.Condition switch
        {
            "exists" => $"__has({read})",
            "notExists" => $"!__has({read})",
            "empty" => $"(function(s){{ return s === null || s.trim() === ''; }})({v})",
            "notEmpty" => $"(function(s){{ return s !== null && s.trim() !== ''; }})({v})",
            "equals" or "contains" or "startsWith" or "matches" => Cmp(r.Condition),
            "notEquals" => "!" + Cmp("equals"),
            "notContains" => "!" + Cmp("contains"),
            "greaterThan" => $"(function(s){{ var n = parseFloat(s); return !isNaN(n) && n > {double.Parse(num, System.Globalization.CultureInfo.InvariantCulture).ToString(System.Globalization.CultureInfo.InvariantCulture)}; }})({v})",
            "lessThan" => $"(function(s){{ var n = parseFloat(s); return !isNaN(n) && n < {double.Parse(num, System.Globalization.CultureInfo.InvariantCulture).ToString(System.Globalization.CultureInfo.InvariantCulture)}; }})({v})",
            _ => "true"
        };
    }

    /// <summary>The message type from its first characters, for rules on a filter without a data type.</summary>
    public static string Detect(string message)
    {
        var t = (message ?? "").TrimStart();
        if (t.StartsWith("ISA", StringComparison.Ordinal)) return "x12";
        if (t.StartsWith("MSH", StringComparison.Ordinal) || t.StartsWith("FHS", StringComparison.Ordinal) || t.StartsWith("BHS", StringComparison.Ordinal)) return "hl7";
        if (t.StartsWith('<')) return "xml";
        if (t.StartsWith('{') || t.StartsWith('[')) return "json";
        return "raw";
    }
    /// <summary>A filter built with rules runs as Mirth-style JavaScript over the message tree.</summary>
    public static ScriptConfig Resolve(ScriptConfig s, string message)
    {
        if (s.Rules is not { Count: > 0 } rules) return s;
        return new ScriptConfig
        {
            Language = "mirth", Code = ToScript(rules), Enabled = s.Enabled, InType = string.IsNullOrWhiteSpace(s.InType) ? Detect(message) : s.InType,
            OutType = s.OutType, InSeparators = s.InSeparators, OutSeparators = s.OutSeparators
        };
    }
}
