using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Engine;
using Engine.Runtime.Migration;
using FellowOakDicom;
using FellowOakDicom.Network;
using FellowOakDicom.Network.Client;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Tests;

public class CronTests
{
    [Fact]
    public void Weekday_morning_schedule_finds_the_next_monday()
    {
        var c = CronExpression.Parse("0 6 * * 1-5");
        var fri = new DateTime(2026, 3, 6, 7, 0, 0, DateTimeKind.Utc);   // Friday 07:00
        Assert.Equal(new DateTime(2026, 3, 9, 6, 0, 0, DateTimeKind.Utc), c.Next(fri));
        Assert.Equal(new DateTime(2026, 3, 6, 6, 0, 0, DateTimeKind.Utc), c.Next(new DateTime(2026, 3, 6, 5, 59, 0, DateTimeKind.Utc)));
    }

    [Fact]
    public void Steps_lists_and_names_work()
    {
        Assert.Equal(new DateTime(2026, 1, 1, 0, 15, 0, DateTimeKind.Utc), CronExpression.Parse("*/15 * * * *").Next(new DateTime(2026, 1, 1, 0, 1, 0, DateTimeKind.Utc)));
        Assert.Equal(new DateTime(2026, 1, 1, 8, 30, 0, DateTimeKind.Utc), CronExpression.Parse("30 8,17 * jan mon-fri").Next(new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));
    }

    [Fact]
    public void Time_zone_is_respected()
    {
        var c = CronExpression.Parse("0 9 * * *");
        var tz = CronExpression.Zone("America/New_York");
        var next = c.Next(new DateTime(2026, 1, 15, 0, 0, 0, DateTimeKind.Utc), tz)!.Value;
        Assert.Equal(new DateTime(2026, 1, 15, 14, 0, 0, DateTimeKind.Utc), next);   // 09:00 EST = 14:00 UTC
    }

    [Theory]
    [InlineData("")] [InlineData("* * * *")] [InlineData("61 * * * *")] [InlineData("a b c d e")] [InlineData("*/0 * * * *")]
    public void Bad_expressions_are_rejected_with_a_message(string text)
    {
        Assert.False(CronExpression.TryParse(text, out _, out var err));
        Assert.False(string.IsNullOrEmpty(err));
    }
}

public class MirthImporterTests
{
    private const string Xml = """
        <channel version="4.5.0">
          <id>3f1c0d2e-0000-0000-0000-000000000001</id>
          <name>ADT inbound</name>
          <description>Receives ADT</description>
          <sourceConnector version="4.5.0">
            <name>sourceConnector</name>
            <properties class="com.mirth.connect.connectors.file.FileReceiverProperties" version="4.5.0">
              <pollConnectorProperties version="4.5.0"><pollingType>INTERVAL</pollingType><pollingFrequency>30000</pollingFrequency></pollConnectorProperties>
              <scheme>SFTP</scheme><host>sftp.partner.com:2222/outbound</host><fileFilter>*.edi</fileFilter><regex>false</regex>
              <username>user1</username><password>secret</password><afterProcessingAction>DELETE</afterProcessingAction>
            </properties>
            <transformer version="4.5.0"><elements>
              <com.mirth.connect.plugins.javascriptstep.JavaScriptStep version="4.5.0"><name>Tag</name><enabled>true</enabled><script>channelMap.put('a', 1);</script></com.mirth.connect.plugins.javascriptstep.JavaScriptStep>
              <com.mirth.connect.plugins.javascriptstep.JavaScriptStep version="4.5.0"><name>Hl7</name><enabled>true</enabled><script>msg['PID']['PID.5']['PID.5.1'] = 'X';</script></com.mirth.connect.plugins.javascriptstep.JavaScriptStep>
            </elements></transformer>
            <filter version="4.5.0"><elements>
              <com.mirth.connect.plugins.javascriptrule.JavaScriptRule version="4.5.0"><name>Only 810</name><enabled>true</enabled><script>return connectorMessage.getRawData().indexOf('ST*810') &gt; 0;</script></com.mirth.connect.plugins.javascriptrule.JavaScriptRule>
            </elements></filter>
            <transportName>File Reader</transportName><mode>SOURCE</mode><enabled>true</enabled>
          </sourceConnector>
          <destinationConnectors>
            <connector version="4.5.0">
              <name>To ERP</name>
              <properties class="com.mirth.connect.connectors.http.HttpDispatcherProperties" version="4.5.0">
                <host>https://erp.example.com/in/${message.messageId}</host><method>post</method><contentType>application/json</contentType>
                <username>svc</username><password>pw</password><content>${message.encodedData}</content>
              </properties>
              <transformer version="4.5.0"><elements/></transformer><filter version="4.5.0"><elements/></filter>
              <transportName>HTTP Sender</transportName><mode>DESTINATION</mode><enabled>true</enabled>
            </connector>
            <connector version="4.5.0">
              <name>To DB</name>
              <properties class="com.mirth.connect.connectors.jdbc.DatabaseDispatcherProperties" version="4.5.0">
                <url>jdbc:postgresql://db.local:5433/orders</url><username>u</username><password>p</password><query>insert into t(x) values (${message.encodedData})</query>
              </properties>
              <transformer version="4.5.0"><elements/></transformer><filter version="4.5.0"><elements/></filter>
              <transportName>Database Writer</transportName><mode>DESTINATION</mode><enabled>true</enabled>
            </connector>
            <connector version="4.5.0">
              <name>Weird</name>
              <properties class="com.mirth.connect.connectors.ws.WebServiceDispatcherProperties" version="4.5.0"/>
              <transportName>Web Service Sender</transportName><mode>DESTINATION</mode><enabled>true</enabled>
            </connector>
          </destinationConnectors>
          <preprocessingScript>return message;</preprocessingScript>
          <postprocessingScript>return;</postprocessingScript>
        </channel>
        """;

    [Fact]
    public void Converts_connectors_and_reports_what_needs_attention()
    {
        var r = MirthImporter.Import(Xml).Single();
        Assert.Equal("ADT inbound", r.Name);
        Assert.Equal("sftp", r.Config.Source.Type);
        Assert.Equal("sftp.partner.com", r.Config.Source.Settings["host"]);
        Assert.Equal("2222", r.Config.Source.Settings["port"]);
        Assert.Equal("/outbound", r.Config.Source.Settings["remoteDirectory"]);
        Assert.Equal("30", r.Config.Source.Settings["pollSeconds"]);
        Assert.Equal("delete", r.Config.Source.Settings["afterRead"]);
        Assert.Equal(2, r.Config.Destinations.Count);
        var http = r.Config.Destinations[0];
        Assert.Equal("http", http.Type);
        Assert.Equal("https://erp.example.com/in/{{messageId}}", http.Settings["url"]);
        Assert.Equal("basic", http.Settings["authType"]);
        var db = r.Config.Destinations[1];
        Assert.Equal("Host=db.local;Port=5433;Database=orders;Username=u;Password=p", db.Settings["connectionString"]);
        Assert.Contains("@msg", db.Settings["statement"]);
        // the plain script is live, the E4X one is imported switched off, the filter that reads Mirth objects is off
        Assert.True(r.Config.Transformer!.Enabled);                       // E4X patterns were converted to the HL7 helper
        Assert.Contains("channelMap.put", r.Config.Transformer.Code);
        Assert.Equal("mirth", r.Config.Transformer.Language);
        Assert.NotNull(r.Config.Filter);
        Assert.Contains(r.Unsupported, u => u.Contains("Web Service Sender") || u.Contains("WebServiceDispatcherProperties"));
        Assert.Contains(r.Warnings, w => w.Contains("Mirth-style"));
        Assert.Null(r.Config.Preprocessor);   // "return message;" is a no-op
        Assert.False(r.Complete);
    }

    [Fact]
    public void Rejects_files_that_are_not_channels()
    {
        Assert.Throws<FormatException>(() => MirthImporter.Import("<root/>"));
        Assert.Throws<FormatException>(() => MirthImporter.Import("not xml"));
    }
}

public partial class ApiIntegrationTests
{
    // ---------- helpers ----------

    private static string UniqueName(string p) => p + "-" + Guid.NewGuid().ToString("N")[..6];

    private async Task<JsonElement> Post(HttpClient c, string url, object body, HttpStatusCode expected = HttpStatusCode.OK)
    {
        var r = await c.PostAsJsonAsync(url, body);
        var b = await Body(r);
        Assert.True(r.StatusCode == expected, $"{url} -> {(int)r.StatusCode}: {b}");
        return b;
    }

    private static object InvoiceCsvToX12Mapping() => new
    {
        sourceFormat = "csv", targetFormat = "x12",
        source = new { hasHeader = true },
        target = new { setId = "810", senderId = "ME", receiverId = "YOU" },
        rules = new object[]
        {
            new { target = "BIG.BIG01", sources = new[] { "rows[0].date" } },
            new { target = "BIG.BIG02", sources = new[] { "rows[0].invoice" } },
            new { target = "N1[0].N1.N101", constant = "ST" },
            new { target = "N1[0].N1.N102", sources = new[] { "rows[0].customer" } },
            new { target = "TDS.TDS01", constant = "2550" },
            new { target = "CTT.CTT01", sources = new[] { "$count:rows" } }
        },
        groups = new object[]
        {
            new
            {
                sourcePath = "rows", targetPath = "IT1",
                rules = new object[]
                {
                    new { target = "IT1.IT101", sources = new[] { "$index" } },
                    new { target = "IT1.IT102", sources = new[] { "qty" } },
                    new { target = "IT1.IT103", constant = "EA" },
                    new { target = "IT1.IT104", sources = new[] { "price" } },
                    new { target = "IT1.IT106", constant = "VN" },
                    new { target = "IT1.IT107", sources = new[] { "sku" } }
                }
            }
        }
    };

    // ---------- mapping lifecycle ----------

    [Fact]
    public async Task Mapping_goes_through_draft_review_and_publish_and_runs_inside_a_channel()
    {
        var admin = await NewTenantAsync();
        var editor = await NewEditorIn(admin);
        var name = UniqueName("csv-810");
        var created = await Post(editor, "/api/mappings", new { name, description = "t", definition = InvoiceCsvToX12Mapping() }, HttpStatusCode.Created);
        var id = created.GetProperty("id").GetGuid();
        Assert.Equal("DRAFT", created.GetProperty("status").GetString());

        // a channel cannot be deployed with an unpublished mapping
        var chBody = new
        {
            name = UniqueName("map-ch"),
            config = new
            {
                source = new { type = "file", settings = new Dictionary<string, string> { ["directory"] = "csv-in", ["pattern"] = "*.csv", ["pollSeconds"] = "1" } },
                mapping = new { mappingId = id, enabled = true },
                destinations = new[] { new { name = "out", type = "file", settings = new Dictionary<string, string> { ["directory"] = "x12-out", ["fileName"] = "{{source.filename}}.edi" } } }
            }
        };
        var ch = await Post(admin.Http, "/api/channels", chBody, HttpStatusCode.Created);
        var chId = ch.GetProperty("id").GetGuid();
        var early = await admin.Http.PostAsync($"/api/channels/{chId}/deploy", null);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, early.StatusCode);
        Assert.Contains("not published", (await Body(early)).GetProperty("error").GetString());

        var csv = "invoice,date,customer,sku,qty,price\r\nINV-9,20260105,CARE CENTER,A100,2,10.00\r\nINV-9,20260105,CARE CENTER,B200,1,5.50\r\n";
        await Post(editor, $"/api/mappings/{id}/tests", new { name = "two lines", input = csv, expected = (string?)null }, HttpStatusCode.Created);

        // editors may submit but not publish
        await Post(editor, $"/api/mappings/{id}/submit", new { });
        Assert.Equal(HttpStatusCode.Forbidden, (await editor.PostAsync($"/api/mappings/{id}/publish", null)).StatusCode);
        // a failing saved test blocks publishing
        var bad = await Post(editor, $"/api/mappings/{id}/tests", new { name = "wrong expectation", input = csv, expected = "ISA*nonsense~" }, HttpStatusCode.Created);
        var blocked = await admin.Http.PostAsync($"/api/mappings/{id}/publish", null);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, blocked.StatusCode);
        Assert.Contains("wrong expectation", (await Body(blocked)).GetProperty("error").GetString());
        await editor.DeleteAsync($"/api/mappings/{id}/tests/{bad.GetProperty("id").GetGuid()}");

        var pub = await admin.Http.PostAsync($"/api/mappings/{id}/publish", null);
        Assert.Equal(HttpStatusCode.OK, pub.StatusCode);
        var pubBody = await Body(pub);
        Assert.Equal("PUBLISHED", pubBody.GetProperty("status").GetString());
        Assert.False(pubBody.GetProperty("hasUnpublishedChanges").GetBoolean());

        // end to end: CSV file in, valid X12 810 out
        Assert.Equal(HttpStatusCode.OK, (await admin.Http.PostAsync($"/api/channels/{chId}/deploy", null)).StatusCode);
        Directory.CreateDirectory(TenantPath(admin.TenantId, "csv-in"));
        await File.WriteAllTextAsync(TenantPath(admin.TenantId, "csv-in/inv.csv"), csv);
        var outFile = TenantPath(admin.TenantId, "x12-out/inv.csv.edi");
        var edi = await Eventually(async () => File.Exists(outFile) ? await File.ReadAllTextAsync(outFile) : null);
        var chk = await Post(admin.Http, "/api/x12/check", new { text = edi, ackKind = "997" });
        Assert.True(chk.GetProperty("valid").GetBoolean(), chk.ToString());
        Assert.Contains("IT1*1*2*EA*10.00", edi);

        // editing after publishing does not change what runs, and shows as unpublished
        var got = await Body(await editor.GetAsync($"/api/mappings/{id}"));
        var upd = await editor.PutAsJsonAsync($"/api/mappings/{id}", new { name, description = "edited", definition = got.GetProperty("definition") });
        var updBody = await Body(upd);
        Assert.Equal("DRAFT", updBody.GetProperty("status").GetString());
        Assert.True(updBody.GetProperty("hasUnpublishedChanges").GetBoolean());
        Assert.Equal(1, updBody.GetProperty("publishedRevision").GetInt32());

        // a mapping in use cannot be deleted; versions are kept
        Assert.Equal(HttpStatusCode.Conflict, (await admin.Http.DeleteAsync($"/api/mappings/{id}")).StatusCode);
        var versions = await Body(await editor.GetAsync($"/api/mappings/{id}/versions"));
        Assert.True(versions.GetArrayLength() >= 2);
    }

    private async Task<HttpClient> NewEditorIn(TestUser admin)
    {
        var email = $"ed-{Guid.NewGuid():N}"[..12] + "@x.test";
        await Post(admin.Http, "/api/users", new { email, displayName = "Support", role = "Editor", password = "Tmp!Passw0rd12" }, HttpStatusCode.Created);
        return await LoginAsync(email, "Tmp!Passw0rd12");
    }

    [Fact]
    public async Task Mapping_preview_inspect_and_suggest_work_without_saving_anything()
    {
        var t = await NewTenantAsync("Editor");
        var sample = "ISA*00*          *00*          *ZZ*S              *ZZ*R              *261027*2134*U*00401*000000001*0*P*>~GS*IN*S*R*20261027*2134*1*X*004010~ST*810*0001~BIG*20261027*INV1~N1*ST*ACME*92*55~IT1**3*EA*2.50**VN*SKU1~TDS*750~CTT*1~SE*8*0001~GE*1*1~IEA*1*000000001~";
        var insp = await Post(t.Http, "/api/mappings/inspect", new { format = "x12", text = sample });
        Assert.Equal(1, insp.GetProperty("documents").GetInt32());
        Assert.Contains("BIG02", insp.GetProperty("tree").ToString());
        var skel = await Post(t.Http, "/api/mappings/inspect", new { format = "x12", setId = "850" });
        Assert.True(skel.GetProperty("fromSchema").GetBoolean());
        Assert.Contains("Quantity Ordered", skel.ToString());

        var def = new
        {
            sourceFormat = "x12", targetFormat = "json", source = new { eachRowIsDocument = true },
            rules = new object[] { new { target = "total", sources = new[] { "body.TDS.TDS01" }, steps = new object[] { new { op = "implied", args = new { places = "2" } } } } }
        };
        var run = await Post(t.Http, "/api/mappings/run", new { definition = def, input = sample });
        Assert.True(run.GetProperty("ok").GetBoolean(), run.ToString());
        Assert.Contains("7.5", run.GetProperty("output").GetString());
        var broken = await Post(t.Http, "/api/mappings/run", new { definition = def, input = "hello" });
        Assert.False(broken.GetProperty("ok").GetBoolean());

        var targetJson = "{\"invoiceNumber\":\"x\",\"customerName\":\"y\",\"totalAmount\":\"1\",\"lines\":[{\"quantity\":\"1\",\"sku\":\"s\"}]}";
        var sug = await Post(t.Http, "/api/mappings/suggest", new { definition = new { sourceFormat = "x12", targetFormat = "json", source = new { eachRowIsDocument = true } }, sourceText = sample, targetText = targetJson });
        Assert.Contains(sug.GetProperty("suggestions").EnumerateArray(), s => s.GetProperty("targetPath").GetString() == "invoiceNumber");
        Assert.True(sug.GetProperty("preview").GetString()!.Length > 0);
        Assert.False(sug.GetProperty("usedAi").GetBoolean());

        var exp = await Post(t.Http, "/api/mappings/explain", new { name = "x", definition = def });
        Assert.Contains("insert a decimal point", exp.GetProperty("lines").ToString());
        Assert.Empty((await Body(await t.Http.GetAsync("/api/mappings"))).EnumerateArray());
    }

    [Fact]
    public async Task Mappings_are_private_to_their_tenant()
    {
        var a = await NewTenantAsync(); var b = await NewTenantAsync();
        var m = await Post(a.Http, "/api/mappings", new { name = UniqueName("m"), definition = new { sourceFormat = "json", targetFormat = "json", rules = new object[] { new { target = "x", constant = "1" } } } }, HttpStatusCode.Created);
        var id = m.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NotFound, (await b.Http.GetAsync($"/api/mappings/{id}")).StatusCode);
        Assert.Empty((await Body(await b.Http.GetAsync("/api/mappings"))).EnumerateArray());
    }

    // ---------- X12 receive, validate, acknowledge ----------

    [Fact]
    public async Task Channel_with_an_implementation_guide_rejects_a_bad_837P_with_a_999_and_a_channel_without_one_is_unchanged()
    {
        var t = await NewTenantAsync();
        object Spec(string name, string guide, string ack) => new
        {
            name = UniqueName(name),
            config = new
            {
                source = new { type = "channel", settings = new Dictionary<string, string>() },
                x12 = new { enabled = true, ackKind = ack, rejectInvalid = true, guide },
                destinations = new object[] { new { name = "keep", type = "file", settings = new Dictionary<string, string> { ["directory"] = "ig-out", ["fileName"] = "{{messageId}}.edi" } } }
            }
        };
        var withGuide = await CreateAndDeploy(t, Spec("ig-auto", "auto", "auto"));
        var without = await CreateAndDeploy(t, Spec("ig-none", "", "999"));
        // made-up claim: valid structure, but the billing provider NPI has a wrong check digit and the tax id is missing
        const string claim = "ISA*00*          *00*          *ZZ*TGJ23          *ZZ*66783JJT       *260102*1200*^*00501*000000001*0*T*:~GS*HC*TGJ23*66783JJT*20260102*1200*1*X*005010X222A1~ST*837*0001*005010X222A1~"
            + "BHT*0019*00*0123*20260102*1200*CH~NM1*41*2*TEST SUBMITTER*****46*TGJ23~PER*IC*JERRY*TE*3055552222~NM1*40*2*TEST RECEIVER*****46*66783JJT~HL*1**20*1~NM1*85*2*TEST CLINIC*****XX*1234567890~N3*123 MAIN ST~N4*ANYTOWN*PA*174091234~"
            + "HL*2*1*22*0~SBR*P*18*******CI~NM1*IL*1*DOE*JANE****MI*M12345~N3*456 OAK ST~N4*ANYTOWN*PA*174091234~DMG*D8*19800101*F~NM1*PR*2*TEST PAYER*****PI*12345~CLM*PCN001*100***11:B:1*Y*A*Y*Y~HI*ABK:J449~LX*1~SV1*HC:99213*100*UN*1***1~DTP*472*D8*20260101~SE*22*0001~GE*1*1~IEA*1*000000001~";
        async Task<JsonElement> Send(Guid id)
        {
            var r = await Post(t.Http, $"/api/channels/{id}/send", new { content = claim });
            var mid = r.GetProperty("messageId").GetGuid();
            return await Body(await t.Http.GetAsync($"/api/messages/{mid}"));
        }
        var a = await Send(withGuide);
        Assert.Equal("ERROR", a.GetProperty("message").GetProperty("status").GetString());
        var ack = a.GetProperty("ack").GetString()!;
        Assert.Contains("ST*999*0001*005010X231A1~", ack);           // automatic: a HIPAA 5010 file gets a 999
        Assert.Contains("IK4*9*67*I12*1234567890~", ack);             // bad NPI, element reference 67
        Assert.Contains("IK5*R*I5~", ack);
        var validation = a.GetProperty("validation").GetString()!;
        Assert.Contains("Checked against implementation guide 005010X222A1@2026.1.", validation);
        Assert.Contains("[loop 2000A/2010AA/REF", validation);        // the missing tax id, with its loop

        var b = await Send(without);
        Assert.NotEqual("ERROR", b.GetProperty("message").GetProperty("status").GetString());   // base checks only, as before
        Assert.Contains("IK5*A~", b.GetProperty("ack").GetString());
        Assert.DoesNotContain("I12", b.GetProperty("ack").GetString());

        // the guides API lists the pack and the channel that uses it, and checks a pasted file
        var guides = await Body(await t.Http.GetAsync("/api/x12/guides"));
        var p837 = guides.EnumerateArray().Single(g => g.GetProperty("guide").GetString() == "005010X222A1");
        Assert.Contains(p837.GetProperty("channels").EnumerateArray(), c => c.GetString()!.Contains("ig-auto"));
        var check = await Post(t.Http, "/api/x12/guides/validate", new { content = claim, guide = "auto" });
        Assert.False(check.GetProperty("ok").GetBoolean());
        Assert.Contains(check.GetProperty("issues").EnumerateArray(), i => i.GetProperty("loopId").GetString() == "2010AA" && i.GetProperty("implementationCode").GetString() == "I12");
    }

    [Fact]
    public async Task X12_channel_validates_and_sends_997_back_and_stops_bad_files()
    {
        var t = await NewTenantAsync();
        var body = new
        {
            name = UniqueName("x12-in"),
            config = new
            {
                source = new { type = "file", settings = new Dictionary<string, string> { ["directory"] = "edi-in", ["pattern"] = "*.edi", ["pollSeconds"] = "1" } },
                x12 = new { enabled = true, ackKind = "997", rejectInvalid = true },
                destinations = new object[]
                {
                    new { name = "archive", type = "file", settings = new Dictionary<string, string> { ["directory"] = "edi-archive", ["fileName"] = "{{source.filename}}" } },
                    new { name = "ack", sendsAck = true, type = "file", settings = new Dictionary<string, string> { ["directory"] = "edi-ack", ["fileName"] = "{{source.filename}}.997" } }
                }
            }
        };
        var id = await CreateAndDeploy(t, body);
        var good = "ISA*00*          *00*          *ZZ*PARTNER        *ZZ*ME             *261027*2134*U*00401*000000011*0*P*>~GS*IN*PARTNER*ME*20261027*2134*11*X*004010~ST*810*0001~BIG*20261027*INV1~IT1**1*EA*2.00**VN*A~TDS*200~CTT*1~SE*6*0001~GE*1*11~IEA*1*000000011~";
        var bad = "ISA*00*          *00*          *ZZ*PARTNER        *ZZ*ME             *261027*2134*U*00401*000000012*0*P*>~GS*IN*PARTNER*ME*20261027*2134*12*X*004010~ST*810*0001~IT1**abc*EA*2.00~TDS*20.5~SE*4*0001~GE*1*12~IEA*1*000000012~";
        Directory.CreateDirectory(TenantPath(t.TenantId, "edi-in"));
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "edi-in/good.edi"), good);
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "edi-in/bad.edi"), bad);

        var goodAck = await Eventually(async () => File.Exists(TenantPath(t.TenantId, "edi-ack/good.edi.997")) ? await File.ReadAllTextAsync(TenantPath(t.TenantId, "edi-ack/good.edi.997")) : null);
        var badAck = await Eventually(async () => File.Exists(TenantPath(t.TenantId, "edi-ack/bad.edi.997")) ? await File.ReadAllTextAsync(TenantPath(t.TenantId, "edi-ack/bad.edi.997")) : null);
        Assert.Contains("AK5*A", goodAck);
        Assert.Contains("AK9*A", goodAck);
        Assert.Contains("AK5*R", badAck);
        Assert.Contains("AK3*IT1", badAck);
        Assert.StartsWith("ISA*00*          *00*          *ZZ*ME ", goodAck);   // sender and receiver swapped

        await Eventually(async () => File.Exists(TenantPath(t.TenantId, "edi-archive/good.edi")) ? "ok" : null);
        Assert.False(File.Exists(TenantPath(t.TenantId, "edi-archive/bad.edi")));   // the bad file never reaches the archive
        var errors = await EventuallyV(async () =>
        {
            var l = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}&status=ERROR"));
            return l.GetProperty("total").GetInt32() >= 1 ? l : (JsonElement?)null;
        });
        var mid = errors.GetProperty("items")[0].GetProperty("id").GetGuid();
        var detail = await Body(await t.Http.GetAsync($"/api/messages/{mid}"));
        Assert.Contains("X12 validation failed", detail.GetProperty("message").GetProperty("error").GetString());
        Assert.Contains("AK5*R", detail.GetProperty("ack").GetString());
        Assert.Contains("IT1", detail.GetProperty("validation").GetString());
        // the 997 control numbers are unique per tenant
        Assert.NotEqual(goodAck.Split('~')[0], badAck.Split('~')[0]);
    }

    // ---------- scheduler ----------

    [Fact]
    public async Task Source_with_poll_zero_waits_for_run_now_and_a_cron_schedule_triggers_it()
    {
        var t = await NewTenantAsync();
        var body = new
        {
            name = UniqueName("sched"),
            config = new
            {
                source = new { type = "file", settings = new Dictionary<string, string> { ["directory"] = "sch-in", ["pattern"] = "*.txt", ["pollSeconds"] = "0" } },
                destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "sch-out", ["fileName"] = "{{source.filename}}" } } }
            }
        };
        var id = await CreateAndDeploy(t, body);
        Directory.CreateDirectory(TenantPath(t.TenantId, "sch-in"));
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "sch-in/a.txt"), "one");
        await Task.Delay(3500);
        Assert.False(File.Exists(TenantPath(t.TenantId, "sch-out/a.txt")));   // nobody asked it to look yet

        Assert.Equal(HttpStatusCode.Accepted, (await t.Http.PostAsync($"/api/channels/{id}/run-now", null)).StatusCode);
        await Eventually(async () => File.Exists(TenantPath(t.TenantId, "sch-out/a.txt")) ? "ok" : null);

        // schedule preview and creation
        var prev = await Post(t.Http, "/api/schedules/preview", new { name = "x", channelId = id, cron = "0 6 * * 1-5", timezone = "America/New_York", enabled = true });
        Assert.Equal(5, prev.GetProperty("next").GetArrayLength());
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync("/api/schedules", new { name = "bad", channelId = id, cron = "nope", timezone = "UTC", enabled = true })).StatusCode);
        await Post(t.Http, "/api/schedules", new { name = "every minute", channelId = id, cron = "* * * * *", timezone = "UTC", enabled = true }, HttpStatusCode.Created);

        await File.WriteAllTextAsync(TenantPath(t.TenantId, "sch-in/b.txt"), "two");
        await Task.Delay(1500);   // sources skip files that were touched in the last second
        var sched = f.Services.GetRequiredService<SchedulerService>();
        var now = DateTime.UtcNow;
        await sched.TickAsync(now, default);                       // learns the next run time
        await sched.TickAsync(now.AddMinutes(2), default);          // that time has passed: fire
        await Eventually(async () => File.Exists(TenantPath(t.TenantId, "sch-out/b.txt")) ? "ok" : null);
        var list = await Body(await t.Http.GetAsync("/api/schedules"));
        Assert.Equal("Started", list[0].GetProperty("lastStatus").GetString());
    }

    [Fact]
    public async Task Channel_switched_on_in_the_database_is_started_by_the_reconciler()
    {
        var t = await NewTenantAsync();
        var r = await Post(t.Http, "/api/channels", FileToFileChannel(UniqueName("recon"), "rc-in", "rc-out"), HttpStatusCode.Created);
        var id = r.GetProperty("id").GetGuid();
        var db = f.Services.GetRequiredService<Db>();
        await using (var c = await db.OpenSystemAsync()) await Dapper.SqlMapper.ExecuteAsync(c, "update channels set enabled=true where id=@id", new { id });
        await EventuallyV(async () =>
        {
            var ch = await Body(await t.Http.GetAsync($"/api/channels/{id}"));
            return ch.GetProperty("state").GetProperty("state").GetString() == "DEPLOYED" ? ch : (JsonElement?)null;
        }, 40);
    }

    // ---------- alerts ----------

    [Fact]
    public async Task Alert_fires_with_webhook_once_per_cooldown()
    {
        var t = await NewTenantAsync();
        var received = new List<string>();
        using var hook = new HttpListener();
        var port = FreePort();
        hook.Prefixes.Add($"http://localhost:{port}/");
        hook.Start();
        var serve = Task.Run(async () =>
        {
            while (hook.IsListening)
            {
                HttpListenerContext c;
                try { c = await hook.GetContextAsync(); } catch { break; }
                using var sr = new StreamReader(c.Request.InputStream);
                var text = await sr.ReadToEndAsync();
                lock (received) received.Add(text);
                c.Response.StatusCode = 200; c.Response.Close();
            }
        });

        var chId = await CreateAndDeploy(t, new
        {
            name = UniqueName("alerting"),
            config = new
            {
                source = new { type = "file", settings = new Dictionary<string, string> { ["directory"] = "al-in", ["pattern"] = "*.txt", ["pollSeconds"] = "1" } },
                transformer = new { language = "javascript", code = "throw new Error('bad data');" },
                destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "al-out" } } }
            }
        });
        var rule = await Post(t.Http, "/api/alerts", new { name = "Errors", kind = "errors", channelId = chId, threshold = 1, windowMinutes = 60, cooldownMinutes = 60, webhookUrl = $"http://localhost:{port}/hook", enabled = true }, HttpStatusCode.Created);
        var ruleId = rule.GetProperty("id").GetGuid();
        Directory.CreateDirectory(TenantPath(t.TenantId, "al-in"));
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "al-in/x.txt"), "x");
        await EventuallyV(async () =>
        {
            var l = await Body(await t.Http.GetAsync($"/api/messages?channelId={chId}&status=ERROR"));
            return l.GetProperty("total").GetInt32() >= 1 ? l : (JsonElement?)null;
        });

        var test = await Post(t.Http, $"/api/alerts/{ruleId}/test", new { });
        Assert.True(test.GetProperty("wouldFire").GetBoolean());

        var svc = f.Services.GetRequiredService<AlertService>();
        var fired = await svc.EvaluateAllAsync(DateTime.UtcNow, default);
        Assert.True(fired >= 1);
        Assert.Equal(0, await svc.EvaluateAllAsync(DateTime.UtcNow, default));   // second pass: cool-down
        await Eventually(async () => { lock (received) return received.Count > 0 ? "ok" : null; });
        Assert.Contains("failed", received[0]);
        var events = await Body(await t.Http.GetAsync("/api/alerts/events"));
        Assert.Contains("webhook ok", events[0].GetProperty("delivered").GetString());
        hook.Stop();
        await serve;
        // a viewer cannot create rules
        Assert.Equal(HttpStatusCode.Forbidden, (await (await NewTenantAsync("Viewer")).Http.PostAsJsonAsync("/api/alerts", new { name = "x", kind = "errors", threshold = 1, windowMinutes = 5, cooldownMinutes = 5, enabled = true })).StatusCode);
    }

    private static int FreePort()
    {
        var l = new TcpListener(IPAddress.Loopback, 0);
        l.Start();
        var p = ((IPEndPoint)l.LocalEndpoint).Port;
        l.Stop();
        return p;
    }

    // ---------- API source, SMTP, DICOM ----------

    [Fact]
    public async Task Api_source_pulls_list_items_once_each()
    {
        var t = await NewTenantAsync();
        using var srv = new HttpListener();
        var port = FreePort();
        srv.Prefixes.Add($"http://localhost:{port}/");
        srv.Start();
        var hits = 0;
        var serve = Task.Run(async () =>
        {
            while (srv.IsListening)
            {
                HttpListenerContext c;
                try { c = await srv.GetContextAsync(); } catch { break; }
                Interlocked.Increment(ref hits);
                var bytes = Encoding.UTF8.GetBytes("{\"data\":[{\"id\":1,\"sku\":\"A\"},{\"id\":2,\"sku\":\"B\"}]}");
                c.Response.ContentType = "application/json";
                await c.Response.OutputStream.WriteAsync(bytes);
                c.Response.Close();
            }
        });
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("api"),
            config = new
            {
                source = new { type = "api", settings = new Dictionary<string, string> { ["url"] = $"http://localhost:{port}/orders", ["itemsPath"] = "data", ["idPath"] = "id", ["pollSeconds"] = "1" } },
                destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "api-out", ["fileName"] = "{{messageId}}.json" } } }
            }
        });
        await Eventually(async () => Directory.Exists(TenantPath(t.TenantId, "api-out")) && Directory.GetFiles(TenantPath(t.TenantId, "api-out")).Length == 2 ? "ok" : null);
        await Task.Delay(3000);   // at least two more polls
        Assert.True(hits >= 2);
        Assert.Equal(2, Directory.GetFiles(TenantPath(t.TenantId, "api-out")).Length);   // no duplicates
        srv.Stop(); await serve;
    }

    [Fact]
    public async Task Smtp_destination_delivers_through_a_fake_mail_server()
    {
        var t = await NewTenantAsync();
        var port = FreePort();
        var listener = new TcpListener(IPAddress.Loopback, port);
        listener.Start();
        var mail = new StringBuilder();
        var serve = Task.Run(async () =>
        {
            using var client = await listener.AcceptTcpClientAsync();
            using var s = client.GetStream();
            using var rd = new StreamReader(s); using var wr = new StreamWriter(s) { NewLine = "\r\n", AutoFlush = true };
            await wr.WriteLineAsync("220 fake ESMTP");
            var inData = false;
            while (await rd.ReadLineAsync() is { } line)
            {
                if (inData) { if (line == ".") { inData = false; await wr.WriteLineAsync("250 queued"); } else lock (mail) mail.AppendLine(line); continue; }
                var u = line.ToUpperInvariant();
                if (u.StartsWith("EHLO") || u.StartsWith("HELO")) await wr.WriteLineAsync("250 fake");
                else if (u.StartsWith("DATA")) { inData = true; await wr.WriteLineAsync("354 go"); }
                else if (u.StartsWith("QUIT")) { await wr.WriteLineAsync("221 bye"); break; }
                else await wr.WriteLineAsync("250 ok");
            }
        });
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("mail"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-mail" } },
                destinations = new[] { new { name = "m", type = "smtp", settings = new Dictionary<string, string> { ["host"] = "localhost", ["port"] = port.ToString(), ["security"] = "none", ["from"] = "a@x.test", ["to"] = "b@y.test", ["subject"] = "Order {{messageId}}" } } }
            }
        });
        var req = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{id}") { Content = new StringContent("order 4711 shipped") };
        req.Headers.Add("X-Api-Key", "k-mail");
        Assert.Equal(HttpStatusCode.Accepted, (await NewClient().SendAsync(req)).StatusCode);
        await Eventually(async () => { lock (mail) return mail.ToString().Contains("4711") ? "ok" : null; }, 30);
        Assert.Contains("Subject: Order", mail.ToString());
        Assert.Contains("To: b@y.test", mail.ToString());
        listener.Stop();
        await Task.WhenAny(serve, Task.Delay(2000));
    }

    [Fact]
    public async Task Dicom_image_is_received_and_forwarded_as_a_file()
    {
        var t = await NewTenantAsync();
        var port = FreePort();
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("dicom"),
            config = new
            {
                source = new { type = "dicom", settings = new Dictionary<string, string> { ["port"] = port.ToString() } },
                destinations = new[] { new { name = "f", type = "file", settings = new Dictionary<string, string> { ["directory"] = "dicom-out", ["fileName"] = "{{source.filename}}", ["contentMode"] = "base64" } } }
            }
        });
        var ds = new DicomDataset
        {
            { DicomTag.SOPClassUID, DicomUID.SecondaryCaptureImageStorage },
            { DicomTag.SOPInstanceUID, DicomUIDGenerator.GenerateDerivedFromUUID() },
            { DicomTag.StudyInstanceUID, DicomUIDGenerator.GenerateDerivedFromUUID() },
            { DicomTag.SeriesInstanceUID, DicomUIDGenerator.GenerateDerivedFromUUID() },
            { DicomTag.PatientID, "PAT-77" }, { DicomTag.PatientName, "Test^Patient" }, { DicomTag.Modality, "OT" }
        };
        var client = DicomClientFactory.Create("localhost", port, false, "SENDER", "NEXBRIDGE");
        DicomStatus? status = null;
        await client.AddRequestAsync(new DicomCStoreRequest(new DicomFile(ds)) { OnResponseReceived = (_, r) => status = r.Status });
        await client.SendAsync();
        Assert.Equal(DicomState.Success, status!.State);

        var sop = ds.GetString(DicomTag.SOPInstanceUID);
        var file = TenantPath(t.TenantId, $"dicom-out/{sop}.dcm");
        var bytes = await Eventually(async () => File.Exists(file) && new FileInfo(file).Length > 0 ? await File.ReadAllBytesAsync(file) : null);
        var back = DicomFile.Open(new MemoryStream(bytes));
        Assert.Equal("PAT-77", back.Dataset.GetString(DicomTag.PatientID));
        var msgs = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}"));
        Assert.Contains("PAT-77", (await Body(await t.Http.GetAsync($"/api/messages/{msgs.GetProperty("items")[0].GetProperty("id").GetGuid()}"))).GetProperty("message").GetProperty("sourceMap").GetString());
    }

    // ---------- Mirth import via API ----------

    [Fact]
    public async Task Mirth_import_endpoint_creates_disabled_channels_and_reports()
    {
        var t = await NewTenantAsync("Editor");
        var xml = """
            <channel version="4.5.0"><id>1</id><name>Imported A</name><description>d</description>
              <sourceConnector version="4.5.0"><properties class="com.mirth.connect.connectors.file.FileReceiverProperties"><scheme>FILE</scheme><host>in</host><fileFilter>*.edi</fileFilter>
                <pollConnectorProperties><pollingType>INTERVAL</pollingType><pollingFrequency>5000</pollingFrequency></pollConnectorProperties></properties>
                <transformer><elements/></transformer><filter><elements/></filter></sourceConnector>
              <destinationConnectors><connector><name>Out</name><properties class="com.mirth.connect.connectors.file.FileDispatcherProperties"><scheme>FILE</scheme><host>out</host><outputPattern>${originalFilename}</outputPattern></properties>
                <transformer><elements/></transformer><filter><elements/></filter></connector></destinationConnectors></channel>
            """;
        var dry = await Post(t.Http, "/api/import/mirth", new { xml, create = false });
        Assert.Empty(dry.GetProperty("created").EnumerateArray());
        Assert.Equal("file", dry.GetProperty("channels")[0].GetProperty("config").GetProperty("source").GetProperty("type").GetString());
        var real = await Post(t.Http, "/api/import/mirth", new { xml, create = true });
        Assert.True(real.GetProperty("created")[0].GetProperty("created").GetBoolean());
        var list = await Body(await t.Http.GetAsync("/api/channels"));
        Assert.Equal("Imported A", list[0].GetProperty("name").GetString());
        Assert.False(list[0].GetProperty("enabled").GetBoolean());
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync("/api/import/mirth", new { xml = "<nothing/>", create = false })).StatusCode);
    }

    // ---------- AI ----------

    [Fact]
    public async Task Ai_masks_data_validates_answers_and_falls_back_without_a_provider()
    {
        var t = await NewTenantAsync("Editor");
        f.Ai.Enabled = false;
        var status = await Body(await t.Http.GetAsync("/api/ai/status"));
        Assert.False(status.GetProperty("available").GetBoolean());
        Assert.True(status.GetProperty("masksData").GetBoolean());
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await t.Http.PostAsJsonAsync("/api/ai/generate-script", new { description = "x", format = "json", sample = "{}" })).StatusCode);

        // knowledge base answers from the built-in X12 schemas even with no AI
        var ask = await Post(t.Http, "/api/ai/ask", new { question = "What is TDS01 implied decimal places" });
        Assert.False(ask.GetProperty("usedAi").GetBoolean());
        Assert.True(ask.GetProperty("sources").GetArrayLength() > 0);

        f.Ai.Enabled = true;
        try
        {
            f.Ai.Prompts.Clear();
            f.Ai.Responder = p => p.Contains("Map each TARGET")
                ? "{\"mappings\":[{\"source\":\"body.BIG.BIG02\",\"target\":\"invoiceNumber\",\"reason\":\"invoice id\"},{\"source\":\"body.DOES.NOT.EXIST\",\"target\":\"customerName\"},{\"source\":\"body.TDS.TDS01\",\"target\":\"totalAmount\",\"steps\":[{\"op\":\"implied\",\"args\":{\"places\":\"2\"}},{\"op\":\"hackTheServer\"}]}]}"
                : "return msg.toUpperCase();";
            var sample = "ISA*00*          *00*          *ZZ*S              *ZZ*R              *261027*2134*U*00401*000000001*0*P*>~GS*IN*S*R*20261027*2134*1*X*004010~ST*810*0001~BIG*20261027*INV-SECRET-123~N1*ST*JANE DOE HOSPITAL*92*55~TDS*750~CTT*0~SE*6*0001~GE*1*1~IEA*1*000000001~";
            var sug = await Post(t.Http, "/api/mappings/suggest", new
            {
                definition = new { sourceFormat = "x12", targetFormat = "json", source = new { eachRowIsDocument = true } },
                sourceText = sample, targetText = "{\"invoiceNumber\":\"x\",\"customerName\":\"y\",\"totalAmount\":\"1\"}"
            });
            Assert.True(sug.GetProperty("usedAi").GetBoolean());
            var items = sug.GetProperty("suggestions").EnumerateArray().ToList();
            Assert.Contains(items, s => s.GetProperty("origin").GetString() == "ai" && s.GetProperty("targetPath").GetString() == "invoiceNumber");
            Assert.DoesNotContain(items, s => s.GetProperty("sourcePath").GetString()!.Contains("DOES.NOT"));            // invented field dropped
            var total = items.First(s => s.GetProperty("targetPath").GetString() == "totalAmount");
            Assert.Single(total.GetProperty("steps").EnumerateArray());                                                  // unknown step dropped
            var prompt = f.Ai.Prompts.Last(x => x.Contains("Map each TARGET"));
            Assert.DoesNotContain("INV-SECRET-123", prompt);                                                              // real data never left
            Assert.DoesNotContain("JANE DOE", prompt);

            var gen = await Post(t.Http, "/api/ai/generate-script", new { description = "upper case it", format = "text", sample = "abc" });
            Assert.True(gen.GetProperty("ran").GetBoolean());
            Assert.Equal("ABC", gen.GetProperty("output").GetString());          // the code was executed in the sandbox before being offered

            f.Ai.Responder = _ => "while(true){}";
            var loop = await Post(t.Http, "/api/ai/generate-script", new { description = "bad", format = "text", sample = "abc" });
            Assert.False(loop.GetProperty("ran").GetBoolean());
            Assert.False(string.IsNullOrEmpty(loop.GetProperty("error").GetString()));
        }
        finally { f.Ai.Enabled = false; f.Ai.Responder = _ => ""; }
    }

    [Fact]
    public async Task Ai_explains_errors_from_known_patterns_without_a_provider()
    {
        var t = await NewTenantAsync();
        f.Ai.Enabled = false;
        var id = await CreateAndDeploy(t, FileToFileChannel(UniqueName("exp"), "ex-in", "ex-out", transform: "throw new Error('boom');"));
        Directory.CreateDirectory(TenantPath(t.TenantId, "ex-in"));
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "ex-in/a.txt"), "x");
        var l = await EventuallyV(async () =>
        {
            var r = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}&status=ERROR"));
            return r.GetProperty("total").GetInt32() == 1 ? r : (JsonElement?)null;
        });
        var mid = l.GetProperty("items")[0].GetProperty("id").GetGuid();
        var e = await Post(t.Http, "/api/ai/explain-error", new { messageId = mid });
        Assert.Contains("script", e.GetProperty("text").GetString(), StringComparison.OrdinalIgnoreCase);
    }

    // ---------- code library, counts, bulk ----------

    [Fact]
    public async Task Code_library_functions_are_available_in_scripts_and_bad_code_is_refused()
    {
        var t = await NewTenantAsync();
        var bad = await t.Http.PostAsJsonAsync("/api/code-library", new { name = "broken", code = "function (", enabled = true });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        var ok = await Post(t.Http, "/api/code-library", new { name = "math", description = "helpers", code = "function dbl(x){ return x * 2; }", enabled = true });
        var tested = await Post(t.Http, "/api/scripts/test", new { language = "javascript", kind = "transform", code = "return String(dbl(21));", input = "x" });
        Assert.Equal("42", tested.GetProperty("output").GetString());

        // and inside a running channel
        var id = await CreateAndDeploy(t, FileToFileChannel(UniqueName("lib"), "lib-in", "lib-out", transform: "return String(dbl(Number(msg)));"));
        Directory.CreateDirectory(TenantPath(t.TenantId, "lib-in"));
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "lib-in/n.txt"), "8");
        var text = await Eventually(async () => File.Exists(TenantPath(t.TenantId, "lib-out/n.txt")) ? await File.ReadAllTextAsync(TenantPath(t.TenantId, "lib-out/n.txt")) : null);
        Assert.Equal("16", text);

        var libId = ok.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await t.Http.DeleteAsync($"/api/code-library/{libId}")).StatusCode == HttpStatusCode.NoContent ? HttpStatusCode.OK : HttpStatusCode.BadRequest);
        // another company never sees it
        Assert.Empty((await Body(await (await NewTenantAsync()).Http.GetAsync("/api/code-library"))).EnumerateArray());
        _ = id;
    }

    [Fact]
    public async Task Message_counts_sorting_and_bulk_reprocess()
    {
        var t = await NewTenantAsync();
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("bulk"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-bulk" } },
                destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "bulk-out", ["fileName"] = "{{messageId}}.txt" } } }
            }
        });
        var ids = new List<Guid>();
        foreach (var refId in new[] { "ccc", "aaa", "bbb" })
        {
            var req = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{id}") { Content = new StringContent("m-" + refId) };
            req.Headers.Add("X-Api-Key", "k-bulk"); req.Headers.Add("X-Correlation-Id", refId);
            ids.Add((await Body(await NewClient().SendAsync(req))).GetProperty("messageId").GetGuid());
        }
        await EventuallyV(async () =>
        {
            var c = await Body(await t.Http.GetAsync($"/api/messages/counts?channelId={id}"));
            return c.GetProperty("byStatus").TryGetProperty("SENT", out var s) && s.GetInt32() == 3 ? c : (JsonElement?)null;
        });
        var counts = await Body(await t.Http.GetAsync($"/api/messages/counts?channelId={id}"));
        Assert.Equal(3, counts.GetProperty("all").GetInt32());

        var asc = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}&sort=reference&desc=false"));
        Assert.Equal(new[] { "aaa", "bbb", "ccc" }, asc.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("correlationId").GetString()).ToArray());
        var desc = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}&sort=reference&desc=true&limit=1&offset=1"));
        Assert.Equal("bbb", desc.GetProperty("items")[0].GetProperty("correlationId").GetString());
        Assert.Equal(3, desc.GetProperty("total").GetInt32());

        var bulk = await Post(t.Http, "/api/messages/bulk-reprocess", new { ids });
        Assert.Equal(3, bulk.GetProperty("done").GetInt32());
        var viewer = await NewTenantAsync("Viewer");
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.Http.PostAsJsonAsync("/api/messages/bulk-reprocess", new { ids })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync("/api/messages/bulk-reprocess", new { ids = new Guid[0] })).StatusCode);
    }
    [Fact]
    public async Task Channel_access_lists_hide_and_protect_restricted_channels()
    {
        var admin = await NewTenantAsync();
        var e1 = await NewEditorIn(admin); var e2 = await NewEditorIn(admin);
        async Task<Guid> IdOf(HttpClient c) => (await Body(await c.GetAsync("/api/auth/me"))).GetProperty("id").GetGuid();
        var (id1, id2) = (await IdOf(e1), await IdOf(e2));

        var chId = await CreateAndDeploy(admin, new
        {
            name = UniqueName("secret"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-acl" } },
                destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "acl-out", ["fileName"] = "{{messageId}}.txt" } } }
            }
        });
        var req = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{chId}") { Content = new StringContent("payroll") };
        req.Headers.Add("X-Api-Key", "k-acl");
        var msgId = (await Body(await NewClient().SendAsync(req))).GetProperty("messageId").GetGuid();
        await EventuallyV(async () => (await Body(await admin.Http.GetAsync($"/api/messages/counts?channelId={chId}"))).GetProperty("byStatus").TryGetProperty("SENT", out var s) && s.GetInt32() == 1 ? s : (JsonElement?)null);

        // open to everyone until an access list exists
        Assert.Equal(HttpStatusCode.OK, (await e2.GetAsync($"/api/channels/{chId}")).StatusCode);

        // only e1 (edit) and e2 (view only) may see it
        var set = await admin.Http.PutAsJsonAsync($"/api/channels/{chId}/access", new { entries = new[] { new { userId = id1, level = "edit" }, new { userId = id2, level = "view" } } });
        Assert.Equal(HttpStatusCode.OK, set.StatusCode);
        var e3 = await NewEditorIn(admin);
        Assert.Equal(HttpStatusCode.NotFound, (await e3.GetAsync($"/api/channels/{chId}")).StatusCode);
        Assert.DoesNotContain((await Body(await e3.GetAsync("/api/channels"))).EnumerateArray(), c => c.GetProperty("id").GetGuid() == chId);
        Assert.Equal(0, (await Body(await e3.GetAsync($"/api/messages?channelId={chId}"))).GetProperty("total").GetInt32());
        Assert.Equal(0, (await Body(await e3.GetAsync("/api/messages/counts"))).GetProperty("all").GetInt32());
        Assert.Equal(HttpStatusCode.NotFound, (await e3.GetAsync($"/api/messages/{msgId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await e3.PostAsync($"/api/messages/{msgId}/reprocess", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await e3.PostAsync($"/api/channels/{chId}/undeploy", null)).StatusCode);
        Assert.DoesNotContain((await Body(await e3.GetAsync("/api/dashboard"))).GetProperty("channels").EnumerateArray(), c => c.GetProperty("id").GetGuid() == chId);

        // view-only: may read but not change or reprocess
        Assert.Equal(HttpStatusCode.OK, (await e2.GetAsync($"/api/channels/{chId}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await e2.GetAsync($"/api/messages/{msgId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await e2.PostAsync($"/api/channels/{chId}/undeploy", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await e2.PostAsync($"/api/messages/{msgId}/reprocess", null)).StatusCode);
        Assert.Equal(0, (await Body(await e2.PostAsJsonAsync("/api/messages/bulk-reprocess", new { ids = new[] { msgId } }))).GetProperty("done").GetInt32());

        // edit access: may run it again
        Assert.Equal(HttpStatusCode.OK, (await e1.PostAsync($"/api/messages/{msgId}/reprocess", null)).StatusCode);
        // editors cannot change who has access
        Assert.Equal(HttpStatusCode.Forbidden, (await e1.PutAsJsonAsync($"/api/channels/{chId}/access", new { entries = Array.Empty<object>() })).StatusCode);

        // administrators always see it; clearing the list opens it again
        Assert.Equal(HttpStatusCode.OK, (await admin.Http.GetAsync($"/api/channels/{chId}")).StatusCode);
        await admin.Http.PutAsJsonAsync($"/api/channels/{chId}/access", new { entries = Array.Empty<object>() });
        Assert.Equal(HttpStatusCode.OK, (await e3.GetAsync($"/api/channels/{chId}")).StatusCode);
    }
    [Fact]
    public async Task Soap_destination_wraps_the_body_sends_the_action_and_retries_on_fault()
    {
        var t = await NewTenantAsync();
        using var srv = new HttpListener();
        var port = FreePort();
        srv.Prefixes.Add($"http://localhost:{port}/");
        srv.Start();
        var seen = new List<(string Action, string Body)>();
        var fail = true;
        var serve = Task.Run(async () =>
        {
            while (srv.IsListening)
            {
                HttpListenerContext c;
                try { c = await srv.GetContextAsync(); } catch { break; }
                using var sr = new StreamReader(c.Request.InputStream);
                var body = await sr.ReadToEndAsync();
                lock (seen) seen.Add((c.Request.Headers["SOAPAction"] ?? "", body));
                var reply = fail
                    ? "<s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\"><s:Body><s:Fault><faultcode>s:Server</faultcode><faultstring>Order service is down</faultstring></s:Fault></s:Body></s:Envelope>"
                    : "<s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\"><s:Body><OkResponse/></s:Body></s:Envelope>";
                var bytes = Encoding.UTF8.GetBytes(reply);
                c.Response.StatusCode = fail ? 500 : 200; c.Response.ContentType = "text/xml";
                await c.Response.OutputStream.WriteAsync(bytes); c.Response.Close();
            }
        });
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("soap"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-soap" } },
                destinations = new[] { new { name = "svc", type = "soap", settings = new Dictionary<string, string> { ["url"] = $"http://localhost:{port}/orders", ["soapAction"] = "urn:CreateOrder" } } },
                maxRetries = 3, retryBackoffSeconds = 1
            }
        });
        var req = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{id}") { Content = new StringContent("<CreateOrder><Id>7</Id></CreateOrder>") };
        req.Headers.Add("X-Api-Key", "k-soap");
        var mid = (await Body(await NewClient().SendAsync(req))).GetProperty("messageId").GetGuid();
        await Eventually(async () => { lock (seen) return seen.Count >= 1 ? "ok" : null; }, 30);
        Assert.Equal("\"urn:CreateOrder\"", seen[0].Action);
        Assert.Contains("<soap:Body><CreateOrder><Id>7</Id></CreateOrder></soap:Body>", seen[0].Body);
        var d1 = await Body(await t.Http.GetAsync($"/api/messages/{mid}"));
        await EventuallyV(async () => { var d = await Body(await t.Http.GetAsync($"/api/messages/{mid}")); var e = d.GetProperty("destinations")[0].GetProperty("lastError").GetString(); return e is not null && e.Contains("Order service is down") ? d : (JsonElement?)null; }, 30);

        fail = false;   // the service recovers; the retry succeeds
        await EventuallyV(async () => { var d = await Body(await t.Http.GetAsync($"/api/messages/{mid}")); return d.GetProperty("message").GetProperty("status").GetString() == "SENT" ? d : (JsonElement?)null; }, 40);
        srv.Stop(); await serve;
        _ = d1;
    }

    [Fact]
    public async Task Sql_server_destination_refuses_the_cloud_metadata_address()
    {
        var t = await NewTenantAsync();
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("mssql"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-ms" } },
                destinations = new[] { new { name = "db", type = "db", settings = new Dictionary<string, string> { ["dbType"] = "sqlserver", ["connectionString"] = "Server=169.254.169.254,1433;Database=x;User Id=u;Password=p;Encrypt=True", ["statement"] = "insert into t(x) values (@msg)" } } },
                maxRetries = 0, retryBackoffSeconds = 1
            }
        });
        var req = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{id}") { Content = new StringContent("x") };
        req.Headers.Add("X-Api-Key", "k-ms");
        var mid = (await Body(await NewClient().SendAsync(req))).GetProperty("messageId").GetGuid();
        var d = await EventuallyV(async () => { var x = await Body(await t.Http.GetAsync($"/api/messages/{mid}")); return x.GetProperty("message").GetProperty("status").GetString() == "ERROR" ? x : (JsonElement?)null; }, 30);
        Assert.Contains("blocked", d.GetProperty("destinations")[0].GetProperty("lastError").GetString());
    }
    [Fact]
    public async Task Messages_are_archived_before_they_are_removed_and_nothing_is_lost_if_archiving_fails()
    {
        var t = await NewTenantAsync();
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("arch"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-arch" } },
                destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "arch-out", ["fileName"] = "{{messageId}}.txt" } } }
            }
        });
        foreach (var n in new[] { "one", "two", "three" })
        {
            var req = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{id}") { Content = new StringContent("payload " + n) };
            req.Headers.Add("X-Api-Key", "k-arch");
            await NewClient().SendAsync(req);
        }
        await EventuallyV(async () => { var c = await Body(await t.Http.GetAsync($"/api/messages/counts?channelId={id}")); return c.GetProperty("byStatus").TryGetProperty("SENT", out var s) && s.GetInt32() == 3 ? c : (JsonElement?)null; });

        var opts = f.Services.GetRequiredService<EngineOptions>();
        var repo = f.Services.GetRequiredService<ArchiveRepo>();
        var archiver = f.Services.GetRequiredService<MessageArchiver>();
        var saved = opts.RetentionDays;
        opts.RetentionDays = -1;   // everything counts as old
        try
        {
            await Assert.ThrowsAsync<InvalidOperationException>(() => repo.ArchiveAndPruneAsync(-1, (_, _) => throw new InvalidOperationException("disk full"), t.TenantId));
            Assert.Equal(3, (await Body(await t.Http.GetAsync($"/api/messages?channelId={id}"))).GetProperty("total").GetInt32());   // nothing was deleted

            Assert.Equal(3, await archiver.RunAsync(t.TenantId));
            Assert.Equal(0, (await Body(await t.Http.GetAsync($"/api/messages?channelId={id}"))).GetProperty("total").GetInt32());
        }
        finally { opts.RetentionDays = saved; }

        var dir = TenantPath(t.TenantId, "archive");
        var file = Directory.GetFiles(dir, "*.jsonl.gz").Single();
        using var gz = new System.IO.Compression.GZipStream(File.OpenRead(file), System.IO.Compression.CompressionMode.Decompress);
        var lines = (await new StreamReader(gz).ReadToEndAsync()).Split('\n', StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal(3, lines.Length);
        var first = JsonDocument.Parse(lines[0]).RootElement;
        Assert.StartsWith("payload ", first.GetProperty("content").GetProperty("raw").GetString());
        Assert.Equal("SENT", first.GetProperty("destinations")[0].GetProperty("status").GetString());
    }

    [Fact]
    public async Task Backup_is_exported_and_restored_without_overwriting()
    {
        var t = await NewTenantAsync();
        var tpl = await Body(await t.Http.GetAsync("/api/mapping/templates/csv-to-x12-810"));
        var name = UniqueName("bk-map");
        await Post(t.Http, "/api/mappings", new { name, description = "d", definition = tpl.GetProperty("definition") }, HttpStatusCode.Created);
        await Post(t.Http, "/api/code-library", new { name = "bkHelper", description = "", code = "function bkHelper() { return 1; }", enabled = true });

        var backup = await Body(await t.Http.GetAsync("/api/backup"));
        Assert.Equal(1, backup.GetProperty("version").GetInt32());
        Assert.Contains(backup.GetProperty("mappings").EnumerateArray(), m => m.GetProperty("name").GetString() == name);

        // everything already exists, so nothing is added and nothing is overwritten
        var again = await Post(t.Http, "/api/backup/restore", backup);
        Assert.Equal(0, again.GetProperty("mappings").GetInt32());
        Assert.True(again.GetProperty("skipped").GetInt32() >= 2);

        // a second tenant gets the missing items back, as drafts
        var other = await NewTenantAsync();
        var back = await Post(other.Http, "/api/backup/restore", backup);
        Assert.Equal(1, back.GetProperty("mappings").GetInt32());
        Assert.Equal(1, back.GetProperty("codeTemplates").GetInt32());
        var list = await Body(await other.Http.GetAsync("/api/mappings"));
        Assert.Equal("DRAFT", list.EnumerateArray().First(m => m.GetProperty("name").GetString() == name).GetProperty("status").GetString());
    }

    [Fact]
    public async Task Shadow_compare_reports_matching_and_differing_outputs()
    {
        var t = await NewTenantAsync();
        var tpl = await Body(await t.Http.GetAsync("/api/mapping/templates/csv-to-x12-810"));
        var def = tpl.GetProperty("definition");
        var input = def.GetProperty("sourceSample").GetString();
        var run = await Post(t.Http, "/api/mappings/run", new { definition = def, input });
        var output = run.GetProperty("output").GetString()!;

        var res = await Post(t.Http, "/api/mappings/shadow-compare", new
        {
            definition = def,
            cases = new[]
            {
                new { name = "same", input, expected = output.Replace("\r\n", "\n") + "  " },
                new { name = "different", input, expected = output.Replace("INV-1001", "INV-9999") }
            }
        });
        Assert.Equal(1, res.GetProperty("same").GetInt32());
        Assert.Equal(1, res.GetProperty("different").GetInt32());
        var diff = res.GetProperty("results")[1];
        Assert.False(diff.GetProperty("match").GetBoolean());
        Assert.Contains("INV-1001", diff.GetProperty("firstDifference").GetString());
    }
    [Fact]
    public async Task Partner_profiles_turn_one_vendors_850_into_anothers_by_business_field()
    {
        var t = await NewTenantAsync();
        const string sample = Engine.Mapping.BuiltInTemplates.Edi850Sample;
        var tree = await Post(t.Http, "/api/mappings/inspect", new { format = "x12", text = sample, options = new { } });
        string Find(string suffix) { string? hit = null; void Walk(JsonElement n) { if (hit is null && n.GetProperty("name").GetString()!.EndsWith(suffix) && n.GetProperty("kind").GetString() == "value") hit = n.GetProperty("path").GetString(); if (n.TryGetProperty("children", out var ch)) foreach (var c in ch.EnumerateArray()) Walk(c); } Walk(tree.GetProperty("tree")); return hit ?? throw new Exception("no field " + suffix); }
        var (sender, qty, sku) = (Find("ISA06"), Find("PO102"), Find("PO107"));

        // Medline keeps the SKU in PO107; OnCare wants the same value in PO109 of its own 850
        var medline = await Post(t.Http, "/api/partners", new
        {
            name = UniqueName("Medline"), format = "x12", options = new { }, identifyPath = sender, identifyValue = "BUYER", sample,
            fields = new[] { new { key = "SKU", path = sku }, new { key = "Quantity", path = qty }, new { key = "Weight", path = qty } }
        }, HttpStatusCode.Created);
        var oncare = await Post(t.Http, "/api/partners", new
        {
            name = UniqueName("OnCare"), format = "x12", options = new { setId = "850", senderId = "ONCARE", receiverId = "HOSP" },
            fields = new[] { new { key = "sku", path = sku.Replace("PO107", "PO109") }, new { key = "QUANTITY", path = qty } }
        }, HttpStatusCode.Created);

        // recognises the file and shows what the SKU is in it
        var det = await Post(t.Http, "/api/partners/detect", new { text = sample });
        var m = det.GetProperty("matches")[0];
        Assert.Equal(medline.GetProperty("id").GetGuid(), m.GetProperty("id").GetGuid());
        Assert.Equal("A100", m.GetProperty("values").GetProperty("SKU").GetString());

        var built = await Post(t.Http, "/api/partners/build-mapping", new { fromId = medline.GetProperty("id").GetGuid(), toId = oncare.GetProperty("id").GetGuid() });
        Assert.Equal(2, built.GetProperty("linked").GetArrayLength());           // names match whatever the letter case
        Assert.Equal("Weight", built.GetProperty("notInReceiver")[0].GetString());

        var conv = await Post(t.Http, "/api/partners/convert", new { text = sample, toId = oncare.GetProperty("id").GetGuid() });
        Assert.Equal(medline.GetProperty("name").GetString(), conv.GetProperty("from").GetString());
        var po1 = conv.GetProperty("output").GetString()!.Split('~').Select(s => s.Trim()).First(s => s.StartsWith("PO1*"));
        Assert.Equal("A100", po1.Split('*')[9]);            // SKU now sits in PO109
    }
    [Fact]
    public async Task Connection_test_reports_success_and_a_clear_reason_for_failure()
    {
        var t = await NewTenantAsync("Editor");
        // the local SFTP server from the docker stack
        var ok = await Post(t.Http, "/api/connectors/test", new { type = "sftp", settings = new Dictionary<string, string> { ["host"] = "localhost", ["port"] = "2222", ["username"] = "partner1", ["password"] = "partner1pw", ["remoteDirectory"] = "upload" } });
        Assert.True(ok.GetProperty("ok").GetBoolean(), ok.ToString());
        Assert.Contains(ok.GetProperty("steps").EnumerateArray(), s => s.GetString()!.StartsWith("Signed in"));
        var badPw = await Post(t.Http, "/api/connectors/test", new { type = "sftp", settings = new Dictionary<string, string> { ["host"] = "localhost", ["port"] = "2222", ["username"] = "partner1", ["password"] = "wrong" } });
        Assert.False(badPw.GetProperty("ok").GetBoolean());
        Assert.Contains("refused", badPw.GetProperty("message").GetString());
        var closed = await Post(t.Http, "/api/connectors/test", new { type = "mllp", settings = new Dictionary<string, string> { ["host"] = "localhost", ["port"] = FreePort().ToString() } });
        Assert.False(closed.GetProperty("ok").GetBoolean());
        Assert.Contains("nothing is listening", closed.GetProperty("message").GetString());
        var db = await Post(t.Http, "/api/connectors/test", new { type = "db", settings = new Dictionary<string, string> { ["connectionString"] = "Host=localhost;Port=5432;Database=nexbridge;Username=nexbridge_app;Password=app_dev_pw_ChangeMe1" } });
        Assert.True(db.GetProperty("ok").GetBoolean(), db.ToString());
        // a masked secret can only be tested from a saved channel
        await Post(t.Http, "/api/connectors/test", new { type = "sftp", settings = new Dictionary<string, string> { ["host"] = "localhost", ["password"] = "********" } }, HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Health_shows_connection_checks_and_connection_down_alert_fires()
    {
        var t = await NewTenantAsync();
        var deadPort = FreePort();
        var chId = await CreateAndDeploy(t, new
        {
            name = UniqueName("health"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-health" } },
                destinations = new[] { new { name = "Lab system", type = "mllp", settings = new Dictionary<string, string> { ["host"] = "localhost", ["port"] = deadPort.ToString() } } }
            }
        });
        await f.Services.GetRequiredService<ConnectivityMonitor>().CheckAllAsync(default);
        var h = await Body(await t.Http.GetAsync("/api/health"));
        var conn = h.GetProperty("connections").EnumerateArray().Single(c => c.GetProperty("channelId").GetGuid() == chId);
        Assert.False(conn.GetProperty("ok").GetBoolean());
        Assert.Equal("Lab system", conn.GetProperty("connector").GetString());
        Assert.Equal($"localhost:{deadPort}", conn.GetProperty("target").GetString());
        Assert.True(h.GetProperty("summary").GetProperty("connectionsDown").GetInt32() >= 1);

        await Post(t.Http, "/api/alerts", new { name = "Down", kind = "connection-down", channelId = chId, threshold = 1, windowMinutes = 5, cooldownMinutes = 60, enabled = true }, HttpStatusCode.Created);
        var svc = f.Services.GetRequiredService<AlertService>();
        Assert.True(await svc.EvaluateAllAsync(DateTime.UtcNow, default) >= 1);
        var events = await Body(await t.Http.GetAsync("/api/alerts/events"));
        Assert.Contains("Cannot reach", events[0].GetProperty("message").GetString());
        Assert.Contains("Lab system", events[0].GetProperty("message").GetString());
    }
    [Fact]
    public async Task Script_source_configuration_deploy_script_and_postprocessor_run()
    {
        var t = await NewTenantAsync();
        var name = UniqueName("js-reader");
        var body = new
        {
            name,
            config = new
            {
                source = new { type = "script", settings = new Dictionary<string, string> { ["pollSeconds"] = "1" } },
                sourceScript = new { language = "mirth", code = "if (globalMap.get('done')) return; globalMap.put('done', true); return [configurationMap.get('GREETING') + '-1', globalMap.get('fromDeploy')];", inType = "RAW" },
                deployScript = new { language = "mirth", code = "globalMap.put('fromDeploy', 'deployed');", inType = "RAW" },
                postprocessor = new { language = "mirth", code = "FileUtil.write('post/log.txt', true, msg + '\\n');", inType = "RAW" },
                destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "{{cfg.OUT_DIR}}", ["fileName"] = "{{messageId}}.txt" } } }
            }
        };
        // a missing configuration value stops the channel from starting, with a clear reason
        var created = await Post(t.Http, "/api/channels", body, HttpStatusCode.Created);
        var id = created.GetProperty("id").GetGuid();
        var dep = await t.Http.PostAsync($"/api/channels/{id}/deploy", null);
        Assert.Contains("OUT_DIR", await dep.Content.ReadAsStringAsync());

        await t.Http.PutAsJsonAsync("/api/config", new { key = "OUT_DIR", value = "cfg-out", secret = false });
        await t.Http.PutAsJsonAsync("/api/config", new { key = "GREETING", value = "hello", secret = true });
        var list = await Body(await t.Http.GetAsync("/api/config"));
        Assert.Equal("********", list.EnumerateArray().First(v => v.GetProperty("key").GetString() == "GREETING").GetProperty("value").GetString());

        Assert.Equal(HttpStatusCode.OK, (await t.Http.PostAsync($"/api/channels/{id}/deploy", null)).StatusCode);
        var outDir = TenantPath(t.TenantId, "cfg-out");
        await Eventually(async () => { await Task.CompletedTask; return Directory.Exists(outDir) && Directory.GetFiles(outDir).Length >= 2 ? "ok" : null; });
        var texts = Directory.GetFiles(outDir).Select(File.ReadAllText).OrderBy(x => x).ToList();
        Assert.Equal(new[] { "deployed", "hello-1" }, texts);
        var log = TenantPath(t.TenantId, "post/log.txt");
        await Eventually(async () => { await Task.CompletedTask; return File.Exists(log) && File.ReadAllLines(log).Length >= 2 ? "ok" : null; });
    }
    [Fact]
    public async Task Bad_request_bodies_get_a_clear_400_and_schedules_need_a_channel()
    {
        var t = await NewTenantAsync();
        var bad = await t.Http.PostAsync("/api/schedules", new StringContent("{\"name\":\"x\",\"channelId\":\"\",\"cron\":\"0 6 * * *\",\"timezone\":\"UTC\",\"enabled\":true}", Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.Contains("channelId", (await Body(bad)).GetProperty("error").GetString());
        var none = await t.Http.PostAsJsonAsync("/api/schedules", new { name = "x", channelId = (Guid?)null, cron = "0 6 * * *", timezone = "UTC", enabled = true });
        Assert.Equal(HttpStatusCode.BadRequest, none.StatusCode);
        Assert.Contains("Choose the channel", (await Body(none)).GetProperty("error").GetString());
        // the preview works without a channel
        var prev = await t.Http.PostAsJsonAsync("/api/schedules/preview", new { name = "x", channelId = (Guid?)null, cron = "0 6 * * *", timezone = "UTC", enabled = true });
        Assert.Equal(HttpStatusCode.OK, prev.StatusCode);
    }

    [Fact]
    public async Task Large_messages_are_kept_outside_the_database_and_delivered_whole()
    {
        var t = await NewTenantAsync();
        var chId = await CreateAndDeploy(t, new
        {
            name = UniqueName("large"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-large" } },
                destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "large-out", ["fileName"] = "{{messageId}}.txt" } } }
            }
        });
        var big = string.Concat(Enumerable.Range(0, 120_000).Select(i => $"LINE{i:D7}|")) ;   // about 1.4 MB
        var req = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{chId}") { Content = new StringContent(big) };
        req.Headers.Add("X-Api-Key", "k-large");
        var resp = await NewClient().SendAsync(req);
        Assert.True(resp.IsSuccessStatusCode, resp.StatusCode.ToString());
        var msgId = (await Body(resp)).GetProperty("messageId").GetGuid();
        var dir = TenantPath(t.TenantId, "large-out");
        await Eventually(async () => { await Task.CompletedTask; return Directory.Exists(dir) && Directory.GetFiles(dir).Length == 1 ? "ok" : null; });
        Assert.Equal(big, await File.ReadAllTextAsync(Directory.GetFiles(dir)[0]));
        // the database only holds a short reference
        var db = f.Services.GetRequiredService<Db>();
        await using (var c = await db.OpenSystemAsync())
        {
            await using var cmd = new Npgsql.NpgsqlCommand("select length(content) from message_content where message_id = @id and kind = 'raw'", c);
            cmd.Parameters.AddWithValue("id", msgId);
            Assert.True(Convert.ToInt32(await cmd.ExecuteScalarAsync()) < 200);
        }
        var detail = await Body(await t.Http.GetAsync($"/api/messages/{msgId}"));
        Assert.Equal(big.Length, detail.GetProperty("raw").GetString()!.Length);
    }

    [Fact]
    public async Task Only_one_node_holds_a_source_lease_until_it_lets_go()
    {
        var t = await NewTenantAsync();
        var chId = await CreateAndDeploy(t, new
        {
            name = UniqueName("lease"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k" } },
                destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "lease-out" } } }
            }
        });
        var leases = f.Services.GetRequiredService<LeaseRepo>();
        Assert.True(await leases.TryAcquireAsync(chId, "node-a", TimeSpan.FromSeconds(30)));
        Assert.True(await leases.TryAcquireAsync(chId, "node-a", TimeSpan.FromSeconds(30)));      // renew
        Assert.False(await leases.TryAcquireAsync(chId, "node-b", TimeSpan.FromSeconds(30)));     // taken
        await leases.ReleaseAsync(chId, "node-a");
        Assert.True(await leases.TryAcquireAsync(chId, "node-b", TimeSpan.FromSeconds(1)));
        await Task.Delay(1500);                                                                   // node-b stopped renewing
        Assert.True(await leases.TryAcquireAsync(chId, "node-a", TimeSpan.FromSeconds(30)));
        await leases.ReleaseAsync(chId, "node-a");
    }
    [Fact]
    public async Task A_file_taken_in_twice_becomes_one_message()
    {
        var t = await NewTenantAsync();
        var chId = await CreateAndDeploy(t, new
        {
            name = UniqueName("dedup"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k" } },
                destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "dedup-out" } } }
            }
        });
        var rt = f.Services.GetRequiredService<EngineManager>().Get(chId)!;
        var map = new Dictionary<string, string> { ["filename"] = "PO-1.edi" };
        var first = await rt.ReceiveAsync(new InboundMessage("ST*850~", map, null, "PO-1.edi|7|123"), default);
        var again = await rt.ReceiveAsync(new InboundMessage("ST*850~", map, null, "PO-1.edi|7|123"), default);
        Assert.False(again.Failed);
        Assert.Equal("DUPLICATE", again.Status);
        Assert.Equal(first.MessageId, again.MessageId);
        var counts = await Body(await t.Http.GetAsync($"/api/messages/counts?channelId={chId}"));
        Assert.Equal(1, counts.GetProperty("byStatus").EnumerateObject().Sum(p => p.Value.GetInt32()));
    }
    [Fact]
    public async Task Dashboard_operations_pause_send_clear_and_destination_set()
    {
        var t = await NewTenantAsync();
        var chId = await CreateAndDeploy(t, new
        {
            name = UniqueName("ops"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-ops" } },
                // the source script sends HL7 lab results to the lab destination only
                transformer = new { language = "javascript", code = "if (msg.indexOf('ORU') >= 0) destinationSet.removeAllExcept(['Lab']); return msg;" },
                destinations = new[]
                {
                    new { name = "Lab", type = "file", settings = new Dictionary<string, string> { ["directory"] = "ops-lab" } },
                    new { name = "Billing", type = "file", settings = new Dictionary<string, string> { ["directory"] = "ops-bill" } }
                }
            }
        });
        Assert.Equal(HttpStatusCode.OK, (await t.Http.PutAsJsonAsync($"/api/channels/{chId}/organize", new { group = "Hospital A", tags = new[] { "HL7", "lab" } })).StatusCode);
        var sent = await Post(t.Http, $"/api/channels/{chId}/send", new { content = "MSH|^~\\&|LAB||||||ORU^R01" });
        Assert.Equal("QUEUED", sent.GetProperty("status").GetString());
        var detail = await Body(await t.Http.GetAsync($"/api/messages/{sent.GetProperty("messageId").GetGuid()}"));
        var dstatus = detail.GetProperty("destinations").EnumerateArray().ToDictionary(d => d.GetProperty("destinationName").GetString()!, d => d.GetProperty("status").GetString());
        Assert.Equal("FILTERED", dstatus["Billing"]);

        var dash = await Body(await t.Http.GetAsync("/api/dashboard/channels"));
        var row = dash.GetProperty("channels").EnumerateArray().Single(c => c.GetProperty("id").GetGuid() == chId);
        Assert.Equal("Hospital A", row.GetProperty("group").GetString());
        Assert.Equal(1, row.GetProperty("received").GetInt64());
        Assert.Equal(row.GetProperty("revision").GetInt32(), row.GetProperty("deployedRevision").GetInt32());
        Assert.Equal("Listening", row.GetProperty("source").GetProperty("status").GetString());

        await Post(t.Http, $"/api/channels/{chId}/clear-stats", new { });
        var after = (await Body(await t.Http.GetAsync("/api/dashboard/channels"))).GetProperty("channels").EnumerateArray().Single(c => c.GetProperty("id").GetGuid() == chId);
        Assert.Equal(0, after.GetProperty("received").GetInt64());
        var life = (await Body(await t.Http.GetAsync("/api/dashboard/channels?stats=lifetime"))).GetProperty("channels").EnumerateArray().Single(c => c.GetProperty("id").GetGuid() == chId);
        Assert.Equal(1, life.GetProperty("received").GetInt64());

        await Post(t.Http, $"/api/channels/{chId}/pause", new { });
        var paused = (await Body(await t.Http.GetAsync("/api/dashboard/channels"))).GetProperty("channels").EnumerateArray().Single(c => c.GetProperty("id").GetGuid() == chId);
        Assert.Equal("PAUSED", paused.GetProperty("state").GetString());
        await Post(t.Http, $"/api/channels/{chId}/resume", new { });

        var conn = await Body(await t.Http.GetAsync($"/api/logs/connections?channelId={chId}"));
        Assert.Contains(conn.EnumerateArray(), e => e.GetProperty("event").GetString() == "Paused");
        var removed = await t.Http.DeleteAsync($"/api/channels/{chId}/messages");
        Assert.Equal(1, (await Body(removed)).GetProperty("removed").GetInt32());
    }

    [Fact]
    public async Task Web_service_listener_takes_soap_calls_and_publishes_a_wsdl()
    {
        var t = await NewTenantAsync();
        var chId = await CreateAndDeploy(t, new
        {
            name = UniqueName("soap-in"),
            config = new
            {
                source = new { type = "soap", settings = new Dictionary<string, string> { ["apiKey"] = "k-soap" } },
                destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "soap-in", ["fileName"] = "{{messageId}}.xml" } } }
            }
        });
        var anon = NewClient();
        var wsdl = await anon.GetStringAsync($"/ws/{chId}?wsdl");
        Assert.Contains("acceptMessage", wsdl);
        const string env = "<soap:Envelope xmlns:soap=\"http://schemas.xmlsoap.org/soap/envelope/\"><soap:Body><acceptMessage xmlns=\"urn:x\"><arg0>MSH|^~\\&amp;|A</arg0></acceptMessage></soap:Body></soap:Envelope>";
        var req = new HttpRequestMessage(HttpMethod.Post, $"/ws/{chId}") { Content = new StringContent(env, Encoding.UTF8, "text/xml") };
        req.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes("any:k-soap")));
        var resp = await anon.SendAsync(req);
        var text = await resp.Content.ReadAsStringAsync();
        Assert.True(resp.IsSuccessStatusCode, text);
        Assert.Contains("<return>QUEUED</return>", text);
        var dir = TenantPath(t.TenantId, "soap-in");
        await Eventually(async () => { await Task.CompletedTask; return Directory.Exists(dir) && Directory.GetFiles(dir).Length == 1 ? "ok" : null; });
        Assert.Equal("MSH|^~\\&|A", await File.ReadAllTextAsync(Directory.GetFiles(dir)[0]));
        var bad = new HttpRequestMessage(HttpMethod.Post, $"/ws/{chId}") { Content = new StringContent(env, Encoding.UTF8, "text/xml") };
        var badResp = await anon.SendAsync(bad);
        Assert.Equal(HttpStatusCode.Unauthorized, badResp.StatusCode);
        Assert.Contains("soap:Fault", await badResp.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Global_scripts_server_settings_and_user_profiles()
    {
        var t = await NewTenantAsync();
        await t.Http.PutAsJsonAsync("/api/settings/tenant", new { globalPreprocessor = new { language = "javascript", code = "return msg + '|global';", enabled = true } });
        var chId = await CreateAndDeploy(t, new
        {
            name = UniqueName("global"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-g" } },
                destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "global-out" } } }
            }
        });
        var sent = await Post(t.Http, $"/api/channels/{chId}/send", new { content = "hello" });
        var dir = TenantPath(t.TenantId, "global-out");
        await Eventually(async () => { await Task.CompletedTask; return Directory.Exists(dir) && Directory.GetFiles(dir).Length == 1 ? "ok" : null; });
        Assert.Equal("hello|global", await File.ReadAllTextAsync(Directory.GetFiles(dir)[0]));

        var super = await SuperAsync();
        var put = await super.PutAsJsonAsync("/api/settings/server", new { environmentName = "Production", environmentColor = "#b42318", autoLogoutMinutes = 30, loginNotice = "Authorised use only.", requireConsent = true, smtpHost = "", smtpPort = 587, smtpSecurity = "starttls", smtpUser = "", smtpPassword = "", smtpFrom = "", smtpTimeoutSeconds = 20 });
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        var pub = await Body(await NewClient().GetAsync("/api/settings/public"));
        Assert.Equal("Production", pub.GetProperty("environmentName").GetString());
        Assert.True(pub.GetProperty("requireConsent").GetBoolean());
        Assert.Equal(HttpStatusCode.Forbidden, (await t.Http.GetAsync("/api/settings/server")).StatusCode);   // tenant admins cannot
        Assert.Equal(HttpStatusCode.Forbidden, (await t.Http.GetAsync("/api/logs/server")).StatusCode);
        await super.PutAsJsonAsync("/api/settings/server", new { environmentName = "", environmentColor = "#0f7b4f", autoLogoutMinutes = 0, loginNotice = "", requireConsent = false, smtpPort = 587, smtpTimeoutSeconds = 20 });

        var me = await Body(await t.Http.GetAsync("/api/auth/me"));
        var uid = me.GetProperty("id").GetGuid();
        await t.Http.PutAsJsonAsync($"/api/users/{uid}/profile", new { firstName = "Asha", lastName = "Rao", phone = "555-0100", organization = "Supply", description = "Lead" });
        var users = await Body(await t.Http.GetAsync("/api/users"));
        var u = users.EnumerateArray().Single(x => x.GetProperty("id").GetGuid() == uid);
        Assert.Equal("Asha", u.GetProperty("firstName").GetString());
        Assert.Equal("Supply", u.GetProperty("organization").GetString());
    }
    [Fact]
    public async Task Mirth_code_template_library_is_imported_and_unsafe_code_is_left_switched_off()
    {
        var t = await NewTenantAsync("Editor");
        const string xml = """
            <codeTemplateLibrary version="4.5.0"><name>Helpers</name><codeTemplates>
              <codeTemplate version="4.5.0"><name>padZero</name><properties class="x"><type>FUNCTION</type><code>function padZero(n, w) { var s = String(n); while (s.length &lt; w) s = '0' + s; return s; }</code></properties></codeTemplate>
              <codeTemplate version="4.5.0"><name>readFile</name><properties class="x"><type>FUNCTION</type><code>function readFile(p) { return new Packages.java.net.Socket(p, 25).isConnected(); }</code></properties></codeTemplate>
              <codeTemplate version="4.5.0"><name>firstName</name><properties class="x"><type>FUNCTION</type><code>function firstName() { return msg['PID']['PID.5']['PID.5.2'].toString(); }</code></properties></codeTemplate>
              <codeTemplate version="4.5.0"><name>empty</name><properties class="x"><type>FUNCTION</type><code></code></properties></codeTemplate>
            </codeTemplates></codeTemplateLibrary>
            """;
        var dry = await Post(t.Http, "/api/import/mirth-code-templates", new { xml, create = false });
        Assert.Equal(3, dry.GetProperty("templates").GetArrayLength());     // the empty one is skipped
        var byName = dry.GetProperty("templates").EnumerateArray().ToDictionary(x => x.GetProperty("name").GetString()!);
        Assert.True(byName["padZero"].GetProperty("enabled").GetBoolean());
        Assert.False(byName["readFile"].GetProperty("enabled").GetBoolean());
        Assert.Contains("Java classes", byName["readFile"].GetProperty("warnings")[0].GetString());
        Assert.Empty((await Body(await t.Http.GetAsync("/api/code-library"))).EnumerateArray());   // dry run saved nothing

        var made = await Post(t.Http, "/api/import/mirth-code-templates", new { xml, create = true });
        Assert.Equal(3, made.GetProperty("created").GetInt32());
        var run = await Post(t.Http, "/api/scripts/test", new { language = "javascript", kind = "transform", code = "return padZero(7, 3);", input = "x" });
        Assert.Equal("007", run.GetProperty("output").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync("/api/import/mirth-code-templates", new { xml = "<channel/>", create = false })).StatusCode);
    }}
