using System;
using System.Collections.Generic;
using System.Linq;

namespace NbOncare.Engine
{
    // One simple entry point the UI calls: parses + QA-checks + parser-matches every
    // uploaded invoice in a single pass, then builds ONE report that has a row for every
    // invoice (balanced + defects) with the full QA defect columns and parser coverage.
    public class UnifiedResult
    {
        public BatchResult Qa { get; set; } = new();
        public MatchBatchResult Match { get; set; } = new();

        // True when the run skipped heavy per-invoice detail (very large batch); the
        // details are rebuilt on demand when a card is expanded.
        public bool BulkMode { get; set; }

        // The authoritative report: one row per invoice outcome.
        public List<QaReportRow> Report { get; set; } = new();

        public int TotalInvoices => Match.Matches.Count;
        public int BalancedCount => Report.Where(r => r.Status == InvoiceStatus.Balanced)
            .Select(r => r.SourceFile + "||" + r.InvoiceIdOrNumber).Distinct().Count();
        public int NeedsAttention => Report
            .Where(r => r.Status == InvoiceStatus.NeedsAttention || r.Status == InvoiceStatus.ParseError)
            .Select(r => r.SourceFile + "||" + r.InvoiceIdOrNumber).Distinct().Count();
        public int SkippedCount => Report.Count(r => r.Status == InvoiceStatus.Skipped);
        public int FilesProcessed => Qa.TotalFiles;
        public int FilesFailed => Qa.FailedFiles + Match.FileErrors.Count;
    }

    public class UnifiedAnalyzer
    {
        // Threshold above which we switch to bulkMode (skip heavy per-invoice artifacts,
        // rebuilt on demand) so very large batches stay fast and light on memory.
        public const int BulkModeThreshold = 2000;

        public UnifiedResult Analyze(IEnumerable<(string name, string content)> files,
            RunOptions qaOptions, int customerId, int? decimalPoints, decimal allowedVariance,
            IProgress<(int done, int total)> progress = null)
        {
            var fileList = (files ?? Enumerable.Empty<(string, string)>())
                .Where(f => f.Item2 != null)
                .ToList();

            var bulkMode = fileList.Count > BulkModeThreshold;
            var total = fileList.Count;

            // Two passes over the files (QA then match). Report combined progress:
            // pass 1 fills 0..total, pass 2 fills total..2*total, shown as done/total.
            var qaProgress = progress == null ? null
                : new Progress<(int done, int total)>(p => progress.Report((p.done, total)));
            var matchProgress = progress == null ? null
                : new Progress<(int done, int total)>(p => progress.Report((total + p.done, total)));

            BatchResult qa;
            MatchBatchResult match;

            try { qa = new HarnessEngine().RunBatch(fileList, qaOptions, qaProgress); }
            catch (Exception ex) { qa = new BatchResult(); qa.Files.Add(new FileResult { FileName = "(batch)", Failed = true, Error = ex.Message }); }

            try { match = new ParserMatchEngine(allowedVariance).MatchBatch(fileList, customerId, decimalPoints, bulkMode, matchProgress); }
            catch (Exception ex) { match = new MatchBatchResult(); match.FileErrors.Add($"Match engine error: {ex.Message}"); }

            var result = new UnifiedResult { Qa = qa, Match = match, BulkMode = bulkMode };
            result.Report = BuildReport(qa, match);
            return result;
        }

        // Join the QA analysis (balance/SAC/100x detection) with the parser-match coverage
        // (all parsers tried, which balanced). One row per invoice; defects expand per issue.
        private List<QaReportRow> BuildReport(BatchResult qa, MatchBatchResult match)
        {
            var rows = new List<QaReportRow>();

            // Index QA invoice analyses by (file, invoice#) for lookup.
            var qaByKey = qa.Files
                .SelectMany(f => f.Invoices.Select(inv => (f, inv)))
                .ToLookup(x => Key(x.f.FileName, x.inv.InvoiceNumber));

            // File-level failures / skips. Distinguish "not an invoice" (855/997/other)
            // from a genuine parse error so the user sees WHY a file wasn't analyzed.
            foreach (var f in qa.Files.Where(f => f.Failed))
            {
                var notInvoice = f.Format == InvoiceFormat.Unknown
                    || (f.Error != null && f.Error.IndexOf("detect", StringComparison.OrdinalIgnoreCase) >= 0);

                // Content-based reason (not filename) — a file named "...997..." that
                // actually contains an 810 will NOT be skipped.
                var reason = FormatDetector.NonInvoiceReason(f.RawContent ?? "");
                rows.Add(new QaReportRow
                {
                    SourceFile = f.FileName,
                    OncareParserUsed = f.ParserName,
                    IssueType = notInvoice ? IssueType.None : IssueType.ParserError,
                    IssueTypeText = notInvoice ? reason : "Parser error",
                    Status = InvoiceStatus.Skipped,
                    StatusText = notInvoice ? "Skipped — not an invoice" : "Parse error",
                    Detail = notInvoice
                        ? $"{reason}. Not analyzed because it contains no EDI 810 / cXML invoice."
                        : f.Error,
                    Format = f.Format.ToString(),
                });
            }

            foreach (var m in match.Matches)
            {
                var tried = m.Candidates.Count;
                var balanced = m.Candidates.Where(c => c.Balanced).ToList();
                var recommended = m.Candidates.FirstOrDefault(c => c.IsRecommended) ?? m.Candidates.FirstOrDefault();
                var recMatched = recommended?.Balanced ?? false;

                // Find the matching QA analysis for GL total / IgnoreOnGlCoding / SACs.
                var qaHit = qaByKey[Key(m.SourceFile, m.InvoiceNumber)].FirstOrDefault();
                var a = qaHit.inv;

                decimal glTotal = a?.LineAmountSum + a?.NonIgnoredAddonSum ?? (recommended?.NetAmount ?? 0m) + 0m;
                if (a != null) glTotal = a.LineAmountSum + a.NonIgnoredAddonSum;
                var ignoreFlag = a != null ? SummariseIgnoreFlag(a) : "n/a";
                var invoiceTotal = a?.TotalAmount ?? recommended?.TotalAmount;

                void Base(QaReportRow r)
                {
                    r.CustomerId = m.CustomerId;
                    r.VendorIdOrName = m.VendorIdOrName;
                    r.InvoiceIdOrNumber = m.InvoiceNumber;
                    r.OncareParserUsed = m.RecommendedParserName;
                    r.RootCause = m.RootCause;
                    r.GlCodeTotal = glTotal;
                    r.InvoiceTotal = invoiceTotal;
                    r.IgnoreOnGlCodingFlag = ignoreFlag;
                    r.SourceFile = m.SourceFile;
                    r.Format = m.Format.ToString();
                    r.ParsersTried = tried;
                    r.ParsersBalanced = balanced.Count;
                    r.ParsersThatBalanced = string.Join(", ", balanced.Select(c => c.ParserName));
                    r.RecommendedParser = m.RecommendedParserName;
                    r.RecommendedMatched = recMatched;
                }

                var issues = a?.Issues ?? new List<IssueType>();
                var droppedSacs = a?.DroppedSacCodes ?? new List<string>();

                if (recommended != null && !recommended.Parsed && (a == null || issues.Count == 0))
                {
                    var r = new QaReportRow();
                    Base(r);
                    r.IssueType = IssueType.ParserError;
                    r.IssueTypeText = "Could not parse";
                    r.Status = InvoiceStatus.ParseError;
                    r.StatusText = "Parse error";
                    r.Detail = recommended.ParseError ?? recommended.WhyNot;
                    rows.Add(r);
                    continue;
                }

                if (m.AnyBalanced && issues.Count == 0)
                {
                    // Balanced / already-fixed invoice — still report it (what the user asked for).
                    var r = new QaReportRow();
                    Base(r);
                    r.IssueType = IssueType.None;
                    r.IssueTypeText = "Balanced (OK)";
                    r.Status = InvoiceStatus.Balanced;
                    r.StatusText = recMatched ? "Balanced" : "Balanced (use suggested parser)";
                    r.VarianceProvidedByVendor = 0m;
                    r.Detail = recMatched
                        ? $"Parses in balance with {m.RecommendedParserName}."
                        : $"Balances with {r.ParsersThatBalanced}. Current/nearest parser differs — see suggestion.";
                    rows.Add(r);
                    continue;
                }

                // Defect invoice: one row per detected issue.
                if (issues.Count == 0)
                {
                    // out of balance but no specific issue classified (edge) -> generic OOB row
                    issues = new List<IssueType> { IssueType.OutOfBalance };
                }

                foreach (var issue in issues)
                {
                    if (issue == IssueType.SacCodeDropped && droppedSacs.Count > 0)
                    {
                        foreach (var sac in droppedSacs.Distinct(StringComparer.OrdinalIgnoreCase))
                        {
                            var r = new QaReportRow();
                            Base(r);
                            FillIssue(r, issue, a, m);
                            r.DroppedSacCode = sac;
                            r.Detail = $"SAC '{sac}' is not recognized, so its amount is dropped — invoice is out of balance by that amount.";
                            rows.Add(r);
                        }
                    }
                    else
                    {
                        var r = new QaReportRow();
                        Base(r);
                        FillIssue(r, issue, a, m);
                        rows.Add(r);
                    }
                }
            }

            // Order: problems first, then balanced.
            return rows
                .OrderBy(r => r.Status == InvoiceStatus.Balanced ? 1 : 0)
                .ThenBy(r => r.VendorIdOrName)
                .ToList();
        }

        private void FillIssue(QaReportRow r, IssueType issue, InvoiceAnalysis a, InvoiceMatch m)
        {
            r.IssueType = issue;
            r.IssueTypeText = IssueText(issue);
            r.Status = InvoiceStatus.NeedsAttention;
            r.StatusText = m.AnyBalanced ? "Needs attention (fixable by another parser)" : "Needs attention";

            if (a != null)
            {
                r.BalanceAxis = issue == IssueType.OutOfBalance
                    ? (a.NetTotalVariance >= a.OtherChargesVariance ? "Finding 1 (Net/Total)" : "Finding 3 (OtherCharges)")
                    : "";
                r.VarianceProvidedByVendor = issue == IssueType.OutOfBalance
                    ? Math.Max(a.NetTotalVariance, a.OtherChargesVariance)
                    : (decimal?)null;
                r.Detail = DescribeIssue(issue, a);
            }
        }

        private static string Key(string file, string inv) => $"{file}||{inv}";



        private static string IssueText(IssueType t) => t switch
        {
            IssueType.OutOfBalance => "Out of balance",
            IssueType.SacCodeDropped => "SAC code drop",
            IssueType.TaxTimes100 => "Tax 100x (decimal asymmetry)",
            IssueType.ParserError => "Parser error",
            IssueType.MissingInvoiceNumber => "Missing invoice number",
            IssueType.None => "Balanced (OK)",
            _ => t.ToString(),
        };

        private static string DescribeIssue(IssueType issue, InvoiceAnalysis a)
        {
            switch (issue)
            {
                case IssueType.OutOfBalance:
                    return $"Net {a.NetAmount} + OtherCharges {a.OtherChargesAmount} = {(a.NetAmount ?? 0) + (a.OtherChargesAmount ?? 0)} vs vendor Total {a.TotalAmount}. " +
                           $"OtherCharges {a.OtherChargesAmount} vs SUM(non-ignored addons) {a.NonIgnoredAddonSum}. " +
                           $"Net/Total variance {a.NetTotalVariance:0.00}, OtherCharges variance {a.OtherChargesVariance:0.00}.";
                case IssueType.TaxTimes100:
                    return "A TXI tax segment had no decimal point. TXI02 is parsed literally (not /100), so the tax may be 100x too large.";
                case IssueType.MissingInvoiceNumber:
                    return "Invoice number could not be extracted from the file.";
                default:
                    return "";
            }
        }

        private static string SummariseIgnoreFlag(InvoiceAnalysis a)
        {
            var ignored = a.Addons.Where(x => x.IgnoreOnGlCoding).ToList();
            if (ignored.Count == 0) return "false (no addons ignored)";
            var parts = ignored.Select(x => $"{x.Level} {x.SubType}={x.Amount:0.00}{(string.IsNullOrEmpty(x.Description) ? "" : $" [{x.Description}]")}");
            return "true: " + string.Join("; ", parts);
        }
    }
}
