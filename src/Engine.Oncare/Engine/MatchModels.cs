using System.Collections.Generic;
using System.Linq;
using NbOncare.Oncare.Types;

namespace NbOncare.Engine
{
    // Outcome of running one invoice-document through one candidate parser.
    public class ParserCandidate
    {
        public FileParserIdentifier Parser { get; set; }
        public string ParserName { get; set; }
        public int ParserId => (int)Parser;

        public bool Parsed { get; set; }           // parser ran without throwing and produced >=1 invoice
        public string ParseError { get; set; }

        public int InvoiceCount { get; set; }
        public bool Balanced { get; set; }
        public decimal NetTotalVariance { get; set; }
        public decimal OtherChargesVariance { get; set; }
        public decimal BestVariance => System.Math.Min(NetTotalVariance, OtherChargesVariance);
        public decimal WorstVariance => System.Math.Max(NetTotalVariance, OtherChargesVariance);

        public decimal? NetAmount { get; set; }
        public decimal? OtherChargesAmount { get; set; }
        public decimal? TotalAmount { get; set; }

        public List<string> DroppedSacCodes { get; set; } = new();
        public bool Times100 { get; set; }
        public bool TaxMismatch { get; set; }      // parsed tax != PCU/vendor tax (e.g. 100x-doubled), even if total balances
        public bool MissingInvoiceNumber { get; set; }

        // Lower score = better fit. 0 = perfect (balanced, nothing dropped).
        public double Score { get; set; }
        public string ScoreBreakdown { get; set; }

        // Plain-language explanation of why this parser does/doesn't fit.
        public string WhyNot { get; set; }
        public bool IsRecommended { get; set; }
    }

    // Result of manually running ONE invoice against ONE user-chosen parser
    // (the "override" feature — test a different EDI/cXML parser on the same file).
    public class ParserRunResult
    {
        public ParserCandidate Candidate { get; set; }
        public PcuVsOncare Comparison { get; set; }
        public string Error { get; set; }           // set when the invoice/parser could not be run
        public bool Ok => Candidate != null && string.IsNullOrEmpty(Error);
    }

    // Match analysis for a single invoice (one invoice document).
    public class InvoiceMatch
    {
        public string SourceFile { get; set; }
        public InvoiceFormat Format { get; set; }
        public string InvoiceNumber { get; set; }
        public string VendorIdOrName { get; set; }
        public string CustomerId { get; set; }

        public FileParserIdentifier RecommendedParser { get; set; }
        public string RecommendedParserName { get; set; }
        public double RecommendedScore { get; set; }
        public bool AnyBalanced { get; set; }

        public List<ParserCandidate> Candidates { get; set; } = new();

        // The actionable fix guidance (what to change, drawn from the PDFs).
        public List<string> Suggestions { get; set; } = new();
        public string Headline { get; set; }   // one-line verdict for the grid

        // Side-by-side: how the invoice looks in PCU (source) vs after the OnCare parser.
        public PcuVsOncare Comparison { get; set; }

        // Which source section OnCare handled / dropped / ignored for this invoice.
        public List<SectionTrace> SectionTraces { get; set; } = new();

        // Precise, loggable root cause (set after analysis).
        public string RootCause { get; set; }

        // The raw source text for THIS invoice (for the raw-segment viewer).
        public string RawChunk { get; set; }

        // Per-addon IgnoreOnGlCoding breakdown (which addon has the flag set & why).
        public List<IgnoreAddon> IgnoreBreakdown { get; set; } = new();
    }

    // One addon with its IgnoreOnGlCoding state, for the "which section is suppressed" view.
    public class IgnoreAddon
    {
        public string Level { get; set; }       // Header / Line
        public string SubType { get; set; }     // Tax / ShippingCharge / ...
        public decimal Amount { get; set; }
        public string Description { get; set; }
        public bool IgnoreOnGlCoding { get; set; }   // true = suppressed from GL/balance
        public string State => IgnoreOnGlCoding ? "Suppressed" : "Active";
        public string Reason { get; set; }
    }

    // One field compared between the PCU/source value and the OnCare-parsed value.
    public class CompareField
    {
        public string Label { get; set; }
        public string PcuValue { get; set; }
        public string OncareValue { get; set; }
        public bool Differs { get; set; }
        public string Note { get; set; }
    }

    // A single invoice rendered as a document (one side of the comparison).
    public class InvoiceDoc
    {
        public string Title { get; set; }          // "PCU (as sent)" / "OnCare (as parsed)"
        public string InvoiceNumber { get; set; }
        public string Vendor { get; set; }
        public string Facility { get; set; }
        public string PoNumber { get; set; }
        public string Date { get; set; }
        public string DocType { get; set; }        // Invoice / Credit
        public List<DocLine> Lines { get; set; } = new();
        public string Subtotal { get; set; }
        public string Tax { get; set; }
        public string Shipping { get; set; }
        public string OtherCharges { get; set; }
        public string Total { get; set; }
    }

    public class DocLine
    {
        public string ItemId { get; set; }
        public string ItemName { get; set; }
        public string Quantity { get; set; }
        public string UnitPrice { get; set; }
        public string LineAmount { get; set; }
    }

    public class PcuVsOncare
    {
        public List<CompareField> Fields { get; set; } = new();   // field-by-field (kept for export)
        public InvoiceDoc Pcu { get; set; }                        // document view — left panel
        public InvoiceDoc Oncare { get; set; }                     // document view — right panel
        public HashSet<string> DiffLabels { get; set; } = new();   // labels that differ (for highlighting)
        public int DiffCount => Fields.Count(f => f.Differs);
        public string Summary { get; set; }

        public bool Differs(string label) => DiffLabels.Contains(label);
    }

    public class MatchBatchResult
    {
        public List<InvoiceMatch> Matches { get; set; } = new();
        public List<string> FileErrors { get; set; } = new();

        public int TotalInvoices => Matches.Count;
        public int BalancedWithSome => Matches.Count(m => m.AnyBalanced);
        public int NeedsCodeChange => Matches.Count(m => !m.AnyBalanced);
    }
}
