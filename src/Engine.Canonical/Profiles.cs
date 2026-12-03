using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
namespace Engine.Canonical;

/// <summary>A vendor profile: which format the vendor sends, and the ordered routines with their parameters. Stored as versioned JSON.</summary>
public sealed class VendorProfile
{
    public string Vendor { get; set; } = "";
    public string Document { get; set; } = "invoice";
    public string Format { get; set; } = "x12-810";
    public FormatSettings FormatSettings { get; set; } = new();
    public List<RoutineStep> Routines { get; set; } = [];
    /// <summary>Check stage: totals within this amount tie out.</summary>
    public decimal Tolerance { get; set; } = 0.01m;

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    public string ToJson() => JsonSerializer.Serialize(this, Json);
    public static VendorProfile FromJson(string json) => JsonSerializer.Deserialize<VendorProfile>(json, Json) ?? new();

    public List<string> Validate()
    {
        var e = new List<string>();
        if (string.IsNullOrWhiteSpace(Vendor)) e.Add("Enter the vendor.");
        if (Document != "invoice") e.Add("Only invoices and credits can be processed by profiles so far.");
        if (!BaseMappers.Formats.Contains(Format)) e.Add($"Choose a format: {string.Join(", ", BaseMappers.Formats)}.");
        if (Format == "delimited" && (!FormatSettings.Columns.ContainsKey("invoiceNumber") || !(FormatSettings.Columns.ContainsKey("amount") || FormatSettings.Columns.ContainsKey("unitPrice"))))
            e.Add("A delimited file needs at least the invoice number column and the line amount (or unit price) column.");
        foreach (var r in Routines)
            if (global::Engine.Canonical.Routines.Catalog.All(c => c.Id != r.Id)) e.Add($"Routine '{r.Id}' does not exist.");
        if (Routines.GroupBy(r => r.Id).Any(g => g.Count() > 1 && g.Key != "r6")) e.Add("Each routine may appear once (only r6 lookups may repeat).");
        if (Tolerance is < 0 or > 10) e.Add("The tie-out tolerance must be between 0 and 10.");
        return e;
    }

    /// <summary>Starting point for a new vendor: the usual routine order with OnCare's charge-code table.</summary>
    public static VendorProfile Template(string vendor, string format)
    {
        JsonObject Table(Dictionary<string, string> t) => new(t.Select(kv => KeyValuePair.Create(kv.Key, (JsonNode?)kv.Value)));
        return new VendorProfile
        {
            Vendor = vendor, Format = format,
            FormatSettings = format == "delimited" ? new FormatSettings { Columns = new(StringComparer.OrdinalIgnoreCase) { ["invoiceNumber"] = "Invoice", ["invoiceDate"] = "Date", ["poNumber"] = "PO", ["shipToId"] = "Account", ["itemId"] = "Item", ["description"] = "Description", ["quantity"] = "Qty", ["uom"] = "UOM", ["unitPrice"] = "Price", ["amount"] = "Amount", ["tax"] = "Tax", ["shipping"] = "Freight", ["total"] = "Total" } } : new(),
            Routines =
            [
                new() { Id = "r10", Params = new JsonObject { ["currency"] = "USD", ["platform"] = "OnCare", ["uppercaseUom"] = true, ["transactionIdFrom"] = "poNumber" } },
                new() { Id = "r7", Params = new JsonObject { ["table"] = Table(global::Engine.Canonical.Routines.OncareSacTable), ["unknown"] = "hold" } },
                new() { Id = "r1", Params = new JsonObject { ["matchOn"] = "shipTo", ["table"] = new JsonObject(), ["onMissing"] = "keep" } },
                new() { Id = "r2", Params = new JsonObject { ["creditCodes"] = "CR,CN,creditMemo,lineLevelCreditMemo", ["creditIfTotalNegative"] = true } },
                new() { Id = "r3" },
                new() { Id = "r4", Params = new JsonObject { ["tolerance"] = 0.01, ["taxVariance"] = 0 } },
            ]
        };
    }
}

public sealed record PipelineResult(List<CanonicalInvoice> Documents, string? FailedReason)
{
    public bool AnyHeld => FailedReason is not null || Documents.Any(d => d.Held);
    public IEnumerable<string> HoldCodes => FailedReason is not null ? ["PARSE_FAILED"] : Documents.SelectMany(d => d.Holds.Select(h => h.Code)).Distinct();
    public string HoldSummary => FailedReason ?? string.Join("\n", Documents.Where(d => d.Held).SelectMany(d => d.Holds.Select(h => $"[{h.Code}] Invoice {d.InvoiceNumber}: {h.Message}")));
}

/// <summary>Receive -> parse and map -> routines -> check. Delivery and routing are done by the channel.</summary>
public static class Pipeline
{
    public static PipelineResult Run(VendorProfile p, string content)
    {
        List<CanonicalInvoice> docs;
        try { docs = BaseMappers.Map(p.Format, content, p.FormatSettings); }
        catch (MappingFailed ex) { return new PipelineResult([], ex.Message); }
        foreach (var d in docs)
        {
            d.Trace.Add($"map: {p.Format} -> canonical {d.Contract}, {d.Lines.Count} line(s), {d.Charges.Count + d.Lines.Sum(l => l.Charges.Count)} charge(s)");
            foreach (var step in p.Routines) global::Engine.Canonical.Routines.Apply(step, d);
            global::Engine.Canonical.Routines.Check(d, p.Tolerance);
        }
        return new PipelineResult(docs, null);
    }
}

/// <summary>One golden file: a real input and the output the old path (PCU, OnCare's parser) produced for it.</summary>
public sealed class GoldenExpectation
{
    public string InvoiceNumber { get; set; } = "";
    public string DocumentType { get; set; } = "";
    public decimal? Subtotal { get; set; }
    public decimal? Tax { get; set; }
    public decimal? Shipping { get; set; }
    public decimal? Other { get; set; }
    public decimal? Total { get; set; }
    public int? Lines { get; set; }
}

public sealed record GoldenDiff(string Key, string Invoice, string Field, string Expected, string Actual, bool Money);

/// <summary>Replays golden files through a profile and lists every difference against the old path.</summary>
public static class Parity
{
    private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    public static List<GoldenDiff> Compare(IReadOnlyList<GoldenExpectation> expected, PipelineResult actual)
    {
        var diffs = new List<GoldenDiff>();
        if (actual.FailedReason is not null) { diffs.Add(new GoldenDiff("file|read", "", "file", "readable", actual.FailedReason, false)); return diffs; }
        foreach (var e in expected)
        {
            var d = actual.Documents.FirstOrDefault(x => x.InvoiceNumber == e.InvoiceNumber);
            if (d is null) { diffs.Add(new GoldenDiff($"{e.InvoiceNumber}|missing", e.InvoiceNumber, "invoice", "present", "missing", true)); continue; }
            void M(string field, decimal? exp, decimal act)
            {
                if (exp is { } x && Math.Abs(x - act) > 0.005m) diffs.Add(new GoldenDiff($"{e.InvoiceNumber}|{field}", e.InvoiceNumber, field, x.ToString("0.00", Inv), act.ToString("0.00", Inv), true));
            }
            if (e.DocumentType.Length > 0 && e.DocumentType != d.DocumentType) diffs.Add(new GoldenDiff($"{e.InvoiceNumber}|type", e.InvoiceNumber, "document type", e.DocumentType, d.DocumentType, true));
            M("subtotal", e.Subtotal, d.Summary.Subtotal);
            M("tax", e.Tax, d.Summary.Tax);
            M("shipping", e.Shipping, d.Summary.Shipping);
            M("other charges", e.Other, d.Summary.Other + d.Summary.Discount + d.Summary.Deposit);
            M("total", e.Total, d.Summary.Total);
            if (e.Lines is { } n && n != d.Lines.Count) diffs.Add(new GoldenDiff($"{e.InvoiceNumber}|lines", e.InvoiceNumber, "line count", n.ToString(Inv), d.Lines.Count.ToString(Inv), false));
        }
        foreach (var extra in actual.Documents.Where(d => expected.All(e => e.InvoiceNumber != d.InvoiceNumber)))
            diffs.Add(new GoldenDiff($"{extra.InvoiceNumber}|extra", extra.InvoiceNumber, "invoice", "absent", "present", true));
        return diffs;
    }

    /// <summary>
    /// Expected values from OnCare invoice JSON (the output of the OnCare parser): netAmount, otherChargesAmount, totalAmount and the
    /// counted charges by type. OnCare folds discounts, deposits and other charges into "other charges".
    /// </summary>
    public static List<GoldenExpectation> FromOncareOutput(JsonNode oncare)
    {
        var list = new List<GoldenExpectation>();
        foreach (var inv in oncare["invoices"]?.AsArray().OfType<JsonObject>() ?? [])
        {
            decimal Sum(string type) => (inv["charges"]?.AsArray().OfType<JsonObject>() ?? [])
                .Where(c => c["type"]?.ToString() == type && c["ignoreOnGlCoding"]?.GetValue<bool>() != true).Sum(c => c["amount"]?.GetValue<decimal>() ?? 0)
                + (inv["lines"]?.AsArray().OfType<JsonObject>() ?? []).SelectMany(l => l["charges"]?.AsArray().OfType<JsonObject>() ?? [])
                .Where(c => c["type"]?.ToString() == type && c["ignoreOnGlCoding"]?.GetValue<bool>() != true).Sum(c => c["amount"]?.GetValue<decimal>() ?? 0);
            var tax = Sum("Tax"); var ship = Sum("ShippingCharge") + Sum("DropCharge");
            list.Add(new GoldenExpectation
            {
                InvoiceNumber = inv["invoiceNumber"]?.ToString() ?? "",
                DocumentType = inv["isCredit"]?.GetValue<bool?>() == true ? "credit" : "invoice",
                Subtotal = inv["netAmount"]?.GetValue<decimal?>(), Tax = tax, Shipping = ship,
                Other = (inv["otherChargesAmount"]?.GetValue<decimal?>() ?? 0) - tax - ship,
                Total = inv["totalAmount"]?.GetValue<decimal?>(),
            });
        }
        return list;
    }
}
