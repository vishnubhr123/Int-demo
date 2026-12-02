using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Engine.Mapping;

public sealed class StepContext
{
    public Dictionary<string, Dictionary<string, string>> Lookups { get; init; } = new();
    public DateTime Now { get; init; } = DateTime.UtcNow;
}

/// <summary>The no-code transformation blocks. Every block takes a value and returns a value.</summary>
public static class Steps
{
    public static readonly HashSet<string> Known = new(StringComparer.OrdinalIgnoreCase)
    {
        "trim", "upper", "lower", "title", "substring", "replace", "regexReplace", "regexExtract", "padLeft", "padRight", "prefix", "suffix",
        "split", "dateFormat", "implied", "toNumber", "multiply", "add", "round", "lookup", "ifEquals", "default", "digitsOnly", "toBool",
        "removeSpaces", "truncate", "collapseSpaces", "negate", "abs"
    };

    public static readonly (string Op, string Label, string Help, string[] Args)[] Catalog =
    [
        ("trim", "Trim spaces", "Remove spaces at both ends.", []),
        ("upper", "UPPER CASE", "", []), ("lower", "lower case", "", []), ("title", "Title Case", "", []),
        ("collapseSpaces", "Collapse repeated spaces", "", []), ("removeSpaces", "Remove all spaces", "", []),
        ("substring", "Take part of text", "start is 0-based; length is optional.", ["start", "length"]),
        ("truncate", "Cut to max length", "", ["length"]),
        ("replace", "Replace text", "", ["find", "with"]),
        ("regexReplace", "Replace using pattern", "Regular expression.", ["pattern", "with"]),
        ("regexExtract", "Extract using pattern", "Returns the chosen group (default 0).", ["pattern", "group"]),
        ("padLeft", "Pad on the left", "", ["length", "char"]), ("padRight", "Pad on the right", "", ["length", "char"]),
        ("prefix", "Add text before", "", ["text"]), ("suffix", "Add text after", "", ["text"]),
        ("split", "Split and take one part", "index is 0-based.", ["delimiter", "index"]),
        ("dateFormat", "Change date format", "Use yyyy MM dd HH mm ss. 'from' is optional (auto-detects yyyyMMdd, yyMMdd, ISO).", ["from", "to"]),
        ("implied", "Insert decimal point", "X12 N2 fields: 9434 with places=2 becomes 94.34.", ["places"]),
        ("toNumber", "Convert to number", "Output is a real number in JSON.", []),
        ("multiply", "Multiply by", "", ["by"]), ("add", "Add", "", ["value"]), ("round", "Round to decimals", "", ["places"]),
        ("negate", "Change sign", "", []), ("abs", "Absolute value", "", []),
        ("digitsOnly", "Keep digits only", "", []),
        ("lookup", "Translate with a lookup table", "Table is defined on the Lookup tab.", ["table", "default"]),
        ("ifEquals", "If value equals", "When the value equals X give Y, otherwise Z (blank keeps the value).", ["value", "then", "else"]),
        ("default", "Use default when empty", "", ["value"]),
        ("toBool", "Convert to true/false", "", []),
    ];

    /// <summary>Returns a string, decimal, bool, or null.</summary>
    public static object? Apply(Step s, object? input, StepContext ctx)
    {
        var str = input switch { null => "", string x => x, decimal d => d.ToString(CultureInfo.InvariantCulture), bool b => b ? "true" : "false", _ => input.ToString() ?? "" };
        int I(string k, int d) => int.TryParse(s.Arg(k), out var n) ? n : d;
        decimal Dec(string k, decimal d) => decimal.TryParse(s.Arg(k), NumberStyles.Any, CultureInfo.InvariantCulture, out var n) ? n : d;
        bool TryNum(out decimal n) => decimal.TryParse(str, NumberStyles.Float, CultureInfo.InvariantCulture, out n);

        switch (s.Op)
        {
            case "trim": return str.Trim();
            case "upper": return str.ToUpperInvariant();
            case "lower": return str.ToLowerInvariant();
            case "title": return CultureInfo.InvariantCulture.TextInfo.ToTitleCase(str.ToLowerInvariant());
            case "collapseSpaces": return Regex.Replace(str.Trim(), @"\s+", " ");
            case "removeSpaces": return Regex.Replace(str, @"\s+", "");
            case "substring":
                {
                    var start = Math.Max(0, I("start", 0));
                    if (start >= str.Length) return "";
                    var len = s.Args.ContainsKey("length") && I("length", -1) >= 0 ? Math.Min(I("length", 0), str.Length - start) : str.Length - start;
                    return str.Substring(start, len);
                }
            case "truncate": { var l = I("length", str.Length); return str.Length > l ? str[..l] : str; }
            case "replace": return s.Arg("find").Length == 0 ? str : str.Replace(s.Arg("find"), s.Arg("with"));
            case "regexReplace": return Regex.Replace(str, s.Arg("pattern"), s.Arg("with"), RegexOptions.None, TimeSpan.FromSeconds(1));
            case "regexExtract":
                {
                    var m = Regex.Match(str, s.Arg("pattern"), RegexOptions.None, TimeSpan.FromSeconds(1));
                    return m.Success ? m.Groups[I("group", 0)].Value : "";
                }
            case "padLeft": return str.PadLeft(I("length", 0), s.Arg("char", " ").FirstOrDefault(' '));
            case "padRight": return str.PadRight(I("length", 0), s.Arg("char", " ").FirstOrDefault(' '));
            case "prefix": return str.Length == 0 ? str : s.Arg("text") + str;
            case "suffix": return str.Length == 0 ? str : str + s.Arg("text");
            case "split":
                {
                    var parts = str.Split(s.Arg("delimiter", ","));
                    var i = I("index", 0);
                    return i >= 0 && i < parts.Length ? parts[i] : "";
                }
            case "dateFormat":
                {
                    if (str.Length == 0) return str;
                    var to = s.Arg("to", "yyyy-MM-dd");
                    var from = s.Arg("from");
                    string[] formats = from.Length > 0 ? [from] : ["yyyyMMdd", "yyMMdd", "yyyyMMddHHmm", "yyyyMMddHHmmss", "yyyy-MM-dd", "yyyy-MM-ddTHH:mm:ss", "yyyy-MM-ddTHH:mm:ssZ", "MM/dd/yyyy", "M/d/yyyy", "dd.MM.yyyy"];
                    return DateTime.TryParseExact(str.Trim(), formats, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var dt)
                        ? dt.ToString(to, CultureInfo.InvariantCulture)
                        : str; // leave unchanged so the problem is visible
                }
            case "implied":
                {
                    var places = I("places", 2);
                    if (!TryNum(out var n) || !Regex.IsMatch(str, @"^-?\d+$")) return str;
                    return n / (decimal)Math.Pow(10, places);
                }
            case "toNumber": return TryNum(out var num) ? num : str.Length == 0 ? null : str;
            case "multiply": return TryNum(out var m1) ? m1 * Dec("by", 1) : str;
            case "add": return TryNum(out var a1) ? a1 + Dec("value", 0) : str;
            case "round": return TryNum(out var r1) ? Math.Round(r1, I("places", 0), MidpointRounding.AwayFromZero) / 1.0000000000000000000000000000m : str;
            case "negate": return TryNum(out var n2) ? -n2 : str;
            case "abs": return TryNum(out var n3) ? Math.Abs(n3) : str;
            case "digitsOnly": return new string(str.Where(char.IsDigit).ToArray());
            case "lookup":
                return ctx.Lookups.TryGetValue(s.Arg("table"), out var t) && t.TryGetValue(str, out var mapped)
                    ? mapped
                    : (s.Args.ContainsKey("default") ? s.Arg("default") : str);
            case "ifEquals":
                if (string.Equals(str, s.Arg("value"), StringComparison.OrdinalIgnoreCase)) return s.Arg("then");
                return s.Arg("else").Length > 0 ? s.Arg("else") : str;
            case "default": return str.Length == 0 ? s.Arg("value") : str;
            case "toBool":
                return str.Trim().ToLowerInvariant() switch { "true" or "1" or "y" or "yes" or "t" => true, "false" or "0" or "n" or "no" or "f" or "" => false, _ => str };
            default: throw new InvalidOperationException($"Unknown step '{s.Op}'.");
        }
    }

    public static string Describe(Step s) => s.Op switch
    {
        "trim" => "remove spaces at both ends",
        "upper" => "make it UPPER CASE", "lower" => "make it lower case", "title" => "make it Title Case",
        "collapseSpaces" => "collapse repeated spaces", "removeSpaces" => "remove all spaces",
        "substring" => $"take {(s.Arg("length").Length > 0 ? s.Arg("length") + " characters" : "the rest")} starting at position {s.Arg("start", "0")}",
        "truncate" => $"cut it to at most {s.Arg("length")} characters",
        "replace" => $"replace \"{s.Arg("find")}\" with \"{s.Arg("with")}\"",
        "regexReplace" => $"replace text matching /{s.Arg("pattern")}/ with \"{s.Arg("with")}\"",
        "regexExtract" => $"extract the part matching /{s.Arg("pattern")}/",
        "padLeft" => $"pad on the left to {s.Arg("length")} characters with \"{s.Arg("char", " ")}\"",
        "padRight" => $"pad on the right to {s.Arg("length")} characters with \"{s.Arg("char", " ")}\"",
        "prefix" => $"add \"{s.Arg("text")}\" before it", "suffix" => $"add \"{s.Arg("text")}\" after it",
        "split" => $"split on \"{s.Arg("delimiter", ",")}\" and take part {s.Arg("index", "0")}",
        "dateFormat" => $"change the date{(s.Arg("from").Length > 0 ? " from " + s.Arg("from") : "")} to the format {s.Arg("to", "yyyy-MM-dd")}",
        "implied" => $"insert a decimal point {s.Arg("places", "2")} places from the right",
        "toNumber" => "convert it to a number", "multiply" => $"multiply by {s.Arg("by")}", "add" => $"add {s.Arg("value")}",
        "round" => $"round to {s.Arg("places", "0")} decimals", "negate" => "change its sign", "abs" => "use the absolute value",
        "digitsOnly" => "keep digits only",
        "lookup" => $"translate it using the \"{s.Arg("table")}\" table",
        "ifEquals" => $"if it equals \"{s.Arg("value")}\" use \"{s.Arg("then")}\"{(s.Arg("else").Length > 0 ? $", otherwise \"{s.Arg("else")}\"" : "")}",
        "default" => $"use \"{s.Arg("value")}\" when it is empty",
        "toBool" => "convert it to true/false",
        _ => s.Op
    };
}
