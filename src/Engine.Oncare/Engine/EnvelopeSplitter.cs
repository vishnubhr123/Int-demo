using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace NbOncare.Engine
{
    // Splits a multi-invoice source file into per-invoice chunks so the PCU view and
    // section mapping attach to the correct invoice. EDI: per BIG..(next BIG/SE).
    // cXML: per InvoiceDetailRequest element.
    public static class EnvelopeSplitter
    {
        // Returns one raw chunk per invoice, in document order. Falls back to the whole
        // file as a single chunk if it can't split cleanly.
        public static List<string> SplitPerInvoice(string content, InvoiceFormat format)
        {
            if (string.IsNullOrWhiteSpace(content)) return new List<string>();
            return format == InvoiceFormat.Cxml ? SplitCxml(content) : SplitEdi(content);
        }

        private static List<string> SplitEdi(string content)
        {
            var segs = content.Split(new[] { '~', '\n', '\u001c' }, System.StringSplitOptions.RemoveEmptyEntries)
                              .Select(s => s.Replace("\r", "").Trim())
                              .Where(s => s.Length > 0)
                              .ToList();

            var chunks = new List<string>();
            List<string> current = null;

            foreach (var seg in segs)
            {
                var tag = seg.Split('*', '|', '^')[0].Trim().ToUpperInvariant();
                if (tag == "BIG")
                {
                    if (current != null) chunks.Add(string.Join("~", current) + "~");
                    current = new List<string>();
                }
                current?.Add(seg);
            }
            if (current != null && current.Count > 0) chunks.Add(string.Join("~", current) + "~");

            return chunks.Count > 0 ? chunks : new List<string> { content };
        }

        private static List<string> SplitCxml(string content)
        {
            // Each InvoiceDetailRequest ... /InvoiceDetailRequest is one invoice.
            var matches = Regex.Matches(content,
                @"<InvoiceDetailRequest\b.*?</InvoiceDetailRequest>",
                RegexOptions.IgnoreCase | RegexOptions.Singleline);
            if (matches.Count == 0) return new List<string> { content };
            return matches.Select(m => m.Value).ToList();
        }
    }
}
