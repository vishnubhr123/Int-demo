using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Canonical;
using NbOncare;
using NbOncare.Engine;

namespace Engine.Tests;

/// <summary>Canonical invoice, base mappers, routines r1-r10, the check stage and golden-file parity.</summary>
public class CanonicalTests
{
    private static string Sample(string name) => SampleFixtures.All().First(s => s.name == name).content;
    private static VendorProfile Edi() => VendorProfile.Template("Crest", "x12-810");
    private static RoutineStep Step(VendorProfile p, string id) => p.Routines.First(r => r.Id == id);

    [Fact]
    public void Balanced_edi_810_becomes_a_ready_canonical_invoice()
    {
        var r = Pipeline.Run(Edi(), Sample("SAMPLE_balanced_edi810.txt"));
        var d = Assert.Single(r.Documents);
        Assert.False(r.AnyHeld, r.HoldSummary);
        Assert.Equal("INV1001", d.InvoiceNumber);
        Assert.Equal("PO5001", d.TransactionId);
        Assert.Equal("invoice", d.DocumentType);
        Assert.Equal(100m, d.Summary.Subtotal);
        Assert.Equal(5m, d.Summary.Shipping);
        Assert.Equal(8m, d.Summary.Tax);
        Assert.Equal(113m, d.Summary.Total);
        Assert.Equal("ACC100", d.ShipTo.Id);
        Assert.Equal("USD", d.Currency);
        Assert.Contains(d.Trace, t => t.StartsWith("map:"));
        Assert.Contains(d.Trace, t => t == "check: ready to deliver");
        Assert.Contains("\"contract\": \"invoice/v0\"", CanonicalJson.Write(r.Documents));
    }

    [Fact]
    public void Unknown_charge_code_is_held_never_guessed_and_the_profile_fixes_it()
    {
        var p = Edi();
        var d = Pipeline.Run(p, Sample("SAMPLE_dropped_sac_B720.txt")).Documents[0];
        Assert.Contains(d.Holds, h => h.Code == "UNKNOWN_CHARGE_CODE" && h.Message.Contains("B720"));
        // the vendor's B720 is a charge on their total, so the profile books it as "other"
        Step(p, "r7").Params["table"]!.AsObject()["B720"] = "other";
        var fixedDoc = Pipeline.Run(p, Sample("SAMPLE_dropped_sac_B720.txt")).Documents[0];
        Assert.False(fixedDoc.Held, string.Join("; ", fixedDoc.Holds.Select(h => h.Message)));
        Assert.Equal(115m, fixedDoc.Summary.Total);
    }

    [Fact]
    public void Tax_sent_without_decimals_is_held_unless_the_profile_says_so()
    {
        var p = Edi();
        var d = Pipeline.Run(p, Sample("SAMPLE_tax_100x_TXI.txt")).Documents[0];
        Assert.Contains(d.Holds, h => h.Code == "TOTAL_MISMATCH");
        p.FormatSettings.TaxImpliedDecimals = true;
        Assert.False(Pipeline.Run(p, Sample("SAMPLE_tax_100x_TXI.txt")).AnyHeld);
    }

    [Fact]
    public void Cxml_and_delimited_files_map_into_the_same_document()
    {
        var c = Pipeline.Run(VendorProfile.Template("Medline", "cxml-invoice"), Sample("SAMPLE_cxml_balanced.xml"));
        Assert.False(c.AnyHeld, c.HoldSummary);
        Assert.Equal("CX-900001", c.Documents[0].InvoiceNumber);

        var csv = "Invoice,Date,PO,Account,Item,Description,Qty,UOM,Price,Amount,Tax,Freight,Total\n" +
                  "A-1,2026-01-05,PO-1,ACC1,G1,Gloves,2,bx,10.00,20.00,1.50,5.00,46.50\n" +
                  "A-1,2026-01-05,PO-1,ACC1,W1,\"Wipes, large\",1,cs,20.00,20.00,1.50,5.00,46.50\n" +
                  "A-2,2026-01-06,PO-2,ACC1,G1,Gloves,1,bx,10.00,10.00,,,10.00\n";
        var r = Pipeline.Run(VendorProfile.Template("Local", "delimited"), csv);
        Assert.False(r.AnyHeld, r.HoldSummary);
        Assert.Equal(2, r.Documents.Count);
        Assert.Equal("Wipes, large", r.Documents[0].Lines[1].Description);
        Assert.Equal("BX", r.Documents[0].Lines[0].Uom);
        Assert.Equal(46.50m, r.Documents[0].Summary.Total);

        var bad = Pipeline.Run(VendorProfile.Template("Local", "delimited"), "x,y\n1,2");
        Assert.Contains("not in the file", bad.FailedReason);
        Assert.Equal(["PARSE_FAILED"], bad.HoldCodes);
    }

    [Fact]
    public void Routines_resolve_parties_sign_credits_and_allocate_charges()
    {
        var p = Edi();
        var r1 = Step(p, "r1");
        r1.Params["table"] = new JsonObject { ["ACC100"] = "CUST-9|tenant-42|OnCare" };
        r1.Params["onMissing"] = "hold";
        p.Routines.Add(new RoutineStep { Id = "r5", Params = new JsonObject { ["kinds"] = "shipping,tax" } });
        // charges after TDS are invoice-level (X12 summary area); before it they belong to the last line
        var summaryLevel = Sample("SAMPLE_balanced_edi810.txt").Replace("SAC*C*D200***500~TXI*ST*8.00~TDS*11300~", "TDS*11300~SAC*C*D200***500~TXI*ST*8.00~");
        var d = Pipeline.Run(p, summaryLevel).Documents[0];
        Assert.False(d.Held, string.Join("; ", d.Holds.Select(h => h.Message)));
        Assert.Equal(2, d.Charges.Count);
        Assert.Equal("CUST-9", d.Customer.CustomerCode);
        Assert.Equal("tenant-42", d.Customer.TenantId);
        Assert.Equal(13m, d.Lines.Sum(l => l.Allocated));

        r1.Params["table"] = new JsonObject();
        Assert.Contains(Pipeline.Run(p, Sample("SAMPLE_balanced_edi810.txt")).Documents[0].Holds, h => h.Code == "UNKNOWN_PARTY");

        var credit = Sample("SAMPLE_balanced_edi810.txt").Replace("***DI~", "***CR~");
        var c = Pipeline.Run(Edi(), credit).Documents[0];
        Assert.Equal("credit", c.DocumentType);
        Assert.Equal(-113m, c.Summary.Total);
        Assert.False(c.Held, string.Join("; ", c.Holds.Select(h => h.Message)));
        Assert.Contains(new VendorProfile { Vendor = "x", Routines = [new() { Id = "r9" }] }.Validate(), e => e.Contains("r9"));
    }

    [Fact]
    public void Golden_replay_against_oncare_shows_every_money_difference()
    {
        var file = Sample("SAMPLE_dropped_sac_B720.txt");
        var expected = Parity.FromOncareOutput(InvoiceRules.Run(file, "InvoiceEdi810Discount").Output);
        var p = Edi();
        Step(p, "r7").Params["table"]!.AsObject()["B720"] = "other";
        var diffs = Parity.Compare(expected, Pipeline.Run(p, file));
        // OnCare dropped the 10.00 B720 charge; the profile keeps it, so "other charges" differs by exactly that
        var d = Assert.Single(diffs);
        Assert.Equal("other charges", d.Field);
        Assert.Equal("0.00", d.Expected);
        Assert.Equal("10.00", d.Actual);
        Assert.True(d.Money);

        var ok = Sample("SAMPLE_balanced_edi810.txt");
        Assert.Empty(Parity.Compare(Parity.FromOncareOutput(InvoiceRules.Run(ok, "InvoiceEdi810Discount").Output), Pipeline.Run(Edi(), ok)));
    }
}

public partial class ApiIntegrationTests
{
    private async Task<TestUser> SecondUserAsync(TestUser admin, string role = "Editor")
    {
        var email = $"{role.ToLower()}-{Guid.NewGuid().ToString("N")[..6]}@{admin.Email.Split('@')[1]}";
        var r = await admin.Http.PostAsJsonAsync("/api/users", new { email, displayName = "Reviewer", role, password = "Tmp!Passw0rd12" });
        Assert.Equal(HttpStatusCode.Created, r.StatusCode);
        return new TestUser(await LoginAsync(email, "Tmp!Passw0rd12"), admin.TenantId, email);
    }

    [Fact]
    public async Task Vendor_profile_is_reviewed_by_a_second_person_runs_in_a_channel_and_holds_with_reason_codes()
    {
        var t = await NewTenantAsync();
        var reviewer = await SecondUserAsync(t);
        var created = await Post(t.Http, "/api/profiles", new { name = UniqueName("crest"), vendor = "Crest Medical", format = "x12-810" }, HttpStatusCode.Created);
        var pid = created.GetProperty("id").GetGuid();
        var profile = await Body(await t.Http.GetAsync($"/api/profiles/{pid}"));
        Assert.Equal("DRAFT", profile.GetProperty("status").GetString());

        // the draft is tested on a sample before anyone approves it
        var test = await Post(t.Http, $"/api/profiles/{pid}/test", new { text = OncareSample("SAMPLE_dropped_sac_B720.txt") });
        Assert.Contains(test.GetProperty("documents")[0].GetProperty("holdDetails").EnumerateArray(), h => h.GetProperty("code").GetString() == "UNKNOWN_CHARGE_CODE" && h.GetProperty("whatToDo").GetString()!.Length > 10);

        var draftVersion = (await Post(t.Http, $"/api/profiles/{pid}/submit", new { })).GetProperty("status").GetString();
        Assert.Equal("IN_REVIEW", draftVersion);
        var dv = (await Body(await t.Http.GetAsync($"/api/profiles/{pid}"))).GetProperty("draftVersion").GetInt32();
        Assert.Equal(HttpStatusCode.Forbidden, (await t.Http.PostAsJsonAsync($"/api/profiles/{pid}/approve", new { draftVersion = dv })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await reviewer.Http.PostAsJsonAsync($"/api/profiles/{pid}/approve", new { draftVersion = dv + 1 })).StatusCode);
        var approved = await Post(reviewer.Http, $"/api/profiles/{pid}/approve", new { draftVersion = dv, note = "looks right" });
        Assert.Equal(1, approved.GetProperty("version").GetInt32());

        var ch = await CreateAndDeploy(t, new
        {
            name = UniqueName("crest-in"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-prof" } },
                profile = new { profileId = pid, enabled = true },
                destinations = new[] { new { name = "oncare", type = "file", settings = new Dictionary<string, string> { ["directory"] = "canon-out", ["fileName"] = "{{messageId}}.json" } } }
            }
        });
        var ok = await SendInvoice(ch, "k-prof", OncareSample("SAMPLE_balanced_edi810.txt"));
        await WaitStatus(t, ok, "SENT");
        var canonical = JsonDocument.Parse(await File.ReadAllTextAsync(TenantPath(t.TenantId, $"canon-out/{ok:N}.json"))).RootElement;
        Assert.Equal("invoice/v0", canonical.GetProperty("contract").GetString());
        Assert.Equal(113m, canonical.GetProperty("documents")[0].GetProperty("summary").GetProperty("total").GetDecimal());

        // the same invoice again is held as a duplicate
        var dup = await SendInvoice(ch, "k-prof", OncareSample("SAMPLE_balanced_edi810.txt"));
        Assert.Contains("DUPLICATE", (await WaitStatus(t, dup, "HELD")).GetProperty("message").GetProperty("error").GetString());

        var held = await SendInvoice(ch, "k-prof", OncareSample("SAMPLE_dropped_sac_B720.txt"));
        var hd = await WaitStatus(t, held, "HELD");
        Assert.Contains("UNKNOWN_CHARGE_CODE", hd.GetProperty("message").GetProperty("error").GetString());
        Assert.False(File.Exists(TenantPath(t.TenantId, $"canon-out/{held:N}.json")));   // nothing delivered

        var queue = await Body(await t.Http.GetAsync("/api/held"));
        var item = queue.EnumerateArray().Single(x => x.GetProperty("id").GetGuid() == held);
        Assert.Contains("UNKNOWN_CHARGE_CODE", item.GetProperty("codes").EnumerateArray().Select(x => x.GetString()));
        Assert.Contains("INV1002", item.GetProperty("invoices").GetString());

        // find documents by PO, invoice or vendor
        var byPo = await Body(await t.Http.GetAsync("/api/trace?q=PO5001"));
        Assert.Contains(byPo.EnumerateArray(), d => d.GetProperty("messageId").GetGuid() == ok && d.GetProperty("status").GetString() == "READY");
        var byVendor = await Body(await t.Http.GetAsync("/api/trace?q=Crest"));
        Assert.True(byVendor.GetArrayLength() >= 3);

        Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PostAsJsonAsync($"/api/held/{dup}/reject", new { note = "" })).StatusCode);
        await Post(t.Http, $"/api/held/{dup}/reject", new { note = "vendor resent by mistake" });
        Assert.DoesNotContain((await Body(await t.Http.GetAsync("/api/held"))).EnumerateArray(), x => x.GetProperty("id").GetGuid() == dup);

        // editing the approved profile makes a new draft; the channel keeps running version 1 until it is approved
        var def = (await Body(await t.Http.GetAsync($"/api/profiles/{pid}"))).GetProperty("definition");
        var node = JsonNode.Parse(def.GetRawText())!;
        node["routines"]!.AsArray().First(r => r!["id"]!.ToString() == "r7")!["params"]!["table"]!["B720"] = "other";
        var saved = await Body(await t.Http.PutAsJsonAsync($"/api/profiles/{pid}", new { definition = node }));
        Assert.Equal("DRAFT", saved.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Golden_files_from_oncare_and_the_go_no_go_checklist()
    {
        var t = await NewTenantAsync();
        var pid = (await Post(t.Http, "/api/profiles", new { name = UniqueName("gold"), vendor = "Crest", format = "x12-810" }, HttpStatusCode.Created)).GetProperty("id").GetGuid();
        var g = await Post(t.Http, $"/api/profiles/{pid}/golden", new { name = "B720 sample", text = OncareSample("SAMPLE_dropped_sac_B720.txt"), oncareRule = "InvoiceEdi810Discount" }, HttpStatusCode.Created);
        var gid = g.GetProperty("id").GetGuid();
        var parity = await Body(await t.Http.GetAsync($"/api/profiles/{pid}/parity"));
        Assert.False(parity.GetProperty("go").GetBoolean());
        // the draft holds the unknown code, and its total differs from OnCare's stored amounts
        var file = parity.GetProperty("files")[0];
        Assert.Contains(file.GetProperty("held").EnumerateArray(), h => h.GetProperty("invoiceNumber").GetString() == "INV1002");
        var diffs = file.GetProperty("diffs").EnumerateArray().ToList();
        Assert.NotEmpty(diffs);
        foreach (var d in diffs) await Post(t.Http, $"/api/profiles/{pid}/golden/{gid}/explain", new { key = d.GetProperty("key").GetString(), note = "OnCare drops B720; the new path keeps it (PRO-19466)" });
        parity = await Body(await t.Http.GetAsync($"/api/profiles/{pid}/parity"));
        Assert.Equal(0, parity.GetProperty("unexplainedMoney").GetInt32());
        Assert.True(parity.GetProperty("files")[0].GetProperty("passed").GetBoolean());

        await Body(await t.Http.PutAsJsonAsync($"/api/profiles/{pid}/golive", new { shadowStarted = DateTime.UtcNow.AddDays(-14).ToString("yyyy-MM-dd"), owner = "AP lead", ownerApprovedAt = DateTime.UtcNow.ToString("yyyy-MM-dd"), rollbackReady = true }));
        parity = await Body(await t.Http.GetAsync($"/api/profiles/{pid}/parity"));
        var checks = parity.GetProperty("checks").EnumerateArray().ToDictionary(c => c.GetProperty("key").GetString()!, c => c.GetProperty("ok").GetBoolean());
        Assert.True(checks["shadow"] && checks["owner"] && checks["rollback"] && checks["parity"] && checks["golden"]);
        Assert.False(checks["approved"]);   // still a draft: no go
        Assert.False(parity.GetProperty("go").GetBoolean());
    }
}
