using System.Text;
using Engine.Api.Auth;
using Engine.Data;
using NbOncare;
namespace Engine.Api.Endpoints;

public sealed record InvoiceCheckRequest(string? Text, string? Base64, string? FileName, int? CustomerId, decimal? AllowedVariance);
public sealed record InvoiceRunRequest(string? Text, string? Base64, string? Rule, int? CustomerId, decimal? AllowedVariance, int? DecimalPoints);

/// <summary>
/// OnCare invoice rules for support staff: the list of rules in plain words, "which rule fits this vendor's invoice?",
/// and a trial run of one rule. Nothing is stored; the file stays in the browser until a channel is created.
/// </summary>
public static class InvoiceRuleEndpoints
{
    private const int MaxInput = 8 * 1024 * 1024;

    private static string? Read(string? text, string? base64, out string? error)
    {
        error = null;
        if (!string.IsNullOrEmpty(base64))
        {
            if (base64.Length > MaxInput * 4 / 3 + 4) { error = "The file is too large (8 MB max)."; return null; }
            try { return Encoding.UTF8.GetString(Convert.FromBase64String(base64)); }
            catch (FormatException) { error = "The uploaded file could not be read."; return null; }
        }
        if (string.IsNullOrWhiteSpace(text)) { error = "Upload or paste an invoice file first."; return null; }
        if (text.Length > MaxInput) { error = "The file is too large (8 MB max)."; return null; }
        return text;
    }

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/invoice-rules").RequireAuthorization(Policies.Viewer);

        g.MapGet("", () => Results.Ok(InvoiceRules.Catalog));

        g.MapPost("/check", async (InvoiceCheckRequest req, HttpContext http, AuditRepo audit, CancellationToken ct) =>
        {
            var content = Read(req.Text, req.Base64, out var error);
            if (content is null) return Results.BadRequest(new { error });
            var variance = Math.Clamp(req.AllowedVariance ?? 0.01m, 0m, 100m);
            CheckResult result;
            try { result = await Task.Run(() => InvoiceRules.Check(content, string.IsNullOrWhiteSpace(req.FileName) ? "invoice" : req.FileName!, req.CustomerId ?? 0, variance), ct); }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                return Results.BadRequest(new { error = "The file could not be checked: " + ex.GetBaseException().Message });
            }
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "invoice_rule.checked", "invoice", req.FileName ?? "", new { result.Format, result.InvoiceCount, result.RecommendedRule }, http.Ip(), ct);
            return Results.Ok(result);
        }).RequireAuthorization(Policies.Editor).RequireRateLimiting("login");

        g.MapPost("/run", async (InvoiceRunRequest req, CancellationToken ct) =>
        {
            var content = Read(req.Text, req.Base64, out var error);
            if (content is null) return Results.BadRequest(new { error });
            if (!InvoiceRules.TryParse(req.Rule ?? "", out _)) return Results.BadRequest(new { error = "Choose an invoice rule." });
            try
            {
                var r = await Task.Run(() => InvoiceRules.Run(content, req.Rule!, req.CustomerId ?? 0, Math.Clamp(req.AllowedVariance ?? 0.01m, 0m, 100m), req.DecimalPoints), ct);
                return Results.Ok(new { r.Rule, r.RuleTitle, r.InvoiceCount, r.Balanced, r.AllBalanced, r.Problems, output = r.Output });
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                return Results.Ok(new { rule = req.Rule, ruleTitle = InvoiceRules.TitleOf(req.Rule!), invoiceCount = 0, balanced = 0, allBalanced = false,
                    problems = new[] { $"This rule cannot read the file: {ex.GetBaseException().Message}" }, output = (object?)null });
            }
        }).RequireAuthorization(Policies.Editor).RequireRateLimiting("login");
    }
}
