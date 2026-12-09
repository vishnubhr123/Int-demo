using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Engine.Formats.X12;
namespace Engine.Runtime.Tracking;

/// <summary>A business process: its document steps, how they are linked (match key), deadlines and variance checks. Stored as JSON per tenant.</summary>
public sealed class ProcessDefinition
{
    public string Name { get; set; } = "";
    /// <summary>order or claim (claims hold patient data: keys and amounts are masked for Viewers).</summary>
    public string Kind { get; set; } = "order";
    public List<ProcessStep> Steps { get; set; } = [];
    public List<VarianceCheck> Checks { get; set; } = [];
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };
    public string ToJson() => JsonSerializer.Serialize(this, Json);
    public static ProcessDefinition Parse(string json) => JsonSerializer.Deserialize<ProcessDefinition>(json, Json) ?? new();
}
public sealed class ProcessStep
{
    /// <summary>Step id, usually the document type (850) or a name.</summary>
    public string Id { get; set; } = "";
    /// <summary>850, 855, 856, 810, 837, 277CA, 277 or 835.</summary>
    public string DocType { get; set; } = "";
    public string Name { get; set; } = "";
    /// <summary>Where the match key is, for example BEG03, PRF01, BIG04, CLM01, REF[PO]02 (the REF whose 01 is PO) or CLM05-1.</summary>
    public string KeyPath { get; set; } = "";
    /// <summary>Per partner (GS sender or receiver id): another key path.</summary>
    public Dictionary<string, string> PartnerKeyPaths { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    public bool Required { get; set; } = true;
    /// <summary>The first step opens a transaction; a later step that arrives first opens one marked "started out of order".</summary>
    public bool First { get; set; }
    /// <summary>The deadline counts from this earlier step's document.</summary>
    public string? After { get; set; }
    public double? DeadlineHours { get; set; }
}
public sealed class VarianceCheck
{
    public string Id { get; set; } = "";
    /// <summary>The earlier step (the reference) and the later step that must agree with it.</summary>
    public string From { get; set; } = "";
    public string To { get; set; } = "";
    /// <summary>quantity, price or amount.</summary>
    public string Field { get; set; } = "quantity";
    /// <summary>equal, or notMore (the later value may not exceed the earlier one).</summary>
    public string Rule { get; set; } = "equal";
    public decimal Absolute { get; set; }
    public decimal Percent { get; set; }
    /// <summary>line (line number) or item (item id).</summary>
    public string MatchBy { get; set; } = "line";
    public string Text { get; set; } = "";
}
public sealed record DocLine(string Line, string Item, decimal? Quantity, decimal? Price, decimal? Amount);
public sealed record DocKey(string Key, List<DocLine> Lines);
public sealed record DocTxn(string DocType, string Control, string Sender, string Receiver, List<X12Segment> Segments);

public static class BuiltInProcesses
{
    public static ProcessDefinition OrderToInvoice() => new()
    {
        Name = "Order to invoice", Kind = "order",
        Steps =
        [
            new() { Id = "850", DocType = "850", Name = "Purchase order", KeyPath = "BEG03", First = true },
            new() { Id = "855", DocType = "855", Name = "Order acknowledgment", KeyPath = "BAK03", After = "850", DeadlineHours = 24 },
            new() { Id = "856", DocType = "856", Name = "Ship notice", KeyPath = "PRF01", After = "850", DeadlineHours = 72 },
            new() { Id = "810", DocType = "810", Name = "Invoice", KeyPath = "BIG04", After = "856", DeadlineHours = 120 },
        ],
        Checks =
        [
            new() { Id = "ack-price", From = "850", To = "855", Field = "price", Rule = "equal", Text = "The acknowledged price differs from the order." },
            new() { Id = "ack-quantity", From = "850", To = "855", Field = "quantity", Rule = "equal", Text = "The acknowledged quantity differs from the order." },
            new() { Id = "ship-quantity", From = "850", To = "856", Field = "quantity", Rule = "notMore", Text = "More was shipped than ordered." },
            new() { Id = "invoice-quantity", From = "856", To = "810", Field = "quantity", Rule = "notMore", Text = "More was invoiced than shipped." },
            new() { Id = "invoice-price", From = "850", To = "810", Field = "price", Rule = "equal", Text = "The invoiced price differs from the order." },
        ]
    };
    public static ProcessDefinition ClaimToPayment() => new()
    {
        Name = "Claim to payment", Kind = "claim",
        Steps =
        [
            new() { Id = "837", DocType = "837", Name = "Claim", KeyPath = "CLM01", First = true },
            new() { Id = "277CA", DocType = "277CA", Name = "Claim acknowledgment", KeyPath = "TRN02", Required = false, After = "837", DeadlineHours = 48 },
            new() { Id = "835", DocType = "835", Name = "Payment", KeyPath = "CLP01", After = "837", DeadlineHours = 720 },
        ],
        Checks = [new() { Id = "paid-charge", From = "837", To = "835", Field = "amount", Rule = "equal", Text = "The payment refers to a different claim charge than was billed." }]
    };
    public static IEnumerable<ProcessDefinition> All => [OrderToInvoice(), ClaimToPayment()];
    public static readonly HashSet<string> DocTypes = new(StringComparer.Ordinal) { "850", "855", "856", "810", "837", "277", "277CA", "835" };
}

/// <summary>Reads X12 documents for tracking: their transactions, match keys and a short line summary.</summary>
public static partial class X12DocReader
{
    public static List<DocTxn> Read(string content)
    {
        var res = new List<DocTxn>();
        foreach (var ic in X12Parser.Parse(content))
            foreach (var g in ic.Groups)
                foreach (var t in g.Transactions)
                {
                    var type = t.SetId == "277" && (g.Gs.E(8).Contains("X214", StringComparison.Ordinal) || t.St.E(3).Contains("X214", StringComparison.Ordinal)) ? "277CA" : t.SetId;
                    res.Add(new DocTxn(type, t.ControlNumber, g.Gs.E(2).Trim(), g.Gs.E(3).Trim(), t.Body));
                }
        return res;
    }
    [GeneratedRegex(@"^(?<seg>[A-Z][A-Z0-9]{1,2})(\[(?<q>[A-Z0-9]{1,3})\])?(?<pos>\d{2})(-(?<sub>\d{1,2}))?$")]
    public static partial Regex PathRx();
    public static bool IsValidPath(string path) => PathRx().IsMatch(path.Trim());
    /// <summary>The match keys of a transaction (one per occurrence, for example each CLM01 of an 837), each with the lines that follow it.</summary>
    public static List<DocKey> Keys(DocTxn t, string path, char sub = ':')
    {
        var m = PathRx().Match(path.Trim());
        if (!m.Success) return [];
        var seg = m.Groups["seg"].Value; var q = m.Groups["q"].Success ? m.Groups["q"].Value : null;
        var pos = int.Parse(m.Groups["pos"].Value, CultureInfo.InvariantCulture); var sp = m.Groups["sub"].Success ? int.Parse(m.Groups["sub"].Value, CultureInfo.InvariantCulture) : 0;
        var keys = new List<DocKey>();
        DocKey? current = null;
        var pending = new List<DocLine>();   // lines before the first key (an 810 with BIG after nothing) go to the first key
        var lines = new LineState(t.DocType);
        foreach (var s in t.Segments)
        {
            if (s.Id == seg && (q is null || s.E(1).Trim() == q))
            {
                var v = s.E(pos).Trim();
                if (sp > 0) { var parts = v.Split(sub); v = sp <= parts.Length ? parts[sp - 1].Trim() : ""; }
                if (v.Length > 0)
                {
                    current = keys.FirstOrDefault(k => k.Key == v);
                    if (current is null) { current = new DocKey(v, []); keys.Add(current); }
                    if (pending.Count > 0) { current.Lines.AddRange(pending); pending.Clear(); }
                }
            }
            if (lines.Take(s) is { } line) { if (current is null) pending.Add(line); else if (current.Lines.Count < 5000) current.Lines.Add(line); }
            else if (t.DocType == "855" && s.Id == "ACK" && (current?.Lines ?? pending) is { Count: > 0 } ls && Num(s.E(2)) is { } ackQty)
                ls[^1] = ls[^1] with { Quantity = ackQty };   // the acknowledged quantity replaces the ordered one
        }
        return keys;
    }
    private sealed class LineState(string docType)
    {
        private string _item = ""; private string _lin = "";
        public DocLine? Take(X12Segment s)
        {
            switch (docType, s.Id)
            {
                case ("850" or "855", "PO1"): return new DocLine(s.E(1).Trim(), Item(s, 6), Num(s.E(2)), Num(s.E(4)), null);
                case ("810", "IT1"): return new DocLine(s.E(1).Trim(), Item(s, 6), Num(s.E(2)), Num(s.E(4)), null);
                case ("856", "LIN"): _lin = s.E(1).Trim(); _item = Item(s, 2); return null;
                case ("856", "SN1"): return new DocLine(_lin.Length > 0 ? _lin : s.E(1).Trim(), _item, Num(s.E(2)), null, null);
                case ("837", "CLM"): return new DocLine("claim", "", null, null, Num(s.E(2)));
                case ("835", "CLP"): return new DocLine("claim", "", null, Num(s.E(4)), Num(s.E(3)));
                default: return null;
            }
        }
    }
    /// <summary>The first product id of qualifier/id pairs starting at <paramref name="from"/> (PO106/PO107, IT106/IT107, LIN02/LIN03).</summary>
    private static string Item(X12Segment s, int from)
    {
        for (var i = from; i + 1 <= s.Elements.Count; i += 2) if (s.E(i + 1).Trim() is { Length: > 0 } id) return id;
        return "";
    }
    private static decimal? Num(string v) => decimal.TryParse(v.Trim(), NumberStyles.Number, CultureInfo.InvariantCulture, out var d) ? d : null;
}

/// <summary>A mismatch between two documents of a transaction, with both values.</summary>
public sealed record Mismatch(string Check, string FromStep, string ToStep, string Line, string Field, decimal? Expected, decimal? Actual, string Text);

public static class VarianceChecker
{
    /// <summary>Compares the documents of a transaction. Quantities of several documents of one step (partial shipments) are added up; prices come from the latest.</summary>
    public static List<Mismatch> Check(ProcessDefinition def, IReadOnlyList<(string Step, List<DocLine> Lines)> docs)
    {
        var res = new List<Mismatch>();
        foreach (var c in def.Checks)
        {
            var from = Aggregate(docs.Where(d => d.Step == c.From).Select(d => d.Lines), c.MatchBy);
            var to = Aggregate(docs.Where(d => d.Step == c.To).Select(d => d.Lines), c.MatchBy);
            if (from.Count == 0 || to.Count == 0) continue;
            foreach (var (key, t) in to)
            {
                if (!from.TryGetValue(key, out var f)) { res.Add(new Mismatch(c.Id, c.From, c.To, key, c.Field, null, Value(t, c.Field), $"Line {key} is on the {c.To} but not on the {c.From}.")); continue; }
                var a = Value(t, c.Field); var e = Value(f, c.Field);
                if (a is null || e is null) continue;
                var tol = Math.Max(c.Absolute, Math.Abs(e.Value) * c.Percent / 100m);
                var bad = c.Rule == "notMore" ? a.Value > e.Value + tol : Math.Abs(a.Value - e.Value) > tol;
                if (bad) res.Add(new Mismatch(c.Id, c.From, c.To, key, c.Field, e, a, c.Text.Length > 0 ? c.Text : $"{c.Field} on the {c.To} differs from the {c.From}."));
            }
        }
        return res;
    }
    private static decimal? Value(DocLine l, string field) => field switch { "price" => l.Price, "amount" => l.Amount, _ => l.Quantity };
    private static Dictionary<string, DocLine> Aggregate(IEnumerable<List<DocLine>> docs, string matchBy)
    {
        var res = new Dictionary<string, DocLine>(StringComparer.Ordinal);
        foreach (var lines in docs)
            foreach (var l in lines)
            {
                var key = matchBy == "item" && l.Item.Length > 0 ? l.Item : l.Line;
                if (key.Length == 0) continue;
                res[key] = res.TryGetValue(key, out var prev)
                    ? prev with { Quantity = (prev.Quantity ?? 0) + (l.Quantity ?? 0), Price = l.Price ?? prev.Price, Amount = l.Amount ?? prev.Amount }
                    : l;
            }
        return res;
    }
}
