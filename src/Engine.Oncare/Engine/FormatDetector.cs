using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using NbOncare.Oncare.Types;

namespace NbOncare.Engine
{
    // Detects whether a file is EDI 810 or cXML and suggests the most likely parser.
    // Vendor-name heuristics map to the dedicated parsers documented in the PDFs.
    public static class FormatDetector
    {
        public static InvoiceFormat DetectFormat(string content)
        {
            if (string.IsNullOrWhiteSpace(content)) return InvoiceFormat.Unknown;

            // cXML INVOICE: must actually contain an InvoiceDetailRequest (what the cXML
            // invoice parser reads). Catalogs, punchout, OrderRequest and other cXML
            // messages are NOT invoices and are deliberately treated as Unknown.
            if (content.IndexOf("InvoiceDetailRequest", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                return InvoiceFormat.Cxml;
            }

            // EDI 810 INVOICE: needs the 810 transaction-set marker or a BIG segment.
            // Checked BEFORE the 997/855 content check so a mislabeled 810 still parses.
            if (Regex.IsMatch(content, @"(^|[~\r\n])\s*ST[\*\|\^]0*810\b", RegexOptions.IgnoreCase)
                || Regex.IsMatch(content, @"(^|[~\r\n])\s*BIG[\*\|\^]", RegexOptions.IgnoreCase))
            {
                return InvoiceFormat.Edi810;
            }

            // TEMPORARY: format check disabled — do NOT skip files that aren't clearly
            // EDI 810 / cXML. Anything unrecognised falls back to EDI 810 so it still runs.
            // To restore the real behaviour, change this back to: return InvoiceFormat.Unknown;
            return InvoiceFormat.Edi810;
        }

        // Content-based (not filename-based) reason a file isn't an invoice.
        public static string NonInvoiceReason(string content)
        {
            if (string.IsNullOrWhiteSpace(content)) return "Empty file";
            if (Regex.IsMatch(content, @"(^|[~\r\n])\s*ST[\*\|\^]0*997\b", RegexOptions.IgnoreCase))
                return "Not an invoice (997 functional acknowledgment)";
            if (Regex.IsMatch(content, @"(^|[~\r\n])\s*ST[\*\|\^]0*855\b", RegexOptions.IgnoreCase))
                return "Not an invoice (855 PO acknowledgment)";
            if (Regex.IsMatch(content, @"(^|[~\r\n])\s*ST[\*\|\^]0*856\b", RegexOptions.IgnoreCase))
                return "Not an invoice (856 advance ship notice)";
            if (Regex.IsMatch(content, @"(^|[~\r\n])\s*ST[\*\|\^]0*832\b", RegexOptions.IgnoreCase))
                return "Not an invoice (832 price catalog)";
            var trimmed = content.TrimStart();
            if (trimmed.StartsWith("<", StringComparison.Ordinal))
                return "Not an invoice (XML, but no InvoiceDetailRequest — e.g. punchout/catalog/order)";
            if (Regex.IsMatch(content, @"(^|[~\r\n])\s*ISA[\*\|\^]", RegexOptions.IgnoreCase))
                return "Not an 810 invoice (EDI envelope with no 810/BIG transaction)";
            return "Not an EDI 810 / cXML invoice";
        }

        // Vendor name hints -> dedicated parser. Used to auto-suggest; user can override.
        private static readonly (string[] keywords, FileParserIdentifier parser)[] VendorHints =
        {
            (new[] { "twinmed", "twin med" }, FileParserIdentifier.InvoiceTwinmed),
            (new[] { "briggs" }, FileParserIdentifier.InvoiceBriggs),
            (new[] { "professionalmedical", "professional medical" }, FileParserIdentifier.InvoiceProfessionalMedical),
            (new[] { "sysco" }, FileParserIdentifier.InvoiceEdi810Discount),
            (new[] { "amazon" }, FileParserIdentifier.InvoiceAmazonCxml),
            (new[] { "maven" }, FileParserIdentifier.CXmlInvoiceImportMaven),
            (new[] { "grainger" }, FileParserIdentifier.CxmlInvoiceGrainger),
            (new[] { "mckesson" }, FileParserIdentifier.InvoiceMcKesson),
            (new[] { "clark" }, FileParserIdentifier.InvoiceClark),
            (new[] { "medline" }, FileParserIdentifier.InvoiceMedline),
            (new[] { "staples" }, FileParserIdentifier.InvoiceStaples),
            (new[] { "wbmason", "wb mason" }, FileParserIdentifier.InvoiceWBMason),
            (new[] { "directsupply", "direct supply" }, FileParserIdentifier.InvoiceCxmlDirectSupply),
        };

        public static FileParserIdentifier SuggestParser(string fileName, string content, InvoiceFormat format)
        {
            var hay = ($"{fileName} {Head(content, 400)}").ToLowerInvariant();

            foreach (var (keywords, parser) in VendorHints)
            {
                if (keywords.Any(k => hay.Contains(k)))
                {
                    // Only suggest a parser consistent with the detected format.
                    if (format == InvoiceFormat.Cxml && InvoiceImportFactoryGroups.IsCxml(parser)) return parser;
                    if (format == InvoiceFormat.Edi810 && InvoiceImportFactoryGroups.IsEdi(parser)) return parser;
                }
            }

            // Default per format. EDI810Discount is the de-facto standard (~72% of EDI traffic).
            return format == InvoiceFormat.Cxml
                ? FileParserIdentifier.InvoiceCxml
                : FileParserIdentifier.InvoiceEdi810Discount;
        }

        private static string Head(string s, int n) => s.Length <= n ? s : s.Substring(0, n);
    }

    internal static class InvoiceImportFactoryGroups
    {
        public static bool IsEdi(FileParserIdentifier p) =>
            NbOncare.Oncare.InvoiceImport.InvoiceImportFactory.EdiParsers.Contains(p);
        public static bool IsCxml(FileParserIdentifier p) =>
            NbOncare.Oncare.InvoiceImport.InvoiceImportFactory.CxmlParsers.Contains(p);
    }
}
