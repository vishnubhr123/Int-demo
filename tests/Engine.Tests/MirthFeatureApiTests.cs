using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Engine.Api.Auth;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    private static Dictionary<string, string> S(params (string K, string V)[] kv) => kv.ToDictionary(x => x.K, x => x.V);

    [Fact]
    public async Task Channel_writer_sends_a_templated_message_and_the_channel_map_to_a_channel_reader()
    {
        var t = await NewTenantAsync();
        var readerName = UniqueName("reader");
        var reader = await CreateAndDeploy(t, new
        {
            name = readerName,
            config = new
            {
                source = new { type = "channel", settings = new Dictionary<string, string>() },
                destinations = new[] { new { name = "f", type = "file", settings = S(("directory", "cw-out"), ("fileName", "{{source.map.po}}.xml")) } }
            }
        });
        var writer = await CreateAndDeploy(t, new
        {
            name = UniqueName("writer"),
            config = new
            {
                source = new { type = "http", settings = S(("apiKey", "k-cw")) },
                transformer = new { language = "javascript", code = "channelMap.put('po', 'PO-77'); return msg;" },
                destinations = new[] { new { name = "to reader", type = "channel", settings = S(("targetChannel", readerName), ("template", "<wrap>{{content}}</wrap>")) } }
            }
        });
        var mid = await Send(writer, "k-cw", "<order/>");
        await WaitStatus(t, mid, "SENT");
        var file = TenantPath(t.TenantId, "cw-out/PO-77.xml");
        Assert.Equal("<wrap><order/></wrap>", await Eventually(async () => File.Exists(file) ? await File.ReadAllTextAsync(file) : null));
        var got = await Body(await t.Http.GetAsync($"/api/messages?channelId={reader}"));
        var map = JsonDocument.Parse(got.GetProperty("items")[0].GetProperty("sourceMap").GetString()!).RootElement;
        Assert.Equal(mid.ToString(), map.GetProperty("sourceMessageId").GetString());
        var cat = await Body(await t.Http.GetAsync("/api/connectors"));
        Assert.Contains(cat.EnumerateArray(), c => c.GetProperty("type").GetString() == "channel" && c.GetProperty("label").GetString() == "Channel Writer");
        Assert.Contains(cat.EnumerateArray(), c => c.GetProperty("type").GetString() == "channel" && c.GetProperty("label").GetString() == "Channel Reader");
    }

    [Fact]
    public async Task Destinations_that_wait_for_the_previous_one_are_sent_in_order_and_stop_when_it_fails()
    {
        var t = await NewTenantAsync();
        var ok = await CreateAndDeploy(t, new
        {
            name = UniqueName("chain"),
            config = new
            {
                source = new { type = "http", settings = S(("apiKey", "k-chain")) },
                destinations = new object[]
                {
                    new { name = "first", type = "file", settings = S(("directory", "chain-1"), ("fileName", "{{messageId}}.txt")) },
                    new { name = "second", type = "file", waitForPrevious = true, settings = S(("directory", "chain-2"), ("fileName", "{{messageId}}.txt")) },
                }
            }
        });
        var m1 = await Send(ok, "k-chain", "a");
        var d1 = await WaitStatus(t, m1, "SENT");
        var dests = d1.GetProperty("destinations").EnumerateArray().ToList();
        Assert.All(dests, d => Assert.Equal("SENT", d.GetProperty("status").GetString()));
        Assert.True(dests.Single(d => d.GetProperty("destinationName").GetString() == "second").GetProperty("sentAt").GetDateTime() >= dests.Single(d => d.GetProperty("destinationName").GetString() == "first").GetProperty("sentAt").GetDateTime());

        var port = FreePort();
        var bad = await CreateAndDeploy(t, new
        {
            name = UniqueName("chain-bad"),
            config = new
            {
                source = new { type = "http", settings = S(("apiKey", "k-chain2")) },
                destinations = new object[]
                {
                    new { name = "partner", type = "http", settings = S(("url", $"http://localhost:{port}/down"), ("timeoutSeconds", "2")) },
                    new { name = "archive", type = "file", waitForPrevious = true, settings = S(("directory", "chain-3")) },
                },
                maxRetries = 0, retryBackoffSeconds = 1
            }
        });
        var m2 = await Send(bad, "k-chain2", "b");
        var d2 = await WaitStatus(t, m2, "ERROR", 40);
        var archive = d2.GetProperty("destinations").EnumerateArray().Single(d => d.GetProperty("destinationName").GetString() == "archive");
        Assert.Equal("ERROR", archive.GetProperty("status").GetString());
        Assert.Contains("partner (an earlier destination) failed", archive.GetProperty("lastError").GetString());
        Assert.False(Directory.Exists(TenantPath(t.TenantId, "chain-3")) && Directory.GetFiles(TenantPath(t.TenantId, "chain-3")).Length > 0);
    }

    [Fact]
    public async Task Dependencies_are_started_first_history_can_be_reverted_and_a_channel_exports_and_imports()
    {
        var t = await NewTenantAsync();
        object Ch(string name, string[] deps) => new
        {
            name,
            config = new { source = new { type = "channel", settings = new Dictionary<string, string>() }, dependsOn = deps, destinations = new[] { new { name = "d", type = "script", settings = new Dictionary<string, string>() } } }
        };
        var a = UniqueName("dep-a"); var b = UniqueName("dep-b");
        var aId = (await Post(t.Http, "/api/channels", Ch(a, []), HttpStatusCode.Created)).GetProperty("id").GetGuid();
        var bId = (await Post(t.Http, "/api/channels", Ch(b, [a]), HttpStatusCode.Created)).GetProperty("id").GetGuid();
        var dep = await Post(t.Http, $"/api/channels/{bId}/deploy", new { });
        Assert.Equal("DEPLOYED", dep.GetProperty("state").GetString());
        Assert.Contains(a, dep.GetProperty("startedFirst").EnumerateArray().Select(x => x.GetString()));
        Assert.Equal("DEPLOYED", (await Body(await t.Http.GetAsync($"/api/channels/{aId}"))).GetProperty("state").GetProperty("state").GetString());

        // a circle is refused
        var c1 = UniqueName("circ-1"); var c2 = UniqueName("circ-2");
        var c1Id = (await Post(t.Http, "/api/channels", Ch(c1, [c2]), HttpStatusCode.Created)).GetProperty("id").GetGuid();
        await Post(t.Http, "/api/channels", Ch(c2, [c1]), HttpStatusCode.Created);
        var circ = await t.Http.PostAsync($"/api/channels/{c1Id}/deploy", null);
        Assert.Equal((HttpStatusCode)422, circ.StatusCode);
        Assert.Contains("circle", await circ.Content.ReadAsStringAsync());

        // history: change the channel, then go back to revision 1
        var http = (await Post(t.Http, "/api/channels", new { name = UniqueName("hist"), description = "v1", config = new { source = new { type = "http", settings = S(("apiKey", "secret-key-1")) }, destinations = new[] { new { name = "out", type = "file", settings = S(("directory", "hist-1")) } } } }, HttpStatusCode.Created)).GetProperty("id").GetGuid();
        var cur = await Body(await t.Http.GetAsync($"/api/channels/{http}"));
        var put = await t.Http.PutAsJsonAsync($"/api/channels/{http}", new { name = cur.GetProperty("name").GetString(), description = "v2", config = new { source = new { type = "http", settings = S(("apiKey", "********")) }, destinations = new[] { new { name = "out", type = "file", settings = S(("directory", "hist-2")) } } } });
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        var rev = await Post(t.Http, $"/api/channels/{http}/revert/1", new { });
        Assert.Equal(3, rev.GetProperty("revision").GetInt32());
        var after = await Body(await t.Http.GetAsync($"/api/channels/{http}"));
        Assert.Equal("hist-1", after.GetProperty("config").GetProperty("destinations")[0].GetProperty("settings").GetProperty("directory").GetString());

        // export (passwords masked) and import into another company
        var exp = await t.Http.GetAsync($"/api/channels/{http}/export");
        Assert.Equal("application/json", exp.Content.Headers.ContentType!.MediaType);
        var file = await Body(exp);
        Assert.Equal("nexbridge-channel", file.GetProperty("format").GetString());
        Assert.Equal("********", file.GetProperty("config").GetProperty("source").GetProperty("settings").GetProperty("apiKey").GetString());
        var other = await NewTenantAsync();
        var imp = await Post(other.Http, "/api/channels/import", file, HttpStatusCode.Created);
        Assert.Equal(1, imp.GetProperty("passwordsToEnter").GetInt32());
        var imp2 = await Post(other.Http, "/api/channels/import", file, HttpStatusCode.Created);
        Assert.EndsWith("(2)", imp2.GetProperty("name").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await other.Http.PostAsJsonAsync("/api/channels/import", new { format = "mirth" })).StatusCode);
    }

    [Fact]
    public async Task Two_step_sign_in_needs_a_fresh_code_and_an_admin_can_reset_it()
    {
        var t = await NewTenantAsync();
        var user = await SecondUserAsync(t);
        var setup = await Post(user.Http, "/api/auth/mfa/setup", new { });
        var secret = setup.GetProperty("secret").GetString()!;
        Assert.StartsWith("otpauth://totp/NexBridge:", setup.GetProperty("uri").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await user.Http.PostAsJsonAsync("/api/auth/mfa/enable", new { code = "000000" })).StatusCode);
        var step = DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 30;
        await Post(user.Http, "/api/auth/mfa/enable", new { code = Totp.Code(secret, step) });

        // the second user changed the temporary password at first sign-in (LoginAsync), so it is Pw now
        const string pw = Pw;
        var first = await NewClient().PostAsJsonAsync("/api/auth/login", new { email = user.Email, password = pw });
        Assert.Equal(HttpStatusCode.Unauthorized, first.StatusCode);
        Assert.True((await Body(first)).GetProperty("mfaRequired").GetBoolean());
        // the code used to switch it on was already used; the next one works once
        var next = Totp.Code(secret, step + 1);
        var reused = await NewClient().PostAsJsonAsync("/api/auth/login", new { email = user.Email, password = pw, code = Totp.Code(secret, step) });
        Assert.Equal(HttpStatusCode.Unauthorized, reused.StatusCode);
        var okLogin = await NewClient().PostAsJsonAsync("/api/auth/login", new { email = user.Email, password = pw, code = next });
        Assert.Equal(HttpStatusCode.OK, okLogin.StatusCode);
        Assert.True((await Body(okLogin)).GetProperty("user").GetProperty("mfaEnabled").GetBoolean());
        Assert.Equal(HttpStatusCode.Unauthorized, (await NewClient().PostAsJsonAsync("/api/auth/login", new { email = user.Email, password = pw, code = next })).StatusCode);

        var users = await Body(await t.Http.GetAsync("/api/users"));
        var uid = users.EnumerateArray().Single(u => u.GetProperty("email").GetString() == user.Email).GetProperty("id").GetGuid();
        Assert.True(users.EnumerateArray().Single(u => u.GetProperty("id").GetGuid() == uid).GetProperty("mfaEnabled").GetBoolean());
        await Post(t.Http, $"/api/users/{uid}/mfa/reset", new { });
        Assert.Equal(HttpStatusCode.OK, (await NewClient().PostAsJsonAsync("/api/auth/login", new { email = user.Email, password = pw })).StatusCode);
    }

    [Fact]
    public async Task Metadata_columns_are_searchable_and_batch_files_become_one_message_each()
    {
        var t = await NewTenantAsync();
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("meta"),
            config = new
            {
                source = new { type = "http", settings = S(("apiKey", "k-meta"), ("batchSplit", "hl7")) },
                metadata = new[] { new { name = "mrn", from = "raw", kind = "hl7", path = "PID.3.1" }, new { name = "event", from = "raw", kind = "hl7", path = "MSH.9.2" } },
                destinations = new[] { new { name = "d", type = "script", settings = new Dictionary<string, string>() } }
            }
        });
        var batch = "MSH|^~\\&|A|B|C|D|20260101||ADT^A01|1|P|2.5\rPID|1||MRN-501\rMSH|^~\\&|A|B|C|D|20260101||ADT^A08|2|P|2.5\rPID|1||MRN-502\r";
        await Send(id, "k-meta", batch);
        var all = await EventuallyV(async () => { var b = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}")); return b.GetProperty("total").GetInt32() == 2 ? b : (JsonElement?)null; });
        var found = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}&metaKey=mrn&metaValue=MRN-502"));
        Assert.Equal(1, found.GetProperty("total").GetInt32());
        var meta = JsonDocument.Parse(found.GetProperty("items")[0].GetProperty("metadata").GetString()!).RootElement;
        Assert.Equal("A08", meta.GetProperty("event").GetString());
        var srcMap = JsonDocument.Parse(found.GetProperty("items")[0].GetProperty("sourceMap").GetString()!).RootElement;
        Assert.Equal("2", srcMap.GetProperty("batchCount").GetString());
        _ = all;
    }

    [Fact]
    public async Task Email_reader_takes_attachments_from_a_mailbox()
    {
        var t = await NewTenantAsync();
        var box = $"nb{Guid.NewGuid():N}"[..14] + "@localhost";
#pragma warning disable SYSLIB0014 // only used to put a test mail into the local GreenMail server
        using (var smtp = new System.Net.Mail.SmtpClient("localhost", 3025))
        using (var mail = new System.Net.Mail.MailMessage("vendor@partner.test", box, "Invoice INV-55", "Please find the invoice attached."))
        {
            mail.Attachments.Add(new System.Net.Mail.Attachment(new MemoryStream(System.Text.Encoding.UTF8.GetBytes("ST*810*0001~BIG*20260101*INV-55~SE*3*0001~")), "INV-55.edi", "application/edi-x12"));
            mail.Attachments.Add(new System.Net.Mail.Attachment(new MemoryStream([1, 2, 3]), "logo.png", "image/png"));
            await smtp.SendMailAsync(mail);
        }
#pragma warning restore SYSLIB0014
        var imap = S(("host", "localhost"), ("port", "3143"), ("security", "none"), ("username", box), ("password", box), ("read", "attachments"), ("attachmentPattern", "*.edi"), ("contentMode", "text"), ("pollSeconds", "1"));
        var test = await TestConnection(t, "imap", imap, "source");
        Assert.True(test.GetProperty("ok").GetBoolean(), test.ToString());
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("imap"),
            config = new { source = new { type = "imap", settings = imap }, destinations = new[] { new { name = "f", type = "file", settings = S(("directory", "mail-in"), ("fileName", "{{source.filename}}")) } } }
        });
        var file = TenantPath(t.TenantId, "mail-in/INV-55.edi");
        Assert.Contains("BIG*20260101*INV-55", await Eventually(async () => File.Exists(file) ? await File.ReadAllTextAsync(file) : null, 30));
        await Task.Delay(2500);   // the next checks must not read the mail again (it is marked read)
        var msgs = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}"));
        Assert.Equal(1, msgs.GetProperty("total").GetInt32());
        var map = JsonDocument.Parse(msgs.GetProperty("items")[0].GetProperty("sourceMap").GetString()!).RootElement;
        Assert.Equal("Invoice INV-55", map.GetProperty("subject").GetString());
    }

    [Fact]
    public async Task Fhir_listener_creates_and_updates_resources_and_answers_with_operation_outcomes()
    {
        var t = await NewTenantAsync();
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("fhir-in"),
            config = new { source = new { type = "fhir", settings = S(("apiKey", "k-fhir"), ("resourceTypes", "Patient,Bundle")) }, destinations = new[] { new { name = "d", type = "script", settings = new Dictionary<string, string>() } } }
        });
        var c = NewClient();
        var meta = await c.GetAsync($"/fhir/{id}/metadata");
        Assert.Equal(HttpStatusCode.OK, meta.StatusCode);
        Assert.Equal("CapabilityStatement", (await Body(meta)).GetProperty("resourceType").GetString());
        HttpRequestMessage Req(HttpMethod m, string path, string body, string key = "k-fhir")
        {
            var r = new HttpRequestMessage(m, $"/fhir/{id}/{path}") { Content = new StringContent(body, System.Text.Encoding.UTF8, "application/fhir+json") };
            r.Headers.Add("X-Api-Key", key);
            return r;
        }
        var created = await c.SendAsync(Req(HttpMethod.Post, "Patient", """{"resourceType":"Patient","name":[{"family":"Lee"}]}"""));
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        Assert.Contains($"/fhir/{id}/Patient/", created.Headers.Location!.ToString());
        Assert.False(string.IsNullOrEmpty((await Body(created)).GetProperty("id").GetString()));
        // update of an id the server does not know yet creates it (FHIR: 201), a second update is 200
        var updated = await c.SendAsync(Req(HttpMethod.Put, "Patient/p-9", """{"resourceType":"Patient","id":"p-9"}"""));
        Assert.Equal(HttpStatusCode.Created, updated.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await c.SendAsync(Req(HttpMethod.Put, "Patient/p-9", """{"resourceType":"Patient","id":"p-9","active":true}"""))).StatusCode);
        var wrong = await c.SendAsync(Req(HttpMethod.Post, "Patient", """{"resourceType":"Observation"}"""));
        Assert.Equal(HttpStatusCode.BadRequest, wrong.StatusCode);
        Assert.Equal("OperationOutcome", (await Body(wrong)).GetProperty("resourceType").GetString());
        Assert.Equal((HttpStatusCode)422, (await c.SendAsync(Req(HttpMethod.Post, "Observation", """{"resourceType":"Observation"}"""))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.SendAsync(Req(HttpMethod.Post, "Patient", """{"resourceType":"Patient"}""", "bad"))).StatusCode);
        var msgs = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}"));
        Assert.Equal(3, msgs.GetProperty("total").GetInt32());
        Assert.Contains(msgs.GetProperty("items").EnumerateArray(), m => m.GetProperty("sourceMap").GetString()!.Contains("\"interaction\": \"update\""));
    }

    [Fact]
    public async Task Message_generator_sends_test_messages_through_a_running_channel()
    {
        var t = await NewTenantAsync();
        var id = (await Post(t.Http, "/api/channels", new { name = UniqueName("gen"), config = new { source = new { type = "http", settings = S(("apiKey", "k-gen")) }, destinations = new[] { new { name = "d", type = "script", settings = new Dictionary<string, string>() } } } }, HttpStatusCode.Created)).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.Conflict, (await t.Http.PostAsJsonAsync($"/api/channels/{id}/generate", new { kind = "hl7-adt", count = 2 })).StatusCode);
        await Post(t.Http, $"/api/channels/{id}/deploy", new { });
        var r = await Post(t.Http, $"/api/channels/{id}/generate", new { kind = "x12-850", count = 3 });
        Assert.Equal(3, r.GetProperty("results").GetArrayLength());
        Assert.StartsWith("ISA*", r.GetProperty("sample").GetString());
        await EventuallyV(async () => { var b = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}")); return b.GetProperty("total").GetInt32() == 3 ? b : (JsonElement?)null; });
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync($"/api/channels/{id}/generate", new { kind = "template", count = 1 })).StatusCode);
    }
}
