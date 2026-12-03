using Engine.Core;
using MailKit;
using MailKit.Net.Imap;
using MailKit.Search;
using MailKit.Security;
using MimeKit;

namespace Engine.Runtime.Connectors;

/// <summary>
/// Email Reader (IMAP): reads a mailbox folder. Each e-mail becomes a message (its text body), or each attachment does
/// (as Base64, for PDF invoices and EDI files sent by mail). A mail is marked read, moved or deleted only after its
/// messages were stored.
/// </summary>
public sealed class EmailSource(ConnectorContext ctx) : PollingSource(ctx)
{
    internal static SecureSocketOptions Security(string s) => s.ToLowerInvariant() switch
    {
        "none" => SecureSocketOptions.None, "starttls" => SecureSocketOptions.StartTls, "ssl" => SecureSocketOptions.SslOnConnect, _ => SecureSocketOptions.Auto
    };

    internal static async Task<ImapClient> ConnectAsync(ConnectorConfig cfg, EngineOptions o, CancellationToken ct)
    {
        var host = cfg.Require("host");
        await NetworkGuard.EnsureAllowedAsync(host, o, ct);
        var client = new ImapClient { Timeout = 30000 };
        try
        {
            await client.ConnectAsync(host, cfg.GetInt("port", 993), Security(cfg.Get("security", "auto")), ct);
            await client.AuthenticateAsync(cfg.Require("username"), cfg.Get("password"), ct);
            return client;
        }
        catch { client.Dispose(); throw; }
    }

    protected override async Task PollAsync(MessageSink sink, CancellationToken ct)
    {
        var cfg = Ctx.Config;
        using var client = await ConnectAsync(cfg, Ctx.Options, ct);
        var folder = await client.GetFolderAsync(cfg.Get("folder", "INBOX"), ct);
        await folder.OpenAsync(FolderAccess.ReadWrite, ct);
        SearchQuery q = cfg.GetBool("unreadOnly", true) ? SearchQuery.NotSeen : SearchQuery.All;
        if (cfg.Get("fromContains") is { Length: > 0 } from) q = q.And(SearchQuery.FromContains(from));
        if (cfg.Get("subjectContains") is { Length: > 0 } subj) q = q.And(SearchQuery.SubjectContains(subj));
        var uids = (await folder.SearchAsync(q, ct)).Take(Math.Clamp(cfg.GetInt("maxPerPoll", 50), 1, 500)).ToList();
        var read = cfg.Get("read", "body");
        var after = cfg.Get("afterRead", "markRead");
        foreach (var uid in uids)
        {
            var mail = await folder.GetMessageAsync(uid, ct);
            var map = new Dictionary<string, string>
            {
                ["source"] = "email", ["from"] = mail.From.ToString(), ["to"] = mail.To.ToString(), ["subject"] = mail.Subject ?? "",
                ["date"] = mail.Date.UtcDateTime.ToString("o"), ["emailMessageId"] = mail.MessageId ?? ""
            };
            var key = "email|" + (mail.MessageId ?? $"{folder.UidValidity}:{uid.Id}");
            if (read is "body" or "both")
            {
                var body = mail.TextBody ?? mail.HtmlBody ?? "";
                // a message that fails is stored as an error, so the mail is still marked as read
                if (body.Length > 0 || read == "body") await sink(new InboundMessage(body, map, mail.MessageId, key + "|body"), ct);
            }
            if (read is "attachments" or "both")
            {
                var pattern = cfg.Get("attachmentPattern", "*");
                var i = 0;
                foreach (var part in mail.Attachments.OfType<MimePart>())
                {
                    var name = part.FileName ?? $"attachment{++i}";
                    if (!Glob.IsMatch(name, pattern)) continue;
                    using var ms = new MemoryStream();
                    await part.Content.DecodeToAsync(ms, ct);
                    var textual = cfg.Get("contentMode", "base64") == "text";
                    var content = textual ? System.Text.Encoding.UTF8.GetString(ms.ToArray()) : Convert.ToBase64String(ms.ToArray());
                    var amap = new Dictionary<string, string>(map) { ["filename"] = name, ["contentType"] = part.ContentType.MimeType };
                    await sink(new InboundMessage(content, amap, mail.MessageId, key + "|" + name), ct);
                }
            }
            switch (after)
            {
                case "delete": await folder.AddFlagsAsync(uid, MessageFlags.Deleted, true, ct); break;
                case "move":
                    var target = await client.GetFolderAsync(cfg.Get("moveTo", "Processed"), ct);
                    await folder.MoveToAsync(uid, target, ct); break;
                default: await folder.AddFlagsAsync(uid, MessageFlags.Seen, true, ct); break;
            }
        }
        if (after == "delete") await folder.ExpungeAsync(ct);
        await client.DisconnectAsync(true, ct);
    }
}
