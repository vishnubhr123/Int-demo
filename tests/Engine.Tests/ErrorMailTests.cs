using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text;
using Engine.Core;
using Engine.Runtime.Engine;
using Engine.Runtime.Scripting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using MimeKit;

namespace Engine.Tests;

/// <summary>A tiny SMTP server for tests: accepts every mail and keeps it. Nothing leaves the machine.</summary>
public sealed class FakeSmtp : IAsyncDisposable
{
    private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
    private readonly CancellationTokenSource _stop = new();
    public ConcurrentQueue<MimeMessage> Mails { get; } = new();
    public int Port { get; }
    public FakeSmtp()
    {
        _listener.Start();
        Port = ((IPEndPoint)_listener.LocalEndpoint).Port;
        _ = Task.Run(AcceptAsync);
    }
    private async Task AcceptAsync()
    {
        while (!_stop.IsCancellationRequested)
        {
            TcpClient client;
            try { client = await _listener.AcceptTcpClientAsync(_stop.Token); } catch { return; }
            _ = Task.Run(() => ServeAsync(client));
        }
    }
    private async Task ServeAsync(TcpClient client)
    {
        using var _ = client;
        var stream = client.GetStream();
        using var reader = new StreamReader(stream, Encoding.ASCII);
        await using var writer = new StreamWriter(stream, Encoding.ASCII) { NewLine = "\r\n", AutoFlush = true };
        await writer.WriteLineAsync("220 localhost fake SMTP");
        while (await reader.ReadLineAsync() is { } line)
        {
            var cmd = line.Length >= 4 ? line[..4].ToUpperInvariant() : line.ToUpperInvariant();
            switch (cmd)
            {
                case "EHLO": await writer.WriteLineAsync("250-localhost"); await writer.WriteLineAsync("250 8BITMIME"); break;
                case "HELO": case "MAIL": case "RCPT": case "RSET": case "NOOP": await writer.WriteLineAsync("250 OK"); break;
                case "DATA":
                    await writer.WriteLineAsync("354 go ahead");
                    var sb = new StringBuilder();
                    while (await reader.ReadLineAsync() is { } d && d != ".") sb.Append(d.StartsWith("..", StringComparison.Ordinal) ? d[1..] : d).Append("\r\n");
                    Mails.Enqueue(MimeMessage.Load(new MemoryStream(Encoding.UTF8.GetBytes(sb.ToString()))));
                    await writer.WriteLineAsync("250 queued");
                    break;
                case "QUIT": await writer.WriteLineAsync("221 bye"); return;
                default: await writer.WriteLineAsync("250 OK"); break;
            }
        }
    }
    public async Task<MimeMessage> NextAsync(Func<MimeMessage, bool>? match = null, int seconds = 20)
    {
        var until = DateTime.UtcNow.AddSeconds(seconds);
        while (DateTime.UtcNow < until)
        {
            var hit = Mails.FirstOrDefault(m => match is null || match(m));
            if (hit is not null) return hit;
            await Task.Delay(100);
        }
        throw new TimeoutException("No e-mail arrived. Mails seen: " + string.Join(" | ", Mails.Select(m => m.Subject)));
    }
    public ValueTask DisposeAsync() { _stop.Cancel(); _listener.Stop(); return ValueTask.CompletedTask; }
}

public class ScriptErrorReportTests
{
    private static ScriptRunner Runner() => new(new EngineOptions(), NullLogger<ScriptRunner>.Instance);

    [Fact]
    public async Task A_script_error_reports_the_line_in_the_users_script_and_the_function_frames()
    {
        const string code = "var conn = {};\n" +
                            "function apiRequestFn() {\n" +
                            "    var u = 'https://partner.example.com/api/po/1/shipment?token=abc123secret';\n" +
                            "    throw new Error('Server returned HTTP response code: 401 for URL: ' + u);\n" +
                            "}\n" +
                            "function doScript() { return apiRequestFn(); }\n" +
                            "doScript();";
        var ex = await Assert.ThrowsAsync<ScriptException>(() => Runner().TransformAsync(new ScriptConfig { Language = "mirth", Code = code, InType = "RAW" }, new ScriptContext { Msg = "x" }, default));
        Assert.Equal(4, ex.ScriptLine);
        Assert.Equal([("apiRequestFn", 4), ("doScript", 6), ("", 7)], ex.Frames);
        ex.Connector = "Send xml"; ex.ScriptSource = "JavaScript Writer";
        var report = ErrorReport.ForScript("Inbound_856_Sender", ex);
        Assert.StartsWith("JavaScript error: Server returned HTTP response code: 401", report);
        Assert.Contains("CHANNEL:        Inbound_856_Sender", report);
        Assert.Contains("CONNECTOR:      Send xml", report);
        Assert.Contains("SCRIPT SOURCE:  JavaScript Writer", report);
        Assert.Contains("4: >>     throw new Error(", report);              // the failing line is marked in the source code excerpt
        Assert.Contains("LINE NUMBER:    4", report);
        Assert.Contains("    at Send xml JavaScript Writer:4 (apiRequestFn)", report);
        Assert.Contains("    at Send xml JavaScript Writer:6 (doScript)", report);
        Assert.Contains("token=****", report);                              // the token is not in the report
        Assert.DoesNotContain("abc123secret", report);
        Assert.Contains("WHAT TO CHECK:  The partner refused the credentials (HTTP 401)", report);
    }

    [Fact]
    public async Task A_failing_host_call_gets_a_line_number_and_can_be_caught_by_the_script_like_in_Mirth()
    {
        var dir = Path.Combine(Path.GetTempPath(), "nb-err-" + Guid.NewGuid().ToString("N")[..8]);
        var opts = new EngineOptions { DataRoot = dir };
        var runner = new ScriptRunner(opts, NullLogger<ScriptRunner>.Instance);
        var ctx = new ScriptContext { Msg = "x", TenantId = Guid.NewGuid() };
        var ex = await Assert.ThrowsAsync<ScriptException>(() => runner.TransformAsync(new ScriptConfig { Language = "mirth", Code = "var a = 1;\nvar t = FileUtil.read('missing/none.txt');\nreturn t;", InType = "RAW" }, ctx, default));
        Assert.Equal(2, ex.ScriptLine);
        // try/catch in the script sees the error (Mirth scripts often wrap HTTP calls this way)
        var ok = await runner.TransformAsync(new ScriptConfig { Language = "mirth", Code = "try { FileUtil.read('missing/none.txt'); } catch (e) { return 'caught'; }", InType = "RAW" }, ctx, default);
        Assert.Equal("caught", ok);
    }

    [Fact]
    public void Delivery_report_has_target_attempts_and_hint_without_secrets()
    {
        var d = new DestinationConfig { Name = "Partner API", Type = "http", Settings = new() { ["url"] = "https://user:pw123@api.example.com/in?api_key=k-999" } };
        var r = ErrorReport.ForDelivery("Orders", d.Name, d.Type, ErrorReport.Target(d), 4, 4, true, new HttpRequestException("HTTP 401 Unauthorized"));
        Assert.Contains("CONNECTOR:      Partner API", r);
        Assert.Contains("CONNECTOR TYPE: http", r);
        Assert.Contains("TARGET:         https://user:****@api.example.com/in?api_key=****", r);
        Assert.Contains("ATTEMPT:        4 of 4 (no more retries", r);
        Assert.Contains("WHAT TO CHECK:", r);
        Assert.DoesNotContain("pw123", r);
        Assert.DoesNotContain("k-999", r);
        Assert.Equal("HTTP 401 Unauthorized", ErrorReport.Summary(r));
    }

    [Fact]
    public void Values_in_validation_text_are_masked_for_logs_and_viewers()
    {
        var text = "Error in 837 0001: NM109 Subscriber Identifier: code 'M12345' is not used in this guide here. (segment #12 NM1) [loop 2000A/2000B/2010BA/NM1]";
        var masked = ErrorReport.MaskValues(text);
        Assert.DoesNotContain("M12345", masked);
        Assert.Contains("code '***'", masked);
        Assert.Contains("[loop 2000A/2000B/2010BA/NM1]", masked);   // where it is wrong stays visible
    }

    [Fact]
    public void Templates_fill_Mirth_variables_and_drop_empty_labelled_lines()
    {
        var vars = new Dictionary<string, string> { ["channelName"] = "Inbound_856_Sender", ["fileName"] = "", ["date"] = "Dec 8, 2026, 8:08:14 AM", ["error"] = "boom" };
        var text = AlertService.Render("Prod - Error: ${channelName} - ${date}\nFILE:   ${fileName}\n{{error}}\n${unknown}", vars);
        Assert.Equal("Prod - Error: Inbound_856_Sender - Dec 8, 2026, 8:08:14 AM\nboom\n${unknown}", text);
    }
    internal const string MirthAlertXml = """
        <list>
          <alertModel version="4.1.0">
            <id>9a7b</id><name>Supplier Errors</name><enabled>true</enabled>
            <trigger class="defaultTrigger" version="4.1.0">
              <alertChannels version="4.1.0">
                <newChannelSource>false</newChannelSource><newChannelDestination>false</newChannelDestination>
                <enabledChannels><string>11111111-aaaa-bbbb-cccc-000000000856</string></enabledChannels><disabledChannels/><partialChannels/>
              </alertChannels>
              <errorEventTypes><errorEventType>ANY</errorEventType></errorEventTypes><regex></regex>
            </trigger>
            <actionGroups><alertActionGroup>
              <actions>
                <alertAction><protocol>Email</protocol><recipient>errors@hospital.test</recipient></alertAction>
                <alertAction><protocol>Email</protocol><recipient>vishnu@hospital.test, kuldeep@hospital.test</recipient></alertAction>
                <alertAction><protocol>User</protocol><recipient>7</recipient></alertAction>
              </actions>
              <subject>Mirth Prod Server 4.1 - Error: ${channelName} - ${date}</subject>
              <template>Error Messsage - $systemTime
        ========================
        $!{error}</template>
            </alertActionGroup></actionGroups>
            <properties/>
          </alertModel>
        </list>
        """;

    [Fact]
    public void Mirth_alerts_become_error_mail_alerts_with_their_recipients_subject_and_template()
    {
        var a = Engine.Runtime.Migration.MirthAlertImporter.Parse(MirthAlertXml).Single();
        Assert.Equal("Supplier Errors", a.Name);
        Assert.True(a.Enabled);
        Assert.Equal(["11111111-aaaa-bbbb-cccc-000000000856"], a.ChannelIds);
        Assert.Equal(["errors@hospital.test", "vishnu@hospital.test", "kuldeep@hospital.test"], a.Emails);
        Assert.Equal("Mirth Prod Server 4.1 - Error: ${channelName} - ${date}", a.Subject);
        Assert.StartsWith("Error Messsage - ${systemTime}", a.Template);
        Assert.EndsWith("${error}", a.Template);
        Assert.Contains(a.Warnings, w => w.Contains("Mirth user 7"));
        Assert.Throws<FormatException>(() => Engine.Runtime.Migration.MirthAlertImporter.Parse("<list/>"));
    }
}

public partial class ApiIntegrationTests
{
    [Fact]
    public async Task Importing_a_Mirth_alert_after_its_channel_creates_a_per_error_mail_alert_on_that_channel()
    {
        var t = await NewTenantAsync();
        const string channelXml = """
            <channel version="4.1.0"><id>11111111-aaaa-bbbb-cccc-000000000856</id><name>Inbound_856_Sender</name><description></description>
              <sourceConnector version="4.1.0"><name>sourceConnector</name><properties class="com.mirth.connect.connectors.vm.VmReceiverProperties" version="4.1.0"></properties><transportName>Channel Reader</transportName><mode>SOURCE</mode><enabled>true</enabled></sourceConnector>
              <destinationConnectors><connector version="4.1.0"><name>Send xml</name><properties class="com.mirth.connect.connectors.js.JavaScriptDispatcherProperties" version="4.1.0"><script>return;</script></properties><transportName>JavaScript Writer</transportName><mode>DESTINATION</mode><enabled>true</enabled></connector></destinationConnectors>
            </channel>
            """;
        // before the channel exists the alert is kept switched off, with a reason
        var early = await Post(t.Http, "/api/import/mirth-alerts", new { xml = ScriptErrorReportTests.MirthAlertXml, create = false });
        Assert.Contains(early.GetProperty("alerts")[0].GetProperty("warnings").EnumerateArray(), w => w.GetString()!.Contains("has not been imported yet"));
        var imported = await Post(t.Http, "/api/import/mirth", new { xml = channelXml, create = true });
        var chId = imported.GetProperty("created")[0].GetProperty("id").GetGuid();
        var r = await Post(t.Http, "/api/import/mirth-alerts", new { xml = ScriptErrorReportTests.MirthAlertXml, create = true });
        var created = r.GetProperty("alerts")[0].GetProperty("created")[0];
        Assert.True(created.GetProperty("enabled").GetBoolean());
        var rule = (await Body(await t.Http.GetAsync("/api/alerts"))).EnumerateArray().Single(x => x.GetProperty("id").GetGuid() == created.GetProperty("id").GetGuid());
        Assert.Equal(chId, rule.GetProperty("channelId").GetGuid());
        Assert.True(rule.GetProperty("eachError").GetBoolean());
        Assert.Equal("errors@hospital.test, vishnu@hospital.test, kuldeep@hospital.test", rule.GetProperty("emails").GetString());
        Assert.Equal("Mirth Prod Server 4.1 - Error: ${channelName} - ${date}", rule.GetProperty("emailSubject").GetString());
    }
}

public partial class ApiIntegrationTests
{
    private async Task<HttpClient> MailServerAsync(int port, string serverName = "Mirth Prod Server 4.1")
    {
        var super = await SuperAsync();
        var put = await super.PutAsJsonAsync("/api/settings/server", new { environmentName = "", environmentColor = "#0f7b4f", autoLogoutMinutes = 0, loginNotice = "", requireConsent = false, smtpHost = "127.0.0.1", smtpPort = port, smtpSecurity = "none", smtpUser = "", smtpPassword = "", smtpFrom = "notifications@nexbridge.test", smtpTimeoutSeconds = 10, serverName, consoleUrl = "https://nexbridge.example.com" });
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        return super;
    }
    private static Task ClearMailServerAsync(HttpClient super) => super.PutAsJsonAsync("/api/settings/server", new { environmentName = "", environmentColor = "#0f7b4f", autoLogoutMinutes = 0, loginNotice = "", requireConsent = false, smtpPort = 587, smtpTimeoutSeconds = 20 });

    [Fact]
    public async Task Each_error_is_mailed_once_with_the_full_Mirth_style_report_and_the_message_attached()
    {
        await using var smtp = new FakeSmtp();
        var super = await MailServerAsync(smtp.Port);
        try
        {
            var t = await NewTenantAsync();
            var channel = UniqueName("Inbound_856_Sender");
            const string writer = "var url = 'https://partner.example.com/api/purchase-orders/' + msg + '/shipment?access_token=s3cr3t';\n" +
                                  "function apiRequestFn() {\n" +
                                  "    logger.info('posting');\n" +
                                  "    throw new Error('Server returned HTTP response code: 401 for URL: ' + url);\n" +
                                  "}\n" +
                                  "apiRequestFn();";
            var chId = await CreateAndDeploy(t, new
            {
                name = channel,
                config = new
                {
                    source = new { type = "channel", settings = new Dictionary<string, string>() },
                    destinations = new[] { new { name = "Send xml", type = "script", settings = new Dictionary<string, string>(), transformer = new { language = "mirth", code = writer, inType = "RAW" } } }
                }
            });
            var rule = await Post(t.Http, "/api/alerts", new
            {
                name = "Errors by mail", kind = "errors", channelId = chId, threshold = 1, windowMinutes = 60, cooldownMinutes = 60, enabled = true,
                emails = "errors@hospital.test", eachError = true, attachMessage = true, errorMatch = "401|refused"
            }, HttpStatusCode.Created);
            Assert.True(rule.GetProperty("eachError").GetBoolean());

            var sent = await Post(t.Http, $"/api/channels/{chId}/send", new { content = "EFHS-00709", sourceMap = new Dictionary<string, string> { ["originalFilename"] = "ASN_0001.xml" } });
            var mid = sent.GetProperty("messageId").GetGuid();
            // the message keeps the full report, so the message browser shows the same detail as the e-mail
            var msg = await Body(await t.Http.GetAsync($"/api/messages/{mid}"));
            var stored = msg.GetProperty("message").GetProperty("error").GetString()!;
            Assert.Contains("SCRIPT SOURCE:  JavaScript Writer", stored);
            Assert.Contains("LINE NUMBER:    4", stored);

            await f.Services.GetRequiredService<AlertService>().EvaluateAllAsync(DateTime.UtcNow, default);
            var mail = await smtp.NextAsync(m => m.Subject.Contains(channel));
            Assert.StartsWith("Mirth Prod Server 4.1 - Error: " + channel + " - ", mail.Subject);
            Assert.Equal("errors@hospital.test", mail.To.Mailboxes.Single().Address);
            var body = mail.TextBody;
            Assert.Contains($"Error Message - {mid}", body);
            Assert.Contains("CONNECTOR:      Send xml", body);
            Assert.Contains("ERROR TYPE:     Destination connector (JavaScript Writer)", body);
            Assert.Contains("FILE:           ASN_0001.xml", body);
            Assert.Contains($"OPEN:           https://nexbridge.example.com/messages?channel={chId}&message={mid}", body);
            Assert.Contains("SOURCE CODE:", body);
            Assert.Contains("4: >>     throw new Error(", body);
            Assert.Contains("DETAILS:        Server returned HTTP response code: 401 for URL: https://partner.example.com/api/purchase-orders/EFHS-00709/shipment?access_token=****", body);
            Assert.Contains("    at Send xml JavaScript Writer:4 (apiRequestFn)", body);
            Assert.Contains("WHAT TO CHECK:", body);
            Assert.DoesNotContain("s3cr3t", body);
            Assert.Contains("<pre", mail.HtmlBody);                       // Outlook keeps the layout
            var file = mail.Attachments.OfType<MimePart>().Single();
            Assert.StartsWith("message-", file.FileName);
            using (var ms = new MemoryStream()) { file.Content.DecodeTo(ms); Assert.Equal("EFHS-00709", Encoding.UTF8.GetString(ms.ToArray())); }

            // the next round sends nothing new: each error is mailed once
            await f.Services.GetRequiredService<AlertService>().EvaluateAllAsync(DateTime.UtcNow, default);
            await Task.Delay(500);
            Assert.Single(smtp.Mails, m => m.Subject.Contains(channel));
            var events = await Body(await t.Http.GetAsync("/api/alerts/events"));
            Assert.Contains(events.EnumerateArray(), e => e.GetProperty("message").GetString()!.Contains(mid.ToString()) && e.GetProperty("delivered").GetString()!.Contains("email ok"));

            // the preview shows the e-mail for the latest real error, before anyone saves the rule
            var preview = await Post(t.Http, "/api/alerts/error-preview", new { name = "x", kind = "errors", channelId = chId, threshold = 1, windowMinutes = 60, cooldownMinutes = 60, enabled = true, emailSubject = "PROD ${channelName} ${connectorName}" });
            Assert.Equal($"PROD {channel} Send xml", preview.GetProperty("subject").GetString());
            Assert.Contains("LINE NUMBER:", preview.GetProperty("body").GetString());
            Assert.Contains("connectorName", preview.GetProperty("variables").EnumerateArray().Select(v => v.GetString()));
            // a bad regular expression is refused with a reason
            var bad = await t.Http.PostAsJsonAsync("/api/alerts", new { name = "bad", kind = "errors", threshold = 1, windowMinutes = 60, cooldownMinutes = 60, enabled = true, eachError = true, errorMatch = "(" });
            Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        }
        finally { await ClearMailServerAsync(super); }
    }

    [Fact]
    public async Task Email_destination_mails_each_file_as_an_attachment_with_its_original_name_using_the_server_mail_settings()
    {
        await using var smtp = new FakeSmtp();
        var super = await MailServerAsync(smtp.Port);
        try
        {
            var t = await NewTenantAsync();
            var chId = await CreateAndDeploy(t, new
            {
                name = UniqueName("mail-files"),
                config = new
                {
                    source = new { type = "channel", settings = new Dictionary<string, string>() },
                    destinations = new[]
                    {
                        new { name = "Mail to buyer", type = "smtp", settings = new Dictionary<string, string>
                        {
                            ["to"] = "buyer@partner.test", ["cc"] = "ap@partner.test", ["subject"] = "Invoice {{filename}}",
                            ["body"] = "Attached: {{filename}}", ["attachAs"] = "{{filename}}", ["attachContent"] = "base64"
                        } }
                    }
                }
            });
            var pdf = new byte[] { 0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34, 0x0A, 0x00, 0xFF };
            await Post(t.Http, $"/api/channels/{chId}/send", new { content = Convert.ToBase64String(pdf), sourceMap = new Dictionary<string, string> { ["originalFilename"] = "INV-7781.pdf" } });
            var mail = await smtp.NextAsync(m => m.Subject == "Invoice INV-7781.pdf");
            Assert.Equal("notifications@nexbridge.test", mail.From.Mailboxes.Single().Address);   // From of the Settings page
            Assert.Equal("ap@partner.test", mail.Cc.Mailboxes.Single().Address);
            Assert.Equal("Attached: INV-7781.pdf", mail.TextBody.Trim());
            var part = mail.Attachments.OfType<MimePart>().Single();
            Assert.Equal("INV-7781.pdf", part.FileName);
            using var ms = new MemoryStream();
            part.Content.DecodeTo(ms);
            Assert.Equal(pdf, ms.ToArray());                                       // the original bytes, not Base64 text
        }
        finally { await ClearMailServerAsync(super); }
    }
}
