using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Engine.Runtime.Tracking;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Tests;

/// <summary>Made-up order documents (no real partners). Sender and receiver are BUYER and VENDOR.</summary>
public static class OrderDocs
{
    public static string Ic(string fid, string from, string to, string control, params (string Set, string Body)[] txns)
    {
        var sb = new System.Text.StringBuilder($"ISA*00*          *00*          *ZZ*{from,-15}*ZZ*{to,-15}*260105*1200*U*00401*{control.PadLeft(9, '0')}*0*T*>~GS*{fid}*{from}*{to}*20260105*1200*{control}*X*004010~");
        var n = 0;
        foreach (var (set, body) in txns)
        {
            n++;
            var segs = body.Split('~', StringSplitOptions.RemoveEmptyEntries).Length + 2;
            sb.Append($"ST*{set}*{n:0000}~{body}SE*{segs}*{n:0000}~");
        }
        sb.Append($"GE*{n}*{control}~IEA*1*{control.PadLeft(9, '0')}~");
        return sb.ToString();
    }
    public static string Po(string po, string control = "101") => Ic("PO", "BUYER", "VENDOR", control, ("850", $"BEG*00*SA*{po}**20260105~PO1*1*10*EA*12.50**VN*SKU-1~PO1*2*5*EA*7.25**VN*SKU-2~CTT*2~"));
    public static string Ack(string po, string control = "201") => Ic("PR", "VENDOR", "BUYER", control, ("855", $"BAK*00*AC*{po}*20260106~PO1*1*10*EA*12.50**VN*SKU-1~ACK*IA*10*EA~PO1*2*5*EA*7.25**VN*SKU-2~ACK*IA*5*EA~"));
    public static string Asn(string po, string control = "301") => Ic("SH", "VENDOR", "BUYER", control, ("856", $"BSN*00*SHP-{po}*20260107*1200~HL*1**S~HL*2*1*O~PRF*{po}~HL*3*2*I~LIN*1*VN*SKU-1~SN1*1*10*EA~HL*4*2*I~LIN*2*VN*SKU-2~SN1*2*5*EA~"));
    public static string Invoice(string po, int qty1 = 10, string control = "401") => Ic("IN", "VENDOR", "BUYER", control, ("810", $"BIG*20260108*INV-{po}*20260105*{po}~IT1*1*{qty1}*EA*12.50**VN*SKU-1~IT1*2*5*EA*7.25**VN*SKU-2~TDS*16125~"));
}

public class ProcessTrackingUnitTests
{
    [Fact]
    public void Keys_and_lines_are_read_from_each_document_type()
    {
        var po = X12DocReader.Read(OrderDocs.Po("PO-1")).Single();
        var k = Assert.Single(X12DocReader.Keys(po, "BEG03"));
        Assert.Equal("PO-1", k.Key);
        Assert.Equal([new DocLine("1", "SKU-1", 10, 12.50m, null), new DocLine("2", "SKU-2", 5, 7.25m, null)], k.Lines);
        var asn = X12DocReader.Read(OrderDocs.Asn("PO-1")).Single();
        Assert.Equal([10m, 5m], X12DocReader.Keys(asn, "PRF01").Single().Lines.Select(l => l.Quantity!.Value));
        // 855: the acknowledged quantity (ACK02) replaces the ordered one
        var ack = X12DocReader.Read(OrderDocs.Ack("PO-1").Replace("ACK*IA*10*EA", "ACK*IQ*8*EA")).Single();
        Assert.Equal(8m, X12DocReader.Keys(ack, "BAK03").Single().Lines[0].Quantity);
        // a qualifier in the path: the REF whose 01 is PO
        var withRef = X12DocReader.Read(OrderDocs.Invoice("PO-1").Replace("TDS*", "REF*IA*V1~REF*PO*PO-77~TDS*")).Single();
        Assert.Equal("PO-77", X12DocReader.Keys(withRef, "REF[PO]02").Single().Key);
        Assert.False(X12DocReader.IsValidPath("BEG"));
        // one key per claim in an 837, with the claim charge
        var claims = new DocTxn("837", "1", "S", "R", [new("CLM", ["PCN-1", "100"]), new("SV1", ["HC:99213", "100"]), new("CLM", ["PCN-2", "250.5"])]);
        var keys = X12DocReader.Keys(claims, "CLM01");
        Assert.Equal(["PCN-1", "PCN-2"], keys.Select(x => x.Key));
        Assert.Equal(250.5m, keys[1].Lines.Single().Amount);
    }

    [Fact]
    public void Variances_respect_tolerances_partial_shipments_and_item_matching()
    {
        var def = BuiltInProcesses.OrderToInvoice();
        List<DocLine> L(params (string Line, string Item, decimal Q, decimal? P)[] x) => x.Select(v => new DocLine(v.Line, v.Item, v.Q, v.P, null)).ToList();
        var order = L(("1", "A", 10, 12.50m), ("2", "B", 5, 7.25m));
        // two partial shipments of line 1 add up to 10: no "shipped more than ordered"
        var ok = VarianceChecker.Check(def, [("850", order), ("856", L(("1", "A", 6, null))), ("856", L(("1", "A", 4, null)))]);
        Assert.Empty(ok);
        var over = VarianceChecker.Check(def, [("850", order), ("856", L(("1", "A", 6, null))), ("856", L(("1", "A", 6, null)))]);
        var m = Assert.Single(over);
        Assert.Equal(("ship-quantity", "1", 10m, 12m), (m.Check, m.Line, m.Expected, m.Actual));
        // price tolerance: 1 % lets 12.60 pass against 12.50, not 12.70
        def.Checks.Single(c => c.Id == "invoice-price").Percent = 1;
        Assert.DoesNotContain(VarianceChecker.Check(def, [("850", order), ("810", L(("1", "A", 10, 12.60m)))]), x => x.Field == "price");
        Assert.Single(VarianceChecker.Check(def, [("850", order), ("810", L(("1", "A", 10, 12.70m)))]), x => x.Field == "price");
        // matched by item: the invoice numbers its lines differently
        def.Checks.ForEach(c => c.MatchBy = "item");
        Assert.Empty(VarianceChecker.Check(def, [("850", order), ("810", L(("9", "B", 5, 7.25m), ("8", "A", 10, 12.50m)))]));
    }
}

public partial class ApiIntegrationTests
{
    [Fact]
    public async Task Order_documents_are_linked_into_one_transaction_with_mismatch_late_rejection_and_isolation()
    {
        var t = await NewTenantAsync();
        var other = await NewTenantAsync();
        var tracker = f.Services.GetRequiredService<ProcessTracker>();
        async Task<Guid> Channel(TestUser u, string name) => await CreateAndDeploy(u, new
        {
            name = UniqueName(name),
            config = new
            {
                source = new { type = "channel", settings = new Dictionary<string, string>() },
                destinations = new object[] { new { name = "out", type = "file", settings = new Dictionary<string, string> { ["directory"] = "bp-" + name, ["fileName"] = "{{messageId}}.edi" } } }
            }
        });
        var inbound = await Channel(t, "orders");
        var outbound = await Channel(t, "docs");
        async Task Send(Guid ch, string content) => await Post(t.Http, $"/api/channels/{ch}/send", new { content });
        async Task<JsonElement> Find(TestUser u, string key, Func<JsonElement, bool>? until = null)
        {
            JsonElement hit = default;
            await Eventually(async () =>
            {
                await tracker.RunOnceAsync(default);
                var r = await Body(await u.Http.GetAsync($"/api/processes/instances?key={key}"));
                var items = r.GetProperty("items").EnumerateArray().Where(i => i.GetProperty("key").GetString() == key).ToList();
                if (items.Count == 1 && (until is null || until(items[0]))) { hit = items[0]; return "ok"; }
                return null;
            });
            return hit;
        }
        // the definitions exist from the start
        var defs = await Body(await t.Http.GetAsync("/api/processes/definitions"));
        Assert.Contains(defs.EnumerateArray(), d => d.GetProperty("name").GetString() == "Order to invoice");
        Assert.Contains(defs.EnumerateArray(), d => d.GetProperty("name").GetString() == "Claim to payment");

        // 850 in, 855 / 856 / 810 out: one transaction; the invoice bills 12 of line 1 although 10 were shipped
        await Send(inbound, OrderDocs.Po("PO-4711"));
        await Send(outbound, OrderDocs.Ack("PO-4711"));
        await Send(outbound, OrderDocs.Asn("PO-4711"));
        await Send(outbound, OrderDocs.Invoice("PO-4711", qty1: 12));
        var inst = await Find(t, "PO-4711", i => i.GetProperty("steps").GetArrayLength() == 4);
        Assert.Equal("BUYER / VENDOR", inst.GetProperty("partner").GetString());
        Assert.Equal("mismatch", inst.GetProperty("status").GetString());
        Assert.Contains(inst.GetProperty("flags").EnumerateArray(), x => x.GetProperty("text").GetString()!.Contains("More was invoiced than shipped") && x.GetProperty("actual").GetDecimal() == 12);
        var detail = await Body(await t.Http.GetAsync($"/api/processes/instances/{inst.GetProperty("id").GetGuid()}"));
        Assert.Equal(4, detail.GetProperty("documents").EnumerateArray().Select(d => d.GetProperty("step").GetString()).Distinct().Count());   // the same 855 seen in and out is one document
        var line1 = detail.GetProperty("comparison").EnumerateArray().Single(l => l.GetProperty("line").GetString() == "1");
        Assert.Equal(10, line1.GetProperty("byStep").GetProperty("856").GetProperty("quantity").GetDecimal());
        Assert.Equal(12, line1.GetProperty("byStep").GetProperty("810").GetProperty("quantity").GetDecimal());

        // a correct order is complete
        await Send(inbound, OrderDocs.Po("PO-5000", "102"));
        await Send(outbound, OrderDocs.Ack("PO-5000", "202"));
        await Send(outbound, OrderDocs.Asn("PO-5000", "302"));
        await Send(outbound, OrderDocs.Invoice("PO-5000", control: "402"));
        Assert.Equal("complete", (await Find(t, "PO-5000", i => i.GetProperty("status").GetString() == "complete")).GetProperty("status").GetString());

        // an invoice whose order was never seen: started out of order; one file with two invoices gives two transactions
        await Send(outbound, OrderDocs.Ic("IN", "VENDOR", "BUYER", "403", ("810", "BIG*20260108*INV-A*20260105*PO-8001~IT1*1*1*EA*1**VN*X~"), ("810", "BIG*20260108*INV-B*20260105*PO-8002~IT1*1*1*EA*1**VN*X~")));
        Assert.True((await Find(t, "PO-8001")).GetProperty("outOfOrder").GetBoolean());
        Assert.True((await Find(t, "PO-8002")).GetProperty("outOfOrder").GetBoolean());

        // only an 850: 30 hours later the 855 is late
        await Send(inbound, OrderDocs.Po("PO-6000", "103"));
        await Find(t, "PO-6000");
        await tracker.CheckDeadlinesAsync(DateTime.UtcNow.AddHours(30), default);
        var late = await Find(t, "PO-6000", i => i.GetProperty("status").GetString() == "late");
        Assert.Contains(late.GetProperty("flags").EnumerateArray(), x => x.GetProperty("kind").GetString() == "late" && x.GetProperty("step").GetString() == "855");

        // the buyer rejects the 855 of PO-5000 in its 997: the transaction is flagged
        await Send(inbound, OrderDocs.Ic("FA", "BUYER", "VENDOR", "104", ("997", "AK1*PR*202~AK2*855*0001~AK5*R*5~AK9*R*1*1*0~")));
        await Eventually(async () =>
        {
            await tracker.CheckDeadlinesAsync(DateTime.UtcNow, default);
            var r = await Body(await t.Http.GetAsync("/api/processes/instances?key=PO-5000"));
            return r.GetProperty("items")[0].GetProperty("status").GetString() == "rejected" ? "ok" : null;
        });

        // the other tenant sees none of it
        Assert.Equal(0, (await Body(await other.Http.GetAsync("/api/processes/instances?key=PO-4711"))).GetProperty("total").GetInt32());
        Assert.Equal(HttpStatusCode.NotFound, (await other.Http.GetAsync($"/api/processes/instances/{inst.GetProperty("id").GetGuid()}")).StatusCode);

        // the mismatch alert fires, narrowed to this process
        var rule = await Post(t.Http, "/api/alerts", new { name = "Order mismatch", kind = "process-mismatch", threshold = 1, windowMinutes = 60, cooldownMinutes = 60, enabled = true, errorMatch = "Order to invoice" }, HttpStatusCode.Created);
        var test = await Post(t.Http, $"/api/alerts/{rule.GetProperty("id").GetGuid()}/test", new { });
        Assert.True(test.GetProperty("wouldFire").GetBoolean());
        Assert.Contains("PO-4711", test.GetProperty("message").GetString());
        // on-time share per partner
        var report = await Body(await t.Http.GetAsync("/api/processes/report?days=7"));
        var row = report.GetProperty("rows").EnumerateArray().Single(r => r.GetProperty("definition").GetString() == "Order to invoice");
        Assert.True(row.GetProperty("total").GetInt32() >= 5);

        // an edited definition is validated: unknown document types and bad paths are refused
        var badDef = """{ "name": "Broken", "kind": "order", "steps": [ { "id": "999", "docType": "999", "keyPath": "XX", "first": true } ] }""";
        var bad = await t.Http.PostAsJsonAsync("/api/processes/definitions", new { definition = badDef });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        var text = await bad.Content.ReadAsStringAsync();
        Assert.Contains("document type 999 is not known", text);
        Assert.Contains("not a field path", text);
        var check = await Post(t.Http, "/api/processes/definitions/check", new { definition = BuiltInProcesses.OrderToInvoice().ToJson().Replace("BEG03", "BEG07"), sample = OrderDocs.Po("PO-1") });
        Assert.Contains("BEG07 is empty or missing in the sample", check.GetProperty("problems")[0].GetString());
    }
}
