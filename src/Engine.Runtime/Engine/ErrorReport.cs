using System.Text;
using System.Text.RegularExpressions;
using Engine.Runtime.Scripting;
namespace Engine.Runtime.Engine;
/// <summary>
/// Builds the full error text stored with a failed message and sent in error e-mails. The layout follows Mirth's
/// (CHANNEL, CONNECTOR, SCRIPT SOURCE, SOURCE CODE, LINE NUMBER, DETAILS and the script frames) so people who read
/// Mirth error mails find everything where they expect it. The first line is always a one-line summary.
/// Passwords, tokens and keys in URLs and the text are replaced by ****.
/// </summary>
public static partial class ErrorReport
{
    public const int MaxLength = 8000;
    /// <summary>A script failed while the message was processed (preprocessor, filters, transformers, JavaScript Writer...).</summary>
    public static string ForScript(string channel, ScriptException ex)
    {
        var sb = new StringBuilder();
        sb.Append(Redact(ex.Message)).Append("\n\n");
        Field(sb, "CHANNEL", channel);
        Field(sb, "CONNECTOR", ex.Connector ?? "Source");
        Field(sb, "SCRIPT SOURCE", ex.ScriptSource ?? "Script");
        if (ex.ScriptLine is int line && ex.Code.Length > 0)
        {
            sb.Append("SOURCE CODE:\n");
            var lines = ex.Code.Replace("\r\n", "\n").Split('\n');
            var width = Math.Min(lines.Length, line + 4).ToString(System.Globalization.CultureInfo.InvariantCulture).Length;
            for (var i = Math.Max(1, line - 5); i <= Math.Min(lines.Length, line + 4); i++)
                sb.Append(i.ToString(System.Globalization.CultureInfo.InvariantCulture).PadLeft(width)).Append(i == line ? ": >> " : ":    ").Append(Redact(lines[i - 1].TrimEnd())).Append('\n');
            Field(sb, "LINE NUMBER", line.ToString(System.Globalization.CultureInfo.InvariantCulture));
        }
        Field(sb, "DETAILS", Redact(ex.Details.Length > 0 ? ex.Details : ex.Message));
        var label = $"{ex.Connector ?? "Source"} {ex.ScriptSource ?? "Script"}";
        foreach (var (fn, l) in ex.Frames.Take(20))
            sb.Append("    at ").Append(label).Append(':').Append(l).Append(fn.Length > 0 ? $" ({fn})" : "").Append('\n');
        var hint = Hint(ex.Details.Length > 0 ? ex.Details : ex.Message);
        if (hint is not null) sb.Append('\n').Append("WHAT TO CHECK:  ").Append(hint).Append('\n');
        return Cut(sb.ToString().TrimEnd());
    }
    /// <summary>A delivery failed (HTTP, SFTP, database, e-mail...). target = where it was going, without secrets.</summary>
    public static string ForDelivery(string channel, string destination, string type, string target, int attempt, int maxAttempts, bool final, Exception ex)
    {
        var detail = ex is ScriptException se && se.Details.Length > 0 ? se.Details : ex.Message;
        var sb = new StringBuilder();
        sb.Append(Redact(Flatten(ex.Message))).Append("\n\n");
        Field(sb, "CHANNEL", channel);
        Field(sb, "CONNECTOR", destination);
        Field(sb, "CONNECTOR TYPE", type);
        if (target.Length > 0) Field(sb, "TARGET", Redact(target));
        Field(sb, "ATTEMPT", $"{attempt} of {maxAttempts}" + (final ? " (no more retries; the message is marked ERROR)" : " (it will be retried)"));
        if (ex is ScriptException s2) { Field(sb, "SCRIPT SOURCE", s2.ScriptSource ?? "Response transformer"); if (s2.ScriptLine is int l) Field(sb, "LINE NUMBER", l.ToString(System.Globalization.CultureInfo.InvariantCulture)); }
        Field(sb, "DETAILS", Redact(detail));
        for (var inner = ex.InnerException; inner is not null && inner is not Jint.Runtime.JavaScriptException; inner = inner.InnerException)
            sb.Append("    caused by ").Append(inner.GetType().Name).Append(": ").Append(Redact(Flatten(inner.Message))).Append('\n');
        var hint = Hint(detail);
        if (hint is not null) sb.Append('\n').Append("WHAT TO CHECK:  ").Append(hint).Append('\n');
        return Cut(sb.ToString().TrimEnd());
    }
    /// <summary>Where a destination sends to, from its settings (URL, host and port, folder, recipients, topic).</summary>
    public static string Target(global::Engine.Core.DestinationConfig d)
    {
        string G(string k) => d.Get(k);
        if (G("url").Length > 0) return G("url");
        var host = G("host");
        var parts = new List<string>();
        if (host.Length > 0) parts.Add(G("port").Length > 0 ? $"{host}:{G("port")}" : host);
        foreach (var k in new[] { "directory", "path", "folder", "bucket", "topic", "queue", "to", "channel", "table" })
            if (G(k).Length > 0) parts.Add($"{k} {G(k)}");
        return string.Join(", ", parts);
    }
    /// <summary>The first line of a report (or the whole text when it is a plain error).</summary>
    public static string Summary(string? error)
    {
        if (string.IsNullOrEmpty(error)) return "";
        var i = error.IndexOf('\n');
        return i < 0 ? error : error[..i].TrimEnd();
    }
    /// <summary>A short, practical hint for common failures, or null.</summary>
    public static string? Hint(string text)
    {
        var code = HttpCode().Match(text);
        if (code.Success)
            return code.Groups[1].Value switch
            {
                "400" => "The partner did not accept the content (HTTP 400). Compare the message with what their API expects.",
                "401" => "The partner refused the credentials (HTTP 401). Check the user name, password, token or API key; a token may have expired.",
                "403" => "The partner refused access (HTTP 403). The account may lack permission, or your IP address is not allowed.",
                "404" => "The address was not found (HTTP 404). Check the URL and any ids in it (for example the purchase order number).",
                "408" or "504" => "The partner did not answer in time. Retry later or raise the timeout.",
                "409" => "The partner reports a conflict (HTTP 409), often a duplicate. Check whether the document was already sent.",
                "413" => "The message is too large for the partner (HTTP 413).",
                "429" => "The partner is limiting the number of calls (HTTP 429). Lower the send rate or retry later.",
                "500" or "502" or "503" => "The partner's server has a problem (HTTP " + code.Groups[1].Value + "). Usually temporary; the delivery is retried.",
                _ => null
            };
        if (text.Contains("refused", StringComparison.OrdinalIgnoreCase)) return "Nothing is listening at that address and port. Check the host, the port and that the partner system is up.";
        if (text.Contains("timed out", StringComparison.OrdinalIgnoreCase) || text.Contains("timeout", StringComparison.OrdinalIgnoreCase)) return "The other side did not answer in time. Check the network path and the firewall.";
        if (text.Contains("No such host", StringComparison.OrdinalIgnoreCase) || text.Contains("name or service not known", StringComparison.OrdinalIgnoreCase)) return "The host name cannot be resolved. Check the spelling and the DNS.";
        if (text.Contains("certificate", StringComparison.OrdinalIgnoreCase) || text.Contains("SSL", StringComparison.Ordinal)) return "The TLS certificate was not accepted. Check that the certificate is valid and trusted.";
        if (text.Contains("Authentication", StringComparison.OrdinalIgnoreCase) || text.Contains("permission denied", StringComparison.OrdinalIgnoreCase)) return "The login was refused. Check the user name, password or key.";
        if (text.Contains("is not defined", StringComparison.Ordinal)) return "The script uses a name that does not exist here. Check the spelling, or whether a code template library is missing.";
        if (text.Contains("Cannot read properties of null", StringComparison.Ordinal) || text.Contains("Cannot read properties of undefined", StringComparison.Ordinal)) return "The script reads a field that is not in this message. Check the message, or guard the line with a check for empty values.";
        return null;
    }
    /// <summary>Quoted values in validation text ('M12345', "DOE") replaced by '***', for logs and for Viewers: they can be member ids or names.</summary>
    public static string MaskValues(string? text) => string.IsNullOrEmpty(text) ? text ?? "" : QuotedValue().Replace(text, m => m.Groups[1].Value + "***" + m.Groups[1].Value);
    [GeneratedRegex("(['\"])[^'\"\\r\\n]{1,99}\\1")]
    private static partial Regex QuotedValue();
    /// <summary>Replaces passwords, tokens and keys with ****: in URL user info, in query parameters and in "name=value" / "name: value" pairs.</summary>
    public static string Redact(string text)
    {
        if (string.IsNullOrEmpty(text)) return text ?? "";
        text = UserInfo().Replace(text, m => m.Groups[1].Value + "****@");
        text = SecretPair().Replace(text, m => m.Groups[1].Value + m.Groups[2].Value + "****");
        text = Bearer().Replace(text, m => m.Groups[1].Value + "****");
        return text;
    }
    private static void Field(StringBuilder sb, string name, string value) => sb.Append((name + ":").PadRight(16)).Append(value).Append('\n');
    private static string Flatten(string s) => s.Replace("\r", " ").Replace("\n", " ");
    private static string Cut(string s) => s.Length <= MaxLength ? s : s[..(MaxLength - 20)] + "\n... (shortened)";
    [GeneratedRegex(@"(?:HTTP(?: response code)?:?\s*|status(?: code)?:?\s*)([1-5]\d\d)\b", RegexOptions.IgnoreCase)]
    private static partial Regex HttpCode();
    [GeneratedRegex(@"(\w+://[^/\s:@]+:)[^@/\s]+@")]
    private static partial Regex UserInfo();
    [GeneratedRegex(@"(?i)\b((?:password|passwd|pwd|pass|secret|client_secret|token|access_token|refresh_token|id_token|api[_-]?key|apikey|key|sig|signature|auth|authorization|sas)\b)(\s*[=:]\s*""?)[^&\s""',;]+")]
    private static partial Regex SecretPair();
    [GeneratedRegex(@"(?i)(\b(?:Bearer|Basic)\s+)[A-Za-z0-9._~+/=-]{8,}")]
    private static partial Regex Bearer();
}
