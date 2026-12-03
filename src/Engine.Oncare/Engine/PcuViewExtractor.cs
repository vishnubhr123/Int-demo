using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;
using System.Xml.Linq;

namespace NbOncare.Engine
{
    public class PcuLineView
    {
        public string ItemId { get; set; }
        public string ItemName { get; set; }
        public decimal? Quantity { get; set; }
        public decimal? UnitPrice { get; set; }
        public decimal? LineAmount { get; set; }
    }

    // The vendor/PCU-stated view of an invoice — read straight from the source file,
    // BEFORE OnCare's parser applies credit sign-flips, tax reconciliation, or
    // addon normalisation. This is "how the invoice looks in PCU / as the vendor sent it".
    public class PcuInvoiceView
    {
        public string InvoiceNumber { get; set; }
        public string Vendor { get; set; }
        public string Facility { get; set; }
        public string PoNumber { get; set; }
        public DateTime? InvoiceDate { get; set; }

        public decimal? Subtotal { get; set; }
        public decimal? Tax { get; set; }
        public decimal? Shipping { get; set; }
        public decimal? OtherCharges { get; set; }
        public decimal? Discount { get; set; }
        public decimal? Total { get; set; }
        public string VendorTransactionType { get; set; }
        public bool VendorMarkedCredit { get; set; }

        public List<PcuLineView> Lines { get; set; } = new();
        public int LineCount => Lines.Count;
    }

    public static class PcuViewExtractor
    {
        // Back-compat single-view helper (returns the first invoice's view).
        public static PcuInvoiceView Extract(string content, InvoiceFormat format, string fallbackInvoiceNumber)
        {
            var all = ExtractAll(content, format);
            return all.FirstOrDefault() ?? new PcuInvoiceView { InvoiceNumber = fallbackInvoiceNumber };
        }

        // One PCU view per invoice in the file.
        public static List<PcuInvoiceView> ExtractAll(string content, InvoiceFormat format)
        {
            try
            {
                return format == InvoiceFormat.Cxml ? FromCxmlAll(content) : FromEdiAll(content);
            }
            catch
            {
                return new List<PcuInvoiceView>();
            }
        }

        // ---- EDI 810: a new invoice starts at each BIG segment ----
        private static List<PcuInvoiceView> FromEdiAll(string content)
        {
            var result = new List<PcuInvoiceView>();
            var segs = SplitSegments(content);

            PcuInvoiceView v = null;
            decimal lineSum = 0, tax = 0, shipping = 0, other = 0, discount = 0;
            PcuLineView cur = null;

            void FlushLine()
            {
                if (cur == null) return;
                if (cur.LineAmount == null)
                    cur.LineAmount = Math.Round((cur.Quantity ?? 0) * (cur.UnitPrice ?? 0), 2);
                lineSum += cur.LineAmount ?? 0;
                v.Lines.Add(cur);
                cur = null;
            }

            void Close()
            {
                if (v == null) return;
                FlushLine();
                v.Subtotal = lineSum; v.Tax = tax; v.Shipping = shipping; v.OtherCharges = other; v.Discount = discount;
                if (string.IsNullOrEmpty(v.Vendor)) v.Vendor = v.Facility;
                result.Add(v);
            }

            foreach (var seg in segs)
            {
                var f = seg.Split('*', '|', '^');
                var tag = f[0].Trim().ToUpperInvariant();

                switch (tag)
                {
                    case "BIG":
                        Close();
                        v = new PcuInvoiceView();
                        lineSum = tax = shipping = other = discount = 0; cur = null;
                        v.InvoiceNumber = Field(f, 2);
                        v.PoNumber = Field(f, 4);
                        v.VendorTransactionType = Field(f, 7);
                        v.VendorMarkedCredit = !StartsWithAny(v.VendorTransactionType, "DI", "DR")
                                               && !string.IsNullOrEmpty(v.VendorTransactionType);
                        if (DateTime.TryParseExact(Field(f, 1), "yyyyMMdd", null, DateTimeStyles.None, out var d))
                            v.InvoiceDate = d;
                        break;

                    case "N1":
                        if (v == null) break;
                        var qual = Field(f, 1)?.ToUpperInvariant();
                        if (qual is "ST" or "OB" or "EN") v.Facility ??= Field(f, 2);
                        if (qual is "VN" or "SU" or "SE" or "FR") v.Vendor ??= Field(f, 2);
                        break;

                    case "IT1":
                        if (v == null) break;
                        FlushLine();
                        cur = new PcuLineView
                        {
                            ItemId = Field(f, 7),
                            Quantity = ParseLiteral(Field(f, 2)),
                            UnitPrice = ParseLiteral(Field(f, 4)),
                        };
                        break;

                    case "PID":
                        if (cur != null)
                        {
                            var name = Field(f, 5);
                            cur.ItemName = string.IsNullOrEmpty(cur.ItemName) ? name : $"{cur.ItemName} {name}";
                        }
                        break;

                    case "CTP":
                        if (cur != null) cur.LineAmount = ParseLiteral(Field(f, 8));
                        break;

                    case "TXI":
                        if (v != null) tax += ParseLiteral(Field(f, 2));
                        break;

                    case "SAC":
                        if (v == null) break;
                        var code = Field(f, 2)?.ToUpperInvariant();
                        var amt = ImpliedDecimal(Field(f, 5));
                        if (IsShippingSac(code)) shipping += amt;
                        else if (code is "H740" or "H750") tax += amt;
                        else if (code is "I170" or "C310" or "I530") discount += amt;
                        else other += amt;
                        break;

                    case "TDS":
                        if (v != null) { FlushLine(); v.Total = ImpliedDecimal(Field(f, 1)); }
                        break;

                    case "SE":   // end of transaction set
                        Close();
                        v = null;
                        break;
                }
            }
            Close();
            return result;
        }

        // ---- cXML: one view per InvoiceDetailRequest ----
        private static List<PcuInvoiceView> FromCxmlAll(string content)
        {
            var result = new List<PcuInvoiceView>();
            var cleaned = Regex.Replace(content, @"<!DOCTYPE[^>\[]*(\[[^\]]*\])?\s*>", "", RegexOptions.IgnoreCase | RegexOptions.Singleline);
            cleaned = Regex.Replace(cleaned, @"&(?!(amp;|gt;|lt;|apos;|quot;))", "&amp;");
            var doc = XDocument.Parse(cleaned);

            foreach (var req in doc.Descendants().Where(e => e.Name.LocalName == "InvoiceDetailRequest"))
            {
                var v = new PcuInvoiceView();
                var header = Child(req, "InvoiceDetailRequestHeader");
                v.InvoiceNumber = Attr(header, "invoiceID");
                var purpose = Attr(header, "purpose")?.ToLowerInvariant() ?? "";
                v.VendorTransactionType = purpose;
                v.VendorMarkedCredit = purpose.Contains("credit");
                if (DateTime.TryParse(Attr(header, "invoiceDate"), out var dt)) v.InvoiceDate = dt;

                var shipTo = req.Descendants().FirstOrDefault(e => e.Name.LocalName == "Contact"
                    && string.Equals(Attr(e, "role"), "shipTo", StringComparison.OrdinalIgnoreCase));
                v.Facility = shipTo?.Descendants().FirstOrDefault(e => e.Name.LocalName == "Name")?.Value;
                v.Vendor = v.Facility;

                var summary = Child(req, "InvoiceDetailSummary");
                v.Tax = Money(summary, "Tax");
                v.Shipping = (Money(summary, "ShippingAmount") ?? 0) + (Money(summary, "SpecialHandlingAmount") ?? 0);
                v.Total = Money(summary, "GrossAmount") ?? Money(summary, "NetAmount");

                decimal s = 0;
                foreach (var it in req.Descendants().Where(e => e.Name.LocalName == "InvoiceDetailItem"))
                {
                    var qty = decimal.TryParse(Attr(it, "quantity"), out var q) ? q : (decimal?)null;
                    var up = Money(it, "UnitPrice");
                    var la = Money(it, "NetAmount") ?? Money(it, "SubtotalAmount") ?? (qty * up);
                    var itemRef = it.Descendants().FirstOrDefault(e => e.Name.LocalName == "InvoiceDetailItemReference");
                    v.Lines.Add(new PcuLineView
                    {
                        ItemId = itemRef?.Descendants().FirstOrDefault(e => e.Name.LocalName == "SupplierPartID")?.Value,
                        ItemName = itemRef?.Descendants().FirstOrDefault(e => e.Name.LocalName == "Description")?.Value,
                        Quantity = qty,
                        UnitPrice = up,
                        LineAmount = la,
                    });
                    s += la ?? 0;
                }
                v.Subtotal = Money(summary, "SubtotalAmount") ?? (s != 0 ? s : Money(summary, "NetAmount"));
                result.Add(v);
            }
            return result;
        }

        // ---- helpers ----
        private static IEnumerable<string> SplitSegments(string content) =>
            content.Split(new[] { '~', '\n', '\u001c' }, StringSplitOptions.RemoveEmptyEntries)
                   .Select(s => s.Replace("\r", "").Trim())
                   .Where(s => s.Length > 0);

        private static string Field(string[] f, int i) => f.Length > i ? f[i].Trim() : null;
        private static decimal ParseLiteral(string s) => decimal.TryParse(s, out var d) ? d : 0m;

        private static decimal ImpliedDecimal(string s)
        {
            if (string.IsNullOrWhiteSpace(s)) return 0m;
            if (decimal.TryParse(s, out var d)) return s.Contains('.') ? d : d / 100m;
            return 0m;
        }

        private static bool StartsWithAny(string s, params string[] prefixes) =>
            !string.IsNullOrEmpty(s) && prefixes.Any(p => s.StartsWith(p, StringComparison.OrdinalIgnoreCase));

        private static bool IsShippingSac(string c) =>
            c is "D200" or "D220" or "D240" or "D260" or "D270" or "F050" or "F000" or "H090" or "A010" or "D500" or "G830";

        private static XElement Child(XElement p, string name) =>
            p?.Descendants().FirstOrDefault(e => e.Name.LocalName.Equals(name, StringComparison.OrdinalIgnoreCase));

        private static string Attr(XElement e, string name) =>
            e?.Attributes().FirstOrDefault(a => a.Name.LocalName.Equals(name, StringComparison.OrdinalIgnoreCase))?.Value;

        private static decimal? Money(XElement parent, string nodeName)
        {
            var node = parent?.Descendants().FirstOrDefault(e => e.Name.LocalName.Equals(nodeName, StringComparison.OrdinalIgnoreCase));
            var money = node?.Descendants().FirstOrDefault(e => e.Name.LocalName.Equals("Money", StringComparison.OrdinalIgnoreCase));
            if (money != null && decimal.TryParse(money.Value, out var d)) return d;
            return null;
        }
    }
}
