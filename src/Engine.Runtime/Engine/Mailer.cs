using Engine.Data;
using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;
namespace Engine.Runtime.Engine;

/// <summary>Sends e-mail with the server settings from the Settings page, or the Alerts:* settings when none are saved.</summary>
public sealed class Mailer(SettingsRepo settings, AlertOptions fallback)
{
    public async Task<bool> ConfiguredAsync(CancellationToken ct) => (await settings.ServerAsync(ct)).SmtpHost.Length > 0 || fallback.SmtpHost.Length > 0;

    public async Task SendAsync(IEnumerable<string> to, string subject, string body, CancellationToken ct)
    {
        var s = await settings.ServerAsync(ct);
        var (host, port, security, user, pass, from, timeout) = s.SmtpHost.Length > 0
            ? (s.SmtpHost, s.SmtpPort, s.SmtpSecurity, s.SmtpUser, s.SmtpPassword, s.SmtpFrom, s.SmtpTimeoutSeconds)
            : (fallback.SmtpHost, fallback.SmtpPort, fallback.Security, fallback.SmtpUser, fallback.SmtpPassword, fallback.From, 20);
        if (host.Length == 0) throw new InvalidOperationException("No mail server is set up. Enter it on the Settings page.");
        var m = new MimeMessage();
        m.From.Add(MailboxAddress.Parse(from.Length > 0 ? from : "nexbridge@localhost"));
        foreach (var t in to) m.To.Add(MailboxAddress.Parse(t));
        m.Subject = subject;
        m.Body = new TextPart("plain") { Text = body };
        using var smtp = new SmtpClient { Timeout = Math.Max(5, timeout) * 1000 };
        var tls = security.ToLowerInvariant() switch { "none" => SecureSocketOptions.None, "starttls" => SecureSocketOptions.StartTls, "ssl" => SecureSocketOptions.SslOnConnect, _ => SecureSocketOptions.Auto };
        await smtp.ConnectAsync(host, port, tls, ct);
        if (user.Length > 0) await smtp.AuthenticateAsync(user, pass, ct);
        await smtp.SendAsync(m, ct);
        await smtp.DisconnectAsync(true, ct);
    }
}