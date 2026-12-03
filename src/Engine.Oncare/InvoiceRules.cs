using System.Globalization;
using System.Text.Json.Nodes;
using NbOncare.Engine;
using NbOncare.Oncare.InvoiceImport;
using NbOncare.Oncare.Types;
using NbOncare.Oncare.ViewModels;

namespace NbOncare;

/// <summary>One OnCare invoice rule (an OnCare invoice parser) described for people who do not know EDI.</summary>
public sealed record InvoiceRuleInfo(string Key, int Id, string Title, string Family, string WhatItDoes, string WhenToUse, bool Common);

public sealed record RuleOutcome(string Key, string Title, bool Works, bool Recommended, string Verdict, decimal Difference, decimal? Lines, decimal? Charges, decimal? Total);
public sealed record DocLineView(string ItemId, string ItemName, string Quantity, string UnitPrice, string Amount);
public sealed record DocView(string InvoiceNumber, string Vendor, string Facility, string PoNumber, string Date, string Kind, List<DocLineView> Lines, string Subtotal, string Tax, string Shipping, string OtherCharges, string Total);
public sealed record ChargeView(string Level, string Kind, decimal Amount, string Description, bool CountsInTotal, string Why);
public sealed record InvoiceCheck(
    string InvoiceNumber, string Facility, bool Works, string Verdict, string WhatToDo, string RecommendedRule, string RecommendedTitle,
    List<RuleOutcome> Rules, DocView VendorSent, DocView OncareStores, List<string> Differences, List<ChargeView> Charges, List<string> TechnicalNotes, string RootCause);
public sealed record CheckResult(string Format, string FormatLabel, int InvoiceCount, string Summary, string RecommendedRule, string RecommendedTitle, List<InvoiceCheck> Invoices, List<string> Problems);

/// <summary>Result of running one rule: the invoices as OnCare stores them, as JSON, and whether each one balances.</summary>
public sealed record RunResult(string Rule, string RuleTitle, JsonObject Output, int InvoiceCount, int Balanced, List<string> Problems)
{
    public bool AllBalanced => InvoiceCount > 0 && Balanced == InvoiceCount;
}

/// <summary>
/// NexBridge entry point to the OnCare invoice rules. The parsers themselves are OnCare's own code (ported unchanged in
/// Oncare/InvoiceImport); this class only chooses, runs and explains them in plain language.
/// </summary>
public static class InvoiceRules
{
    private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    // Plain names and explanations. Key = OnCare's FileParserIdentifier name (stored in channel settings).
    private static readonly (FileParserIdentifier Id, string Title, string What, string When, bool Common)[] Texts =
    [
        (FileParserIdentifier.InvoiceEdi810Discount, "EDI 810 invoice - standard", "Reads lines, tax, freight, discounts and other charges. Credits are signed the OnCare way. Container deposits replace (not add to) other charges.", "Start here for EDI invoices. About 7 in 10 EDI vendors use this rule.", true),
        (FileParserIdentifier.InvoiceEdi810, "EDI 810 invoice - basic", "The original EDI rule that the others are based on. Adds up every charge code it knows.", "When the standard rule does not balance and the vendor sends simple invoices.", true),
        (FileParserIdentifier.InvoiceEdi810Identifier, "EDI 810 invoice - facility from the PO", "Same as basic, and finds the facility from the purchase order instead of the address block.", "Vendors whose ship-to block does not identify the facility.", false),
        (FileParserIdentifier.InvoiceEdi810DecimalPoints, "EDI 810 invoice - more decimals", "Same as basic, but line amounts keep 3 or more decimals.", "Vendors with unit prices like 0.125.", false),
        (FileParserIdentifier.InvoiceEdi810SupplyLine, "EDI 810 invoice - first address wins", "Same as basic, but the first name/address block is used for the facility.", "Supply Line and vendors that send several address blocks.", false),
        (FileParserIdentifier.InvoiceTwinmed, "EDI 810 invoice - TwinMed", "Fixes the sign of tax on credits and reconciles header tax against line tax.", "TwinMed.", false),
        (FileParserIdentifier.InvoiceTwinmedEdiIdentifier, "EDI 810 invoice - TwinMed, facility from the PO", "TwinMed rule, plus facility from the purchase order.", "TwinMed accounts matched by PO.", false),
        (FileParserIdentifier.InvoiceBriggs, "EDI 810 invoice - Briggs", "Does not move line charges to the header and checks the three totals strictly.", "Briggs.", false),
        (FileParserIdentifier.InvoiceProfessionalMedical, "EDI 810 invoice - Professional Medical", "Discounts are kept as a note only; they do not change the amounts.", "Professional Medical.", false),
        (FileParserIdentifier.InvoiceCxml, "cXML invoice - standard", "Reads cXML (Ariba-style XML) invoices with line tax, shipping and special handling.", "Start here for cXML invoices.", true),
        (FileParserIdentifier.CXMLIgnoreLineAddons, "cXML invoice - tax already in the line", "Takes line tax out of the line amount when the vendor includes it in both places.", "Vendors whose line amounts already include tax.", false),
        (FileParserIdentifier.CxmlRemoveAddons, "cXML invoice - subtotal lines, no line charges", "Uses the line subtotal and ignores line-level charges.", "Vendors that repeat charges on each line.", false),
        (FileParserIdentifier.InvoiceAmazonCxml, "cXML invoice - Amazon", "Subtotal lines, no line charges, and Amazon's credit signs.", "Amazon Business.", false),
        (FileParserIdentifier.CXmlInvoiceImportMaven, "cXML invoice - Maven", "Uses the gross amount for the total so tax is not counted twice.", "Maven.", false),
        (FileParserIdentifier.CxmlInvoiceGrainger, "cXML invoice - Grainger", "Uses only the gross amount for the total.", "Grainger.", false),
        (FileParserIdentifier.InvoiceMcKesson, "cXML invoice - McKesson", "Subtotal lines; line tax is not added again.", "McKesson.", false),
        (FileParserIdentifier.InvoiceClark, "cXML invoice - Clark", "Subtotal lines and header; shipping tax is added to tax.", "Clark.", false),
        (FileParserIdentifier.InvoiceMedline, "cXML invoice - Medline", "No credit sign change; gross amount for the total.", "Medline.", false),
        (FileParserIdentifier.InvoiceStaples, "cXML invoice - Staples", "Line amount = quantity x unit price.", "Staples.", false),
        (FileParserIdentifier.InvoiceWBMason, "cXML invoice - W.B. Mason", "Special handling becomes a bottle deposit; discount kept as sent.", "W.B. Mason.", false),
        (FileParserIdentifier.InvoiceCxmlDirectSupply, "cXML invoice - DirectSupply", "No line charges and no credit sign change.", "DirectSupply.", false),
        (FileParserIdentifier.InvoiceDuso, "Flat file - Duso", "Duso's H/C/D comma file.", "Duso.", false),
        (FileParserIdentifier.InvoiceReadTab, "Flat file - tab separated (H/D rows)", "Generic tab-separated file with header (H) and detail (D) rows.", "Vendors that send H/D tab files.", false),
        (FileParserIdentifier.InvoiceAce, "Flat file - ACE", "ACE comma file; fuel surcharge is not counted twice.", "ACE.", false),
        (FileParserIdentifier.InvoiceBertram, "Flat file - Bertram", "Bertram H/D tab file with several header charges.", "Bertram.", false),
        (FileParserIdentifier.InvoiceUsFoods, "Flat file - US Foods", "US Foods '~' separated file.", "US Foods.", false),
        (FileParserIdentifier.InvoiceHpc, "Flat file - HPC", "HPC tab-separated file.", "HPC.", false),
        (FileParserIdentifier.InvoiceGFSImportCSV, "Flat file - GFS", "GFS tab file with debit lines.", "Gordon Food Service.", false),
        (FileParserIdentifier.InvoiceBeshetIdentifier, "Flat file - Beshet", "Beshet comma file.", "Beshet.", false),
        (FileParserIdentifier.InvoiceEcosound, "Flat file - Ecosound", "Ecosound grouped CSV.", "Ecosound.", false),
        (FileParserIdentifier.InvoiceCochran, "Flat file - Cochran", "Cochran grouped CSV.", "Cochran.", false),
        (FileParserIdentifier.InvoiceTriState, "Flat file - Tri-State", "Tri-State grouped CSV.", "Tri-State.", false),
        (FileParserIdentifier.InvoiceMersi, "Flat file - Mersi", "Mersi grouped CSV.", "Mersi.", false),
        (FileParserIdentifier.InvoiceRonbar, "Flat file - Ronbar", "Ronbar grouped CSV.", "Ronbar.", false),
        (FileParserIdentifier.InvoiceOCE, "Flat file - OCE", "OCE grouped CSV.", "OCE.", false),
        (FileParserIdentifier.InvoiceDeansFoods, "Flat file - Dean Foods", "Dean Foods 810-style file; missing line amounts are quantity x price.", "Dean Foods.", false),
        (FileParserIdentifier.InvoiceHCSG, "Flat file - HCSG", "HCSG grouped CSV with payment addresses.", "HCSG.", false),
        (FileParserIdentifier.InvoiceSMS, "Fixed-width file - SMS", "SMS fixed-width H/D/S records.", "SMS.", false),
        (FileParserIdentifier.InvoiceAperionCcStatement, "Card statement - Aperion", "Aperion credit-card statement; rows are grouped by facility into invoices and credits.", "Aperion.", false),
    ];

    public static IReadOnlyList<InvoiceRuleInfo> Catalog { get; } = Texts.Select(t => new InvoiceRuleInfo(
        t.Id.ToString(), (int)t.Id, t.Title,
        InvoiceImportFactory.EdiParsers.Contains(t.Id) ? "EDI 810" : InvoiceImportFactory.CxmlParsers.Contains(t.Id) ? "cXML" : "Flat file",
        t.What, t.When, t.Common)).ToList();

    public static string TitleOf(string key) => Catalog.FirstOrDefault(r => r.Key.Equals(key, StringComparison.OrdinalIgnoreCase))?.Title ?? key;
    private static string TitleOf(FileParserIdentifier id) => TitleOf(id.ToString());

    public static bool TryParse(string key, out FileParserIdentifier id)
    {
        id = default;
        if (string.IsNullOrWhiteSpace(key) || !Enum.TryParse(key.Trim(), true, out FileParserIdentifier found)) return false;
        id = found;
        return Catalog.Any(r => r.Id == (int)found);
    }

    /// <summary>Common charge codes, so a "missing charge" message can say what the charge is.</summary>
    private static readonly Dictionary<string, string> SacNames = new(StringComparer.OrdinalIgnoreCase)
    {
        ["B720"] = "cooperative advertising allowance", ["H000"] = "special allowance", ["C000"] = "defective allowance", ["D240"] = "freight",
        ["D200"] = "freight", ["H740"] = "tax", ["H750"] = "tax", ["I170"] = "discount", ["C310"] = "discount", ["D500"] = "handling",
        ["G830"] = "shipping and handling", ["H550"] = "surcharge", ["F050"] = "fuel charge", ["B570"] = "container deposit", ["A260"] = "advertising allowance",
        ["C300"] = "discount", ["F155"] = "packaging", ["H090"] = "special handling", ["ZZZZ"] = "mutually defined charge",
    };

    // ------------------------------------------------------------------ check: which rule fits?

    /// <summary>Runs every rule of the file's family, recommends one per invoice and explains the result in plain words.</summary>
    public static CheckResult Check(string content, string fileName = "invoice", int customerId = 0, decimal allowedVariance = 0.01m)
    {
        if (string.IsNullOrWhiteSpace(content)) return new CheckResult("unknown", "Empty file", 0, "The file is empty.", "", "", [], ["The file is empty."]);
        if (!IsEdiOrCxmlInvoice(content) && (content.TrimStart().StartsWith('<') || System.Text.RegularExpressions.Regex.IsMatch(content, @"(^|[~\r\n])\s*ISA[\*\|\^]")))
        {
            var why = FormatDetector.NonInvoiceReason(content) + ". Only invoices can be processed with an invoice rule.";
            return new CheckResult("other", "Not an invoice", 0, why, "", "", [], [why]);
        }
        if (IsEdiOrCxmlInvoice(content))
        {
            var match = new ParserMatchEngine(allowedVariance).MatchBatch([(fileName, content)], customerId);
            var invoices = match.Matches.Select(m => Explain(m)).ToList();
            var fmt = match.Matches.FirstOrDefault()?.Format ?? FormatDetector.DetectFormat(content);
            var label = fmt == InvoiceFormat.Cxml ? "cXML invoice (XML)" : "EDI 810 invoice";
            var rec = MostRecommended(invoices);
            var works = invoices.Count(i => i.Works);
            var summary = invoices.Count == 0 ? "No invoices were found in the file."
                : works == invoices.Count ? $"{Plural(invoices.Count, "invoice")} found. All of them balance with \"{TitleOf(rec)}\"."
                : $"{Plural(invoices.Count, "invoice")} found. {works} balance, {invoices.Count - works} need attention.";
            return new CheckResult(fmt == InvoiceFormat.Cxml ? "cxml" : "edi810", label, invoices.Count, summary, rec, TitleOf(rec), invoices, match.FileErrors);
        }
        return CheckFlatFile(content, customerId, allowedVariance);
    }

    private static bool IsEdiOrCxmlInvoice(string content)
        => content.Contains("InvoiceDetailRequest", StringComparison.OrdinalIgnoreCase)
           || System.Text.RegularExpressions.Regex.IsMatch(content, @"(^|[~\r\n])\s*(ST[\*\|\^]0*810\b|BIG[\*\|\^])", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    /// <summary>Flat files have no common layout, so every flat-file rule is tried and the ones that read invoices in balance are offered.</summary>
    private static CheckResult CheckFlatFile(string content, int customerId, decimal allowedVariance)
    {
        var tries = new List<(FileParserIdentifier Id, RunResult? Run, string? Error)>();
        foreach (var id in InvoiceImportFactory.ReferenceParsers)
        {
            try { tries.Add((id, RunRule(content, id, customerId, allowedVariance), null)); }
            catch (Exception ex) { tries.Add((id, null, ex.GetBaseException().Message)); }
        }
        // a rule only "reads" the file when every invoice it found has a number and a total
        static bool Plausible(RunResult r) => r.InvoiceCount > 0 && r.Output["invoices"]!.AsArray().OfType<JsonObject>()
            .All(i => !string.IsNullOrWhiteSpace(i["invoiceNumber"]?.ToString()) && i["totalAmount"] is not null);
        var ranked = tries.Where(t => t.Run is { } r && Plausible(r))
            .OrderByDescending(t => t.Run!.Balanced).ThenByDescending(t => t.Run!.InvoiceCount).ToList();
        if (ranked.Count == 0)
            return new CheckResult("flat", "Flat file", 0, "None of the flat-file rules could read invoices from this file. Check that it is an invoice file, or ask the integration team for a new rule.", "", "", [], []);
        var best = ranked[0];
        var rules = ranked.Select(t => new RuleOutcome(t.Id.ToString(), TitleOf(t.Id), t.Run!.AllBalanced, t.Id == best.Id,
            t.Run.AllBalanced ? $"Reads {Plural(t.Run.InvoiceCount, "invoice")}, all in balance." : $"Reads {Plural(t.Run.InvoiceCount, "invoice")}; {t.Run.InvoiceCount - t.Run.Balanced} do not balance.",
            0, null, null, null)).ToList();
        var invoices = best.Run!.Output["invoices"]!.AsArray().OfType<JsonObject>().Select(inv => new InvoiceCheck(
            inv["invoiceNumber"]?.ToString() ?? "", inv["facilityName"]?.ToString() ?? "", inv["balanced"]!.GetValue<bool>(),
            inv["balanced"]!.GetValue<bool>() ? "Lines plus charges equal the invoice total." : string.Join(" ", inv["problems"]!.AsArray().Select(p => p!.ToString())),
            inv["balanced"]!.GetValue<bool>() ? "Nothing to do." : "Check the file with the vendor, or ask the integration team to look at the rule.",
            best.Id.ToString(), TitleOf(best.Id), rules, null!, DocFromOutput(inv, "What OnCare stores"), [], ChargesFromOutput(inv), [], "")).ToList();
        var summary = best.Run.AllBalanced
            ? $"{Plural(best.Run.InvoiceCount, "invoice")} found. \"{TitleOf(best.Id)}\" reads all of them in balance."
            : $"No flat-file rule reads this file in balance. The closest is \"{TitleOf(best.Id)}\" ({best.Run.Balanced} of {Plural(best.Run.InvoiceCount, "invoice")} balance). Send the file to the integration team.";
        return new CheckResult("flat", "Flat file (CSV, tab or fixed width)", best.Run.InvoiceCount, summary, best.Id.ToString(), TitleOf(best.Id), invoices, []);
    }

    private static string MostRecommended(List<InvoiceCheck> invoices)
        => invoices.GroupBy(i => i.RecommendedRule).OrderByDescending(g => g.Count(i => i.Works)).ThenByDescending(g => g.Count()).Select(g => g.Key).FirstOrDefault() ?? "";

    private static InvoiceCheck Explain(InvoiceMatch m)
    {
        var best = m.Candidates.FirstOrDefault(c => c.IsRecommended) ?? m.Candidates.FirstOrDefault();
        var rules = m.Candidates.Select(c => new RuleOutcome(c.Parser.ToString(), TitleOf(c.Parser), c.Balanced && c.DroppedSacCodes.Count == 0 && !c.Times100,
            c.IsRecommended, RuleVerdict(c), ParserMatchEngine.OutOfBalanceVariance(c), c.NetAmount, c.OtherChargesAmount, c.TotalAmount)).ToList();
        var works = best is { Balanced: true } && best.DroppedSacCodes.Count == 0 && !best.Times100;
        var (verdict, todo) = Plain(m, best);
        var cmp = m.Comparison;
        var diffs = cmp?.Fields.Where(f => f.Differs).Select(f => $"{f.Label}: vendor sent {f.PcuValue}, OnCare stores {f.OncareValue}{(string.IsNullOrEmpty(f.Note) ? "" : " (" + f.Note + ")")}").ToList() ?? [];
        var charges = m.IgnoreBreakdown.Select(a => new ChargeView(a.Level == "Line" ? "Line" : "Invoice", Kind(a.SubType), a.Amount, a.Description ?? "", !a.IgnoreOnGlCoding,
            a.IgnoreOnGlCoding ? (string.IsNullOrEmpty(a.Reason) ? "Shown for information; already counted elsewhere." : a.Reason) : "Counts toward the invoice total.")).ToList();
        return new InvoiceCheck(m.InvoiceNumber, m.VendorIdOrName ?? "", works, verdict, todo, best?.Parser.ToString() ?? "", best is null ? "" : TitleOf(best.Parser),
            rules, Doc(cmp?.Pcu, "What the vendor sent"), Doc(cmp?.Oncare, "What OnCare stores"), diffs, charges, m.Suggestions.Select(s => s.Replace("**", "")).ToList(), m.RootCause ?? "");
    }

    private static string RuleVerdict(ParserCandidate c)
    {
        if (!c.Parsed) return "Cannot read this invoice.";
        if (c.Balanced && c.DroppedSacCodes.Count == 0 && !c.Times100 && !c.TaxMismatch) return "Balances: lines plus charges equal the vendor's total.";
        var parts = new List<string>();
        if (!c.Balanced) parts.Add($"off by {Money(ParserMatchEngine.OutOfBalanceVariance(c))}");
        if (c.DroppedSacCodes.Count > 0) parts.Add($"skips charge {string.Join(", ", c.DroppedSacCodes.Distinct().Select(SacLabel))}");
        if (c.Times100 || c.TaxMismatch) parts.Add("tax looks 100 times too large");
        if (c.MissingInvoiceNumber) parts.Add("no invoice number");
        return char.ToUpper(parts[0][0]) + string.Join("; ", parts)[1..] + ".";
    }

    /// <summary>The verdict and the next step, in words a support person can act on.</summary>
    private static (string Verdict, string Todo) Plain(InvoiceMatch m, ParserCandidate? best)
    {
        if (best is null || !best.Parsed)
            return ("This file could not be read as an invoice.", "Check that the vendor sent an invoice (not an order confirmation or acknowledgment). If it is an invoice, send it to the integration team.");
        var dropped = best.DroppedSacCodes.Distinct().ToList();
        if (dropped.Count > 0)
            return ($"The invoice has a charge OnCare does not recognise ({string.Join(", ", dropped.Select(SacLabel))}), so {Money(ParserMatchEngine.OutOfBalanceVariance(best))} would be missing.",
                "Do not post this invoice yet. Send it to the integration team so the charge code can be added. No other rule reads this charge.");
        if (best.Times100 || best.TaxMismatch)
            return ("The vendor sent tax without a decimal point (for example 800 instead of 8.00), so tax would be 100 times too large.",
                "Ask the vendor to send tax with a decimal point, or send the file to the integration team.");
        if (best.Balanced)
            return (m.Candidates.Count(c => c.Balanced) > 1 ? $"\"{TitleOf(best.Parser)}\" reads this invoice correctly (other rules also balance; this one fits best)." : $"\"{TitleOf(best.Parser)}\" reads this invoice correctly.",
                "Use this rule for the vendor.");
        if (m.RootCause?.Contains("credit", StringComparison.OrdinalIgnoreCase) == true)
            return ("The vendor sent a normal invoice, but it is marked so that OnCare treats it as a credit; the amounts would turn negative.",
                "Ask the vendor to mark invoices correctly (EDI: BIG07 should be DI or empty), or send the file to the integration team.");
        return ($"No rule balances this invoice. The closest one is off by {Money(ParserMatchEngine.OutOfBalanceVariance(best))}: lines {Money(best.NetAmount)} plus charges {Money(best.OtherChargesAmount)} against a vendor total of {Money(best.TotalAmount)}.",
            "Compare the two documents below to see which amount differs, then send the file to the integration team.");
    }

    private static string SacLabel(string code) => SacNames.TryGetValue(code, out var n) ? $"{code} {n}" : $"code {code}";
    private static string Money(decimal? v) => v is null ? "-" : v.Value.ToString("#,##0.00", Inv);
    private static string Plural(int n, string word) => $"{n} {word}{(n == 1 ? "" : "s")}";
    private static string Kind(string subType) => subType switch
    {
        "ShippingCharge" => "Freight / shipping", "DropCharge" => "Drop charge", "BottleDeposit" => "Deposit", "OtherCharge" => "Other charge",
        "Discount" => "Discount", "Tax" => "Tax", _ => subType ?? ""
    };

    private static DocView Doc(InvoiceDoc d, string title) => d is null ? null! : new DocView(d.InvoiceNumber, d.Vendor, d.Facility, d.PoNumber, d.Date, d.DocType,
        d.Lines.Select(l => new DocLineView(l.ItemId, l.ItemName, l.Quantity, l.UnitPrice, l.LineAmount)).ToList(), d.Subtotal, d.Tax, d.Shipping, d.OtherCharges, d.Total);

    private static DocView DocFromOutput(JsonObject inv, string title)
    {
        string S(string k) => inv[k]?.ToString() ?? "";
        decimal Sum(string kind) => inv["charges"]!.AsArray().OfType<JsonObject>().Where(c => c["type"]!.ToString() == kind && c["ignoreOnGlCoding"]!.GetValue<bool>() == false).Sum(c => c["amount"]!.GetValue<decimal>());
        return new DocView(S("invoiceNumber"), S("vendorName"), S("facilityName"), S("poNumber"), S("invoiceDate"), inv["isCredit"]?.GetValue<bool?>() == true ? "Credit" : "Invoice",
            inv["lines"]!.AsArray().OfType<JsonObject>().Select(l => new DocLineView(l["itemId"]?.ToString() ?? "", l["itemName"]?.ToString() ?? "", l["quantity"]?.ToString() ?? "", l["unitPrice"]?.ToString() ?? "", l["lineAmount"]?.ToString() ?? "")).ToList(),
            S("netAmount"), Money(Sum("Tax")), Money(Sum("ShippingCharge")), S("otherChargesAmount"), S("totalAmount"));
    }

    private static List<ChargeView> ChargesFromOutput(JsonObject inv) => inv["charges"]!.AsArray().OfType<JsonObject>().Select(c => new ChargeView("Invoice", Kind(c["type"]!.ToString()),
        c["amount"]!.GetValue<decimal>(), c["description"]?.ToString() ?? "", !c["ignoreOnGlCoding"]!.GetValue<bool>(),
        c["ignoreOnGlCoding"]!.GetValue<bool>() ? "Shown for information; already counted on the lines." : "Counts toward the invoice total.")).ToList();

    // ------------------------------------------------------------------ run: process a file with one rule

    public static RunResult Run(string content, string ruleKey, int customerId = 0, decimal allowedVariance = 0.01m, int? decimalPoints = null)
    {
        if (!TryParse(ruleKey, out var id)) throw new ArgumentException($"There is no invoice rule called '{ruleKey}'.");
        return RunRule(content, id, customerId, allowedVariance, decimalPoints);
    }

    private static RunResult RunRule(string content, FileParserIdentifier id, int customerId, decimal allowedVariance, int? decimalPoints = null)
    {
        var import = InvoiceImportFactory.Create(id, decimalPoints);
        import.AllowedVariance = allowedVariance;
        var invoices = import.ParseFile(content, customerId) ?? [];
        var arr = new JsonArray();
        var problems = new List<string>();
        var balanced = 0;
        foreach (var inv in invoices)
        {
            var own = import.ErrorMessages.Where(e => !string.IsNullOrEmpty(inv.Invoice.InvoiceNumber) && e.Contains(inv.Invoice.InvoiceNumber, StringComparison.Ordinal)).ToList();
            if (string.IsNullOrEmpty(inv.Invoice.InvoiceNumber)) own.Add("Invoice number is missing.");
            var ok = inv.ParserValidationResult == InvoiceParserValidationResult.OK;
            if (ok) balanced++;
            var plain = own.Select(PlainError).ToList();
            problems.AddRange(plain);
            arr.Add(ToJson(inv, ok, plain));
        }
        var output = new JsonObject
        {
            ["rule"] = id.ToString(), ["ruleTitle"] = TitleOf(id), ["ruleId"] = (int)id, ["customerId"] = customerId,
            ["invoiceCount"] = invoices.Count, ["balancedCount"] = balanced, ["invoices"] = arr
        };
        return new RunResult(id.ToString(), TitleOf(id), output, invoices.Count, balanced, problems.Distinct().ToList());
    }

    /// <summary>OnCare's validation messages, reworded ("net amount 10 is not equal to line amount sum 12" becomes a sentence with money formatting).</summary>
    private static string PlainError(string e)
    {
        var m = System.Text.RegularExpressions.Regex.Match(e, @"^Invoice (\S*) (net amount|other charges amount|total amount) (\S*) is not equal to (.+?) (-?[\d.]+)$");
        if (!m.Success) return e;
        string Amt(string s) => decimal.TryParse(s, NumberStyles.Number, Inv, out var d) ? d.ToString("#,##0.00", Inv) : (s.Length == 0 ? "empty" : s);
        var what = m.Groups[2].Value switch { "net amount" => "lines total", "other charges amount" => "charges total", _ => "invoice total" };
        var against = m.Groups[4].Value.Replace("line amount sum", "the sum of the lines").Replace("addons amount sum", "the sum of the charges").Replace("net amount + other charges amount", "lines plus charges");
        return $"Invoice {m.Groups[1].Value}: the {what} is {Amt(m.Groups[3].Value)} but {against} is {Amt(m.Groups[5].Value)}.";
    }

    private static JsonNode? D(decimal? v) => v is null ? null : JsonValue.Create(v.Value);
    private static JsonNode? Dt(DateTime? v) => v is null ? null : JsonValue.Create(v.Value.ToString("yyyy-MM-dd", Inv));

    private static JsonObject ToJson(InvoiceViewModel v, bool balanced, List<string> problems)
    {
        var i = v.Invoice;
        JsonArray Charges(IEnumerable<NbOncare.Oncare.Models.InvoiceAddonModel> addons) => new(addons.Select(a => (JsonNode?)new JsonObject
        {
            ["type"] = ((AddonSubType)a.AddonSubTypeId).ToString(), ["typeId"] = a.AddonSubTypeId, ["level"] = a.AddonTypeId == (int)AddonType.InvoiceDetail ? "line" : "invoice",
            ["amount"] = a.Amount, ["description"] = a.Description, ["ignoreOnGlCoding"] = a.IgnoreOnGlCoding
        }).ToArray());
        return new JsonObject
        {
            ["invoiceNumber"] = i.InvoiceNumber, ["poNumber"] = i.PoNumber, ["isCredit"] = i.IsCredit, ["invoiceDate"] = Dt(i.InvoiceDate), ["dueDate"] = Dt(i.DueDate),
            ["accountNumber"] = i.AccountNumber, ["facilityName"] = i.FacilityName, ["customerName"] = i.CustomerName, ["customerId"] = i.CustomerId,
            ["vendorId"] = i.VendorId, ["vendorName"] = i.VendorName, ["integrationIdentifier"] = i.IntegrationIdentifier, ["description"] = i.Description,
            ["netAmount"] = D(i.NetAmount), ["otherChargesAmount"] = D(i.OtherChargesAmount), ["totalAmount"] = D(i.TotalAmount),
            ["balanced"] = balanced, ["problems"] = new JsonArray(problems.Select(p => (JsonNode?)p).ToArray()),
            ["charges"] = Charges(v.Addons),
            ["lines"] = new JsonArray(v.Lines.Select(l => (JsonNode?)new JsonObject
            {
                ["lineNumber"] = l.InvoiceDetail.LineNumber, ["itemId"] = l.InvoiceDetail.VendorItemId, ["itemName"] = l.InvoiceDetail.VendorItemName,
                ["quantity"] = D(l.InvoiceDetail.Quantity), ["catchWeight"] = D(l.InvoiceDetail.CatchWeight), ["uom"] = l.InvoiceDetail.Uom,
                ["unitPrice"] = D(l.InvoiceDetail.UnitPrice), ["lineAmount"] = D(l.InvoiceDetail.LineAmount), ["glCode"] = l.InvoiceDetail.LineGLCode,
                ["serialNumber"] = l.CustomFields?.FirstOrDefault(c => c.CustomFieldTypeId == CustomFieldType.SerialNumber)?.Value,
                ["charges"] = Charges(l.Addons)
            }).ToArray())
        };
    }
}
