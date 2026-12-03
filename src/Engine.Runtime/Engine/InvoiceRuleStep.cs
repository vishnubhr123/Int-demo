using System.Text.Json;
using Engine.Core;
using NbOncare;

namespace Engine.Runtime.Engine;

/// <summary>
/// Channel step that reads a vendor invoice with an OnCare invoice rule. The message becomes OnCare invoice JSON:
/// { rule, ruleTitle, invoiceCount, balancedCount, invoices: [ { invoiceNumber, netAmount, otherChargesAmount, totalAmount, balanced, problems, charges, lines } ] }.
/// </summary>
public static class InvoiceRuleStep
{
    public static string Apply(InvoiceRuleRef ir, string content, Dictionary<string, string> extra)
    {
        var rule = ir.Rule.Trim();
        if (rule.Equals("auto", StringComparison.OrdinalIgnoreCase))
        {
            var check = InvoiceRules.Check(content, "message", ir.CustomerId, ir.AllowedVariance);
            if (string.IsNullOrEmpty(check.RecommendedRule)) throw new ProcessingException("Invoice rule: " + check.Summary);
            rule = check.RecommendedRule;
        }
        else if (!InvoiceRules.TryParse(rule, out _)) throw new ProcessingException($"Invoice rule '{rule}' does not exist. Choose another rule in the channel.");

        RunResult run;
        try { run = InvoiceRules.Run(content, rule, ir.CustomerId, ir.AllowedVariance, ir.DecimalPoints); }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // OnCare's parsers throw plain exceptions on files they cannot read; say what that means
            throw new ProcessingException($"\"{InvoiceRules.TitleOf(rule)}\" could not read this file: {ex.GetBaseException().Message}. Check that it is an invoice for this rule, or try \"Find the right rule\" on the Invoice setup page.");
        }
        if (run.InvoiceCount == 0) throw new ProcessingException($"\"{run.RuleTitle}\" found no invoices in this file.");
        if (!string.IsNullOrWhiteSpace(ir.VendorName))
            foreach (var inv in run.Output["invoices"]!.AsArray()) if (inv is System.Text.Json.Nodes.JsonObject o && string.IsNullOrEmpty(o["vendorName"]?.ToString())) o["vendorName"] = ir.VendorName;
        var summary = $"{run.RuleTitle}: {run.Balanced} of {run.InvoiceCount} invoice(s) balance.";
        if (!run.AllBalanced)
        {
            var text = summary + "\n" + string.Join("\n", run.Problems);
            if (ir.WhenNotBalanced == "error") throw new ProcessingException(text);
            extra["validation"] = text;
        }
        return run.Output.ToJsonString(new JsonSerializerOptions { WriteIndented = true });
    }
}
