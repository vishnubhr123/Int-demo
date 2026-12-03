using System.Text.Json;
using System.Text.Json.Serialization;

namespace Engine.Mapping;

public sealed class FormatOptions
{
    // CSV
    public string Delimiter { get; set; } = ",";
    public bool HasHeader { get; set; } = true;
    /// <summary>CSV target: path of the repeating array whose items become rows. Fields outside it repeat on every row.</summary>
    public string RowsPath { get; set; } = "";
    /// <summary>CSV/JSON source: treat every row (or array item) as its own document.</summary>
    public bool EachRowIsDocument { get; set; }
    // Excel
    public string Sheet { get; set; } = "";
    // XML
    public string RootName { get; set; } = "root";
    // JSON
    public bool Pretty { get; set; } = true;
    // X12 target envelope
    public string SetId { get; set; } = "";
    public string SenderQualifier { get; set; } = "ZZ";
    public string SenderId { get; set; } = "";
    public string ReceiverQualifier { get; set; } = "ZZ";
    public string ReceiverId { get; set; } = "";
    public string Usage { get; set; } = "P";
    public string Version { get; set; } = "00401";
    public string GroupVersion { get; set; } = "004010";
    public bool NewLines { get; set; }
    /// <summary>Fixed-width records: "name:length" pairs separated by commas, for example "sku:10,qty:5,price:9".</summary>
    public string FixedLayout { get; set; } = "";
}

public sealed class Condition
{
    public string Source { get; set; } = "";
    /// <summary>equals, notEquals, contains, startsWith, endsWith, exists, empty, notEmpty, gt, lt, matches</summary>
    public string Op { get; set; } = "equals";
    public string Value { get; set; } = "";
}

public sealed class Step
{
    public string Op { get; set; } = "";
    public Dictionary<string, string> Args { get; set; } = new();
    public string Arg(string k, string d = "") => Args.TryGetValue(k, out var v) ? v : d;
}

public sealed class MapRule
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    /// <summary>Target path, e.g. invoice.number or lines[].sku (relative inside a group).</summary>
    public string Target { get; set; } = "";
    /// <summary>One or more source paths. Several values are joined with Join.</summary>
    public List<string> Sources { get; set; } = new();
    public string? Constant { get; set; }
    public string Join { get; set; } = "";
    public List<Step> Steps { get; set; } = new();
    public string? Default { get; set; }
    public Condition? When { get; set; }
    public string? Note { get; set; }
}

public sealed class RepeatGroup
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string SourcePath { get; set; } = "";
    /// <summary>Where each item goes. Empty merges the item's fields into the current target object.</summary>
    public string TargetPath { get; set; } = "";
    public Condition? When { get; set; }
    public List<MapRule> Rules { get; set; } = new();
    public List<RepeatGroup> Groups { get; set; } = new();
}

public sealed class MappingDef
{
    public string SourceFormat { get; set; } = "json";
    public string TargetFormat { get; set; } = "json";
    public FormatOptions Source { get; set; } = new();
    public FormatOptions Target { get; set; } = new();
    public List<MapRule> Rules { get; set; } = new();
    public List<RepeatGroup> Groups { get; set; } = new();
    public Dictionary<string, Dictionary<string, string>> Lookups { get; set; } = new();
    /// <summary>Sample files kept with the mapping so the mapper can show fields again when it is reopened.</summary>
    public string? SourceSample { get; set; }
    public string? TargetSample { get; set; }

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        WriteIndented = false
    };

    public string ToJson() => JsonSerializer.Serialize(this, Json);
    public static MappingDef FromJson(string json) => JsonSerializer.Deserialize<MappingDef>(json, Json) ?? new();

    public IEnumerable<MapRule> AllRules() => Collect(Rules, Groups);

    private static IEnumerable<MapRule> Collect(IEnumerable<MapRule> rules, IEnumerable<RepeatGroup> groups)
    {
        foreach (var r in rules) yield return r;
        foreach (var g in groups)
            foreach (var r in Collect(g.Rules, g.Groups)) yield return r;
    }

    /// <summary>Problems that would stop the mapping from working. Empty when it is usable.</summary>
    public List<string> Validate()
    {
        var errors = new List<string>();
        string[] formats = FormatIO.Supported;
        if (!formats.Contains(SourceFormat)) errors.Add($"Unknown source format '{SourceFormat}'.");
        if (!formats.Contains(TargetFormat)) errors.Add($"Unknown target format '{TargetFormat}'.");
        if (TargetFormat == "xlsx") errors.Add("Excel can only be used as the incoming format. Choose CSV for the output; it opens in Excel.");
        if (TargetFormat == "x12" && string.IsNullOrWhiteSpace(Target.SetId)) errors.Add("An X12 target needs a transaction set (for example 810).");
        if (SourceFormat == "fixed" && string.IsNullOrWhiteSpace(Source.FixedLayout)) errors.Add("A fixed-width source needs its field layout, for example sku:10,qty:5.");
        if (TargetFormat == "fixed" && string.IsNullOrWhiteSpace(Target.FixedLayout)) errors.Add("A fixed-width target needs its field layout, for example sku:10,qty:5.");
        foreach (var r in AllRules())
        {
            if (string.IsNullOrWhiteSpace(r.Target)) errors.Add("A rule has no target field.");
            if (r.Sources.Count == 0 && r.Constant is null && r.Default is null) errors.Add($"Rule for '{r.Target}' has no source, constant or default.");
            foreach (var s in r.Steps)
                if (!Steps.Known.Contains(s.Op)) errors.Add($"Rule for '{r.Target}' uses unknown step '{s.Op}'.");
            foreach (var s in r.Steps.Where(s => s.Op == "lookup"))
                if (!Lookups.ContainsKey(s.Arg("table"))) errors.Add($"Rule for '{r.Target}' uses lookup table '{s.Arg("table")}' which does not exist.");
        }
        return errors;
    }
}
