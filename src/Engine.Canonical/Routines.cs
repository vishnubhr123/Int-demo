using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
namespace Engine.Canonical;

public sealed record RoutineParam(string Key, string Label, string Kind, string Help, string? Default = null);
public sealed record RoutineInfo(string Id, string Name, string WhatItDoes, RoutineParam[] Params);

/// <summary>One routine with its parameters, as listed in a profile.</summary>
public sealed class RoutineStep
{
    public string Id { get; set; } = "";
    public JsonObject Params { get; set; } = new();
    public string P(string key, string fallback = "") => Params[key] is JsonValue v ? v.ToString() : fallback;
    public bool B(string key, bool fallback) => Params[key] is JsonValue v && bool.TryParse(v.ToString(), out var b) ? b : fallback;
    public decimal D(string key, decimal fallback) => Params[key] is JsonValue v && decimal.TryParse(v.ToString(), NumberStyles.Number, CultureInfo.InvariantCulture, out var d) ? d : fallback;
    public List<string> L(string key, List<string> fallback) => Params[key] is JsonArray a ? a.Select(x => x?.ToString() ?? "").Where(x => x.Length > 0).ToList()
        : Params[key] is JsonValue v ? v.ToString().Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList() : fallback;
    public Dictionary<string, string> M(string key) => Params[key] is JsonObject o
        ? o.ToDictionary(kv => kv.Key, kv => kv.Value?.ToString() ?? "", StringComparer.OrdinalIgnoreCase) : new(StringComparer.OrdinalIgnoreCase);
}

/// <summary>
/// The routine library. Each routine is generic and tested; a vendor profile only chooses routines, orders them and sets parameters.
/// No routine branches on a vendor or customer name.
/// </summary>
public static class Routines
{
    /// <summary>Charge codes OnCare's EDI 810 parser recognises today, with the kind it books them as. Profiles start from this table.</summary>
    public static readonly Dictionary<string, string> OncareSacTable = new(StringComparer.OrdinalIgnoreCase)
    {
        ["D200"] = "shipping", ["D220"] = "shipping", ["D240"] = "shipping", ["D260"] = "shipping", ["D270"] = "shipping", ["F050"] = "shipping",
        ["F000"] = "shipping", ["H090"] = "shipping", ["A010"] = "shipping", ["D500"] = "shipping", ["G830"] = "shipping",
        ["H740"] = "tax", ["H750"] = "tax", ["I170"] = "discount", ["C310"] = "discount", ["I530"] = "discount", ["B570"] = "deposit",
        ["H550"] = "other", ["AFEE"] = "other", ["C240"] = "other", ["D980"] = "other", ["9999"] = "other",
        ["Shipping"] = "shipping", ["SpecialHandling"] = "other",
    };

    public static readonly string[] Kinds = ["shipping", "tax", "discount", "deposit", "other", "ignore"];

    public static readonly IReadOnlyList<RoutineInfo> Catalog =
    [
        new("r1", "Resolve parties", "Finds our customer (Platform, CustomerCode, TenantId) from the partner's account number.",
        [
            new("matchOn", "Match on", "select:shipTo,billTo,poPrefix", "Which value identifies the customer.", "shipTo"),
            new("table", "Account table", "map", "Partner account -> CustomerCode|TenantId|Platform (Platform defaults to OnCare)."),
            new("onMissing", "When the account is not in the table", "select:hold,keep", "hold = the document waits with reason UNKNOWN_PARTY.", "hold"),
        ]),
        new("r2", "Sign and document type", "Decides invoice or credit from the partner's type code (and optionally a negative total), and makes credit amounts negative.",
        [
            new("creditCodes", "Codes that mean credit", "list", "EDI BIG07 or cXML purpose values, for example CR, CN, creditMemo.", "CR,CN,creditMemo,lineLevelCreditMemo"),
            new("creditIfTotalNegative", "A negative total means credit", "bool", "", "true"),
        ]),
        new("r3", "Build the summary", "Adds up lines, tax, freight, discounts, deposits and other charges into the summary.", []),
        new("r4", "Tie-out", "Compares the summary with the partner's stated total. A small tax difference can be booked as a tax variance.",
        [
            new("tolerance", "Allowed difference", "number", "Totals within this amount count as equal.", "0.01"),
            new("taxVariance", "Book tax differences up to", "number", "If only the tax is off by up to this amount, add a 'Tax variance' charge so the invoice ties out (OnCare's AllowedVariance). 0 = never.", "0"),
        ]),
        new("r5", "Allocate charges and tax", "Spreads invoice-level charges over the lines by line amount, for GL coding. Rounding goes to the largest line.",
        [ new("kinds", "Charges to spread", "list", "Kinds of invoice-level charges to allocate.", "shipping,tax,other") ]),
        new("r6", "Lookup maps", "Translates values with tables, for example the vendor's unit of measure to ours.",
        [
            new("field", "Field", "select:lines.uom,lines.itemId,shipTo.id,currency", "", "lines.uom"),
            new("table", "Table", "map", "Vendor value -> our value."),
            new("onMissing", "When a value is not in the table", "select:keep,hold", "", "keep"),
        ]),
        new("r7", "Charge-code table", "Books each partner charge code (EDI SAC, cXML charge) as freight, tax, discount, deposit, other or ignore.",
        [
            new("table", "Charge codes", "map", "Code -> shipping, tax, discount, deposit, other or ignore."),
            new("unknown", "Codes not in the table", "select:hold,other,ignore", "hold = never guess: the document waits with reason UNKNOWN_CHARGE_CODE.", "hold"),
        ]),
        new("r8", "Acknowledgement status", "For order acknowledgements: maps line status codes to accepted, rejected or backordered. (Purchase-order acknowledgements are not processed yet, so this routine has no effect on invoices.)",
        [ new("table", "Status codes", "map", "Code -> accepted, rejected, backordered, changed.") ]),
        new("r10", "Defaults and cleanup", "Trims text, cuts item names to 100 and item ids to 30 characters, removes zero charges and fills defaults.",
        [
            new("currency", "Default currency", "text", "", "USD"),
            new("platform", "Default platform", "text", "", "OnCare"),
            new("uppercaseUom", "Upper-case units of measure", "bool", "", "true"),
            new("transactionIdFrom", "Business transaction id from", "select:poNumber,invoiceNumber", "Links PO, acknowledgement and invoice.", "poNumber"),
        ]),
    ];

    private static decimal R2(decimal v) => Math.Round(v, 2, MidpointRounding.AwayFromZero);
    private static string Money(decimal v) => v.ToString("#,##0.00", CultureInfo.InvariantCulture);
    private static IEnumerable<Charge> AllCharges(CanonicalInvoice d) => d.Charges.Concat(d.Lines.SelectMany(l => l.Charges));
    private static void Hold(CanonicalInvoice d, string code, string message)
    {
        if (!d.Holds.Any(h => h.Code == code && h.Message == message)) d.Holds.Add(new Hold { Code = code, Message = message });
    }

    public static void Apply(RoutineStep step, CanonicalInvoice d)
    {
        switch (step.Id)
        {
            case "r1":
            {
                var key = step.P("matchOn", "shipTo") switch { "billTo" => d.BillTo.Id, "poPrefix" => d.PoNumber.Split('-', ' ')[0], _ => d.ShipTo.Id.Length > 0 ? d.ShipTo.Id : d.BillTo.Id };
                var table = step.M("table");
                if (table.TryGetValue(key, out var v))
                {
                    var parts = v.Split('|');
                    d.Customer.CustomerCode = parts[0].Trim();
                    if (parts.Length > 1) d.Customer.TenantId = parts[1].Trim();
                    if (parts.Length > 2 && parts[2].Trim().Length > 0) d.Customer.Platform = parts[2].Trim();
                    d.Customer.Name = d.ShipTo.Name.Length > 0 ? d.ShipTo.Name : d.BillTo.Name;
                    d.Trace.Add($"r1: account {key} is customer {d.Customer.CustomerCode}");
                }
                else if (step.P("onMissing", "hold") == "hold") Hold(d, "UNKNOWN_PARTY", $"Account '{key}' ({d.ShipTo.Name}) is not in the profile's account table.");
                else d.Trace.Add($"r1: account {key} not in the table; kept as it is");
                break;
            }
            case "r2":
            {
                var codes = step.L("creditCodes", ["CR", "CN", "creditMemo", "lineLevelCreditMemo"]);
                var stated = d.Stated.Total ?? 0m;
                var credit = codes.Any(c => c.Equals(d.SourceTypeCode, StringComparison.OrdinalIgnoreCase)) || (step.B("creditIfTotalNegative", true) && stated < 0);
                d.DocumentType = credit ? "credit" : "invoice";
                if (credit)
                {
                    // credits carry negative amounts; unit prices stay positive
                    foreach (var l in d.Lines) { l.Quantity = -Math.Abs(l.Quantity); l.Amount = -Math.Abs(l.Amount); foreach (var c in l.Charges) if (c.Kind != "discount") c.Amount = -Math.Abs(c.Amount); }
                    foreach (var c in d.Charges) if (c.Kind != "discount") c.Amount = -Math.Abs(c.Amount); else c.Amount = Math.Abs(c.Amount);
                    if (d.Stated.Total is { } t) d.Stated.Total = -Math.Abs(t);
                    if (d.Stated.Subtotal is { } s) d.Stated.Subtotal = -Math.Abs(s);
                }
                d.Trace.Add($"r2: type code '{d.SourceTypeCode}' -> {d.DocumentType}");
                break;
            }
            case "r3": BuildSummary(d); d.Trace.Add($"r3: lines {Money(d.Summary.Subtotal)} + charges = {Money(d.Summary.Total)}"); break;
            case "r4":
            {
                BuildSummary(d);
                if (d.Stated.Total is not { } vendor) { d.Trace.Add("r4: the partner sent no total; nothing to tie out"); break; }
                var diff = R2(vendor - d.Summary.Total);
                var taxVar = step.D("taxVariance", 0m);
                if (Math.Abs(diff) > step.D("tolerance", 0.01m) && taxVar > 0 && Math.Abs(diff) <= taxVar && AllCharges(d).Any(c => c.Kind == "tax"))
                {
                    d.Charges.Add(new Charge { Code = "TAX-VARIANCE", Kind = "tax", Amount = diff, Description = "Tax variance" });
                    BuildSummary(d);
                    d.Trace.Add($"r4: booked a tax variance of {Money(diff)}");
                }
                else d.Trace.Add(Math.Abs(diff) <= step.D("tolerance", 0.01m) ? "r4: totals tie out" : $"r4: off by {Money(diff)}");
                break;
            }
            case "r5":
            {
                var kinds = step.L("kinds", ["shipping", "tax", "other"]);
                var pool = d.Charges.Where(c => kinds.Contains(c.Kind)).Sum(c => c.Amount);
                var basis = d.Lines.Sum(l => Math.Abs(l.Amount));
                foreach (var l in d.Lines) l.Allocated = 0;
                if (pool == 0 || basis == 0 || d.Lines.Count == 0) break;
                foreach (var l in d.Lines) l.Allocated = R2(pool * Math.Abs(l.Amount) / basis);
                var rest = R2(pool - d.Lines.Sum(l => l.Allocated));
                d.Lines.OrderByDescending(l => Math.Abs(l.Amount)).First().Allocated += rest;
                d.Trace.Add($"r5: spread {Money(pool)} over {d.Lines.Count} line(s)");
                break;
            }
            case "r6":
            {
                var table = step.M("table");
                var field = step.P("field", "lines.uom");
                var hold = step.P("onMissing", "keep") == "hold";
                string Map(string v, string what)
                {
                    if (v.Length == 0) return v;
                    if (table.TryGetValue(v, out var m)) return m;
                    if (hold) Hold(d, "LOOKUP_MISSING", $"{what} '{v}' is not in the lookup table.");
                    return v;
                }
                switch (field)
                {
                    case "lines.uom": foreach (var l in d.Lines) l.Uom = Map(l.Uom, "Unit of measure"); break;
                    case "lines.itemId": foreach (var l in d.Lines) l.ItemId = Map(l.ItemId, "Item"); break;
                    case "shipTo.id": d.ShipTo.Id = Map(d.ShipTo.Id, "Ship-to account"); break;
                    case "currency": d.Currency = Map(d.Currency, "Currency"); break;
                }
                d.Trace.Add($"r6: translated {field}");
                break;
            }
            case "r7":
            {
                var table = step.M("table");
                var unknown = step.P("unknown", "hold");
                foreach (var c in AllCharges(d).Where(c => c.Kind == "unknown"))
                {
                    if (table.TryGetValue(c.Code, out var kind) && Kinds.Contains(kind)) c.Kind = kind;
                    else if (unknown == "hold") Hold(d, "UNKNOWN_CHARGE_CODE", $"Charge code {c.Code}{(c.Description.Length > 0 ? " (" + c.Description + ")" : "")} for {Money(c.Amount)} is not in the profile's charge-code table.");
                    else c.Kind = unknown;
                }
                d.Trace.Add($"r7: classified {AllCharges(d).Count()} charge(s)");
                break;
            }
            case "r8": d.Trace.Add("r8: acknowledgement statuses do not apply to invoices"); break;
            case "r10":
            {
                foreach (var l in d.Lines)
                {
                    l.Description = l.Description.Trim(); if (l.Description.Length > 100) l.Description = l.Description[..100];
                    l.ItemId = l.ItemId.Trim(); if (l.ItemId.Length > 30) l.ItemId = l.ItemId[..30];
                    if (step.B("uppercaseUom", true)) l.Uom = l.Uom.ToUpperInvariant();
                    l.Charges.RemoveAll(c => c.Amount == 0);
                }
                d.Charges.RemoveAll(c => c.Amount == 0);
                if (d.Currency.Length == 0) d.Currency = step.P("currency", "USD");
                if (d.Customer.Platform.Length == 0) d.Customer.Platform = step.P("platform", "OnCare");
                d.InvoiceNumber = d.InvoiceNumber.Trim();
                d.TransactionId = step.P("transactionIdFrom", "poNumber") == "invoiceNumber" || d.PoNumber.Length == 0 ? d.InvoiceNumber : d.PoNumber;
                d.Trace.Add("r10: cleaned up and filled defaults");
                break;
            }
            default: throw new MappingFailed($"Routine '{step.Id}' does not exist.");
        }
    }

    public static void BuildSummary(CanonicalInvoice d)
    {
        var s = new Summary { Subtotal = R2(d.Lines.Sum(l => l.Amount)) };
        foreach (var c in AllCharges(d))
            switch (c.Kind)
            {
                case "tax": s.Tax += c.Amount; break;
                case "shipping": s.Shipping += c.Amount; break;
                case "discount": s.Discount += c.Amount; break;
                case "deposit": s.Deposit += c.Amount; break;
                case "other": s.Other += c.Amount; break;
            }
        s.Total = R2(s.Subtotal + s.Tax + s.Shipping + s.Discount + s.Deposit + s.Other);
        d.Summary = s;
    }

    /// <summary>The Check stage: required fields, unclassified charges and the tie-out. Anything wrong becomes a hold with a reason code.</summary>
    public static void Check(CanonicalInvoice d, decimal tolerance)
    {
        BuildSummary(d);
        if (d.InvoiceNumber.Length == 0) Hold(d, "MISSING_INVOICE_NUMBER", "The document has no invoice number.");
        if (d.Lines.Count == 0) Hold(d, "NO_LINES", "The document has no item lines.");
        // a code routine r7 already held is not listed twice
        foreach (var c in AllCharges(d).Where(c => c.Kind == "unknown" && !d.Holds.Any(h => h.Code == "UNKNOWN_CHARGE_CODE" && h.Message.StartsWith($"Charge code {c.Code} "))))
            Hold(d, "UNKNOWN_CHARGE_CODE", $"Charge code {c.Code} for {Money(c.Amount)} was not classified (add routine r7 or the code to its table).");
        if (d.Stated.Total is { } vendor && Math.Abs(R2(vendor - d.Summary.Total)) > tolerance)
            Hold(d, "TOTAL_MISMATCH", $"The vendor's total is {Money(vendor)} but lines plus charges are {Money(d.Summary.Total)} (difference {Money(R2(vendor - d.Summary.Total))}).");
        d.Trace.Add(d.Held ? $"check: held ({string.Join(", ", d.Holds.Select(h => h.Code).Distinct())})" : "check: ready to deliver");
    }
}
