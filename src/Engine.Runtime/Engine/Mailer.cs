using Engine.Data;
using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;
namespace Engine.Runtime.Engine;

/// <summary>Sends e-mail with the server settings from the Settings page, or the Alerts:* settings when none are saved.</summary>
public sealed class Mailer(SettingsRepo settings, AlertOptions fallback)
{
    /// <summary>The server's mailer, for e-mail destinations that use the mail server from the Settings page. Set at start-up.</summary>
    public static Mailer? Server { get; set; }
    public async Task<bool> ConfiguredAsync(CancellationToken ct) => (await settings.ServerAsync(ct)).SmtpHost.Length > 0 || fallback.SmtpHost.Length > 0;

    public Task SendAsync(IEnumerable<string> to, string subject, string body, CancellationToken ct) => SendAsync(to, subject, body, [], ct);
    /// <summary>
    /// Sends plain text plus an HTML copy in a pre block, so mail programs such as Outlook keep the line breaks and the
    /// column layout of error reports. Attachments are (file name, bytes).
    /// </summary>
    public async Task SendAsync(IEnumerable<string> to, string subject, string body, IReadOnlyList<(string Name, byte[] Content)> attachments, CancellationToken ct)
    {
        var m = new MimeMessage();
        foreach (var t in to) m.To.Add(MailboxAddress.Parse(t));
        m.Subject = subject.Replace('\r', ' ').Replace('\n', ' ');
        var b = new BodyBuilder
        {
            TextBody = body,
            HtmlBody = "<html><body><pre style=\"font-family:Consolas,'Courier New',monospace;font-size:13px;white-space:pre-wrap\">" + System.Net.WebUtility.HtmlEncode(body) + "</pre></body></html>"
        };
        foreach (var (name, content) in attachments) b.Attachments.Add(name, content);
        m.Body = b.ToMessageBody();
        await SendMimeAsync(m, ct);
    }
    /// <summary>Sends a ready message with the server settings. An empty From gets the server's From address.</summary>
    public async Task SendMimeAsync(MimeMessage m, CancellationToken ct)
    {
        var s = await settings.ServerAsync(ct);
        var (host, port, security, user, pass, from, timeout) = s.SmtpHost.Length > 0
            ? (s.SmtpHost, s.SmtpPort, s.SmtpSecurity, s.SmtpUser, s.SmtpPassword, s.SmtpFrom, s.SmtpTimeoutSeconds)
            : (fallback.SmtpHost, fallback.SmtpPort, fallback.Security, fallback.SmtpUser, fallback.SmtpPassword, fallback.From, 20);
        if (host.Length == 0) throw new InvalidOperationException("No mail server is set up. Enter it on the Settings page.");
        if (m.From.Count == 0) m.From.Add(MailboxAddress.Parse(from.Length > 0 ? from : "nexbridge@localhost"));
        using var smtp = new SmtpClient { Timeout = Math.Max(5, timeout) * 1000 };
        var tls = security.ToLowerInvariant() switch { "none" => SecureSocketOptions.None, "starttls" => SecureSocketOptions.StartTls, "ssl" => SecureSocketOptions.SslOnConnect, _ => SecureSocketOptions.Auto };
        await smtp.ConnectAsync(host, port, tls, ct);
        if (user.Length > 0) await smtp.AuthenticateAsync(user, pass, ct);
        await smtp.SendAsync(m, ct);
        await smtp.DisconnectAsync(true, ct);
    }
}
/// <summary>Makes the server's mailer available to e-mail destinations when the server starts.</summary>
public sealed class MailerInit(Mailer mailer) : Microsoft.Extensions.Hosting.IHostedService
{
    public Task StartAsync(CancellationToken ct) { Mailer.Server = mailer; return Task.CompletedTask; }
    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;
}
