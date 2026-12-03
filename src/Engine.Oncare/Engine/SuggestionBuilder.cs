using System.Collections.Generic;
using System.Linq;
using NbOncare.Oncare.Types;

namespace NbOncare.Engine
{
    // Turns a match analysis into concrete "what to change" guidance, grounded in the
    // developer write-up + SAC-code + parser-inventory PDFs.
    public static class SuggestionBuilder
    {
        // Known SAC codes that are NOT recognized but have a documented intended bucket.
        // Lets us suggest the exact one-line switch addition.
        private static readonly Dictionary<string, string> KnownUnrecognizedBuckets = new(System.StringComparer.OrdinalIgnoreCase)
        {
            ["H000"] = "Special Allowance (historically ignored — confirm bucket with a sample that reconciles to TDS)",
            ["B720"] = "Cooperative Advertising / Merchandising Allowance (likely Discount or OtherCharge — confirm sign against TDS)",
            ["C000"] = "Defective Allowance (likely Discount — confirm sign against TDS)",
        };

        public static List<string> Build(InvoiceMatch match)
        {
            var s = new List<string>();
            var best = match.Candidates.OrderBy(c => c.Score).FirstOrDefault();
            if (best == null)
            {
                s.Add("No candidate parser could parse this file. Confirm the file is a valid EDI 810 or cXML invoice (not an 855/997 acknowledgment or a punchout cXML message).");
                return s;
            }

            var oobVariance = ParserMatchEngine.OutOfBalanceVariance(best);

            // 1. Recommendation line.
            if (best.Balanced)
            {
                s.Add($"Use **{best.ParserName} (ID {best.ParserId})** — it parses this invoice in balance. Confirm this is the parser configured for this vendor in FileReaderMappingNew.");
            }
            else if (best.Parsed)
            {
                s.Add($"Closest fit is **{best.ParserName} (ID {best.ParserId})** but it is still out of balance by {oobVariance:0.00}. This is a genuine parser/reconciliation gap, not just a config choice.");
            }
            else
            {
                s.Add($"No candidate parser could parse this document. Check it is a real EDI 810 / cXML invoice (not an 855/997 ack or punchout message).");
            }

            // 2. Dropped SAC codes -> the single highest-value fix.
            var dropped = best.DroppedSacCodes.Distinct(System.StringComparer.OrdinalIgnoreCase).ToList();
            foreach (var sac in dropped)
            {
                if (KnownUnrecognizedBuckets.TryGetValue(sac, out var hint))
                {
                    s.Add($"SAC **{sac}** is dropped by design (no branch in the case \"SAC\" switch). Intended: {hint}. Fix: add a one-line case for {sac} in Edi810InvoiceImport.ParseLine with the correct bucket (+= accumulation; set _afterChargeTypeSac for charge-type codes). Do NOT add a catch-all.");
                }
                else
                {
                    s.Add($"SAC **{sac}** is not in the recognized set, so its amount is silently dropped and the invoice is out of balance by exactly that amount. Fix: pull the vendor's sample 810, confirm which bucket (ShippingCharge/Tax/Discount/OtherCharge) reconciles to TDS, then add a case for {sac} to the switch. Never guess a bucket (it would post a wrong amount to AP).");
                }
            }

            // 3. 100x tax (decimal asymmetry).
            if (best.Times100)
            {
                s.Add("A TXI tax segment arrived without a decimal point. TXI02 is parsed literally (TryParseToDecimal), so it is 100x too large (e.g. `TXI*ST*925` yields 925.00, not 9.25). This differs from SAC05/TDS01 which use GetAmount (implied 2 decimals). Pull the real .810 and confirm before changing — the fix is on the TXI amount handling, not a blanket scale.");
            }

            // 4. Out-of-balance axis guidance (Finding 1 vs Finding 3).
            if (!best.Balanced && dropped.Count == 0 && !best.Times100)
            {
                var axis = best.NetTotalVariance > best.OtherChargesVariance ? "Finding 1 (Net + OtherCharges != Total)" : "Finding 3 (OtherCharges != SUM of non-ignored addons)";
                s.Add($"Out-of-balance axis: {axis}. " + AxisAdvice(best, match.Format));
            }

            // 5. Vendor-specific parser hint (if a dedicated parser scores clearly better).
            var ranked = match.Candidates.OrderBy(c => c.Score).ToList();
            if (ranked.Count > 1)
            {
                var second = ranked[1];
                if (best.Balanced && !IsBaseParser(best.Parser))
                {
                    s.Add($"The winning parser is a vendor/variant parser, not the base ({FamilyBase(match.Format)}). Make sure the vendor is mapped to {best.ParserName} and not left on the base parser.");
                }
                else if (!best.Balanced && second.Balanced)
                {
                    s.Add($"Alternative: **{second.ParserName} (ID {second.ParserId})** parses this in balance. If the vendor's quirk matches that parser's behaviour, switching the mapping may be the real fix.");
                }
            }

            // 6. Credit-sign hint.
            if (match.Candidates.Any(c => c.NetAmount < 0 || c.TotalAmount < 0))
            {
                s.Add("This looks like a credit (negative totals). If credit signs look wrong, the EDI standard path is Edi810InvoiceDiscount (ID 67) whose credit sign-fix is the normal case — do not 'fix' its no-op ternaries.");
            }

            // 7. Config vs parser reminder (from the migration-angle section).
            if (!best.Balanced)
            {
                s.Add("Before filing a parser defect: confirm this is not a config/onboarding gap (FacilityId NULL / unmapped ShipTo / missing PO). A parser fix only runs on a FRESH upload; a sparse test env can block approval on a perfectly-imported invoice.");
            }

            return s;
        }

        private static string AxisAdvice(ParserCandidate best, InvoiceFormat format)
        {
            if (best.NetTotalVariance > best.OtherChargesVariance)
            {
                return "The vendor Total does not equal Net + OtherCharges. Check whether a charge/tax segment was dropped (SAC/TXI) or whether line amounts are mis-scaled (catch-weight, implied decimals, or tax baked into the line extended amount — PRO-18739).";
            }
            return "OtherChargesAmount persisted by the parser does not equal the sum of non-ignored addons. For additive line tax (Santec/McKesson-style), line tax SHOULD fold into OtherCharges only when round(Net + non-ignored(header+line),2) == round(Total,2); for header-as-total (Clark-style) vendors, folding it double-counts. Name the axis before fixing.";
        }

        private static bool IsBaseParser(FileParserIdentifier p) =>
            p == FileParserIdentifier.InvoiceEdi810 || p == FileParserIdentifier.InvoiceCxml;

        private static string FamilyBase(InvoiceFormat f) =>
            f == InvoiceFormat.Cxml ? "InvoiceCxml (ID 7)" : "InvoiceEdi810 (ID 4)";
    }
}
