using System.Text.RegularExpressions;
using Engine.Core;
namespace Engine.Runtime.Connectors;
/// <summary>{{cfg.KEY}} in connector settings: the tenant's Configuration page values, as a channel uses them when it starts.</summary>
public static class CfgTokens
{
    private static readonly Regex Token = new(@"\{\{\s*cfg\.([^}\s]+)\s*\}\}", RegexOptions.Compiled);

    /// <summary>A copy of the connector with the configuration values filled in. Unknown keys are left as they are.</summary>
    public static ConnectorConfig Apply(ConnectorConfig c, IReadOnlyDictionary<string, string> values)
    {
        var settings = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var (k, v) in c.Settings) settings[k] = v is null ? v! : Token.Replace(v, m => values.TryGetValue(m.Groups[1].Value, out var x) ? x : m.Value);
        return new ConnectorConfig { Type = c.Type, Settings = settings };
    }
}
