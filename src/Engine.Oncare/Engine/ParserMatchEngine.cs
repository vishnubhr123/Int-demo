using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using NbOncare.Oncare.InvoiceImport;
using NbOncare.Oncare.Types;
using NbOncare.Oncare.ViewModels;

namespace NbOncare.Engine
{
    // Runs an invoice document through EVERY candidate parser of its family,
    // scores how well each fits, picks the nearest match, explains why the others
    // don't, and emits what-to-change suggestions.
    public class ParserMatchEngine
    {
        private readonly decimal _allowedVariance;

        public ParserMatchEngine(decimal allowedVariance = 0.01m)
        {
            _allowedVariance = allowedVariance;
        }

        // bulkMode: for very large batches (tens of thousands of files) skip the heavy
        // per-invoice artifacts (PCU-vs-OnCare comparison, section traces, 20k raw chunk,
        // ignore breakdown). The verdict/scoring is unaffected; those artifacts are
        // rebuilt on demand when a card is expanded. progress reports (done,total).
        public MatchBatchResult MatchBatch(IEnumerable<(string name, string content)> files, int customerId = 0,
            int? decimalPoints = null, bool bulkMode = false, IProgress<(int done, int total)> progress = null)
        {
            var result = new MatchBatchResult();
            var fileList = files as IList<(string name, string content)> ?? files.ToList();
            var total = fileList.Count;
            var done = 0;

            foreach (var (name, content) in fileList)
            {
                var format = FormatDetector.DetectFormat(content);
                if (format == InvoiceFormat.Unknown)
                {
                    result.FileErrors.Add($"{name}: could not detect EDI 810 or cXML format (skipped).");
                    if (progress != null && (++done % 200 == 0 || done == total)) progress.Report((done, total));
                    continue;
                }

                var candidates = format == InvoiceFormat.Cxml
                    ? InvoiceImportFactory.CxmlParsers
                    : InvoiceImportFactory.EdiParsers;

                // Raw signals, computed once from the file (format-level, parser-independent).
                var rawSacs = format == InvoiceFormat.Edi810 ? ExtractRawSacCodes(content) : new List<string>();
                var times100 = format == InvoiceFormat.Edi810 && HasTxiWithoutDecimal(content);

                // PCU/source views — one per invoice. Only needed for the (deferred) comparison
                // and for the tax-match signal. Always extract (cheap vs parsing); skip the
                // per-invoice raw chunks in bulk mode (that's the 20k-char memory sink).
                var pcuViews = PcuViewExtractor.ExtractAll(content, format);
                var chunks = bulkMode ? null : EnvelopeSplitter.SplitPerInvoice(content, format);

                // Run each candidate parser.
                var runs = new List<(ParserCandidate cand, List<InvoiceViewModel> invoices)>();
                foreach (var p in candidates)
                {
                    var (cand, invoices) = RunCandidate(p, content, customerId, decimalPoints, rawSacs, times100);
                    runs.Add((cand, invoices));
                }

                // Determine how many invoices the file holds (max across parsers that parsed).
                var invoiceCount = runs.Where(r => r.invoices != null).Select(r => r.invoices.Count).DefaultIfEmpty(0).Max();
                if (invoiceCount == 0)
                {
                    // Nothing parsed at all — still surface it with the best-effort errors.
                    var im = new InvoiceMatch
                    {
                        SourceFile = name,
                        Format = format,
                        InvoiceNumber = "(unparsed)",
                        Candidates = runs.Select(r => r.cand).OrderBy(c => c.Score).ToList(),
                    };
                    Finalise(im);
                    result.Matches.Add(im);
                    continue;
                }

                // Build one InvoiceMatch per invoice index in the file.
                for (var i = 0; i < invoiceCount; i++)
                {
                    var idx = i;
                    var perInvoice = new List<ParserCandidate>();

                    // Vendor/PCU-stated tax for THIS invoice (used to prefer the
                    // tax-correct parser when several balance).
                    var pcuTax = idx < pcuViews.Count ? pcuViews[idx].Tax : null;

                    foreach (var (cand, invoices) in runs)
                    {
                        // Clone the candidate and re-score for THIS invoice index.
                        var c = CloneForInvoice(cand, invoices, idx, rawSacs, times100, pcuTax);
                        perInvoice.Add(c);
                    }

                    var first = runs.Select(r => r.invoices).FirstOrDefault(v => v != null && v.Count > idx)?[idx];

                    var im = new InvoiceMatch
                    {
                        SourceFile = name,
                        Format = format,
                        InvoiceNumber = first?.Invoice.InvoiceNumber ?? $"(invoice {idx + 1})",
                        VendorIdOrName = first == null ? "" : (string.IsNullOrWhiteSpace(first.Invoice.FacilityName) ? first.Invoice.AccountNumber : first.Invoice.FacilityName),
                        CustomerId = first?.Invoice.CustomerId?.ToString() ?? customerId.ToString(),
                        Candidates = perInvoice.OrderBy(c => c.Score).ToList(),
                    };

                    Finalise(im);

                    // Heavy per-invoice artifacts — skipped in bulk mode and rebuilt on
                    // demand when the user expands a card (keeps 50k-file runs light).
                    if (!bulkMode)
                    {
                        // PCU-vs-OnCare comparison for EVERY invoice (aligned by index).
                        var pcuView = idx < pcuViews.Count ? pcuViews[idx]
                            : PcuViewExtractor.Extract(content, format, im.InvoiceNumber);
                        var bestCand = im.Candidates.FirstOrDefault(c => c.IsRecommended) ?? im.Candidates.FirstOrDefault();
                        im.Comparison = BuildComparison(pcuView, bestCand, first);

                        // Section mapping — per invoice (use this invoice's raw chunk when
                        // the file splits cleanly, else the whole file).
                        var chunk = chunks != null && idx < chunks.Count ? chunks[idx] : content;
                        im.SectionTraces = SectionMapper.Trace(chunk, format);
                        im.RawChunk = chunk.Length > 20000 ? chunk.Substring(0, 20000) + "…(truncated)" : chunk;
                        im.IgnoreBreakdown = BuildIgnoreBreakdown(first);
                    }

                    // RootCause is a short label (cheap) — keep it for the report column.
                    im.RootCause = RootCauseClassifier.Classify(im);

                    result.Matches.Add(im);
                }

                if (progress != null && (++done % 200 == 0 || done == total)) progress.Report((done, total));
            }

            return result;
        }

        // Manual override: run ONE invoice from a file against ONE user-chosen parser.
        // Used by the UI so a tester can try a different EDI/cXML parser on the same
        // document and see whether it balances. Reuses the exact same parse + score
        // pipeline as the automatic run, so results are directly comparable.
        public ParserRunResult RunSingle(string content, FileParserIdentifier parser,
            int invoiceIndex = 0, int customerId = 0, int? decimalPoints = null)
        {
            if (string.IsNullOrWhiteSpace(content))
                return new ParserRunResult { Error = "No source content available for this invoice." };

            var format = FormatDetector.DetectFormat(content);
            var rawSacs = format == InvoiceFormat.Edi810 ? ExtractRawSacCodes(content) : new List<string>();
            var times100 = format == InvoiceFormat.Edi810 && HasTxiWithoutDecimal(content);

            var pcuViews = PcuViewExtractor.ExtractAll(content, format);
            var pcuTax = invoiceIndex < pcuViews.Count ? pcuViews[invoiceIndex].Tax : null;

            var (cand, invoices) = RunCandidate(parser, content, customerId, decimalPoints, rawSacs, times100);
            var scored = CloneForInvoice(cand, invoices, invoiceIndex, rawSacs, times100, pcuTax);

            var result = new ParserRunResult { Candidate = scored };

            // Rebuild the PCU-vs-OnCare side-by-side for the chosen parser (best effort).
            var oncare = invoices != null && invoices.Count > invoiceIndex ? invoices[invoiceIndex] : null;
            var pcuView = invoiceIndex < pcuViews.Count ? pcuViews[invoiceIndex]
                : PcuViewExtractor.Extract(content, format, oncare?.Invoice.InvoiceNumber ?? "");
            result.Comparison = BuildComparison(pcuView, scored, oncare);

            return result;
        }

        // Rebuilds the heavy per-invoice detail (Comparison, SectionTraces, RawChunk,
        // IgnoreBreakdown) for a single InvoiceMatch that was produced in bulk mode with
        // those fields left empty. Called on demand when the user expands a card.
        public void PopulateDetails(InvoiceMatch im, string content, int invoiceIndex,
            int customerId = 0, int? decimalPoints = null)
        {
            if (im == null || string.IsNullOrWhiteSpace(content)) return;

            var format = FormatDetector.DetectFormat(content);
            var rawSacs = format == InvoiceFormat.Edi810 ? ExtractRawSacCodes(content) : new List<string>();
            var times100 = format == InvoiceFormat.Edi810 && HasTxiWithoutDecimal(content);

            var parser = im.RecommendedParser;
            var (cand, invoices) = RunCandidate(parser, content, customerId, decimalPoints, rawSacs, times100);
            var oncare = invoices != null && invoices.Count > invoiceIndex ? invoices[invoiceIndex] : null;

            var pcuViews = PcuViewExtractor.ExtractAll(content, format);
            var pcuView = invoiceIndex < pcuViews.Count ? pcuViews[invoiceIndex]
                : PcuViewExtractor.Extract(content, format, im.InvoiceNumber);
            var bestCand = im.Candidates.FirstOrDefault(c => c.IsRecommended) ?? im.Candidates.FirstOrDefault();

            im.Comparison = BuildComparison(pcuView, bestCand, oncare);

            var chunks = EnvelopeSplitter.SplitPerInvoice(content, format);
            var chunk = chunks != null && invoiceIndex < chunks.Count ? chunks[invoiceIndex] : content;
            im.SectionTraces = SectionMapper.Trace(chunk, format);
            im.RawChunk = chunk.Length > 20000 ? chunk.Substring(0, 20000) + "…(truncated)" : chunk;
            im.IgnoreBreakdown = BuildIgnoreBreakdown(oncare);
        }

        private (ParserCandidate, List<InvoiceViewModel>) RunCandidate(
            FileParserIdentifier parser, string content, int customerId, int? decimalPoints,
            List<string> rawSacs, bool times100)
        {
            var cand = new ParserCandidate { Parser = parser, ParserName = parser.ToString() };

            try
            {
                var import = InvoiceImportFactory.Create(parser, decimalPoints);
                import.AllowedVariance = _allowedVariance;
                var invoices = import.ParseFile(content, customerId);
                cand.Parsed = invoices != null && invoices.Count > 0;
                cand.InvoiceCount = invoices?.Count ?? 0;
                return (cand, invoices);
            }
            catch (Exception ex)
            {
                cand.Parsed = false;
                cand.ParseError = ex.InnerException?.Message ?? ex.Message;
                cand.Score = 10_000; // worst
                cand.WhyNot = $"Parser threw: {cand.ParseError}";
                return (cand, null);
            }
        }

        private ParserCandidate CloneForInvoice(ParserCandidate template, List<InvoiceViewModel> invoices, int idx,
            List<string> rawSacs, bool times100, decimal? pcuTax = null)
        {
            var c = new ParserCandidate
            {
                Parser = template.Parser,
                ParserName = template.ParserName,
                ParseError = template.ParseError,
                Parsed = template.Parsed,
            };

            if (invoices == null || invoices.Count <= idx)
            {
                c.Parsed = false;
                if (string.IsNullOrEmpty(c.ParseError))
                {
                    c.ParseError = invoices == null ? template.ParseError : $"Parser produced {invoices.Count} invoice(s), not {idx + 1}.";
                }
                c.Score = 10_000;
                c.WhyNot = string.IsNullOrEmpty(c.ParseError) ? "Did not parse this invoice." : c.ParseError;
                return c;
            }

            Score(c, invoices[idx], rawSacs, times100, pcuTax);
            return c;
        }

        private void Score(ParserCandidate c, InvoiceViewModel vm, List<string> rawSacs, bool times100, decimal? pcuTax)
        {
            var inv = vm.Invoice;
            var lineSum = vm.Lines.Sum(l => l.InvoiceDetail.LineAmount ?? 0m);
            var nonIgnored = NonIgnoredAddonSum(vm);

            c.NetAmount = inv.NetAmount;
            c.OtherChargesAmount = inv.OtherChargesAmount;
            c.TotalAmount = inv.TotalAmount;
            c.InvoiceCount = 1;

            c.NetTotalVariance = Math.Abs((inv.NetAmount ?? 0m) + (inv.OtherChargesAmount ?? 0m) - (inv.TotalAmount ?? 0m));
            c.OtherChargesVariance = Math.Abs((inv.OtherChargesAmount ?? 0m) - nonIgnored);

            var finding1 = c.NetTotalVariance > _allowedVariance;
            var finding3 = c.OtherChargesVariance > _allowedVariance;
            c.Balanced = !finding1 && !finding3;

            c.MissingInvoiceNumber = string.IsNullOrWhiteSpace(inv.InvoiceNumber);
            c.Times100 = times100;

            foreach (var sac in rawSacs.Distinct(StringComparer.OrdinalIgnoreCase))
            {
                if (!SacInventory.IsRecognized(sac))
                {
                    c.DroppedSacCodes.Add(sac);
                }
            }

            // Does this parser's tax match what the vendor/PCU actually stated? Two
            // parsers can both balance the Net/Total axis, yet one doubles the tax
            // (the TXI 100x bug). Comparing parsed tax to PCU tax lets the auto-pick
            // prefer the parser that gets tax right, not just any parser that balances.
            var parsedTax = SumAddonSigned(vm, Oncare.Types.AddonSubType.Tax);
            c.TaxMismatch = pcuTax.HasValue && parsedTax.HasValue
                            && Math.Abs(Math.Abs(parsedTax.Value) - Math.Abs(pcuTax.Value)) > _allowedVariance;

            // ---- Scoring (lower is better) ----
            double score = 0;
            var sb = new StringBuilder();

            // Dominant term: the balance variance itself.
            var variance = (double)c.BestVariance;
            score += variance;
            sb.Append($"variance {variance:0.00}");

            if (!c.Balanced) { score += 5; sb.Append(" +5 out-of-balance"); }
            if (c.DroppedSacCodes.Count > 0) { score += 3 * c.DroppedSacCodes.Count; sb.Append($" +{3 * c.DroppedSacCodes.Count} dropped-SAC"); }
            // Tax that doesn't match PCU (e.g. 100x-doubled) is a real defect even when
            // the total still balances — penalise it so a tax-correct parser wins ties.
            if (c.TaxMismatch) { score += 8; sb.Append(" +8 tax-mismatch"); }
            if (c.Times100) { score += 50; sb.Append(" +50 tax-100x"); }
            if (c.MissingInvoiceNumber) { score += 20; sb.Append(" +20 no-invoice#"); }

            // Prefer a non-zero, plausible total over an empty parse.
            if ((inv.TotalAmount ?? 0m) == 0m) { score += 2; sb.Append(" +2 zero-total"); }

            c.Score = Math.Round(score, 2);
            c.ScoreBreakdown = sb.ToString();
            c.WhyNot = BuildWhyNot(c);
        }

        private static string BuildWhyNot(ParserCandidate c)
        {
            if (c.Balanced && c.DroppedSacCodes.Count == 0 && !c.Times100 && !c.TaxMismatch)
            {
                return "Parses in balance; tax matches PCU; no dropped SACs; totals reconcile.";
            }

            var parts = new List<string>();
            if (!c.Balanced)
            {
                var axis = c.NetTotalVariance >= c.OtherChargesVariance ? "Net/Total" : "OtherCharges";
                parts.Add($"out of balance on {axis} by {OutOfBalanceVariance(c):0.00} (Net {c.NetAmount} + OC {c.OtherChargesAmount} vs Total {c.TotalAmount})");
            }
            if (c.DroppedSacCodes.Count > 0)
                parts.Add($"drops SAC {string.Join(", ", c.DroppedSacCodes.Distinct())}");
            if (c.TaxMismatch)
                parts.Add("tax does not match PCU (likely doubled/100x)");
            if (c.Times100)
                parts.Add("TXI tax appears 100x (no decimal point)");
            if (c.MissingInvoiceNumber)
                parts.Add("invoice number not extracted");

            return string.Join("; ", parts) + ".";
        }

        private void Finalise(InvoiceMatch im)
        {
            if (im.Candidates.Count == 0) return;

            var best = im.Candidates.OrderBy(c => c.Score).First();
            best.IsRecommended = true;

            im.RecommendedParser = best.Parser;
            im.RecommendedParserName = best.ParserName;
            im.RecommendedScore = best.Score;
            im.AnyBalanced = im.Candidates.Any(c => c.Balanced);

            im.Headline = best.Balanced
                ? $"Best match: {best.ParserName} (balanced)"
                : im.AnyBalanced
                    ? $"Best balanced: {im.Candidates.First(c => c.Balanced).ParserName}"
                    : best.Parsed
                        ? $"Closest: {best.ParserName} — still out of balance by {OutOfBalanceVariance(best):0.00}"
                        : $"No parser could parse this document.";

            // If some parser balances but it's not the lowest-score one (edge case), prefer balanced.
            if (!best.Balanced && im.AnyBalanced)
            {
                var balanced = im.Candidates.Where(c => c.Balanced).OrderBy(c => c.Score).First();
                balanced.IsRecommended = true;
                best.IsRecommended = false;
                im.RecommendedParser = balanced.Parser;
                im.RecommendedParserName = balanced.ParserName;
                im.RecommendedScore = balanced.Score;
            }

            im.Suggestions = SuggestionBuilder.Build(im);
        }

        // Compare the PCU/source view against the OnCare-parsed result, field by field.
        private PcuVsOncare BuildComparison(PcuInvoiceView pcu, ParserCandidate best,
            NbOncare.Oncare.ViewModels.InvoiceViewModel oncare)
        {
            var cmp = new PcuVsOncare();

            string M(decimal? v) => v.HasValue ? v.Value.ToString("0.00") : "—";
            bool Diff(decimal? a, decimal? b) => Math.Abs((a ?? 0) - (b ?? 0)) > 0.01m;

            // --- OnCare parsed values ---
            var ocNet = oncare?.Invoice.NetAmount;
            var ocTotal = oncare?.Invoice.TotalAmount;
            var parsed = best?.Parsed == true;
            var ocTax = parsed ? SumAddonSigned(oncare, Oncare.Types.AddonSubType.Tax) : null;
            var ocShip = parsed ? SumAddonSigned(oncare, Oncare.Types.AddonSubType.ShippingCharge) : null;
            var ocOther = parsed ? SumAddonSigned(oncare, Oncare.Types.AddonSubType.OtherCharge) : null;

            var pcuCredit = pcu.VendorMarkedCredit ? "Credit" : "Invoice";
            var ocCredit = (oncare?.Invoice.IsCredit ?? false) ? "Credit" : "Invoice";

            // --- field diffs (used for highlighting + export) ---
            Add(cmp, "Invoice #", pcu.InvoiceNumber, oncare?.Invoice.InvoiceNumber);
            Add(cmp, "Vendor / Facility", pcu.Facility ?? pcu.Vendor, oncare?.Invoice.FacilityName);
            Add(cmp, "PO #", pcu.PoNumber, oncare?.Invoice.PoNumber);
            Add(cmp, "Document type", pcuCredit, ocCredit, pcuCredit != ocCredit);
            Add(cmp, "Subtotal", M(pcu.Subtotal), M(ocNet), Diff(pcu.Subtotal, ocNet));
            Add(cmp, "Tax", M(pcu.Tax), M(ocTax), Diff(pcu.Tax, ocTax));
            Add(cmp, "Shipping", M(pcu.Shipping), M(ocShip), Diff(pcu.Shipping, ocShip));
            Add(cmp, "Other charges", M(pcu.OtherCharges), M(ocOther), Diff(pcu.OtherCharges, ocOther));
            Add(cmp, "Total", M(pcu.Total), M(ocTotal), Diff(pcu.Total, ocTotal));

            // --- document views (left = PCU, right = OnCare) ---
            cmp.Pcu = new InvoiceDoc
            {
                Title = "PCU (as sent)",
                InvoiceNumber = pcu.InvoiceNumber,
                Vendor = pcu.Vendor,
                Facility = pcu.Facility,
                PoNumber = pcu.PoNumber,
                Date = pcu.InvoiceDate?.ToString("yyyy-MM-dd"),
                DocType = pcuCredit + (string.IsNullOrEmpty(pcu.VendorTransactionType) ? "" : $" ({pcu.VendorTransactionType})"),
                Subtotal = M(pcu.Subtotal), Tax = M(pcu.Tax), Shipping = M(pcu.Shipping),
                OtherCharges = M(pcu.OtherCharges), Total = M(pcu.Total),
                Lines = pcu.Lines.Select(l => new DocLine
                {
                    ItemId = l.ItemId, ItemName = l.ItemName,
                    Quantity = l.Quantity?.ToString("0.##"), UnitPrice = M(l.UnitPrice), LineAmount = M(l.LineAmount),
                }).ToList(),
            };

            cmp.Oncare = new InvoiceDoc
            {
                Title = "OnCare (as parsed)",
                InvoiceNumber = oncare?.Invoice.InvoiceNumber,
                Vendor = oncare?.Invoice.FacilityName,
                Facility = oncare?.Invoice.FacilityName,
                PoNumber = oncare?.Invoice.PoNumber,
                Date = oncare?.Invoice.InvoiceDate?.ToString("yyyy-MM-dd"),
                DocType = ocCredit,
                Subtotal = M(ocNet), Tax = M(ocTax), Shipping = M(ocShip),
                OtherCharges = M(ocOther), Total = M(ocTotal),
                Lines = (oncare?.Lines ?? new List<NbOncare.Oncare.ViewModels.InvoiceDetailViewModel>())
                    .Select(l => new DocLine
                    {
                        ItemId = l.InvoiceDetail.VendorItemId, ItemName = l.InvoiceDetail.VendorItemName,
                        Quantity = l.InvoiceDetail.Quantity?.ToString("0.##"),
                        UnitPrice = M(l.InvoiceDetail.UnitPrice), LineAmount = M(l.InvoiceDetail.LineAmount),
                    }).ToList(),
            };

            foreach (var fld in cmp.Fields.Where(f => f.Differs)) cmp.DiffLabels.Add(fld.Label);

            // --- summary ---
            var signFlip = (pcu.Total ?? 0) > 0 && (ocTotal ?? 0) < 0;
            var notes = new List<string>();
            if (!parsed) notes.Add("OnCare could not parse this file");
            if (pcuCredit != ocCredit) notes.Add("document type (vendor vs OnCare)");
            if (signFlip) notes.Add("amounts flipped to negative (treated as credit)");
            if (!signFlip && Diff(pcu.Total, ocTotal)) notes.Add("total");
            if (!signFlip && Diff(pcu.Subtotal, ocNet)) notes.Add("subtotal");
            cmp.Summary = notes.Count == 0
                ? "OnCare reads this invoice the same as PCU — values match."
                : "Differs on: " + string.Join("; ", notes) + ".";

            return cmp;
        }

        private static void Add(PcuVsOncare cmp, string label, string pcu, string oncare, bool? differs = null)
        {
            var d = differs ?? !string.Equals((pcu ?? "").Trim(), (oncare ?? "").Trim(), StringComparison.OrdinalIgnoreCase);
            if (string.IsNullOrWhiteSpace(pcu) && string.IsNullOrWhiteSpace(oncare)) d = false;
            cmp.Fields.Add(new CompareField { Label = label, PcuValue = pcu ?? "—", OncareValue = oncare ?? "—", Differs = d });
        }

        // Lists every addon and whether OnCare set IgnoreOnGlCoding (suppressed from GL/balance).
        private static System.Collections.Generic.List<IgnoreAddon> BuildIgnoreBreakdown(
            NbOncare.Oncare.ViewModels.InvoiceViewModel inv)
        {
            var list = new System.Collections.Generic.List<IgnoreAddon>();
            if (inv == null) return list;

            void Add(string level, NbOncare.Oncare.Models.InvoiceAddonModel a)
            {
                list.Add(new IgnoreAddon
                {
                    Level = level,
                    SubType = ((Oncare.Types.AddonSubType)a.AddonSubTypeId).ToString(),
                    Amount = a.Amount,
                    Description = a.Description,
                    IgnoreOnGlCoding = a.IgnoreOnGlCoding,
                    Reason = ReasonFor(a),
                });
            }

            foreach (var a in inv.Addons) Add("Header", a);
            foreach (var l in inv.Lines) foreach (var a in l.Addons) Add("Line", a);
            return list;
        }

        private static string ReasonFor(NbOncare.Oncare.Models.InvoiceAddonModel a)
        {
            if (!a.IgnoreOnGlCoding)
                return "Counted in GL / balance";

            // Suppressed — explain why based on the reserved description literals.
            return a.Description switch
            {
                "Tax on Other Charges" => "Tax-on-charges, excluded from line-tax reconciliation",
                "Tax Variance" => "Tax variance entry — suppressed from GL",
                "Addon Tax Difference" => "Corrective tax difference — suppressed from GL",
                _ => "Suppressed from GL (e.g. header tax duplicates line tax)",
            };
        }

        private static decimal? SumAddonSigned(NbOncare.Oncare.ViewModels.InvoiceViewModel inv, Oncare.Types.AddonSubType sub)
        {
            if (inv == null) return null;
            var header = inv.Addons.Where(a => a.AddonSubTypeId == (int)sub).Sum(a => a.Amount);
            var line = inv.Lines.SelectMany(l => l.Addons).Where(a => a.AddonSubTypeId == (int)sub).Sum(a => a.Amount);
            return header + line;
        }

        // The variance on the axis that is actually out of balance (0 if balanced).
        public static decimal OutOfBalanceVariance(ParserCandidate c)
        {
            if (c.Balanced) return 0m;
            return System.Math.Max(c.NetTotalVariance, c.OtherChargesVariance);
        }

        private static decimal NonIgnoredAddonSum(InvoiceViewModel vm)
        {
            var header = vm.Addons.Where(a => !a.IgnoreOnGlCoding).Sum(a => a.Amount);
            var line = vm.Lines.SelectMany(l => l.Addons).Where(a => !a.IgnoreOnGlCoding).Sum(a => a.Amount);
            return header + line;
        }

        private static List<string> ExtractRawSacCodes(string content)
        {
            var codes = new List<string>();
            var matches = Regex.Matches(content, @"(?:^|[~\r\n])\s*SAC([\*\|\^])([^\*\|\^~\r\n]*)\1([^\*\|\^~\r\n]*)", RegexOptions.IgnoreCase);
            foreach (Match m in matches)
            {
                var code = m.Groups[3].Value.Trim();
                if (!string.IsNullOrWhiteSpace(code)) codes.Add(code.ToUpperInvariant());
            }
            return codes;
        }

        private static bool HasTxiWithoutDecimal(string content)
        {
            var matches = Regex.Matches(content, @"(?:^|[~\r\n])\s*TXI([\*\|\^])([^\*\|\^~\r\n]*)\1([^\*\|\^~\r\n]*)", RegexOptions.IgnoreCase);
            foreach (Match m in matches)
            {
                var amt = m.Groups[3].Value.Trim();
                if (!string.IsNullOrWhiteSpace(amt) && decimal.TryParse(amt, out var v) && v != 0 && !amt.Contains('.'))
                    return true;
            }
            return false;
        }
    }
}
