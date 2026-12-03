using System.Linq;
using System.Text;

namespace NbOncare.Engine
{
    // Produces pre-filled defect-ticket text from a report row, ready to paste into
    // Jira / PRO so QA can log a defect in one step.
    public static class DefectTicketBuilder
    {
        public static string Title(QaReportRow r)
        {
            var who = !string.IsNullOrEmpty(r.VendorIdOrName) ? r.VendorIdOrName : "Vendor";
            var inv = string.IsNullOrEmpty(r.InvoiceIdOrNumber) ? "" : $" (Invoice {r.InvoiceIdOrNumber})";
            return $"[OnCare Parser] {who}{inv} — {r.IssueTypeText}";
        }

        public static string Body(QaReportRow r)
        {
            var sb = new StringBuilder();
            sb.AppendLine("Summary");
            sb.AppendLine("-------");
            sb.AppendLine(string.IsNullOrEmpty(r.RootCause) ? r.IssueTypeText : r.RootCause);
            sb.AppendLine();
            sb.AppendLine("Details");
            sb.AppendLine("-------");
            sb.AppendLine($"Customer Id          : {Or(r.CustomerId)}");
            sb.AppendLine($"Vendor Id/Name       : {Or(r.VendorIdOrName)}");
            sb.AppendLine($"Invoice Id/Number    : {Or(r.InvoiceIdOrNumber)}");
            sb.AppendLine($"OnCare parser used   : {Or(r.OncareParserUsed)}");
            sb.AppendLine($"Type of issue        : {Or(r.IssueTypeText)}");
            sb.AppendLine($"Dropped SAC code     : {Or(r.DroppedSacCode)}");
            sb.AppendLine($"Variance (vendor)    : {(r.VarianceProvidedByVendor?.ToString("0.00") ?? "-")}");
            sb.AppendLine($"GL code total        : {r.GlCodeTotal:0.00}");
            sb.AppendLine($"Invoice total        : {(r.InvoiceTotal?.ToString("0.00") ?? "-")}");
            sb.AppendLine($"IgnoreOnGlCoding flag: {Or(r.IgnoreOnGlCodingFlag)}");
            sb.AppendLine($"Balance axis         : {Or(r.BalanceAxis)}");
            sb.AppendLine($"Source file          : {Or(r.SourceFile)}");
            sb.AppendLine($"Parsers tried        : {r.ParsersTried} (balanced by: {Or(r.ParsersThatBalanced)})");
            sb.AppendLine();
            sb.AppendLine("Diagnostic");
            sb.AppendLine("----------");
            sb.AppendLine(Or(r.Detail));
            sb.AppendLine();
            sb.AppendLine("Acceptance criterion: balanced invoice releases from staging on a fresh upload, on the correct axis, without manual Refresh, and without regressing redundant-tax (header-as-total) vendors.");
            return sb.ToString();
        }

        private static string Or(string s) => string.IsNullOrWhiteSpace(s) ? "-" : s;
    }
}
