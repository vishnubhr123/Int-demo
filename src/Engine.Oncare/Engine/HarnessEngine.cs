using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using NbOncare.Oncare.InvoiceImport;
using NbOncare.Oncare.Models;
using NbOncare.Oncare.Types;
using NbOncare.Oncare.ViewModels;

namespace NbOncare.Engine
{
    public class RunOptions
    {
        public int CustomerId { get; set; } = 0;
        public decimal AllowedVariance { get; set; } = 0.01m;
        public int? DecimalPoints { get; set; }
        // null => auto-detect per file
        public FileParserIdentifier? ForcedParser { get; set; }
    }

    // The QA harness: runs PCU invoice files through the ported OnCare parsers and
    // produces the defect report described in the ticket.
    public class HarnessEngine
    {
        public FileResult RunFile(string fileName, string content, RunOptions options)
        {
            options ??= new RunOptions();
            var format = FormatDetector.DetectFormat(content);
            var parser = options.ForcedParser
                ?? FormatDetector.SuggestParser(fileName, content, format);

            var result = new FileResult
            {
                FileName = fileName,
                Format = format,
                Parser = parser,
                ParserName = parser.ToString(),
                RawContent = content,
            };

            if (format == InvoiceFormat.Unknown)
            {
                result.Failed = true;
                result.Error = "Could not detect EDI 810 or cXML format.";
                return result;
            }

            // Raw SAC codes present in the EDI file (before parsing drops unknowns).
            var rawSacCodes = format == InvoiceFormat.Edi810 ? ExtractRawSacCodes(content) : new List<string>();
            var times100 = format == InvoiceFormat.Edi810 && HasTxiWithoutDecimal(content);

            List<InvoiceViewModel> invoices;
            try
            {
                var import = InvoiceImportFactory.Create(parser, options.DecimalPoints);
                import.AllowedVariance = options.AllowedVariance;
                invoices = import.ParseFile(content, options.CustomerId);
            }
            catch (Exception ex)
            {
                result.Failed = true;
                result.Error = ex.InnerException?.Message ?? ex.Message;
                return result;
            }

            foreach (var vm in invoices)
            {
                result.Invoices.Add(Analyze(fileName, parser, format, vm, rawSacCodes, times100, options.AllowedVariance));
            }

            return result;
        }

        public BatchResult RunBatch(IEnumerable<(string name, string content)> files, RunOptions options,
            IProgress<(int done, int total)> progress = null)
        {
            var batch = new BatchResult();
            var fileList = files as IList<(string name, string content)> ?? files.ToList();
            var total = fileList.Count;
            var done = 0;

            foreach (var (name, content) in fileList)
            {
                var fr = RunFile(name, content, options);
                batch.Files.Add(fr);
                if (progress != null && (++done % 200 == 0 || done == total)) progress.Report((done, total));
            }

            batch.ReportRows = BuildReport(batch);
            return batch;
        }

        private InvoiceAnalysis Analyze(string fileName, FileParserIdentifier parser, InvoiceFormat format,
            InvoiceViewModel vm, List<string> rawSacCodes, bool times100, decimal allowedVariance)
        {
            var inv = vm.Invoice;

            var lineAmountSum = vm.Lines.Sum(l => l.InvoiceDetail.LineAmount ?? 0m);
            var nonIgnored = NonIgnoredAddonSum(vm);

            var netTotalVariance = Math.Abs((inv.NetAmount ?? 0m) + (inv.OtherChargesAmount ?? 0m) - (inv.TotalAmount ?? 0m));
            var otherChargesVariance = Math.Abs((inv.OtherChargesAmount ?? 0m) - nonIgnored);

            var analysis = new InvoiceAnalysis
            {
                SourceFile = fileName,
                Parser = parser,
                ParserName = parser.ToString(),
                Format = format,
                CustomerId = inv.CustomerId?.ToString() ?? "",
                VendorIdOrName = string.IsNullOrWhiteSpace(inv.FacilityName) ? inv.AccountNumber : inv.FacilityName,
                InvoiceNumber = inv.InvoiceNumber,
                IsCredit = inv.IsCredit ?? false,
                NetAmount = inv.NetAmount,
                OtherChargesAmount = inv.OtherChargesAmount,
                TotalAmount = inv.TotalAmount,
                LineAmountSum = lineAmountSum,
                NonIgnoredAddonSum = nonIgnored,
                NetTotalVariance = netTotalVariance,
                OtherChargesVariance = otherChargesVariance,
                ValidationMessages = vm.ParserValidationResult == InvoiceParserValidationResult.Errors ? "Parser validation: Errors" : "Parser validation: OK",
            };

            // Addon + line views for drill-down.
            foreach (var a in vm.Addons)
            {
                analysis.Addons.Add(new AddonView
                {
                    Level = "Header",
                    SubType = ((AddonSubType)a.AddonSubTypeId).ToString(),
                    Amount = a.Amount,
                    IgnoreOnGlCoding = a.IgnoreOnGlCoding,
                    Description = a.Description,
                });
            }
            foreach (var l in vm.Lines)
            {
                foreach (var a in l.Addons)
                {
                    analysis.Addons.Add(new AddonView
                    {
                        Level = "Line",
                        SubType = ((AddonSubType)a.AddonSubTypeId).ToString(),
                        Amount = a.Amount,
                        IgnoreOnGlCoding = a.IgnoreOnGlCoding,
                        Description = a.Description,
                    });
                }
                analysis.Lines.Add(new LineView
                {
                    LineNumber = l.InvoiceDetail.LineNumber,
                    ItemId = l.InvoiceDetail.VendorItemId,
                    ItemName = l.InvoiceDetail.VendorItemName,
                    Quantity = l.InvoiceDetail.Quantity,
                    UnitPrice = l.InvoiceDetail.UnitPrice,
                    LineAmount = l.InvoiceDetail.LineAmount,
                });
            }

            // --- Issue detection ---

            // Both balance axes (developer write-up section 3.1).
            var finding1 = netTotalVariance > allowedVariance; // Net + OtherCharges != Total
            var finding3 = otherChargesVariance > allowedVariance; // OtherCharges != SUM(non-ignored addons)
            analysis.IsBalanced = !finding1 && !finding3;

            if (finding1 || finding3)
            {
                analysis.Issues.Add(IssueType.OutOfBalance);
            }

            // Dropped SAC codes (EDI only): raw code in file but not in recognized set.
            if (format == InvoiceFormat.Edi810)
            {
                foreach (var sac in rawSacCodes.Distinct(StringComparer.OrdinalIgnoreCase))
                {
                    if (!SacInventory.IsRecognized(sac))
                    {
                        analysis.DroppedSacCodes.Add(sac);
                    }
                }
                if (analysis.DroppedSacCodes.Count > 0 && !analysis.Issues.Contains(IssueType.SacCodeDropped))
                {
                    analysis.Issues.Add(IssueType.SacCodeDropped);
                }
            }

            if (times100)
            {
                analysis.Issues.Add(IssueType.TaxTimes100);
            }

            if (string.IsNullOrWhiteSpace(inv.InvoiceNumber))
            {
                analysis.Issues.Add(IssueType.MissingInvoiceNumber);
            }

            return analysis;
        }

        private List<QaReportRow> BuildReport(BatchResult batch)
        {
            var rows = new List<QaReportRow>();

            foreach (var file in batch.Files)
            {
                if (file.Failed)
                {
                    rows.Add(new QaReportRow
                    {
                        SourceFile = file.FileName,
                        OncareParserUsed = file.ParserName,
                        IssueType = IssueType.ParserError,
                        IssueTypeText = "Parser error",
                        Detail = file.Error,
                    });
                    continue;
                }

                foreach (var a in file.Invoices)
                {
                    var glTotal = a.LineAmountSum + a.NonIgnoredAddonSum;
                    var ignoreFlag = SummariseIgnoreFlag(a);

                    if (a.Issues.Count == 0)
                    {
                        continue; // balanced, nothing to log
                    }

                    foreach (var issue in a.Issues)
                    {
                        if (issue == IssueType.SacCodeDropped)
                        {
                            foreach (var sac in a.DroppedSacCodes)
                            {
                                rows.Add(NewRow(file, a, issue, glTotal, ignoreFlag, droppedSac: sac,
                                    detail: $"SAC code '{sac}' is not in the recognized set, so its amount was dropped and the invoice is out of balance by the dropped amount."));
                            }
                        }
                        else
                        {
                            rows.Add(NewRow(file, a, issue, glTotal, ignoreFlag, droppedSac: null,
                                detail: DescribeIssue(issue, a)));
                        }
                    }
                }
            }

            return rows;
        }

        private QaReportRow NewRow(FileResult file, InvoiceAnalysis a, IssueType issue, decimal glTotal,
            string ignoreFlag, string droppedSac, string detail)
        {
            var axis = issue == IssueType.OutOfBalance
                ? (a.NetTotalVariance > a.OtherChargesVariance ? "Finding 1 (Net/Total)" : "Finding 3 (OtherCharges)")
                : "";

            return new QaReportRow
            {
                SourceFile = file.FileName,
                CustomerId = a.CustomerId,
                VendorIdOrName = a.VendorIdOrName,
                InvoiceIdOrNumber = a.InvoiceNumber,
                OncareParserUsed = a.ParserName,
                IssueType = issue,
                IssueTypeText = IssueText(issue),
                DroppedSacCode = droppedSac,
                VarianceProvidedByVendor = issue == IssueType.OutOfBalance
                    ? Math.Max(a.NetTotalVariance, a.OtherChargesVariance)
                    : (decimal?)null,
                GlCodeTotal = glTotal,
                InvoiceTotal = a.TotalAmount,
                IgnoreOnGlCodingFlag = ignoreFlag,
                Detail = detail,
                BalanceAxis = axis,
            };
        }

        private static string IssueText(IssueType t) => t switch
        {
            IssueType.OutOfBalance => "Out of balance",
            IssueType.SacCodeDropped => "SAC code drop",
            IssueType.TaxTimes100 => "Tax 100x (decimal asymmetry)",
            IssueType.ParserError => "Parser error",
            IssueType.MissingInvoiceNumber => "Missing invoice number",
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

        private static decimal NonIgnoredAddonSum(InvoiceViewModel vm)
        {
            var header = vm.Addons.Where(a => !a.IgnoreOnGlCoding).Sum(a => a.Amount);
            var line = vm.Lines.SelectMany(l => l.Addons).Where(a => !a.IgnoreOnGlCoding).Sum(a => a.Amount);
            return header + line;
        }

        // Pull every SAC02 code present in the raw EDI, regardless of separator.
        private static List<string> ExtractRawSacCodes(string content)
        {
            var codes = new List<string>();
            // SAC segment: SAC<sep>indicator<sep>code...  code is SAC02 (3rd field).
            var matches = Regex.Matches(content, @"(?:^|[~\r\n])\s*SAC([\*\|\^])([^\*\|\^~\r\n]*)\1([^\*\|\^~\r\n]*)",
                RegexOptions.IgnoreCase);
            foreach (Match m in matches)
            {
                var code = m.Groups[3].Value.Trim();
                if (!string.IsNullOrWhiteSpace(code))
                {
                    codes.Add(code.ToUpperInvariant());
                }
            }
            return codes;
        }

        // TXI with a numeric TXI02 that contains no decimal point -> 100x risk.
        private static bool HasTxiWithoutDecimal(string content)
        {
            var matches = Regex.Matches(content, @"(?:^|[~\r\n])\s*TXI([\*\|\^])([^\*\|\^~\r\n]*)\1([^\*\|\^~\r\n]*)",
                RegexOptions.IgnoreCase);
            foreach (Match m in matches)
            {
                var amt = m.Groups[3].Value.Trim();
                if (!string.IsNullOrWhiteSpace(amt)
                    && decimal.TryParse(amt, out var val) && val != 0
                    && !amt.Contains('.'))
                {
                    return true;
                }
            }
            return false;
        }
    }
}
