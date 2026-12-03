using System.Collections.Generic;
using System.Linq;
using NbOncare.Oncare.Types;

namespace NbOncare.Engine
{
    public enum InvoiceFormat
    {
        Edi810,
        Cxml,
        Unknown
    }

    // The issue taxonomy QA logs defects against (from the developer write-up PDFs).
    public enum IssueType
    {
        None,
        OutOfBalance,          // Net + OtherCharges != Total  OR  OtherCharges != SUM(non-ignored addons)
        SacCodeDropped,        // an SAC code in the file was not booked into any bucket
        TaxTimes100,           // decimal-asymmetry: TXI without decimal point -> 100x tax (silent 100x bug)
        ParserError,           // parser threw / file could not be parsed
        MissingInvoiceNumber   // validation failed on invoice number
    }

    public enum InvoiceStatus { Balanced, NeedsAttention, ParseError, Skipped }

    // One row per invoice outcome. Balanced invoices produce a "Balanced (OK)" row;
    // defect invoices produce a row per issue. Columns follow the QA defect spec.
    public class QaReportRow
    {
        // ---- QA defect spec columns ----
        public string CustomerId { get; set; }
        public string VendorIdOrName { get; set; }
        public string InvoiceIdOrNumber { get; set; }
        public string OncareParserUsed { get; set; }
        public IssueType IssueType { get; set; }
        public string IssueTypeText { get; set; }        // "Out of balance" / "SAC code drop" / "Balanced (OK)" ...
        public string DroppedSacCode { get; set; }
        public decimal? VarianceProvidedByVendor { get; set; }
        public decimal GlCodeTotal { get; set; }         // SUM(non-ignored addons) + line amounts
        public decimal? InvoiceTotal { get; set; }       // vendor TotalAmount (TDS / GrossAmount)
        public string IgnoreOnGlCodingFlag { get; set; } // true/false + which addons are ignored

        // ---- context / coverage ----
        public string RootCause { get; set; }            // precise, loggable cause
        public InvoiceStatus Status { get; set; }
        public string StatusText { get; set; }           // "Balanced" / "Needs attention" / ...
        public string SourceFile { get; set; }
        public string Format { get; set; }
        public string Detail { get; set; }
        public string BalanceAxis { get; set; }

        // ---- "all parsers tried" coverage ----
        public int ParsersTried { get; set; }
        public int ParsersBalanced { get; set; }
        public string ParsersThatBalanced { get; set; }  // comma list of parser names that balance it
        public string RecommendedParser { get; set; }    // nearest match
        public bool RecommendedMatched { get; set; }     // did the recommended parser balance it?
    }

    // Full analysis of a single parsed invoice (drives the UI drill-down).
    public class InvoiceAnalysis
    {
        public string SourceFile { get; set; }
        public FileParserIdentifier Parser { get; set; }
        public string ParserName { get; set; }
        public InvoiceFormat Format { get; set; }

        public string CustomerId { get; set; }
        public string VendorIdOrName { get; set; }
        public string InvoiceNumber { get; set; }
        public bool IsCredit { get; set; }

        public decimal? NetAmount { get; set; }
        public decimal? OtherChargesAmount { get; set; }
        public decimal? TotalAmount { get; set; }

        public decimal LineAmountSum { get; set; }
        public decimal NonIgnoredAddonSum { get; set; }
        public decimal NetTotalVariance { get; set; }      // |Net + OtherCharges - Total|
        public decimal OtherChargesVariance { get; set; }  // |OtherCharges - SUM(non-ignored addons)|

        public bool IsBalanced { get; set; }
        public List<IssueType> Issues { get; set; } = new();
        public List<string> DroppedSacCodes { get; set; } = new();
        public List<AddonView> Addons { get; set; } = new();
        public List<LineView> Lines { get; set; } = new();
        public string ValidationMessages { get; set; }
    }

    public class AddonView
    {
        public string Level { get; set; }        // Header / Line
        public string SubType { get; set; }
        public decimal Amount { get; set; }
        public bool IgnoreOnGlCoding { get; set; }
        public string Description { get; set; }
    }

    public class LineView
    {
        public int LineNumber { get; set; }
        public string ItemId { get; set; }
        public string ItemName { get; set; }
        public decimal? Quantity { get; set; }
        public decimal? UnitPrice { get; set; }
        public decimal? LineAmount { get; set; }
    }

    // One parsed file + its invoices (a file may contain many invoices).
    public class FileResult
    {
        public string FileName { get; set; }
        public InvoiceFormat Format { get; set; }
        public FileParserIdentifier Parser { get; set; }
        public string ParserName { get; set; }
        public bool Failed { get; set; }
        public string Error { get; set; }
        public string RawContent { get; set; }   // kept for content-based skip reason
        public List<InvoiceAnalysis> Invoices { get; set; } = new();
    }

    // Aggregate run result.
    public class BatchResult
    {
        public List<FileResult> Files { get; set; } = new();
        public List<QaReportRow> ReportRows { get; set; } = new();

        public int TotalFiles => Files.Count;
        public int FailedFiles => Files.Count(f => f.Failed);
        public int TotalInvoices => Files.Sum(f => f.Invoices.Count);
        public int OutOfBalanceCount => ReportRows.Count(r => r.IssueType == IssueType.OutOfBalance);
        public int DroppedSacCount => ReportRows.Count(r => r.IssueType == IssueType.SacCodeDropped);
        public int Times100Count => ReportRows.Count(r => r.IssueType == IssueType.TaxTimes100);
        public decimal TotalHeldDollars => Files.SelectMany(f => f.Invoices)
            .Where(i => !i.IsBalanced)
            .Sum(i => System.Math.Abs(i.TotalAmount ?? 0m));
        public decimal TotalVariance => Files.SelectMany(f => f.Invoices)
            .Sum(i => System.Math.Max(i.NetTotalVariance, i.OtherChargesVariance));
    }
}
