using System.Linq;

namespace NbOncare.Engine
{
    // Names the precise, loggable root cause of an invoice's problem so QA can file
    // a defect in one step (instead of just "out of balance").
    public static class RootCauseClassifier
    {
        public static string Classify(InvoiceMatch match)
        {
            if (match == null) return "";

            var best = match.Candidates.FirstOrDefault(c => c.IsRecommended) ?? match.Candidates.FirstOrDefault();
            if (best == null) return "No parser available";
            if (!best.Parsed) return "Parse failure — not a valid EDI 810 / cXML invoice";

            var cmp = match.Comparison;

            // Dropped SAC is the single most actionable cause.
            if (best.DroppedSacCodes.Any())
                return $"SAC code(s) dropped: {string.Join(", ", best.DroppedSacCodes.Distinct())} (not in recognized set)";

            // 100x tax (decimal asymmetry).
            if (best.Times100)
                return "TXI tax sent without a decimal point -> parsed 100x too large";

            if (best.Balanced)
                return "Balanced — no issue";

            // Credit-sign flip (BIG07=PR / cXML purpose).
            if (cmp != null)
            {
                var pcuPos = ParseDec(cmp.Pcu?.Total) > 0;
                var ocNeg = ParseDec(cmp.Oncare?.Total) < 0;
                if (pcuPos && ocNeg)
                {
                    var hint = (match.Format == InvoiceFormat.Edi810) ? "BIG07 not DI/DR (e.g. PR)" : "cXML @purpose";
                    return $"Vendor sent a positive invoice but OnCare treated it as a credit ({hint}) -> amounts flipped negative";
                }
            }

            // Fall back to the balance axis.
            return best.NetTotalVariance >= best.OtherChargesVariance
                ? "Out of balance on Net+OtherCharges vs vendor Total (a charge/tax likely dropped or mis-scaled)"
                : "Out of balance on OtherCharges vs sum of addons (line-tax fold-in / addon reconciliation)";
        }

        private static decimal ParseDec(string s)
            => decimal.TryParse(s, out var d) ? d : 0m;
    }
}
