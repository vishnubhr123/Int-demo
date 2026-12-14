using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Engine.Data;

namespace Engine.Runtime.Migration;

public sealed class InventorySummary
{
    public int Interfaces { get; set; }
    public int Partners { get; set; }
    /// <summary>Interfaces that already have a NexBridge channel of the same name.</summary>
    public int Migrated { get; set; }
    public int Disabled { get; set; }
    /// <summary>Interfaces whose notes say the Mirth code holds a hard-coded secret.</summary>
    public int HardCodedSecrets { get; set; }
    public Dictionary<string, int> ByNode { get; set; } = new();
    public Dictionary<string, int> ByKind { get; set; } = new();
    public Dictionary<string, int> ByDirection { get; set; } = new();
    public List<(string Partner, int Count)> TopPartners { get; set; } = [];
}

/// <summary>Search and summaries over the interface inventory, used by the Interface inventory page and the Copilot.</summary>
public static class Inventory
{
    public static bool IsDisabled(InventoryRow r) => r.Notes.Contains("DISABLED", StringComparison.OrdinalIgnoreCase);
    public static bool HasHardCodedSecret(InventoryRow r) => r.Notes.Contains("hard-coded secret", StringComparison.OrdinalIgnoreCase);

    public static bool IsMigrated(InventoryRow r, ISet<string> channelNames) => channelNames.Contains(r.Name);

    /// <summary>Every word must appear in the name, partner, type, documents, purpose or description. Name matches rank first.</summary>
    public static List<InventoryRow> Search(IEnumerable<InventoryRow> rows, string? q, string? partner = null, string? kind = null, string? direction = null, string? node = null)
    {
        var words = Regex.Matches((q ?? "").ToLowerInvariant(), @"[\p{L}\p{N}_\-\.]+").Select(m => m.Value).Where(w => w.Length > 1).ToList();
        return rows.Where(r =>
                (string.IsNullOrWhiteSpace(partner) || r.Partner.Contains(partner.Trim(), StringComparison.OrdinalIgnoreCase)) &&
                (string.IsNullOrWhiteSpace(kind) || r.Kind.Equals(kind.Trim(), StringComparison.OrdinalIgnoreCase)) &&
                (string.IsNullOrWhiteSpace(direction) || r.Direction.Equals(direction.Trim(), StringComparison.OrdinalIgnoreCase)) &&
                (string.IsNullOrWhiteSpace(node) || r.Node.Equals(node.Trim(), StringComparison.OrdinalIgnoreCase)) &&
                words.All(w => $"{r.Name} {r.Partner} {r.Kind} {r.Documents} {r.Purpose} {r.Description} {r.Direction}".Contains(w, StringComparison.OrdinalIgnoreCase)))
            .OrderByDescending(r => words.Count(w => r.Name.Contains(w, StringComparison.OrdinalIgnoreCase)))
            .ThenBy(r => r.Name, StringComparer.OrdinalIgnoreCase).ToList();
    }

    public static InventorySummary Summarize(IReadOnlyList<InventoryRow> rows, ISet<string> channelNames) => new()
    {
        Interfaces = rows.Count,
        Partners = rows.Select(r => r.Partner).Where(p => p.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).Count(),
        Migrated = rows.Count(r => IsMigrated(r, channelNames)),
        Disabled = rows.Count(IsDisabled),
        HardCodedSecrets = rows.Count(HasHardCodedSecret),
        ByNode = rows.GroupBy(r => r.Node).ToDictionary(g => g.Key, g => g.Count()),
        ByKind = rows.GroupBy(r => r.Kind.Length > 0 ? r.Kind : "(none)").OrderByDescending(g => g.Count()).ToDictionary(g => g.Key, g => g.Count()),
        ByDirection = rows.GroupBy(r => r.Direction.Length > 0 ? r.Direction : "(none)").ToDictionary(g => g.Key, g => g.Count()),
        TopPartners = rows.Where(r => r.Partner.Length > 0).GroupBy(r => r.Partner, StringComparer.OrdinalIgnoreCase)
            .Select(g => (g.Key, g.Count())).OrderByDescending(x => x.Item2).ThenBy(x => x.Key).Take(15).ToList()
    };

    /// <summary>The interface the text names: the longest inventory name that appears in it.</summary>
    public static InventoryRow? Named(string text, IEnumerable<InventoryRow> rows) =>
        rows.Where(r => r.Name.Length >= 4 && text.Contains(r.Name, StringComparison.OrdinalIgnoreCase)).OrderByDescending(r => r.Name.Length).FirstOrDefault();

    /// <summary>The partner the text names (whole words), longest first.</summary>
    public static string? PartnerIn(string text, IEnumerable<InventoryRow> rows) =>
        rows.Select(r => r.Partner).Where(p => p.Length >= 3).Distinct(StringComparer.OrdinalIgnoreCase)
            .Where(p => Regex.IsMatch(text, $@"(?<![\p{{L}}\p{{N}}]){Regex.Escape(p)}(?![\p{{L}}\p{{N}}])", RegexOptions.IgnoreCase))
            .OrderByDescending(p => p.Length).FirstOrDefault();

    /// <summary>One interface for the Copilot or the page: all fields with the JSON columns as objects.</summary>
    public static JsonObject Describe(InventoryRow r, bool migrated) => new()
    {
        ["node"] = r.Node, ["name"] = r.Name, ["type"] = r.Kind, ["direction"] = r.Direction, ["role"] = r.Role, ["partner"] = r.Partner,
        ["documents"] = r.Documents, ["purpose"] = r.Purpose, ["processOfConnection"] = r.Process, ["mirthDescription"] = r.Description, ["notes"] = r.Notes,
        ["migratedToNexBridge"] = migrated, ["disabled"] = IsDisabled(r),
        ["technical"] = JsonNode.Parse(r.Details), ["destinations"] = JsonNode.Parse(r.Destinations), ["routes"] = JsonNode.Parse(r.Routes)
    };

    public static InventoryRow ToRow(InventoryItem i) => new()
    {
        Node = i.Node, Name = i.Name, Kind = i.Kind, Direction = i.Direction, Role = i.Role, Partner = i.Partner, Documents = i.Documents,
        Purpose = i.Purpose, Process = i.Process, Description = i.Description, Notes = i.Notes,
        Details = i.Details.ToJsonString(), Destinations = i.Destinations.ToJsonString(), Routes = i.Routes.ToJsonString()
    };

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    public static string Brief(IEnumerable<InventoryRow> rows, ISet<string> channelNames, int take = 40) => JsonSerializer.Serialize(rows.Take(take).Select(r => new
    {
        r.Node, r.Name, type = r.Kind, r.Direction, r.Partner, r.Documents, purpose = r.Purpose.Length > 200 ? r.Purpose[..200] + "…" : r.Purpose,
        migrated = IsMigrated(r, channelNames), disabled = IsDisabled(r)
    }), Web);
}
