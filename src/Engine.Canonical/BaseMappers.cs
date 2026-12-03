using System.Globalization;
using System.Text.RegularExpressions;
using System.Xml.Linq;
namespace Engine.Canonical;

/// <summary>Format settings a profile may set for its base mapper. All optional.</summary>
public sealed class FormatSettings
{
    /// <summary>EDI: TXI tax amounts are sent without a decimal point (800 = 8.00).</summary>
    public bool TaxImpliedDecimals { get; set; }
    /// <summary>EDI: N1 qualifiers tried in order for the ship-to party.</summary>
    public List<string> ShipToQualifiers { get; set; } = ["ST", "BY", "OB"];
    /// <summary>Delimited files: separator (default comma; "tab" for tab).</summary>
    public string Delimiter { get; set; } = ",";
    /// <summary>Delimited files: canonical field -> column name in the file's header row.</summary>
    public Dictionary<string, string> Columns { get; set; } = new(StringComparer.OrdinalIgnoreCase);
}

/// <summary>One base mapper per format family. They only move fields into the canonical document; every business decision is a routine.</summary>
public static class BaseMappers
{
    public static readonly string[] Formats = ["x12-810", "cxml-invoice", "delimited"];
    private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    public static List<CanonicalInvoice> Map(string format, string content, FormatSettings s) => format switch
    {
        "x12-810" => X12Invoice(content, s),
        "cxml-invoice" => CxmlInvoice(content),
        "delimited" => Delimited(content, s),
        _ => throw new MappingFailed($"Unknown format '{format}'.")
    };

    private static decimal Num(string? v) => decimal.TryParse((v ?? "").Trim(), NumberStyles.Number, Inv, out var d) ? d : 0m;
    /// <summary>X12 N2 amounts carry two implied decimals; vendors that send a decimal point are read literally.</summary>
    private static decimal N2(string? v) => string.IsNullOrWhiteSpace(v) ? 0m : v.Contains('.') ? Num(v) : Num(v) / 100m;
    private static string Date(string? yyyymmdd) => DateTime.TryParseExact((yyyymmdd ?? "").Trim(), "yyyyMMdd", Inv, DateTimeStyles.None, out var d) ? d.ToString("yyyy-MM-dd", Inv) : (yyyymmdd ?? "");

    // ------------------------------------------------------------------ X12 810

    private static List<CanonicalInvoice> X12Invoice(string text, FormatSettings s)
    {
        text = text.TrimStart('\uFEFF', ' ', '\r', '\n');
        if (!text.StartsWith("ISA", StringComparison.Ordinal) || text.Length < 106) throw new MappingFailed("This is not an X12 file: it must start with an ISA segment.");
        var el = text[3];
        var seg = text[105];
        var segments = text.Split(seg).Select(x => x.Trim('\r', '\n', ' ')).Where(x => x.Length > 0).Select(x => x.Split(el)).ToList();
        string F(string[] e, int i) => i < e.Length ? e[i].Trim() : "";
        var docs = new List<CanonicalInvoice>();
        CanonicalInvoice? cur = null;
        InvoiceLine? line = null;
        var inSummary = false;
        foreach (var e in segments)
        {
            switch (e[0])
            {
                case "ST":
                    if (F(e, 1) != "810") { cur = null; continue; }
                    cur = new CanonicalInvoice(); docs.Add(cur); line = null; inSummary = false;
                    break;
                case "BIG" when cur is not null:
                    cur.InvoiceDate = Date(F(e, 1)); cur.InvoiceNumber = F(e, 2); cur.PoNumber = F(e, 4); cur.SourceTypeCode = F(e, 7);
                    break;
                case "CUR" when cur is not null: cur.Currency = F(e, 2); break;
                case "N1" when cur is not null:
                {
                    var p = new Party { Qualifier = F(e, 1), Name = F(e, 2), Id = F(e, 4) };
                    if (p.Qualifier is "SU" or "RE" or "VN" or "SE") cur.Supplier = p;
                    else if (p.Qualifier == "BT") cur.BillTo = p;
                    else
                    {
                        // the first qualifier in the profile's list wins
                        var rank = s.ShipToQualifiers.IndexOf(p.Qualifier);
                        var have = s.ShipToQualifiers.IndexOf(cur.ShipTo.Qualifier);
                        if (rank >= 0 && (have < 0 || rank < have)) cur.ShipTo = p;
                    }
                    break;
                }
                case "DTM" when cur is not null && F(e, 1) is "814" or "003": cur.DueDate = Date(F(e, 2)); break;
                case "IT1" when cur is not null:
                {
                    line = new InvoiceLine { LineNumber = cur.Lines.Count + 1, Quantity = Num(F(e, 2)), Uom = F(e, 3), UnitPrice = Num(F(e, 4)) };
                    // product ids come in qualifier/value pairs from IT106 on
                    for (var i = 6; i + 1 < e.Length; i += 2)
                    {
                        var q = F(e, i); var v = F(e, i + 1);
                        if (v.Length == 0) continue;
                        if (q is "VN" or "VP" or "SK" or "MG" && line.ItemId.Length == 0) line.ItemId = v;
                        else if (q is "BP" or "IN" && line.BuyerItemId.Length == 0) line.BuyerItemId = v;
                    }
                    line.Amount = Math.Round(line.Quantity * line.UnitPrice, 2);
                    cur.Lines.Add(line);
                    break;
                }
                case "PID" when line is not null: line.Description = string.Join(" ", new[] { line.Description, F(e, 5) }.Where(x => x.Length > 0)); break;
                case "TXI" when cur is not null:
                {
                    var amount = s.TaxImpliedDecimals && !F(e, 2).Contains('.') ? Num(F(e, 2)) / 100m : Num(F(e, 2));
                    var c = new Charge { Code = "TXI-" + F(e, 1), Kind = "tax", Amount = amount, Description = F(e, 1) };
                    if (line is not null && !inSummary) line.Charges.Add(c); else cur.Charges.Add(c);
                    break;
                }
                case "SAC" when cur is not null:
                {
                    var amount = N2(F(e, 5));
                    if (F(e, 1) == "A") amount = -Math.Abs(amount);   // A = allowance, C = charge
                    var c = new Charge { Code = F(e, 2), Amount = amount, Description = F(e, 15) };
                    if (line is not null && !inSummary) line.Charges.Add(c); else cur.Charges.Add(c);
                    break;
                }
                case "TDS" when cur is not null:
                    inSummary = true; line = null;
                    cur.Stated.Total = N2(F(e, 1));
                    if (F(e, 2).Length > 0) cur.Stated.Subtotal = N2(F(e, 2));
                    break;
                case "CTT" or "SE": line = null; break;
            }
        }
        if (docs.Count == 0) throw new MappingFailed("No 810 invoice was found in the X12 file.");
        return docs;
    }

    // ------------------------------------------------------------------ cXML invoice

    private static List<CanonicalInvoice> CxmlInvoice(string text)
    {
        XDocument x;
        try { x = XDocument.Parse(Regex.Replace(text, @"<!DOCTYPE[^>\[]*(\[[^\]]*\])?\s*>", "", RegexOptions.IgnoreCase | RegexOptions.Singleline)); }
        catch (System.Xml.XmlException ex) { throw new MappingFailed("The XML could not be read: " + ex.Message); }
        var reqs = x.Descendants().Where(e => e.Name.LocalName == "InvoiceDetailRequest").ToList();
        if (reqs.Count == 0) throw new MappingFailed("This XML has no InvoiceDetailRequest, so it is not a cXML invoice.");
        static XElement? Child(XElement? e, string name) => e?.Elements().FirstOrDefault(c => c.Name.LocalName == name);
        static IEnumerable<XElement> Desc(XElement? e, string name) => e?.Descendants().Where(c => c.Name.LocalName == name) ?? [];
        static decimal Money(XElement? e) => e is null ? 0m : Num(Desc(e, "Money").FirstOrDefault()?.Value ?? e.Value);
        static string A(XElement? e, string attr) => e?.Attribute(attr)?.Value ?? "";
        var docs = new List<CanonicalInvoice>();
        foreach (var req in reqs)
        {
            var head = Child(req, "InvoiceDetailRequestHeader");
            var d = new CanonicalInvoice
            {
                InvoiceNumber = A(head, "invoiceID"), SourceTypeCode = A(head, "purpose"),
                InvoiceDate = A(head, "invoiceDate").Length >= 10 ? A(head, "invoiceDate")[..10] : A(head, "invoiceDate"),
                PoNumber = A(Desc(req, "OrderReference").FirstOrDefault(), "orderID"),
            };
            foreach (var p in Desc(head, "InvoicePartner").Select(ip => Child(ip, "Contact")).Where(c => c is not null))
            {
                var party = new Party { Qualifier = A(p, "role"), Id = A(p, "addressID"), Name = Child(p, "Name")?.Value.Trim() ?? "" };
                if (party.Qualifier is "soldTo" or "shipTo") { if (d.ShipTo.Qualifier != "shipTo") d.ShipTo = party; }
                else if (party.Qualifier is "billTo") d.BillTo = party;
                else if (party.Qualifier is "remitTo" or "from" or "supplierCorporate") { if (d.Supplier.Id.Length == 0) d.Supplier = party; }
            }
            var shipTo = Desc(head, "InvoiceDetailShipping").SelectMany(s => Desc(s, "Contact")).FirstOrDefault(c => A(c, "role") == "shipTo");
            if (shipTo is not null && d.ShipTo.Id.Length == 0) d.ShipTo = new Party { Qualifier = "shipTo", Id = A(shipTo, "addressID"), Name = Child(shipTo, "Name")?.Value.Trim() ?? "" };
            foreach (var item in Desc(req, "InvoiceDetailItem"))
            {
                var r = Child(item, "InvoiceDetailItemReference");
                var l = new InvoiceLine
                {
                    LineNumber = int.TryParse(A(item, "invoiceLineNumber"), out var n) ? n : d.Lines.Count + 1,
                    Quantity = Num(A(item, "quantity")), Uom = Child(item, "UnitOfMeasure")?.Value.Trim() ?? "",
                    UnitPrice = Money(Child(item, "UnitPrice")), ItemId = Desc(r, "SupplierPartID").FirstOrDefault()?.Value.Trim() ?? "",
                    BuyerItemId = Desc(r, "BuyerPartID").FirstOrDefault()?.Value.Trim() ?? "", Description = Desc(r, "Description").FirstOrDefault()?.Value.Trim() ?? "",
                };
                var sub = Child(item, "SubtotalAmount");
                l.Amount = sub is not null ? Money(sub) : Math.Round(l.Quantity * l.UnitPrice, 2);
                if (Child(item, "Tax") is { } t) l.Charges.Add(new Charge { Code = "Tax", Kind = "tax", Amount = Money(t) });
                foreach (var (el, code) in new[] { ("InvoiceDetailLineShipping", "Shipping"), ("InvoiceDetailLineSpecialHandling", "SpecialHandling") })
                    if (Child(item, el) is { } c) l.Charges.Add(new Charge { Code = code, Amount = Money(c) });
                if (Child(item, "InvoiceDetailDiscount") is { } disc) l.Charges.Add(new Charge { Code = "Discount", Kind = "discount", Amount = -Math.Abs(Money(disc)) });
                d.Lines.Add(l);
            }
            var sum = Child(req, "InvoiceDetailSummary");
            if (Child(sum, "Tax") is { } tax) { d.Charges.Add(new Charge { Code = "Tax", Kind = "tax", Amount = Money(tax) }); d.Stated.Tax = Money(tax); }
            foreach (var (el, code) in new[] { ("ShippingAmount", "Shipping"), ("SpecialHandlingAmount", "SpecialHandling") })
                if (Child(sum, el) is { } c && Money(c) != 0) d.Charges.Add(new Charge { Code = code, Amount = Money(c) });
            if (Child(sum, "InvoiceDetailDiscount") is { } hd && Money(hd) != 0) d.Charges.Add(new Charge { Code = "Discount", Kind = "discount", Amount = -Math.Abs(Money(hd)) });
            if (Child(sum, "SubtotalAmount") is { } st) d.Stated.Subtotal = Money(st);
            var total = Child(sum, "DueAmount") ?? Child(sum, "NetAmount") ?? Child(sum, "GrossAmount");
            if (total is not null) d.Stated.Total = Money(total);
            if (Desc(sum, "Money").FirstOrDefault() is { } m && A(m, "currency").Length > 0) d.Currency = A(m, "currency");
            docs.Add(d);
        }
        return docs;
    }

    // ------------------------------------------------------------------ delimited (CSV, tab)

    /// <summary>One row per invoice line; rows with the same invoice number form one invoice. Header-level fields are read from the first row.</summary>
    private static List<CanonicalInvoice> Delimited(string text, FormatSettings s)
    {
        var sep = s.Delimiter is "tab" or "\\t" ? '\t' : s.Delimiter.Length > 0 ? s.Delimiter[0] : ',';
        var rows = text.Replace("\r\n", "\n").Split('\n').Where(r => r.Trim().Length > 0).Select(r => SplitCsv(r, sep)).ToList();
        if (rows.Count < 2) throw new MappingFailed("The file needs a header row and at least one data row.");
        var head = rows[0].Select(h => h.Trim()).ToList();
        if (s.Columns.Count == 0) throw new MappingFailed("The profile does not say which column holds which field (format settings, Columns).");
        int Col(string field) => s.Columns.TryGetValue(field, out var name) ? head.FindIndex(h => h.Equals(name, StringComparison.OrdinalIgnoreCase)) : -1;
        var missing = s.Columns.Where(kv => head.All(h => !h.Equals(kv.Value, StringComparison.OrdinalIgnoreCase))).Select(kv => $"{kv.Key} ({kv.Value})").ToList();
        if (missing.Count > 0) throw new MappingFailed("These columns are not in the file: " + string.Join(", ", missing) + ".");
        string V(List<string> r, string f) { var i = Col(f); return i >= 0 && i < r.Count ? r[i].Trim() : ""; }
        var docs = new Dictionary<string, CanonicalInvoice>();
        foreach (var r in rows.Skip(1))
        {
            var num = V(r, "invoiceNumber");
            if (!docs.TryGetValue(num, out var d))
            {
                d = new CanonicalInvoice
                {
                    InvoiceNumber = num, InvoiceDate = V(r, "invoiceDate"), PoNumber = V(r, "poNumber"), SourceTypeCode = V(r, "documentType"),
                    ShipTo = new Party { Qualifier = "ST", Id = V(r, "shipToId"), Name = V(r, "shipToName") }, Currency = V(r, "currency")
                };
                if (V(r, "total").Length > 0) d.Stated.Total = Num(V(r, "total"));
                foreach (var kind in new[] { "tax", "shipping", "discount", "other" })
                    if (V(r, kind).Length > 0 && Num(V(r, kind)) != 0) d.Charges.Add(new Charge { Code = s.Columns[kind], Kind = kind, Amount = kind == "discount" ? -Math.Abs(Num(V(r, kind))) : Num(V(r, kind)) });
                docs[num] = d;
            }
            var l = new InvoiceLine { LineNumber = d.Lines.Count + 1, ItemId = V(r, "itemId"), Description = V(r, "description"), Quantity = Num(V(r, "quantity")), Uom = V(r, "uom"), UnitPrice = Num(V(r, "unitPrice")) };
            l.Amount = V(r, "amount").Length > 0 ? Num(V(r, "amount")) : Math.Round(l.Quantity * l.UnitPrice, 2);
            if (V(r, "lineTax").Length > 0 && Num(V(r, "lineTax")) != 0) l.Charges.Add(new Charge { Code = s.Columns["lineTax"], Kind = "tax", Amount = Num(V(r, "lineTax")) });
            d.Lines.Add(l);
        }
        return docs.Values.ToList();
    }

    private static List<string> SplitCsv(string line, char sep)
    {
        var res = new List<string>(); var sb = new System.Text.StringBuilder(); var q = false;
        for (var i = 0; i < line.Length; i++)
        {
            var ch = line[i];
            if (q) { if (ch == '"' && i + 1 < line.Length && line[i + 1] == '"') { sb.Append('"'); i++; } else if (ch == '"') q = false; else sb.Append(ch); }
            else if (ch == '"') q = true;
            else if (ch == sep) { res.Add(sb.ToString()); sb.Clear(); }
            else sb.Append(ch);
        }
        res.Add(sb.ToString());
        return res;
    }

    /// <summary>The canonical fields a delimited file can fill.</summary>
    public static readonly string[] DelimitedFields = ["invoiceNumber", "invoiceDate", "poNumber", "documentType", "shipToId", "shipToName", "currency", "total", "tax", "shipping", "discount", "other", "itemId", "description", "quantity", "uom", "unitPrice", "amount", "lineTax"];
}

public sealed class MappingFailed(string message) : Exception(message);
