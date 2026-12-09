using System.Net;
using System.Text.Json;
using Engine.Runtime.Engine;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Tests;

public class Ta1UnitTests
{
    [Fact]
    public void Interchanges_and_TA1s_are_read_with_their_ids()
    {
        var sent = "ISA*00*          *00*          *ZZ*US             *ZZ*PARTNER        *260102*1200*U*00401*000000123*1*T*>~GS*PO*US*PARTNER*20260102*1200*1*X*004010~ST*850*0001~BEG*00*SA*PO1**20260102~SE*3*0001~GE*1*1~IEA*1*000000123~";
        var ic = Assert.Single(X12AckTracking.Interchanges(sent));
        Assert.Equal(("US", "PARTNER", "000000123", true), (ic.Sender, ic.Receiver, ic.Control, ic.Ta1Requested));
        var ta1 = "ISA*00*          *00*          *ZZ*PARTNER        *ZZ*US             *260102*1201*U*00401*000000777*0*T*>~TA1*000000123*260102*1200*R*024~IEA*0*000000777~";
        var t = Assert.Single(X12AckTracking.Ta1s(ta1));
        Assert.Equal(("PARTNER", "US", "000000123", "R"), (t.Ta1Sender, t.Ta1Receiver, t.Control, t.Status));
        Assert.StartsWith("024 Invalid interchange content", t.Note);
    }
}

public partial class ApiIntegrationTests
{
    private static string Po(string isa14, string ieaControl = "000000123") =>
        $"ISA*00*          *00*          *ZZ*PARTNER        *ZZ*US             *260102*1200*U*00401*000000123*{isa14}*T*>~GS*PO*PARTNER*US*20260102*1200*1*X*004010~ST*850*0001~BEG*00*SA*PO1**20260102~SE*3*0001~GE*1*1~IEA*1*{ieaControl}~";

    [Fact]
    public async Task TA1_is_returned_when_asked_a_broken_envelope_is_held_and_sent_interchanges_are_matched_to_the_partners_TA1()
    {
        var t = await NewTenantAsync();
        var inbound = await CreateAndDeploy(t, new
        {
            name = UniqueName("ta1-in"),
            config = new
            {
                source = new { type = "channel", settings = new Dictionary<string, string>() },
                x12 = new { enabled = true, ackKind = "997", rejectInvalid = false },
                destinations = new object[] { new { name = "acks", type = "file", sendsAck = true, settings = new Dictionary<string, string> { ["directory"] = "ta1-acks", ["fileName"] = "{{messageId}}.edi" } } }
            }
        });
        async Task<JsonElement> Send(Guid ch, string content)
        {
            var r = await Post(t.Http, $"/api/channels/{ch}/send", new { content });
            return await Body(await t.Http.GetAsync($"/api/messages/{r.GetProperty("messageId").GetGuid()}"));
        }
        // ISA14 = 1: the answer holds a TA1 (accepted) before the 997
        var ok = await Send(inbound, Po("1"));
        var ack = ok.GetProperty("ack").GetString()!;
        Assert.Contains("TA1*000000123*260102*1200*A*000~", ack);
        Assert.Contains("ST*997*", ack);
        Assert.True(ack.IndexOf("TA1*", StringComparison.Ordinal) < ack.IndexOf("ST*997", StringComparison.Ordinal));
        // ISA14 = 0: no TA1, as before
        Assert.DoesNotContain("TA1*", (await Send(inbound, Po("0"))).GetProperty("ack").GetString());
        // IEA02 does not match ISA13: held, and the TA1 rejects it with note 001
        var bad = await Send(inbound, Po("0", "000000999"));
        Assert.Equal("HELD", bad.GetProperty("message").GetProperty("status").GetString());
        Assert.Contains("envelope", bad.GetProperty("message").GetProperty("error").GetString());
        Assert.Contains("TA1*000000123*260102*1200*R*001~", bad.GetProperty("ack").GetString());

        // outbound: a destination sends an interchange with ISA14 = 1; it waits for the TA1
        var outbound = await CreateAndDeploy(t, new
        {
            name = UniqueName("ta1-out"),
            config = new
            {
                source = new { type = "channel", settings = new Dictionary<string, string>() },
                destinations = new object[] { new { name = "to partner", type = "file", settings = new Dictionary<string, string> { ["directory"] = "ta1-out", ["fileName"] = "{{messageId}}.edi" } } }
            }
        });
        var sent = "ISA*00*          *00*          *ZZ*US             *ZZ*PARTNER        *260102*1200*U*00401*000004567*1*T*>~GS*PO*US*PARTNER*20260102*1200*45*X*004010~ST*850*0001~BEG*00*SA*PO9**20260102~SE*3*0001~GE*1*45~IEA*1*000004567~";
        await Post(t.Http, $"/api/channels/{outbound}/send", new { content = sent });
        await Eventually(async () =>
        {
            var l = await Body(await t.Http.GetAsync("/api/x12/interchanges?state=waiting"));
            return l.GetProperty("items").EnumerateArray().Any(i => i.GetProperty("control").GetString() == "000004567") ? "ok" : null;
        });
        // the partner's TA1 arrives on another channel (no X12 handling needed) and rejects it
        var receiver = await CreateAndDeploy(t, new
        {
            name = UniqueName("ta1-back"),
            config = new
            {
                source = new { type = "channel", settings = new Dictionary<string, string>() },
                destinations = new object[] { new { name = "keep", type = "file", settings = new Dictionary<string, string> { ["directory"] = "ta1-back", ["fileName"] = "{{messageId}}.edi" } } }
            }
        });
        await Post(t.Http, $"/api/channels/{receiver}/send", new { content = "ISA*00*          *00*          *ZZ*PARTNER        *ZZ*US             *260102*1201*U*00401*000000777*0*T*>~TA1*000004567*260102*1200*R*024~IEA*0*000000777~" });
        var rejected = await Body(await t.Http.GetAsync("/api/x12/interchanges?state=rejected"));
        var row = rejected.GetProperty("items").EnumerateArray().Single(i => i.GetProperty("control").GetString() == "000004567");
        Assert.StartsWith("024 Invalid interchange content", row.GetProperty("ta1Note").GetString());
        Assert.Equal(1, rejected.GetProperty("counts").GetProperty("rejected").GetInt32());

        // the TA1 alert fires on the rejection
        var rule = await Post(t.Http, "/api/alerts", new { name = "TA1 problems", kind = "ta1", threshold = 1, windowMinutes = 60, cooldownMinutes = 60, enabled = true }, HttpStatusCode.Created);
        var test = await Post(t.Http, $"/api/alerts/{rule.GetProperty("id").GetGuid()}/test", new { });
        Assert.True(test.GetProperty("wouldFire").GetBoolean());
        Assert.Contains("rejected by the partner's TA1", test.GetProperty("message").GetString());
    }
}
