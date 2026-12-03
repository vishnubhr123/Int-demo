using System.Text.Json;
using System.Text.Json.Serialization;
namespace Engine.Canonical;

/// <summary>
/// Canonical invoice and credit (provisional; shaped after PP-standard cXML v0 so it can be replaced by the signed-off WS4 contract).
/// Every partner format is mapped into this, the routines work on it, and every app reads only this.
/// </summary>
public sealed class CanonicalInvoice
{
    public string Contract { get; set; } = "invoice/v0";
    /// <summary>invoice or credit.</summary>
    public string DocumentType { get; set; } = "invoice";
    /// <summary>Partner's own document type code (EDI BIG07, cXML @purpose) before routine r2 decides.</summary>
    public string SourceTypeCode { get; set; } = "";
    /// <summary>One business transaction id through PO, acknowledgement, invoice, match and export.</summary>
    public string TransactionId { get; set; } = "";
    public string InvoiceNumber { get; set; } = "";
    public string InvoiceDate { get; set; } = "";
    public string DueDate { get; set; } = "";
    public string PoNumber { get; set; } = "";
    public string Currency { get; set; } = "";
    public Party Supplier { get; set; } = new();
    public Party ShipTo { get; set; } = new();
    public Party BillTo { get; set; } = new();
    /// <summary>Who the document belongs to on our side (ADR-021: Platform, CustomerCode, TenantId); set by routine r1.</summary>
    public Identity Customer { get; set; } = new();
    public List<InvoiceLine> Lines { get; set; } = [];
    public List<Charge> Charges { get; set; } = [];
    public Summary Summary { get; set; } = new();
    /// <summary>Amounts exactly as the partner stated them, for the tie-out.</summary>
    public Stated Stated { get; set; } = new();
    public List<Hold> Holds { get; set; } = [];
    /// <summary>What each step did, in order (shown on the Trace page).</summary>
    public List<string> Trace { get; set; } = [];
    [JsonIgnore] public bool Held => Holds.Count > 0;
}

public sealed class Party
{
    public string Id { get; set; } = "";
    public string Qualifier { get; set; } = "";
    public string Name { get; set; } = "";
}

public sealed class Identity
{
    public string Platform { get; set; } = "";
    public string CustomerCode { get; set; } = "";
    public string TenantId { get; set; } = "";
    public string Name { get; set; } = "";
}

public sealed class InvoiceLine
{
    public int LineNumber { get; set; }
    public string ItemId { get; set; } = "";
    public string BuyerItemId { get; set; } = "";
    public string Description { get; set; } = "";
    public decimal Quantity { get; set; }
    public string Uom { get; set; } = "";
    public decimal UnitPrice { get; set; }
    public decimal Amount { get; set; }
    public List<Charge> Charges { get; set; } = [];
    /// <summary>Share of invoice-level charges and tax given to this line by routine r5 (for GL coding).</summary>
    public decimal Allocated { get; set; }
}

public sealed class Charge
{
    /// <summary>Partner's code (EDI SAC02, a cXML element name, a CSV column).</summary>
    public string Code { get; set; } = "";
    /// <summary>shipping, tax, discount, deposit, other, ignore or unknown (until routine r7 classifies it).</summary>
    public string Kind { get; set; } = "unknown";
    public decimal Amount { get; set; }
    public string Description { get; set; } = "";
}

public sealed class Summary
{
    public decimal Subtotal { get; set; }
    public decimal Tax { get; set; }
    public decimal Shipping { get; set; }
    public decimal Discount { get; set; }
    public decimal Deposit { get; set; }
    public decimal Other { get; set; }
    public decimal Total { get; set; }
}

public sealed class Stated
{
    public decimal? Subtotal { get; set; }
    public decimal? Tax { get; set; }
    public decimal? Total { get; set; }
}

public sealed class Hold
{
    public string Code { get; set; } = "";
    public string Message { get; set; } = "";
}

/// <summary>Reasons a document is held instead of delivered, with what support should do.</summary>
public static class HoldReasons
{
    public sealed record Reason(string Code, string Title, string WhatToDo);
    public static readonly IReadOnlyList<Reason> All =
    [
        new("TOTAL_MISMATCH", "Totals do not tie out", "Compare the lines and charges with the vendor's total. Usually a charge code is missing from the profile's charge-code table, or tax was sent in another scale."),
        new("UNKNOWN_CHARGE_CODE", "Charge code not in the profile", "Add the code to the charge-code table of the vendor profile (routine r7) with the right kind, have it reviewed, then reprocess."),
        new("UNKNOWN_PARTY", "Customer not found", "The ship-to or bill-to account is not in the party table of the profile (routine r1). Add it, or fix the account at the vendor."),
        new("MISSING_INVOICE_NUMBER", "No invoice number", "The vendor sent a document without an invoice number. Ask the vendor to resend it."),
        new("NO_LINES", "No lines", "The document has no item lines. Check that the vendor sent an invoice and not another document."),
        new("LOOKUP_MISSING", "Value not in a lookup table", "A value (for example a unit of measure) is not in the profile's lookup table (routine r6). Add it, then reprocess."),
        new("PARSE_FAILED", "File could not be read", "The file does not match the profile's format. Check the file with the vendor, or the profile's format settings."),
        new("DUPLICATE", "Already received", "An invoice with this number from this vendor was already delivered."),
    ];
    public static Reason Get(string code) => All.FirstOrDefault(r => r.Code == code) ?? new(code, code, "");
}

public static class CanonicalJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    public static string Write(IEnumerable<CanonicalInvoice> docs) => JsonSerializer.Serialize(new { contract = "invoice/v0", documents = docs }, Options);
}
