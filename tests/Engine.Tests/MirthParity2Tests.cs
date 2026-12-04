using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using Dapper;
using Engine.Data;
using Engine.Runtime.Connectors;
using Engine.Runtime.Engine;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Tests;

/// <summary>Respond from a destination, response transformers, attachment handler, ASTM, alert groups and escalation, certificate store, FHIR read/search, user colour.</summary>
public partial class ApiIntegrationTests
{
    /// <summary>A small web server that answers every request with the given body and records what it got.</summary>
    private static (HttpListener Listener, int Port, List<string> Got, Task Serve) Partner(string answer, string contentType = "application/json")
    {
        var l = new HttpListener();
        var port = FreePort();
        l.Prefixes.Add($"http://localhost:{port}/");
        l.Start();
        var got = new List<string>();
        var serve = Task.Run(async () =>
        {
            while (l.IsListening)
            {
                HttpListenerContext c;
                try { c = await l.GetContextAsync(); } catch { break; }
                using (var sr = new StreamReader(c.Request.InputStream)) { var t = await sr.ReadToEndAsync(); lock (got) got.Add(t); }
                var b = Encoding.UTF8.GetBytes(answer);
                c.Response.ContentType = contentType;
                c.Response.StatusCode = 200;
                await c.Response.OutputStream.WriteAsync(b);
                c.Response.Close();
            }
        });
        return (l, port, got, serve);
    }

    [Fact]
    public async Task Source_replies_with_what_a_destination_answered_after_its_response_transformer()
    {
        var t = await NewTenantAsync();
        var (l, port, got, serve) = Partner("""{"status":"accepted","ref":"R-77"}""");
        try
        {
            var id = await CreateAndDeploy(t, new
            {
                name = UniqueName("respond"),
                config = new
                {
                    source = new { type = "http", settings = S(("apiKey", "k-resp"), ("respondFrom", "partner"), ("responseTimeoutSeconds", "20")) },
                    destinations = new object[]
                    {
                        new { name = "archive", type = "script", settings = new Dictionary<string, string>() },
                        new { name = "partner", type = "http", settings = S(("url", $"http://localhost:{port}/orders")), responseTransformer = new { language = "javascript", code = "var o = JSON.parse(msg); return 'ref=' + o.ref;" } },
                    }
                }
            });
            var req = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{id}") { Content = new StringContent("""{"order":1}""") };
            req.Headers.Add("X-Api-Key", "k-resp");
            var r = await NewClient().SendAsync(req);
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            Assert.Equal("ref=R-77", await r.Content.ReadAsStringAsync());
            var mid = Guid.Parse(r.Headers.GetValues("X-Message-Id").Single());
            var d = await WaitStatus(t, mid, "SENT");
            var partner = d.GetProperty("destinations").EnumerateArray().Single(x => x.GetProperty("destinationName").GetString() == "partner");
            Assert.Equal("ref=R-77", partner.GetProperty("response").GetString());
            lock (got) Assert.Contains("{\"order\":1}", got);

            // a response transformer that throws fails the delivery; the caller is told
            var bad = await CreateAndDeploy(t, new
            {
                name = UniqueName("respond-bad"),
                config = new
                {
                    source = new { type = "http", settings = S(("apiKey", "k-resp2"), ("respondFrom", "partner")) },
                    destinations = new object[] { new { name = "partner", type = "http", settings = S(("url", $"http://localhost:{port}/x")), responseTransformer = new { language = "javascript", code = "throw 'partner refused';" } } },
                    maxRetries = 0, retryBackoffSeconds = 1
                }
            });
            var req2 = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{bad}") { Content = new StringContent("x") };
            req2.Headers.Add("X-Api-Key", "k-resp2");
            var r2 = await NewClient().SendAsync(req2);
            Assert.Equal(HttpStatusCode.BadGateway, r2.StatusCode);
            Assert.Contains("partner refused", await r2.Content.ReadAsStringAsync());

            // a name that is not a destination is refused when saving
            var wrong = await t.Http.PostAsJsonAsync("/api/channels", new { name = UniqueName("respond-wrong"), config = new { source = new { type = "http", settings = S(("apiKey", "k"), ("respondFrom", "nobody")) }, destinations = new[] { new { name = "d", type = "script", settings = new Dictionary<string, string>() } } } });
            Assert.Equal(HttpStatusCode.BadRequest, wrong.StatusCode);
        }
        finally { l.Stop(); await serve; }
    }

    [Fact]
    public async Task Attachments_are_kept_apart_from_the_message_and_put_back_when_sending()
    {
        var t = await NewTenantAsync();
        var pdf = Convert.ToBase64String(Encoding.ASCII.GetBytes("%PDF-1.4\n" + new string('x', 200)));
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("attach"),
            config = new
            {
                source = new { type = "http", settings = S(("apiKey", "k-att")) },
                attachments = new { mode = "hl7", minLength = 50, mimeType = "application/octet-stream" },
                destinations = new object[]
                {
                    new { name = "full", type = "file", settings = S(("directory", "att-full"), ("fileName", "{{messageId}}.hl7")) },
                    new { name = "tokens", type = "file", reattach = false, settings = S(("directory", "att-tok"), ("fileName", "{{messageId}}.hl7")) },
                }
            }
        });
        var hl7 = $"MSH|^~\\&|LAB|H|EMR|H|20260101||ORU^R01|9|P|2.5\rPID|1||MRN-1\rOBX|1|ED|PDF^Report||LAB^application^pdf^Base64^{pdf}||||||F\r";
        var mid = await Send(id, "k-att", hl7);
        var d = await WaitStatus(t, mid, "SENT");
        Assert.Contains("${ATTACH:", d.GetProperty("raw").GetString());
        Assert.DoesNotContain(pdf, d.GetProperty("raw").GetString());
        var att = d.GetProperty("attachments").EnumerateArray().Single();
        Assert.Equal("application/pdf", att.GetProperty("mimeType").GetString());
        var full = await File.ReadAllTextAsync(TenantPath(t.TenantId, $"att-full/{mid:N}.hl7"));
        Assert.Contains(pdf, full);
        var tok = await File.ReadAllTextAsync(TenantPath(t.TenantId, $"att-tok/{mid:N}.hl7"));
        Assert.Contains("${ATTACH:", tok);
        var file = await t.Http.GetAsync($"/api/attachments/{att.GetProperty("id").GetGuid()}");
        Assert.Equal(HttpStatusCode.OK, file.StatusCode);
        Assert.Equal("application/pdf", file.Content.Headers.ContentType!.MediaType);
        Assert.StartsWith("%PDF-1.4", Encoding.ASCII.GetString(await file.Content.ReadAsByteArrayAsync()));
        // another company cannot open it
        var other = await NewTenantAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await other.Http.GetAsync($"/api/attachments/{att.GetProperty("id").GetGuid()}")).StatusCode);
    }

    [Fact]
    public async Task Astm_listener_takes_lab_results_and_astm_sender_delivers_orders()
    {
        var t = await NewTenantAsync();
        var port = FreePort();
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("astm-in"),
            config = new
            {
                source = new { type = "astm", settings = S(("port", port.ToString())) },
                destinations = new[] { new { name = "f", type = "file", settings = S(("directory", "astm-in"), ("fileName", "{{messageId}}.txt")) } }
            }
        });
        var longResult = "R|1|^^^GLU|" + new string('9', 300) + "|mg/dL";
        var records = "H|\\^&|||Analyser\rP|1||PAT-1\rO|1|SPEC-1||^^^GLU\r" + longResult + "\rL|1|N";
        using (var c = new TcpClient())
        {
            await c.ConnectAsync(IPAddress.Loopback, port);
            await Astm.SendAsync(c.GetStream(), records, TimeSpan.FromSeconds(5), default);
        }
        var msgs = await EventuallyV(async () => { var b = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}")); return b.GetProperty("total").GetInt32() == 1 ? b : (JsonElement?)null; });
        var mid = msgs.GetProperty("items")[0].GetProperty("id").GetGuid();
        var d = await WaitStatus(t, mid, "SENT");
        Assert.Equal(records, d.GetProperty("raw").GetString());

        // sender: an instrument (here a listener in the test) receives the order
        var lis = new TcpListener(IPAddress.Loopback, 0);
        lis.Start();
        var lport = ((IPEndPoint)lis.LocalEndpoint).Port;
        var receive = Task.Run(async () =>
        {
            using var c = await lis.AcceptTcpClientAsync();
            return await Astm.ReceiveAsync(c.GetStream(), 1_000_000, default);
        });
        var outId = await CreateAndDeploy(t, new
        {
            name = UniqueName("astm-out"),
            config = new { source = new { type = "http", settings = S(("apiKey", "k-astm")) }, destinations = new[] { new { name = "lab", type = "astm", settings = S(("host", "localhost"), ("port", lport.ToString())) } } }
        });
        var order = "H|\\^&\rO|1|SPEC-2||^^^NA\rL|1|N";
        var oid = await Send(outId, "k-astm", order);
        Assert.Equal(order, await receive.WaitAsync(TimeSpan.FromSeconds(20)));
        await WaitStatus(t, oid, "SENT");
        lis.Stop();
    }

    [Fact]
    public async Task Alert_groups_are_told_and_unacknowledged_alerts_are_escalated_once()
    {
        var t = await NewTenantAsync();
        var (l, port, got, serve) = Partner("ok");
        try
        {
            var day = await Post(t.Http, "/api/alert-groups", new { name = "Day support", emails = "", webhookUrl = $"http://localhost:{port}/day" }, HttpStatusCode.Created);
            var night = await Post(t.Http, "/api/alert-groups", new { name = "On call", emails = "oncall@acme.test, lead@acme.test", webhookUrl = $"http://localhost:{port}/night" }, HttpStatusCode.Created);
            Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync("/api/alert-groups", new { name = "Empty" })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync("/api/alert-groups", new { name = "Bad", emails = "not-an-address" })).StatusCode);
            var dayId = day.GetProperty("id").GetGuid(); var nightId = night.GetProperty("id").GetGuid();
            var ch = await CreateAndDeploy(t, new { name = UniqueName("al-grp"), config = new { source = new { type = "http", settings = S(("apiKey", "k-ag")) }, transformer = new { language = "javascript", code = "throw new Error('bad');" }, destinations = new[] { new { name = "d", type = "script", settings = new Dictionary<string, string>() } } } });
            Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync("/api/alerts", new { name = "x", kind = "errors", threshold = 1, windowMinutes = 60, cooldownMinutes = 1, enabled = true, escalateMinutes = 5 })).StatusCode);
            var rule = await Post(t.Http, "/api/alerts", new { name = "Failures", kind = "errors", channelId = ch, threshold = 1, windowMinutes = 60, cooldownMinutes = 1, enabled = true, groupIds = new[] { dayId }, escalateMinutes = 1, escalateGroupIds = new[] { nightId } }, HttpStatusCode.Created);
            var req = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{ch}") { Content = new StringContent("x") };
            req.Headers.Add("X-Api-Key", "k-ag");
            await NewClient().SendAsync(req);

            var svc = f.Services.GetRequiredService<AlertService>();
            Assert.True(await svc.EvaluateAllAsync(DateTime.UtcNow, default) >= 1);
            var ev = (await Body(await t.Http.GetAsync("/api/alerts/events")))[0];
            Assert.Contains("groups: Day support", ev.GetProperty("delivered").GetString());
            await Eventually(async () => { await Task.Yield(); lock (got) return got.Count >= 1 ? "ok" : null; });

            // nobody acknowledged it: make it older than the escalation time, escalate once
            var db = f.Services.GetRequiredService<Db>();
            await using (var c = await db.OpenSystemAsync()) await c.ExecuteAsync("update alert_events set at = now() - interval '5 minutes' where rule_id=@r", new { r = rule.GetProperty("id").GetGuid() });
            Assert.True(await svc.EscalateAsync(default) >= 1);
            Assert.Equal(0, await svc.EscalateAsync(default));
            lock (got) Assert.Contains(got, g => g.Contains("ESCALATED"));
            ev = (await Body(await t.Http.GetAsync("/api/alerts/events")))[0];
            Assert.NotEqual(JsonValueKind.Null, ev.GetProperty("escalatedAt").ValueKind);
            Assert.Contains("to On call", ev.GetProperty("delivered").GetString());

            // acknowledging: once, by an editor; an acknowledged alert is not escalated
            var evId = ev.GetProperty("id").GetInt64();
            await Post(t.Http, $"/api/alerts/events/{evId}/ack", new { note = "on it" });
            Assert.Equal(HttpStatusCode.Conflict, (await t.Http.PostAsJsonAsync($"/api/alerts/events/{evId}/ack", new { note = "again" })).StatusCode);
            ev = (await Body(await t.Http.GetAsync("/api/alerts/events")))[0];
            Assert.Equal("on it", ev.GetProperty("ackNote").GetString());

            // deleting a group takes it out of the rules that used it
            var del = await t.Http.DeleteAsync($"/api/alert-groups/{nightId}");
            Assert.Contains("Failures", (await Body(del)).GetProperty("removedFrom").EnumerateArray().Select(x => x.GetString()));
            var rules = await Body(await t.Http.GetAsync("/api/alerts"));
            Assert.Empty(rules[0].GetProperty("escalateGroupIds").EnumerateArray());
        }
        finally { l.Stop(); await serve; }
    }

    private static (string PfxBase64, string Pem) MakeCertificate(string subject, DateTimeOffset notAfter)
    {
        using var key = RSA.Create(2048);
        var req = new System.Security.Cryptography.X509Certificates.CertificateRequest($"CN={subject}", key, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        using var cert = req.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), notAfter);
        return (Convert.ToBase64String(cert.Export(X509ContentType.Pfx, "pfx-pw")), cert.ExportCertificatePem());
    }

    [Fact]
    public async Task Certificate_store_keeps_certificates_once_and_channels_use_them_by_name()
    {
        var t = await NewTenantAsync();
        var (pfx, pem) = MakeCertificate("partner-mtls.acme.test", DateTimeOffset.UtcNow.AddDays(10));
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync("/api/certificates", new { name = "acme-mtls", kind = "client", content = pfx, password = "wrong" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync("/api/certificates", new { name = "nokey", kind = "client", content = Convert.ToBase64String(Encoding.ASCII.GetBytes(pem)), password = "" })).StatusCode);
        var c = await Post(t.Http, "/api/certificates", new { name = "acme-mtls", kind = "client", content = pfx, password = "pfx-pw", description = "Acme" }, HttpStatusCode.Created);
        Assert.Equal("CN=partner-mtls.acme.test", c.GetProperty("subject").GetString());
        Assert.True(c.GetProperty("hasPrivateKey").GetBoolean());
        Assert.InRange(c.GetProperty("expiresInDays").GetInt32(), 8, 10);
        await Post(t.Http, "/api/certificates", new { name = "acme-ca", kind = "ca", content = pem }, HttpStatusCode.Created);
        var list = await Body(await t.Http.GetAsync("/api/certificates"));
        Assert.All(list.EnumerateArray(), x => { Assert.False(x.TryGetProperty("content", out _)); Assert.False(x.TryGetProperty("password", out _)); });

        object Ch(string name, string cert) => new { name, config = new { source = new { type = "channel", settings = new Dictionary<string, string>() }, destinations = new[] { new { name = "p", type = "http", settings = S(("url", "https://localhost:1/x"), ("clientCertificateName", cert), ("trustedCaName", "acme-ca")) } } } };
        var ok = (await Post(t.Http, "/api/channels", Ch(UniqueName("cert-ok"), "acme-mtls"), HttpStatusCode.Created)).GetProperty("id").GetGuid();
        Assert.Equal("DEPLOYED", (await Post(t.Http, $"/api/channels/{ok}/deploy", new { })).GetProperty("state").GetString());
        var missing = (await Post(t.Http, "/api/channels", Ch(UniqueName("cert-missing"), "nope"), HttpStatusCode.Created)).GetProperty("id").GetGuid();
        var dep = await t.Http.PostAsync($"/api/channels/{missing}/deploy", null);
        Assert.False(dep.IsSuccessStatusCode);
        Assert.Contains("no certificate called 'nope'", await dep.Content.ReadAsStringAsync());

        // in use: cannot be deleted; replacing it keeps the name
        var cid = c.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.Conflict, (await t.Http.DeleteAsync($"/api/certificates/{cid}")).StatusCode);
        var (pfx2, _) = MakeCertificate("partner-mtls-2026.acme.test", DateTimeOffset.UtcNow.AddDays(400));
        var put = await t.Http.PutAsJsonAsync($"/api/certificates/{cid}", new { name = "acme-mtls", kind = "client", content = pfx2, password = "pfx-pw" });
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        Assert.Equal("CN=partner-mtls-2026.acme.test", (await Body(put)).GetProperty("subject").GetString());
        // a viewer cannot add one
        Assert.Equal(HttpStatusCode.Forbidden, (await (await NewTenantAsync("Viewer")).Http.PostAsJsonAsync("/api/certificates", new { name = "x", kind = "ca", content = pem })).StatusCode);
    }

    [Fact]
    public async Task Fhir_listener_reads_searches_keeps_versions_and_deletes()
    {
        var t = await NewTenantAsync();
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("fhir-store"),
            config = new { source = new { type = "fhir", settings = S(("apiKey", "k-fs"), ("resourceTypes", "Patient,Observation")) }, destinations = new[] { new { name = "d", type = "script", settings = new Dictionary<string, string>() } } }
        });
        var c = NewClient();
        c.DefaultRequestHeaders.Add("X-Api-Key", "k-fs");
        async Task<HttpResponseMessage> Send(HttpMethod m, string path, string? body = null)
            => await c.SendAsync(new HttpRequestMessage(m, $"/fhir/{id}/{path}") { Content = body is null ? null : new StringContent(body, Encoding.UTF8, "application/fhir+json") });
        var lee = await Send(HttpMethod.Put, "Patient/p-1", """{"resourceType":"Patient","id":"p-1","identifier":[{"system":"urn:mrn","value":"MRN-1"}],"name":[{"family":"Lee","given":["Ann"]}],"gender":"female","birthDate":"1980-02-03"}""");
        Assert.Equal(HttpStatusCode.Created, lee.StatusCode);
        Assert.Equal("W/\"1\"", lee.Headers.ETag!.ToString());
        await Send(HttpMethod.Put, "Patient/p-2", """{"resourceType":"Patient","id":"p-2","identifier":[{"value":"MRN-2"}],"name":[{"family":"Leary"}],"gender":"male"}""");
        await Send(HttpMethod.Put, "Patient/p-3", """{"resourceType":"Patient","id":"p-3","name":[{"family":"Smith"}],"gender":"female"}""");
        await Send(HttpMethod.Post, "Observation", """{"resourceType":"Observation","status":"final","subject":{"reference":"Patient/p-1"},"code":{"coding":[{"code":"2345-7"}]}}""");

        var read = await Send(HttpMethod.Get, "Patient/p-1");
        Assert.Equal(HttpStatusCode.OK, read.StatusCode);
        Assert.Equal("1", (await Body(read)).GetProperty("meta").GetProperty("versionId").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await Send(HttpMethod.Get, "Patient/nobody")).StatusCode);

        async Task<string[]> Ids(string q) { var b = await Body(await Send(HttpMethod.Get, q)); Assert.Equal("searchset", b.GetProperty("type").GetString()); return b.GetProperty("entry").EnumerateArray().Select(e => e.GetProperty("resource").GetProperty("id").GetString()!).OrderBy(x => x).ToArray(); }
        Assert.Equal(["p-1", "p-2"], await Ids("Patient?family=le"));
        Assert.Equal(["p-1"], await Ids("Patient?family=le&gender=female"));
        Assert.Equal(["p-1"], await Ids("Patient?identifier=urn:mrn|MRN-1"));
        Assert.Equal(["p-2", "p-3"], await Ids("Patient?_id=p-2,p-3"));
        Assert.Equal(["p-1", "p-3"], await Ids("Patient?name=ann,smith"));
        Assert.Single(await Ids("Observation?patient=p-1&code=2345-7"));
        Assert.Empty(await Ids("Patient?birthdate=1999-01-01"));
        var page = await Body(await Send(HttpMethod.Get, "Patient?_count=2"));
        Assert.Equal(3, page.GetProperty("total").GetInt32());
        Assert.Contains(page.GetProperty("link").EnumerateArray(), x => x.GetProperty("relation").GetString() == "next");
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(HttpMethod.Get, "Patient?_has=x")).StatusCode);

        // update makes version 2; version 1 can still be read; history lists both
        var upd = await Send(HttpMethod.Put, "Patient/p-1", """{"resourceType":"Patient","id":"p-1","name":[{"family":"Lee-Park"}],"gender":"female"}""");
        Assert.Equal(HttpStatusCode.OK, upd.StatusCode);
        Assert.Equal("2", (await Body(upd)).GetProperty("meta").GetProperty("versionId").GetString());
        Assert.Equal("Lee", (await Body(await Send(HttpMethod.Get, "Patient/p-1/_history/1"))).GetProperty("name")[0].GetProperty("family").GetString());
        var hist = await Body(await Send(HttpMethod.Get, "Patient/p-1/_history"));
        Assert.Equal(2, hist.GetProperty("total").GetInt32());

        // delete: gone from read and search, kept in history, and the deletion went through the channel
        Assert.Equal(HttpStatusCode.NoContent, (await Send(HttpMethod.Delete, "Patient/p-1")).StatusCode);
        Assert.Equal(HttpStatusCode.Gone, (await Send(HttpMethod.Get, "Patient/p-1")).StatusCode);
        Assert.Equal(["p-2"], await Ids("Patient?family=le"));
        Assert.Equal(3, (await Body(await Send(HttpMethod.Get, "Patient/p-1/_history"))).GetProperty("total").GetInt32());
        var msgs = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}&limit=50"));
        Assert.Contains(msgs.GetProperty("items").EnumerateArray(), m => m.GetProperty("sourceMap").GetString()!.Contains("\"interaction\": \"delete\""));
        // reading needs the key too
        Assert.Equal(HttpStatusCode.Unauthorized, (await NewClient().GetAsync($"/fhir/{id}/Patient/p-2")).StatusCode);
    }

    [Fact]
    public async Task Each_person_can_choose_a_console_colour()
    {
        var t = await NewTenantAsync();
        Assert.Equal("", (await Body(await t.Http.GetAsync("/api/me/color"))).GetProperty("color").GetString());
        await t.Http.PutAsJsonAsync("/api/me/color", new { color = "#B91C1C" });
        Assert.Equal("#b91c1c", (await Body(await t.Http.GetAsync("/api/me/color"))).GetProperty("color").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PutAsJsonAsync("/api/me/color", new { color = "red; background:url(x)" })).StatusCode);
        var other = await NewTenantAsync();
        Assert.Equal("", (await Body(await other.Http.GetAsync("/api/me/color"))).GetProperty("color").GetString());
    }
}
