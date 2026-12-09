using System.Diagnostics;
using System.Text.Json;
using Engine.Runtime.Tracking;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    [Fact]
    public async Task Claims_are_tracked_per_claim_and_a_payment_for_another_charge_is_flagged()
    {
        var t = await NewTenantAsync();
        var tracker = f.Services.GetRequiredService<ProcessTracker>();
        var ch = await CreateAndDeploy(t, new
        {
            name = UniqueName("claims"),
            config = new
            {
                source = new { type = "channel", settings = new Dictionary<string, string>() },
                destinations = new object[] { new { name = "keep", type = "file", settings = new Dictionary<string, string> { ["directory"] = "bp-claims", ["fileName"] = "{{messageId}}.edi" } } }
            }
        });
        // made-up claims: two claims in one 837, a payment for one of them with another charge
        var claims = OrderDocs.Ic("HC", "CLINIC", "PAYER", "501", ("837", "BHT*0019*00*1*20260105*1200*CH~HL*1**20*1~NM1*85*2*TEST CLINIC~HL*2*1*22*0~SBR*P*18~CLM*PCN-1*100***11:B:1~SV1*HC:99213*100*UN*1~CLM*PCN-2*250***11:B:1~SV1*HC:99214*250*UN*1~"));
        var payment = OrderDocs.Ic("HP", "PAYER", "CLINIC", "601", ("835", "BPR*I*90*C*ACH~TRN*1*EFT1*1512345678~CLP*PCN-1*1*120*90**12*CL1~"));
        await Post(t.Http, $"/api/channels/{ch}/send", new { content = claims });
        await Post(t.Http, $"/api/channels/{ch}/send", new { content = payment });
        JsonElement pcn1 = default;
        await Eventually(async () =>
        {
            await tracker.RunOnceAsync(default);
            var r = await Body(await t.Http.GetAsync("/api/processes/instances?key=PCN-"));
            var items = r.GetProperty("items").EnumerateArray().ToList();
            if (items.Count != 2) return null;
            pcn1 = items.Single(i => i.GetProperty("key").GetString() == "PCN-1");
            return pcn1.GetProperty("steps").GetArrayLength() == 2 ? "ok" : null;
        });
        Assert.Equal("Claim to payment", pcn1.GetProperty("definition").GetString());
        Assert.True(pcn1.GetProperty("status").GetString() == "mismatch", pcn1.GetProperty("flags").GetRawText());
        Assert.Contains(pcn1.GetProperty("flags").EnumerateArray(), x => x.TryGetProperty("expected", out var e) && e.GetDecimal() == 100 && x.GetProperty("actual").GetDecimal() == 120);
    }

    [Fact]
    public async Task Documents_are_linked_within_seconds_at_about_100_per_second()
    {
        var t = await NewTenantAsync();
        var tracker = f.Services.GetRequiredService<ProcessTracker>();
        var ch = await CreateAndDeploy(t, new
        {
            name = UniqueName("bp-load"),
            config = new
            {
                source = new { type = "channel", settings = new Dictionary<string, string>() },
                destinations = new object[] { new { name = "keep", type = "file", settings = new Dictionary<string, string> { ["directory"] = "bp-load", ["fileName"] = "{{messageId}}.edi" } } }
            }
        });
        const int n = 300;
        var sw = Stopwatch.StartNew();
        // about 100 per second: 10 at a time, every 100 ms
        for (var i = 0; i < n; i += 10)
        {
            var batch = Enumerable.Range(i, 10).Select(k => Post(t.Http, $"/api/channels/{ch}/send", new { content = OrderDocs.Po($"LOAD-{k:0000}", (1000 + k).ToString()) }));
            await Task.WhenAll(batch);
            var wait = TimeSpan.FromMilliseconds(100 * (i / 10 + 1)) - sw.Elapsed;
            if (wait > TimeSpan.Zero) await Task.Delay(wait);
        }
        var sent = sw.Elapsed;
        long total = 0;
        while (sw.Elapsed < sent + TimeSpan.FromSeconds(30))
        {
            total = (await Body(await t.Http.GetAsync("/api/processes/instances?key=LOAD-&limit=1"))).GetProperty("total").GetInt64();
            if (total == n) break;
            await Task.Delay(100);
        }
        var lag = sw.Elapsed - sent;
        File.WriteAllText(Path.Combine(Path.GetTempPath(), "nb-process-load.txt"), $"{n} documents sent in {sent.TotalSeconds:F1} s ({n / sent.TotalSeconds:F0} per second); all linked {lag.TotalSeconds:F1} s after the last one");
        Assert.Equal(n, total);
        Assert.True(lag < TimeSpan.FromSeconds(10), $"linking took {lag.TotalSeconds:F1} s after the last document");
    }
}
