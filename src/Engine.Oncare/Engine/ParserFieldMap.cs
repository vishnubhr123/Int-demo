using System.Collections.Generic;
using System.Linq;

namespace NbOncare.Engine
{
    // One mapping row: which source element OnCare reads, where it stores it, and the type.
    public class FieldMapRow
    {
        public string Section { get; set; }   // EDI segment (BIG) or cXML path
        public string Element { get; set; }    // element within the section (BIG02)
        public string StoredAs { get; set; }   // OnCare field it lands in
        public string ValueType { get; set; }  // string / decimal / date / bool / addon
        public string Notes { get; set; }
        public bool Ignored { get; set; }       // true = OnCare reads this section but does not store an amount
    }

    // The field-map for a parser family, plus the list of raw sections OnCare ignores.
    public static class ParserFieldMap
    {
        private static FieldMapRow R(string sec, string el, string stored, string type, string notes = "", bool ignored = false)
            => new() { Section = sec, Element = el, StoredAs = stored, ValueType = type, Notes = notes, Ignored = ignored };

        // ---- EDI 810 (Edi810InvoiceImport.ParseLine) ----
        public static readonly IReadOnlyList<FieldMapRow> Edi810 = new List<FieldMapRow>
        {
            R("BIG", "BIG01", "Invoice.InvoiceDate / DueDate", "date", "yyyyMMdd"),
            R("BIG", "BIG02", "Invoice.InvoiceNumber", "string"),
            R("BIG", "BIG04", "Invoice.PoNumber", "string"),
            R("BIG", "BIG07", "Invoice.IsCredit", "bool", "DI*/DR* = invoice; anything else (incl. PR) = credit"),
            R("BIG", "(on start)", "6 header addons seeded at 0", "addon", "Shipping, Drop, BottleDeposit, Discount, OtherCharge, Tax"),
            R("N1", "N101 qualifier", "(routing)", "string", "ST > OB > EN priority; BT/SF/RE/SO ignored"),
            R("N1", "N102", "Invoice.FacilityName / CustomerName", "string"),
            R("N1", "N104", "Invoice.AccountNumber", "string"),
            R("IT1", "IT102", "InvoiceDetail.Quantity", "decimal", "literal parse"),
            R("IT1", "IT103", "InvoiceDetail.Uom", "string"),
            R("IT1", "IT104", "InvoiceDetail.UnitPrice", "decimal", "literal parse"),
            R("IT1", "IT107", "InvoiceDetail.VendorItemId", "string", "truncated to 30 chars"),
            R("PID", "PID05", "InvoiceDetail.VendorItemName", "string", "appended; truncated to 100 chars"),
            R("QTY", "QTY02", "InvoiceDetail.Quantity / CatchWeight", "decimal", "reinterprets IT1 qty as catch-weight (Sysco)"),
            R("CTP", "CTP08", "InvoiceDetail.LineAmount", "decimal", "literal parse"),
            R("CTP", "CTP04", "InvoiceDetail.CatchWeight", "decimal", "RFS catch-weight"),
            R("TXI", "TXI02", "Tax addon (line or header)", "decimal(addon)", "literal parse — NO implied decimal (100x risk)"),
            R("SAC", "SAC02", "addon bucket (by code)", "string", "see SAC code map; unrecognized codes dropped"),
            R("SAC", "SAC05", "addon Amount", "decimal(addon)", "implied 2 decimals (GetAmount)"),
            R("SAC", "SAC15", "addon Description", "string"),
            R("SLN", "SLN10", "line custom field SerialNumber", "string", "no amount read"),
            R("TDS", "TDS01", "Invoice.TotalAmount", "decimal", "implied 2 decimals (GetAmount); closes current line"),
        };

        // EDI segments OnCare reads for envelope/routing but stores NO invoice data.
        public static readonly IReadOnlyList<string> EdiIgnoredSegments = new[]
        { "ISA", "GS", "ST", "SE", "GE", "IEA", "CUR", "REF", "DTM", "PER", "N2", "N3", "N4", "CTT", "FOB", "ITD" };

        // ---- cXML (CXmlInvoiceImport) ----
        public static readonly IReadOnlyList<FieldMapRow> Cxml = new List<FieldMapRow>
        {
            R("InvoiceDetailRequestHeader", "@invoiceID", "Invoice.InvoiceNumber", "string"),
            R("InvoiceDetailRequestHeader", "@purpose", "Invoice.IsCredit", "bool", "creditmemo/linelevelcreditmemo/credit = credit"),
            R("InvoiceDetailRequestHeader", "@invoiceDate", "Invoice.InvoiceDate / DueDate", "date"),
            R("InvoicePartner/Contact[shipTo]", "@addressID", "Invoice.AccountNumber", "string", "normalised to PoBased when empty/0/corp:"),
            R("InvoicePartner/Contact[shipTo]", "Name", "Invoice.FacilityName / CustomerName", "string"),
            R("InvoiceDetailOrderInfo", "OrderReference@orderID", "Invoice.PoNumber", "string", "first-match-wins fallback chain"),
            R("InvoiceDetailSummary", "NetAmount/GrossAmount", "Invoice.TotalAmount", "decimal"),
            R("InvoiceDetailSummary", "Tax/Money", "header Tax addon", "decimal(addon)"),
            R("InvoiceDetailSummary", "ShippingAmount + SpecialHandlingAmount", "header ShippingCharge addon", "decimal(addon)"),
            R("InvoiceDetailSummary", "Extrinsic[BottleDeposit]/Money", "header BottleDeposit addon", "decimal(addon)"),
            R("InvoiceDetailSummary", "Extrinsic[OtherCharges]/Money", "header OtherCharge addon", "decimal(addon)"),
            R("InvoiceDetailSummary", "InvoiceDetailDiscount/Money", "header Discount addon", "decimal(addon)", "normalised negative"),
            R("InvoiceDetailItem", "@quantity", "InvoiceDetail.Quantity", "decimal"),
            R("InvoiceDetailItem", "@invoiceLineNumber", "InvoiceDetail.LineNumber", "int", "backfilled from running max"),
            R("InvoiceDetailItem", "UnitPrice/Money", "InvoiceDetail.UnitPrice", "decimal"),
            R("InvoiceDetailItem", "NetAmount/SubtotalAmount", "InvoiceDetail.LineAmount", "decimal", "fallback chain -> qty x unit"),
            R("InvoiceDetailItem", "UnitOfMeasure", "InvoiceDetail.Uom", "string", "else N/A"),
            R("ItemID/SupplierPartID", "", "InvoiceDetail.VendorItemId", "string", "truncated to 30"),
            R("InvoiceDetailItemReference", "Description", "InvoiceDetail.VendorItemName", "string", "truncated to 150 then 100"),
            R("InvoiceDetailItem", "Extrinsic[CatchWeight]/Value", "InvoiceDetail.CatchWeight", "decimal"),
            R("InvoiceDetailItem", "Tax/Money", "line Tax addon", "decimal(addon)"),
        };

        public static readonly IReadOnlyList<string> CxmlIgnoredSections = new[]
        { "Header", "From", "To", "Sender", "Payload", "DocumentReference(unused branch)", "Comments" };

        public static IReadOnlyList<FieldMapRow> For(ParserFamily family) =>
            family == ParserFamily.Cxml ? Cxml : Edi810;

        public static IReadOnlyList<string> IgnoredFor(ParserFamily family) =>
            family == ParserFamily.Cxml ? CxmlIgnoredSections : EdiIgnoredSegments;
    }
}
