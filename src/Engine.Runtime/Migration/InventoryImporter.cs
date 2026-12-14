using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using ClosedXML.Excel;

namespace Engine.Runtime.Migration;

/// <summary>One interface (Mirth channel) of an interface inventory, with what it is for and how it connects.</summary>
public sealed class InventoryItem
{
    public string Node { get; set; } = "";
    public string Name { get; set; } = "";
    public string Kind { get; set; } = "";
    public string Direction { get; set; } = "";
    public string Role { get; set; } = "";
    public string Partner { get; set; } = "";
    public string Documents { get; set; } = "";
    public string Purpose { get; set; } = "";
    public string Process { get; set; } = "";
    public string Description { get; set; } = "";
    public string Notes { get; set; } = "";
    /// <summary>The Technical Details row: source connector, upstream and downstream channels, tables, config variables ...</summary>
    public JsonObject Details { get; set; } = new();
    public JsonArray Destinations { get; set; } = new();
    /// <summary>Routing Map rows where this interface is the sender or the receiver.</summary>
    public JsonArray Routes { get; set; } = new();
}

public sealed record InventoryParse(string Node, List<InventoryItem> Items, List<string> Notes, int SecretsMasked);

/// <summary>
/// Reads a Mirth interface inventory workbook: sheets Interfaces, Technical Details, Destinations, Routing Map and a Vendor or Client Matrix,
/// found by their headers. Values that look like secrets (Slack webhooks, tokens, passwords) are masked before anything is kept.
/// </summary>
public static class InventoryImporter
{
    public const int MaxRows = 20_000;

    private static readonly Regex Secret = new(
        @"(?<k>hooks\.slack\.com/services/)[^\s'""<>)]+|xox[abprs]-[\w-]{8,}|sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|(?<k>Bearer\s+)[A-Za-z0-9\-\._~+/]{12,}=*|(?<k>(?:password|passwd|pwd|secret|token|api[_-]?key)\s*[:=]\s*['""]?)[^\s'"",;]{4,}",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);

    public static (string Text, int Masked) MaskSecrets(string text)
    {
        var n = 0;
        var t = Secret.Replace(text, m => { n++; return (m.Groups["k"].Success ? m.Groups["k"].Value : "") + "***"; });
        return (t, n);
    }

    private static string Norm(string h) => Regex.Replace(h.Trim().ToLowerInvariant(), @"[^a-z0-9#]+", " ").Trim();

    private sealed class Sheet(string name, List<string> headers, List<string[]> rows)
    {
        public string Name { get; } = name;
        public List<string> Headers { get; } = headers;
        public List<string[]> Rows { get; } = rows;
        public int Col(params string[] names)
        {
            foreach (var n in names) { var i = Headers.FindIndex(h => Norm(h) == Norm(n)); if (i >= 0) return i; }
            return -1;
        }
        public string Get(string[] row, int col) => col >= 0 && col < row.Length ? row[col] : "";
    }

    public static InventoryParse Parse(Stream xlsx, string fileName)
    {
        using var wb = new XLWorkbook(xlsx);
        var masked = 0;
        string Cell(IXLCell c)
        {
            var v = c.GetFormattedString()?.Trim() ?? "";
            var (t, n) = MaskSecrets(v);
            masked += n;
            return t;
        }
        var sheets = new List<Sheet>();
        string node = "";
        foreach (var ws in wb.Worksheets)
        {
            var used = ws.RangeUsed();
            if (used is null) continue;
            var all = used.Rows().Take(MaxRows).Select(r => r.Cells(1, used.ColumnCount()).Select(Cell).ToArray()).ToList();
            if (ws.Name.Equals("Overview", StringComparison.OrdinalIgnoreCase) && all.Count > 0) node = all[0].FirstOrDefault(x => x.Length > 0) ?? "";
            // the header row is the first row with at least three filled cells
            var hi = all.FindIndex(r => r.Count(c => c.Length > 0) >= 3);
            if (hi < 0) continue;
            sheets.Add(new Sheet(ws.Name, all[hi].ToList(), all.Skip(hi + 1).Where(r => r.Any(c => c.Length > 0)).ToList()));
        }
        if (node.Length == 0) node = Path.GetFileNameWithoutExtension(fileName);
        node = node.Trim();

        var notes = new List<string>();
        var items = new Dictionary<string, InventoryItem>(StringComparer.OrdinalIgnoreCase);
        InventoryItem Item(string name) => items.TryGetValue(name, out var it) ? it : items[name] = new InventoryItem { Node = node, Name = name };

        var main = sheets.FirstOrDefault(s => s.Col("Interface Name") >= 0 && s.Col("Purpose") >= 0);
        if (main is null) throw new InvalidDataException("This workbook has no Interfaces sheet (a sheet with the columns Interface Name and Purpose).");
        int cName = main.Col("Interface Name"), cType = main.Col("Type"), cDir = main.Col("Direction"), cRole = main.Col("Role"),
            cPartner = main.Col("Vendor", "Client / Partner", "Client", "Partner"), cDocs = main.Col("Documents"), cPurpose = main.Col("Purpose"),
            cProc = main.Col("Process of Connection", "Process"), cDesc = main.Col("Mirth Description", "Description"), cNotes = main.Col("Notes");
        foreach (var r in main.Rows)
        {
            var name = main.Get(r, cName);
            if (name.Length == 0) continue;
            var it = Item(name);
            it.Kind = main.Get(r, cType); it.Direction = main.Get(r, cDir); it.Role = main.Get(r, cRole); it.Partner = main.Get(r, cPartner);
            it.Documents = main.Get(r, cDocs); it.Purpose = main.Get(r, cPurpose); it.Process = main.Get(r, cProc);
            it.Description = main.Get(r, cDesc); it.Notes = main.Get(r, cNotes);
        }

        var tech = sheets.FirstOrDefault(s => s != main && s.Col("Interface Name") >= 0 && s.Col("Source Connector") >= 0);
        if (tech is not null)
        {
            var c = tech.Col("Interface Name");
            foreach (var r in tech.Rows)
            {
                var name = tech.Get(r, c);
                if (name.Length == 0) continue;
                var d = Item(name).Details;
                for (var i = 0; i < tech.Headers.Count; i++)
                    if (i != c && tech.Headers[i].Length > 0 && tech.Get(r, i).Length > 0) d[tech.Headers[i]] = tech.Get(r, i);
            }
        }
        else notes.Add("No Technical Details sheet.");

        var dest = sheets.FirstOrDefault(s => s.Col("Interface Name") >= 0 && s.Col("Destination Name") >= 0);
        if (dest is not null)
        {
            var c = dest.Col("Interface Name");
            foreach (var r in dest.Rows)
            {
                var name = dest.Get(r, c);
                if (name.Length == 0) continue;
                var o = new JsonObject();
                for (var i = 0; i < dest.Headers.Count; i++)
                    if (i != c && dest.Headers[i].Length > 0 && dest.Get(r, i).Length > 0) o[dest.Headers[i]] = dest.Get(r, i);
                Item(name).Destinations.Add(o);
            }
        }

        var routes = sheets.FirstOrDefault(s => s.Col("From Channel") >= 0 && s.Col("To Channel") >= 0);
        if (routes is not null)
        {
            int cf = routes.Col("From Channel"), ct = routes.Col("To Channel"), cv = routes.Col("Via Destination"), cc = routes.Col("Filter / Condition", "Condition"), ck = routes.Col("Routing Kind");
            foreach (var r in routes.Rows)
            {
                var from = routes.Get(r, cf); var to = routes.Get(r, ct);
                if (from.Length == 0 || to.Length == 0) continue;
                JsonObject Route() => new() { ["from"] = from, ["to"] = to, ["via"] = routes.Get(r, cv), ["condition"] = routes.Get(r, cc), ["kind"] = routes.Get(r, ck) };
                Item(from).Routes.Add(Route());
                if (!from.Equals(to, StringComparison.OrdinalIgnoreCase)) Item(to).Routes.Add(Route());
            }
        }

        // Vendor Matrix / Client Matrix: first column the partner, each cell an interface of that partner
        var matrix = sheets.FirstOrDefault(s => s.Headers.Count > 1 && (Norm(s.Headers[0]) is "vendor" or "client partner" or "client" or "partner"));
        if (matrix is not null)
            foreach (var r in matrix.Rows)
            {
                var partner = matrix.Get(r, 0);
                if (partner.Length == 0 || partner.StartsWith('(')) continue;
                for (var i = 1; i < matrix.Headers.Count; i++)
                    foreach (var name in matrix.Get(r, i).Split([',', ';', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                    {
                        var it = Item(name);
                        if (it.Partner.Length == 0) it.Partner = partner;
                        if (it.Kind.Length == 0) it.Kind = matrix.Headers[i];
                    }
            }
        if (masked > 0) notes.Add($"{masked} secret value(s) such as Slack webhook addresses were masked and not kept.");
        return new InventoryParse(node, items.Values.OrderBy(i => i.Name, StringComparer.OrdinalIgnoreCase).ToList(), notes, masked);
    }
}
