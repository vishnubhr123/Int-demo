using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Runtime.Routing;
namespace Engine.Tests;

/// <summary>Made-up documents for the document router tests.</summary>
internal static class RouterSamples
{
    public static string Isa(char el, string sender, string receiver, string control, char seg = '~') =>
        string.Join(el, "ISA", "00", new string(' ', 10), "00", new string(' ', 10), "ZZ", sender.PadRight(15), "ZZ", receiver.PadRight(15), "261117", "0306", "U", "00401", control.PadLeft(9, '0'), "0", "P", ">") + seg;

    public static string Invoice810(string sender = "5550001234", string receiver = "DEMOBUYERID") =>
        Isa('*', sender, receiver, "35320") + $"GS*IN*{sender}*{receiver}*20261117*0306*35320*X*004010~ST*810*0001~BIG*20261116*B000001*20261116*PO0000001~" +
        "N1*ST*Sunrise Care Center*91*100200~IT1*1*2*EA*16.50**VN*683~TDS*3300~CTT*1~SE*7*0001~GE*1*35320~IEA*1*000035320~";

    // element separator | and segment terminator ^ as some partners send them
    public static string Ack855(string sender = "OTHERSUPPLIER", string receiver = "DEMOBUYERID") =>
        Isa('|', sender, receiver, "77", '^') + $"GS|PR|{sender}|{receiver}|20261117|0306|77|X|004010^ST|855|0001^BAK|00|AC|PO0000001|20261116^" +
        "PO1|1|2|EA|16.50||VN|683^ACK|IA|2|EA^CTT|1^SE|6|0001^GE|1|77^IEA|1|000000077^";

    public const string Invoic = "UNA:+.? 'UNB+UNOC:3+SUPPLIER1:14+BUYER1:14+261117:0306+REF001'UNH+1+INVOIC:D:96A:UN'BGM+380+INV001+9'DTM+137:20261117:102'UNT+4+1'UNZ+1+REF001'";
    public const string Hl7 = "MSH|^~\\&|LAB|NORTHLAB|EHR|CLINIC|20261117030600||ORM^O01|MSG0001|P|2.5\rPID|1||12345||DOE^JANE\r";
    public const string CxmlOrder = "<?xml version=\"1.0\"?><cXML payloadID=\"PL-1\" version=\"1.2.050\"><Header><From><Credential domain=\"DUNS\"><Identity>BUYER1</Identity></Credential></From>" +
        "<To><Credential domain=\"DUNS\"><Identity>SUPPLIER1</Identity></Credential></To></Header><Request><OrderRequest><OrderRequestHeader orderID=\"PO-9\"/></OrderRequest></Request></cXML>";
}

public class DocumentsTests
{
    [Fact]
    public void Each_kind_of_file_is_recognised_by_its_content()
    {
        var inv = Documents.Classify(RouterSamples.Invoice810());
        Assert.Equal(("x12", "810", "x12:810", "5550001234", "DEMOBUYERID", "000035320"), (inv.Format, inv.Type, inv.Key, inv.Sender, inv.Receiver, inv.Control));
        Assert.Equal("004010", inv.Version);

        var ack = Documents.Classify(RouterSamples.Ack855());
        Assert.Equal(("x12:855", "OTHERSUPPLIER"), (ack.Key, ack.Sender));

        var edi = Documents.Classify(RouterSamples.Invoic);
        Assert.Equal(("edifact", "edifact:INVOIC", "SUPPLIER1", "BUYER1", "REF001", "D96A"), (edi.Format, edi.Key, edi.Sender, edi.Receiver, edi.Control, edi.Version));

        var hl7 = Documents.Classify(RouterSamples.Hl7);
        Assert.Equal(("hl7:ORM^O01", "NORTHLAB", "CLINIC", "MSG0001", "2.5"), (hl7.Key, hl7.Sender, hl7.Receiver, hl7.Control, hl7.Version));

        var cx = Documents.Classify(RouterSamples.CxmlOrder);
        Assert.Equal(("xml:cXML-OrderRequest", "BUYER1", "SUPPLIER1", "PL-1"), (cx.Key, cx.Sender, cx.Receiver, cx.Control));

        Assert.Equal("json:Patient", Documents.Classify("{\"resourceType\":\"Patient\",\"id\":\"p1\"}").Key);
        Assert.Equal("xml:Order", Documents.Classify("<Order><Id>1</Id></Order>").Key);
        Assert.Equal("csv", Documents.Classify("sku,qty\nA1,2\nB2,5\n").Key);
        Assert.Equal("text", Documents.Classify("hello").Key);
        Assert.Equal("empty", Documents.Classify("  \r\n").Key);
        // two document types in one interchange
        var mixed = RouterSamples.Invoice810().Replace("GE*1*35320~", "ST*855*0002~BAK*00*AC*PO1*20261116~SE*3*0002~GE*2*35320~");
        Assert.Equal("x12:mixed", Documents.Classify(mixed).Key);
        Assert.Equal(new[] { "810", "855" }, Documents.Classify(mixed).Types);
    }

    [Fact]
    public void The_common_transform_writes_json_xml_and_csv()
    {
        var json = JsonNode.Parse(Documents.Convert(RouterSamples.Invoice810(), "json"))!;
        Assert.Equal("810", json["type"]!.GetValue<string>());
        Assert.Equal("5550001234", json["sender"]!.GetValue<string>());
        Assert.Equal("810", json["documents"]![0]!["setId"]!.GetValue<string>());

        var xml = System.Xml.Linq.XElement.Parse(Documents.Convert(RouterSamples.Ack855(), "xml"));
        Assert.Contains(xml.Descendants(), e => e.Name.LocalName == "type" && e.Value == "855");

        var csv = Documents.Convert(RouterSamples.Ack855(), "csv").Split("\r\n");
        Assert.StartsWith("ISA,00,", csv[0]);
        Assert.Contains("BAK,00,AC,PO0000001,20261116", csv);

        var edi = JsonNode.Parse(Documents.Convert(RouterSamples.Invoic, "json"))!;
        Assert.Equal("INVOIC", edi["documents"]![0]!["messageType"]!.GetValue<string>());
        var hl7 = JsonNode.Parse(Documents.Convert(RouterSamples.Hl7, "json"))!;
        Assert.Equal("ORM^O01", hl7["type"]!.GetValue<string>());
        Assert.Contains("path,value", Documents.Convert(RouterSamples.CxmlOrder, "csv"));
        Assert.Equal(RouterSamples.Hl7, Documents.Convert(RouterSamples.Hl7, "same"));
        Assert.Throws<ArgumentException>(() => Documents.Convert("x", "pdf"));
    }

    [Fact]
    public void Router_plan_is_made_of_ordinary_channels()
    {
        var req = new RouterRequest
        {
            Name = "Supply", Format = "json",
            Routes = [new() { Key = "x12:810", Label = "810 Invoice" }, new() { Key = "x12:855", Format = "xml" }],
            Vendors = [new() { Name = "Acme Supply", Ids = ["5550001234"], Delivery = new() { Type = "file", Settings = new() { ["directory"] = "out/acme" } } }],
            Acknowledge = true
        };
        Assert.Empty(RouterBuilder.Validate(req));
        var plan = RouterBuilder.Build(req);
        Assert.Equal(new[] { "Supply - Intake", "Supply - X12 855", "Supply - 810 Invoice", "Supply - Vendor Acme Supply" }, plan.Channels.Select(c => c.Name));
        var intake = plan.Channels[0].Config;
        Assert.Equal("router/supply/in", intake.Source.Get("directory"));
        Assert.Equal(new[] { "Route 810 Invoice", "Route X12 855", "Unrecognised" }, intake.Destinations.Select(d => d.Name));
        Assert.Equal("x12:810", intake.Destinations[0].Filter!.Rules![0].Values[0]);
        var inv = plan.Channels.Single(c => c.Name == "Supply - 810 Invoice").Config;
        Assert.Contains("nbRouterTransform(msg, 'json')", inv.Transformer!.Code);
        Assert.True(inv.X12!.Enabled);
        Assert.Equal(new[] { "Acknowledgment", "To Acme Supply", "No vendor" }, inv.Destinations.Select(d => d.Name));
        Assert.Equal(new[] { "Supply - Vendor Acme Supply" }, inv.DependsOn);
        Assert.Contains("nbRouterTransform(msg, 'xml')", plan.Channels[1].Config.Transformer!.Code);
        Assert.All(plan.Channels, c => Assert.Empty(c.Config.Validate()));

        Assert.Contains(RouterBuilder.Validate(new RouterRequest { Name = "x", Routes = [new() { Key = "pdf:1" }] }), e => e.Contains("not a document type"));
        Assert.Contains(RouterBuilder.Validate(new RouterRequest { Name = "x", Routes = [new() { Key = "x12:810" }], Vendors = [new() { Name = "V", Delivery = new() { Type = "file", Settings = new() { ["directory"] = "a" } } }] }), e => e.Contains("at least one id"));
        Assert.Contains(RouterBuilder.Validate(new RouterRequest { Name = "x", Routes = [new() { Key = "x12:810" }], BaseFolder = "../up" }), e => e.Contains("relative"));
    }
}

public partial class ApiIntegrationTests
{
    [Fact]
    public async Task Document_router_sends_each_file_by_type_through_the_shared_transform_to_its_vendor()
    {
        var t = await NewTenantAsync();
        var name = UniqueName("Router");
        var router = new
        {
            name, format = "json", acknowledge = true, baseFolder = "rt",
            routes = new object[] { new { key = "x12:810", label = "810 Invoice" }, new { key = "x12:855", label = "855 PO Ack", format = "csv" } },
            vendors = new object[] { new { name = "Acme Supply", ids = new[] { "5550001234" }, delivery = new { type = "file", settings = new Dictionary<string, string> { ["directory"] = "rt/vendor-acme" } } } }
        };
        // preview first: nothing is created
        var plan = await Post(t.Http, "/api/router/plan", router);
        Assert.Equal(0, plan.GetProperty("errors").GetArrayLength());
        Assert.Equal(4, plan.GetProperty("plan").GetProperty("channels").GetArrayLength());

        var made = await Post(t.Http, "/api/router", new { router, deploy = true });
        Assert.Equal(0, made.GetProperty("deployErrors").GetArrayLength());
        Assert.All(made.GetProperty("channels").EnumerateArray(), c => Assert.Equal("DEPLOYED", c.GetProperty("state").GetString()));
        // the shared transform is in the Code library
        var lib = await Body(await t.Http.GetAsync("/api/code-library"));
        Assert.Contains(lib.EnumerateArray(), x => x.GetProperty("name").GetString() == RouterBuilder.LibraryName);
        // the same name again is refused
        var again = await t.Http.PostAsJsonAsync("/api/router", new { router, deploy = false });
        Assert.Equal((HttpStatusCode)422, again.StatusCode);

        Directory.CreateDirectory(TenantPath(t.TenantId, "rt/in"));
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "rt/in/inv.edi"), RouterSamples.Invoice810());
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "rt/in/ack.edi"), RouterSamples.Ack855());
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "rt/in/stock.txt"), "hello");

        // 810 from the vendor's id: JSON in the vendor's folder, named type_sender_control
        var invFile = await Eventually(async () => { await Task.Yield(); var d = TenantPath(t.TenantId, "rt/vendor-acme"); return Directory.Exists(d) ? Directory.GetFiles(d, "810_*").FirstOrDefault() : null; }, 40);
        Assert.Matches(@"^810_5550001234_000035320_\d{17}\.json$", Path.GetFileName(invFile));
        var inv = JsonNode.Parse(await File.ReadAllTextAsync(invFile))!;
        Assert.Equal("810", inv["documents"]![0]!["setId"]!.GetValue<string>());
        // its 997
        var ackFile = await Eventually(async () => { await Task.Yield(); var d = TenantPath(t.TenantId, "rt/acks"); return Directory.Exists(d) ? Directory.GetFiles(d, "810_*").FirstOrDefault() : null; }, 40);
        Assert.Matches(@"^810_5550001234_000035320_\d{17}_ack\.edi$", Path.GetFileName(ackFile));
        Assert.Contains("ST*997*", await File.ReadAllTextAsync(ackFile));
        // 855 from an unknown sender: CSV, no vendor
        var ackCsv = await Eventually(async () => { await Task.Yield(); var d = TenantPath(t.TenantId, "rt/no-vendor/855-po-ack"); return Directory.Exists(d) ? Directory.GetFiles(d).FirstOrDefault() : null; }, 40);
        Assert.StartsWith("ISA,00,", await File.ReadAllTextAsync(ackCsv));
        // a file of no listed type
        var other = await Eventually(async () => { await Task.Yield(); var d = TenantPath(t.TenantId, "rt/unmatched"); return Directory.Exists(d) ? Directory.GetFiles(d).FirstOrDefault() : null; }, 40);
        Assert.EndsWith("stock.txt", other);
        Assert.Empty(Directory.GetFiles(TenantPath(t.TenantId, "rt/vendor-acme"), "855_*"));

        // the router is listed with its channels
        var list = await Body(await t.Http.GetAsync("/api/router"));
        var mine = list.EnumerateArray().Single(r => r.GetProperty("name").GetString() == name);
        Assert.Equal(new[] { "intake", "type", "type", "vendor" }, mine.GetProperty("channels").EnumerateArray().Select(c => c.GetProperty("role").GetString()));

        // the checker shows what a file is and what the shared transform makes of it
        var c = await Post(t.Http, "/api/router/classify", new { content = RouterSamples.Invoic, format = "json" });
        Assert.Equal("edifact:INVOIC", c.GetProperty("info").GetProperty("key").GetString());
        Assert.Contains("INVOIC", c.GetProperty("output").GetString());
    }
}
