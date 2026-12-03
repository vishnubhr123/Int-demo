using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using NbOncare;
using NbOncare.Engine;

namespace Engine.Tests;

/// <summary>OnCare invoice rules: plain-language check, trial run and the channel step.</summary>
public class OncareRuleTests
{
    private static string Sample(string name) => SampleFixtures.All().First(s => s.name == name).content;

    [Fact]
    public void Check_recommends_a_rule_and_explains_problems_in_plain_words()
    {
        var ok = InvoiceRules.Check(Sample("SAMPLE_balanced_edi810.txt"));
        Assert.Equal("edi810", ok.Format);
        Assert.Equal(1, ok.InvoiceCount);
        Assert.True(ok.Invoices[0].Works);
        Assert.True(InvoiceRules.TryParse(ok.RecommendedRule, out _));
        Assert.Contains("reads this invoice correctly", ok.Invoices[0].Verdict);
        Assert.Equal("113.00", ok.Invoices[0].VendorSent.Total);
        Assert.Contains(ok.Invoices[0].Rules, r => r.Recommended);

        var sac = InvoiceRules.Check(Sample("SAMPLE_dropped_sac_B720.txt")).Invoices[0];
        Assert.False(sac.Works);
        Assert.Contains("B720", sac.Verdict);
        Assert.Contains("10.00", sac.Verdict);
        Assert.Contains("integration team", sac.WhatToDo);

        var tax = InvoiceRules.Check(Sample("SAMPLE_tax_100x_TXI.txt")).Invoices[0];
        Assert.Contains("decimal point", tax.Verdict);

        var cxml = InvoiceRules.Check(Sample("SAMPLE_cxml_balanced.xml"));
        Assert.Equal("cxml", cxml.Format);
        Assert.Equal("cXML", InvoiceRules.Catalog.Single(r => r.Key == cxml.RecommendedRule).Family);

        Assert.Equal("other", InvoiceRules.Check("ISA*00*~ST*997*0001~AK1*IN*1~SE*3*0001~").Format);
        Assert.Equal(0, InvoiceRules.Check("hello,world\n1,2").InvoiceCount);
    }

    [Fact]
    public void Run_gives_oncare_invoice_json_and_reworded_problems()
    {
        var r = InvoiceRules.Run(Sample("SAMPLE_balanced_edi810.txt"), "InvoiceEdi810Discount");
        Assert.True(r.AllBalanced);
        var inv = r.Output["invoices"]![0]!;
        Assert.Equal("INV1001", inv["invoiceNumber"]!.ToString());
        Assert.Equal(113.00m, inv["totalAmount"]!.GetValue<decimal>());
        Assert.Equal(100.00m, inv["netAmount"]!.GetValue<decimal>());
        Assert.Equal("Widget A", inv["lines"]![0]!["itemName"]!.ToString());
        Assert.Contains(inv["charges"]!.AsArray(), c => c!["type"]!.ToString() == "ShippingCharge" && c["amount"]!.GetValue<decimal>() == 5m);

        var bad = InvoiceRules.Run(Sample("SAMPLE_dropped_sac_B720.txt"), "InvoiceEdi810Discount");
        Assert.False(bad.AllBalanced);
        Assert.Contains(bad.Problems, p => p.Contains("invoice total is 115.00") && p.Contains("lines plus charges is 105.00"));
        Assert.Throws<ArgumentException>(() => InvoiceRules.Run("x", "NoSuchRule"));
        // every listed rule exists in OnCare's parser factory
        foreach (var rule in InvoiceRules.Catalog) Assert.NotNull(NbOncare.Oncare.InvoiceImport.InvoiceImportFactory.Create((NbOncare.Oncare.Types.FileParserIdentifier)rule.Id));
    }
}

public partial class ApiIntegrationTests
{
    /// <summary>The HTTP source answers 422 when the message fails; the message id is in the body either way.</summary>
    private async Task<Guid> SendInvoice(Guid channelId, string apiKey, string body)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{channelId}") { Content = new StringContent(body) };
        req.Headers.Add("X-Api-Key", apiKey);
        var r = await NewClient().SendAsync(req);
        return (await Body(r)).GetProperty("messageId").GetGuid();
    }

    private static string OncareSample(string name) => SampleFixtures.All().First(s => s.name == name).content;

    [Fact]
    public async Task Invoice_setup_endpoints_check_files_and_run_rules()
    {
        var t = await NewTenantAsync();
        var rules = await Body(await t.Http.GetAsync("/api/invoice-rules"));
        Assert.Contains(rules.EnumerateArray(), r => r.GetProperty("key").GetString() == "InvoiceEdi810Discount" && r.GetProperty("title").GetString()!.Contains("standard"));

        var check = await Post(t.Http, "/api/invoice-rules/check", new { text = OncareSample("SAMPLE_dropped_sac_B720.txt"), fileName = "inv.edi" });
        Assert.Equal(1, check.GetProperty("invoiceCount").GetInt32());
        var inv = check.GetProperty("invoices")[0];
        Assert.False(inv.GetProperty("works").GetBoolean());
        Assert.Contains("B720", inv.GetProperty("verdict").GetString());
        Assert.True(inv.GetProperty("rules").GetArrayLength() >= 5);

        var run = await Post(t.Http, "/api/invoice-rules/run", new { text = OncareSample("SAMPLE_balanced_edi810.txt"), rule = "InvoiceEdi810Discount" });
        Assert.True(run.GetProperty("allBalanced").GetBoolean());
        await Post(t.Http, "/api/invoice-rules/check", new { text = "" }, HttpStatusCode.BadRequest);

        // viewers may look at the rules but not upload files
        var viewer = await NewTenantAsync("Viewer");
        Assert.Equal(HttpStatusCode.OK, (await viewer.Http.GetAsync("/api/invoice-rules")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.Http.PostAsJsonAsync("/api/invoice-rules/check", new { text = "x" })).StatusCode);
    }

    private object InvoiceChannel(string key, string rule, string whenNotBalanced) => new
    {
        name = UniqueName("inv"),
        config = new
        {
            source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = key } },
            invoiceRule = new { enabled = true, rule, customerId = 42, vendorName = "Crest Medical", allowedVariance = 0.01, whenNotBalanced },
            destinations = new[] { new { name = "oncare", type = "file", settings = new Dictionary<string, string> { ["directory"] = "oncare-" + key, ["fileName"] = "{{messageId}}.json" } } }
        }
    };

    [Fact]
    public async Task Channel_with_an_invoice_rule_sends_oncare_invoices_and_stops_unbalanced_ones()
    {
        var t = await NewTenantAsync();
        var bad = await t.Http.PostAsJsonAsync("/api/channels", InvoiceChannel("x", "NoSuchRule", "error"));
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        Assert.Contains("NoSuchRule", await bad.Content.ReadAsStringAsync());

        var strict = await CreateAndDeploy(t, InvoiceChannel("k-inv", "InvoiceEdi810Discount", "error"));
        var good = await Send(strict, "k-inv", OncareSample("SAMPLE_balanced_edi810.txt"));
        await WaitStatus(t, good, "SENT");
        var json = JsonDocument.Parse(await File.ReadAllTextAsync(TenantPath(t.TenantId, $"oncare-k-inv/{good:N}.json"))).RootElement;
        var first = json.GetProperty("invoices")[0];
        Assert.Equal("INV1001", first.GetProperty("invoiceNumber").GetString());
        Assert.Equal(113.00m, first.GetProperty("totalAmount").GetDecimal());
        Assert.Equal(42, first.GetProperty("customerId").GetInt32());
        Assert.Equal("Crest Medical", first.GetProperty("vendorName").GetString());
        Assert.True(first.GetProperty("balanced").GetBoolean());

        var unbalanced = await SendInvoice(strict, "k-inv", OncareSample("SAMPLE_dropped_sac_B720.txt"));
        var err = await WaitStatus(t, unbalanced, "ERROR");
        Assert.Contains("lines plus charges is 105.00", err.GetProperty("message").GetProperty("error").GetString());

        // "flag": the invoice goes on, marked, with the reason kept on the message
        var lenient = await CreateAndDeploy(t, InvoiceChannel("k-flag", "InvoiceEdi810Discount", "flag"));
        var flagged = await Send(lenient, "k-flag", OncareSample("SAMPLE_dropped_sac_B720.txt"));
        var d = await WaitStatus(t, flagged, "SENT");
        Assert.Contains("0 of 1 invoice(s) balance", d.GetProperty("validation").GetString());
        var out2 = JsonDocument.Parse(await File.ReadAllTextAsync(TenantPath(t.TenantId, $"oncare-k-flag/{flagged:N}.json"))).RootElement;
        Assert.False(out2.GetProperty("invoices")[0].GetProperty("balanced").GetBoolean());

        // a file the rule cannot read gets a plain message
        var junk = await SendInvoice(strict, "k-inv", "<cXML><Nothing/></cXML>");
        var je = await WaitStatus(t, junk, "ERROR");
        Assert.Contains("EDI 810 invoice - standard", je.GetProperty("message").GetProperty("error").GetString());
    }
}
