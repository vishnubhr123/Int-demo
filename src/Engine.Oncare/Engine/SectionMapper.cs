using System;
using System.Collections.Generic;
using System.Linq;
using System.Xml.Linq;
using System.Text.RegularExpressions;

namespace NbOncare.Engine
{
    public enum SectionDisposition { Stored, Dropped, Ignored }

    // One source section found in THIS invoice and what OnCare did with it.
    public class SectionTrace
    {
        public string Section { get; set; }       // e.g. "BIG", "SAC*B720", "InvoiceDetailItem"
        public string RawSample { get; set; }      // short sample of the raw segment/line
        public SectionDisposition Disposition { get; set; }
        public string StoredAs { get; set; }       // where OnCare put it (or why it was dropped)
    }

    // Walks the raw file for one invoice and classifies each section vs the field-map,
    // so QA can see which section handled which data and what was NOT stored.
    public static class SectionMapper
    {
        public static List<SectionTrace> Trace(string content, InvoiceFormat format)
        {
            return format == InvoiceFormat.Cxml ? TraceCxml(content) : TraceEdi(content);
        }

        private static List<SectionTrace> TraceEdi(string content)
        {
            var traces = new List<SectionTrace>();
            var ignored = new HashSet<string>(ParserFieldMap.EdiIgnoredSegments, StringComparer.OrdinalIgnoreCase);

            // Segments OnCare stores + their target (from the field map, keyed by segment tag).
            var stored = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["BIG"] = "Invoice #, PO, dates, credit flag",
                ["N1"]  = "Account number / facility name",
                ["IT1"] = "Line item (id, qty, uom, unit price)",
                ["PID"] = "Line item name",
                ["QTY"] = "Line quantity / catch-weight",
                ["CTP"] = "Line amount / catch-weight",
                ["TXI"] = "Tax addon",
                ["SLN"] = "Line serial-number custom field",
                ["TDS"] = "Invoice total",
            };

            foreach (var seg in SplitSegments(content))
            {
                var f = seg.Split('*', '|', '^');
                var tag = f[0].Trim().ToUpperInvariant();
                if (tag.Length == 0) continue;

                if (tag == "SAC")
                {
                    var code = f.Length > 2 ? f[2].Trim().ToUpperInvariant() : "";
                    var recognised = SacInventory.IsRecognized(code);
                    traces.Add(new SectionTrace
                    {
                        Section = $"SAC ({code})",
                        RawSample = Short(seg),
                        Disposition = recognised ? SectionDisposition.Stored : SectionDisposition.Dropped,
                        StoredAs = recognised
                            ? $"{SacInventory.Recognized[code]}"
                            : "DROPPED — SAC code not recognized; amount not booked (invoice goes out of balance)",
                    });
                }
                else if (stored.TryGetValue(tag, out var target))
                {
                    traces.Add(new SectionTrace { Section = tag, RawSample = Short(seg), Disposition = SectionDisposition.Stored, StoredAs = target });
                }
                else if (ignored.Contains(tag))
                {
                    traces.Add(new SectionTrace { Section = tag, RawSample = Short(seg), Disposition = SectionDisposition.Ignored, StoredAs = "Not stored — envelope/routing segment OnCare does not read into the invoice" });
                }
                else
                {
                    traces.Add(new SectionTrace { Section = tag, RawSample = Short(seg), Disposition = SectionDisposition.Ignored, StoredAs = "Not stored — segment not handled by the EDI 810 parser" });
                }
            }
            return traces;
        }

        private static List<SectionTrace> TraceCxml(string content)
        {
            var traces = new List<SectionTrace>();
            try
            {
                var cleaned = Regex.Replace(content, @"<!DOCTYPE[^>\[]*(\[[^\]]*\])?\s*>", "", RegexOptions.IgnoreCase | RegexOptions.Singleline);
                cleaned = Regex.Replace(cleaned, @"&(?!(amp;|gt;|lt;|apos;|quot;))", "&amp;");
                var doc = XDocument.Parse(cleaned);
                var req = doc.Descendants().FirstOrDefault(e => e.Name.LocalName == "InvoiceDetailRequest");
                if (req == null) return traces;

                void Add(string sec, SectionDisposition disp, string stored)
                    => traces.Add(new SectionTrace { Section = sec, Disposition = disp, StoredAs = stored });

                var header = req.Descendants().FirstOrDefault(e => e.Name.LocalName == "InvoiceDetailRequestHeader");
                if (header != null)
                {
                    Add("InvoiceDetailRequestHeader @invoiceID", SectionDisposition.Stored, "Invoice.InvoiceNumber");
                    Add("InvoiceDetailRequestHeader @purpose", SectionDisposition.Stored, "Invoice.IsCredit");
                    Add("InvoiceDetailRequestHeader @invoiceDate", SectionDisposition.Stored, "Invoice.InvoiceDate");
                }
                if (req.Descendants().Any(e => e.Name.LocalName == "InvoicePartner"))
                    Add("InvoicePartner / Contact[shipTo]", SectionDisposition.Stored, "Invoice.AccountNumber + FacilityName");

                var summary = req.Descendants().FirstOrDefault(e => e.Name.LocalName == "InvoiceDetailSummary");
                if (summary != null)
                {
                    foreach (var child in summary.Elements())
                    {
                        var ln = child.Name.LocalName;
                        var known = ln is "NetAmount" or "GrossAmount" or "Tax" or "ShippingAmount"
                            or "SpecialHandlingAmount" or "SubtotalAmount" or "InvoiceDetailDiscount";
                        var ext = ln == "Extrinsic";
                        Add($"InvoiceDetailSummary / {ln}", known || ext ? SectionDisposition.Stored : SectionDisposition.Ignored,
                            known ? "header total / addon" : ext ? "Extrinsic (BottleDeposit/OtherCharges if named)" : "Not stored — summary node OnCare does not read");
                    }
                }

                var items = req.Descendants().Where(e => e.Name.LocalName == "InvoiceDetailItem").ToList();
                if (items.Any())
                    Add($"InvoiceDetailItem x{items.Count}", SectionDisposition.Stored, "Line items (qty, unit price, amount, tax)");

                // Ignored top-level envelope sections.
                foreach (var sec in new[] { "Header", "InvoiceDetailShipping" })
                    if (req.Ancestors().Concat(req.Descendants()).Any(e => e.Name.LocalName == sec))
                        Add(sec, SectionDisposition.Ignored, "Envelope/routing — not stored into invoice totals");
            }
            catch { }
            return traces;
        }

        private static IEnumerable<string> SplitSegments(string content) =>
            content.Split(new[] { '~', '\n', '\u001c' }, StringSplitOptions.RemoveEmptyEntries)
                   .Select(s => s.Replace("\r", "").Trim())
                   .Where(s => s.Length > 0);

        private static string Short(string s) => s.Length <= 60 ? s : s.Substring(0, 60) + "…";
    }
}
