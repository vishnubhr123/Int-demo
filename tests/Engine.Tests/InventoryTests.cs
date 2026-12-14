using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using ClosedXML.Excel;
using Engine.Data;
using Engine.Runtime.Ai;
using Engine.Runtime.Migration;
using Microsoft.Extensions.Logging.Abstractions;
namespace Engine.Tests;

/// <summary>A made-up Mirth inventory workbook with the same sheets and headers as a real one.</summary>
internal static class SampleInventory
{
    public static byte[] Workbook(string node = "TEST-MIRTH-NODE-1")
    {
        using var wb = new XLWorkbook();
        var ov = wb.AddWorksheet("Overview"); ov.Cell(1, 1).Value = node; ov.Cell(3, 1).Value = "Interface Type"; ov.Cell(3, 2).Value = "Count";
        void Sheet(string name, string[] headers, params string[][] rows)
        {
            var ws = wb.AddWorksheet(name);
            for (var i = 0; i < headers.Length; i++) ws.Cell(1, i + 1).Value = headers[i];
            for (var r = 0; r < rows.Length; r++) for (var i = 0; i < rows[r].Length; i++) ws.Cell(r + 2, i + 1).Value = rows[r][i];
        }
        Sheet("Interfaces", ["#", "Interface Name", "Type", "Direction", "Role", "Vendor", "Documents", "Purpose", "Process of Connection", "Mirth Description", "Notes"],
            ["1", "EDI_Inbound_DEMOVENDOR", "EDI", "Inbound", "Vendor-specific", "", "810, 855", "Receives invoices and PO acknowledgments from Demo Vendor over AS2.", "1. Source: File Reader.\n2. Routes by ST01.", "", ""],
            ["2", "EDI_Outbound_DEMOVENDOR_850", "EDI", "Outbound", "Vendor-specific", "Demo Vendor", "850", "Sends purchase orders to Demo Vendor.", "1. Source: Channel Reader.", "", "Contains a hard-coded secret (API token) in the channel code; masked in this workbook."],
            ["3", "Alert_Daily_Check", "Alert", "Internal", "Shared", "", "", "Daily monitoring.", "1. Source: JavaScript Reader.", "", "Channel is DISABLED."]);
        Sheet("Technical Details", ["Interface Name", "Type", "Source Connector", "Source Details", "Slack Channels", "Trading Partner IDs (ISA06)"],
            ["EDI_Inbound_DEMOVENDOR", "EDI", "File Reader", "posts to https://hooks.slack.com/services/T000/B000/XXXXdemoXXXX", "edi-alerts", "5550001234"],
            ["EDI_Outbound_DEMOVENDOR_850", "EDI", "Channel Reader", "password=Sup3rSecret!", "", ""]);
        Sheet("Destinations", ["Interface Name", "Destination Name", "Connector Type", "Enabled", "Target"],
            ["EDI_Inbound_DEMOVENDOR", "To 810 processing", "Channel Writer", "true", "EDI_810_Processor"]);
        Sheet("Routing Map", ["From Channel", "To Channel", "Via Destination", "Filter / Condition", "Routing Kind"],
            ["EDI_Inbound_DEMOVENDOR", "EDI_810_Processor", "To 810 processing", "ST01 = 810", "Channel Writer"]);
        Sheet("Vendor Matrix", ["Vendor", "EDI Inbound", "EDI Outbound"], ["Demo Vendor", "EDI_Inbound_DEMOVENDOR", "EDI_Outbound_DEMOVENDOR_850"]);
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }
}

public class InventoryUnitTests
{
    [Fact]
    public void A_mirth_inventory_workbook_is_read_by_its_headers_and_secrets_are_masked()
    {
        using var s = new MemoryStream(SampleInventory.Workbook());
        var p = InventoryImporter.Parse(s, "inventory.xlsx");
        Assert.Equal("TEST-MIRTH-NODE-1", p.Node);
        var names = p.Items.Select(i => i.Name).ToList();
        Assert.Contains("EDI_Inbound_DEMOVENDOR", names);
        Assert.Contains("EDI_810_Processor", names);   // known only from the routing map
        var inb = p.Items.Single(i => i.Name == "EDI_Inbound_DEMOVENDOR");
        Assert.Equal("Demo Vendor", inb.Partner);      // from the vendor matrix
        Assert.Equal("Inbound", inb.Direction);
        Assert.Equal("5550001234", inb.Details["Trading Partner IDs (ISA06)"]!.ToString());
        Assert.Equal("EDI_810_Processor", inb.Routes[0]!["to"]!.ToString());
        Assert.Equal("To 810 processing", inb.Destinations[0]!["Destination Name"]!.ToString());
        // secrets never kept
        Assert.Equal(2, p.SecretsMasked);
        Assert.Equal("posts to https://hooks.slack.com/services/***", inb.Details["Source Details"]!.ToString());
        Assert.Equal("password=***", p.Items.Single(i => i.Name == "EDI_Outbound_DEMOVENDOR_850").Details["Source Details"]!.ToString());

        var rows = p.Items.Select(Inventory.ToRow).ToList();
        var channels = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "edi_outbound_demovendor_850" };
        var sum = Inventory.Summarize(rows, channels);
        Assert.Equal((4, 1, 1, 1, 1), (sum.Interfaces, sum.Partners, sum.Migrated, sum.Disabled, sum.HardCodedSecrets));
        Assert.Equal(new[] { "EDI_Outbound_DEMOVENDOR_850" }, Inventory.Search(rows, "850 outbound").Select(r => r.Name));
        Assert.Equal(2, Inventory.Search(rows, null, partner: "demo vendor").Count);
        Assert.Equal("Demo Vendor", Inventory.PartnerIn("which interfaces does demo vendor have?", rows));
        Assert.Equal("EDI_Outbound_DEMOVENDOR_850", Inventory.Named("what does EDI_Outbound_DEMOVENDOR_850 do", rows)!.Name);
        Assert.Throws<InvalidDataException>(() => InventoryImporter.Parse(new MemoryStream(EmptyWorkbook()), "x.xlsx"));
    }

    private static byte[] EmptyWorkbook() { using var wb = new XLWorkbook(); wb.AddWorksheet("Sheet1").Cell(1, 1).Value = "nothing"; using var ms = new MemoryStream(); wb.SaveAs(ms); return ms.ToArray(); }

    private sealed class InvTools(IReadOnlyList<InventoryRow> inv) : ICopilotTools
    {
        public IReadOnlyList<CopilotTool> Tools { get; } = [];
        public Task<string> ReadAsync(string name, System.Text.Json.Nodes.JsonObject args, CancellationToken ct) => Task.FromResult("");
        public Task<(SuggestedAction? Action, string? Error)> ProposeAsync(string name, System.Text.Json.Nodes.JsonObject args, CancellationToken ct) => Task.FromResult<(SuggestedAction?, string?)>((null, "no"));
        public Task<MonitorReport> MonitorAsync(CancellationToken ct) => Task.FromResult(new MonitorReport());
        public Task<List<CopilotChannel>> ChannelsAsync(CancellationToken ct) => Task.FromResult(new List<CopilotChannel> { new(Guid.NewGuid(), "EDI_Outbound_DEMOVENDOR_850", "DEPLOYED", true) });
        public Task<List<ErrorGroup>> ErrorGroupsAsync(Guid? c, int h, CancellationToken ct) => Task.FromResult(new List<ErrorGroup>());
        public Task<IReadOnlyList<InventoryRow>> InventoryAsync(CancellationToken ct) => Task.FromResult(inv);
    }

    [Fact]
    public async Task Without_ai_the_copilot_answers_from_the_inventory()
    {
        using var s = new MemoryStream(SampleInventory.Workbook());
        var rows = InventoryImporter.Parse(s, "i.xlsx").Items.Select(Inventory.ToRow).ToList();
        var c = new Copilot(new NullAiProvider(), new AiOptions(), NullLogger<Copilot>.Instance);
        var t = new InvTools(rows);
        var what = (await c.AskAsync(t, [], "what does EDI_Inbound_DEMOVENDOR do?", default)).Text;
        Assert.Contains("Purpose: Receives invoices and PO acknowledgments from Demo Vendor over AS2.", what);
        Assert.Contains("Sends to: EDI_810_Processor", what);
        Assert.Contains("no NexBridge channel yet", what);
        var mig = (await c.AskAsync(t, [], "migration status", default)).Text;
        Assert.Contains("1 of 4 interfaces have a NexBridge channel (25%)", mig);
        Assert.Contains("- EDI_Inbound_DEMOVENDOR (TEST-MIRTH-NODE-1)", mig);
        Assert.DoesNotContain("Alert_Daily_Check", mig);   // disabled in Mirth
        var vendor = (await c.AskAsync(t, [], "interfaces of Demo Vendor", default)).Text;
        Assert.StartsWith("Demo Vendor has 2 interface(s):", vendor);
        Assert.Contains("[in NexBridge]", vendor);
        Assert.Contains("4 interfaces on 1 Mirth server(s)", (await c.AskAsync(t, [], "inventory", default)).Text);
        Assert.Contains("1 interface(s) match \"850 outbound\"", (await c.AskAsync(t, [], "find 850 outbound", default)).Text);
    }
}

public partial class ApiIntegrationTests
{
    private static MultipartFormDataContent InventoryForm(byte[] bytes)
    {
        var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        form.Add(file, "files", "node1.xlsx");
        return form;
    }

    [Fact]
    public async Task Inventory_is_imported_per_server_searched_and_used_by_the_copilot()
    {
        var t = await NewTenantAsync();
        var r = await t.Http.PostAsync("/api/inventory/import", InventoryForm(SampleInventory.Workbook()));
        var b = await Body(r);
        Assert.True(r.IsSuccessStatusCode, b.ToString());
        Assert.Equal(4, b.GetProperty("files")[0].GetProperty("interfaces").GetInt32());
        // importing the same server again replaces it
        await t.Http.PostAsync("/api/inventory/import", InventoryForm(SampleInventory.Workbook()));
        var list = await Body(await t.Http.GetAsync("/api/inventory"));
        Assert.Equal(4, list.GetProperty("summary").GetProperty("interfaces").GetInt32());
        Assert.Equal(0, list.GetProperty("summary").GetProperty("migrated").GetInt32());

        // a NexBridge channel of the same name counts as migrated
        await Post(t.Http, "/api/channels", new
        {
            name = "EDI_Outbound_DEMOVENDOR_850", description = "",
            config = new { source = new { type = "channel" }, destinations = new[] { new { name = "Out", type = "file", settings = new Dictionary<string, string> { ["directory"] = "inv-out" } } } }
        }, HttpStatusCode.Created);
        var found = await Body(await t.Http.GetAsync("/api/inventory?q=850"));
        Assert.True(found.GetProperty("items")[0].GetProperty("migrated").GetBoolean());
        var item = await Body(await t.Http.GetAsync("/api/inventory/item?name=edi_inbound_demovendor"));
        Assert.Equal("Demo Vendor", item.GetProperty("partner").GetString());
        Assert.DoesNotContain("XXXXdemoXXXX", item.ToString());
        Assert.Equal(HttpStatusCode.NotFound, (await t.Http.GetAsync("/api/inventory/item?name=nope")).StatusCode);

        var ask = await Post(t.Http, "/api/copilot/ask", new { question = "migration status", history = Array.Empty<object>() });
        Assert.Contains("1 of 4 interfaces", ask.GetProperty("text").GetString());

        // another tenant sees nothing
        var other = await NewTenantAsync();
        Assert.Equal(0, (await Body(await other.Http.GetAsync("/api/inventory"))).GetProperty("summary").GetProperty("interfaces").GetInt32());
        // viewers cannot import
        var viewer = await NewTenantAsync("Viewer");
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.Http.PostAsync("/api/inventory/import", InventoryForm(SampleInventory.Workbook()))).StatusCode);
        // a file that is not an inventory is refused with a reason
        var bad = await Body(await t.Http.PostAsync("/api/inventory/import", InventoryForm("not a zip"u8.ToArray())));
        Assert.Contains("could not be read", bad.GetProperty("files")[0].GetProperty("error").GetString());
        // and the import is audited
        Assert.Contains("inventory.imported", (await Body(await t.Http.GetAsync("/api/audit"))).ToString());
    }
}
