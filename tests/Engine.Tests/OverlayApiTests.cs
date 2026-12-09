using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    private const string PayerOverlay = """
        { "guide": "005010X222A1",
          "rules": [ { "id": "PAYER.REF.G1", "path": "2000A/2000B/2300/REF*G1", "usage": "R", "text": "This payer needs the prior authorization number (REF*G1)." } ],
          "elements": [ { "path": "2300/CLM/05-1", "codes": ["11", "22"], "text": "Office (11) and outpatient (22) claims only." } ] }
        """;

    [Fact]
    public async Task Partner_overlays_tighten_the_guide_for_that_partner_only_and_stay_inside_their_tenant()
    {
        var a = await NewTenantAsync();
        var b = await NewTenantAsync();
        // loosening is refused with the reasons
        var loose = await a.Http.PostAsJsonAsync("/api/x12/overlays", new { name = "Loose", guide = "005010X222A1", isaReceiver = "66783JJT", content = """{ "guide": "005010X222A1", "elements": [ { "path": "2300/CLM/01", "usage": "S" } ] }""" });
        Assert.Equal(HttpStatusCode.BadRequest, loose.StatusCode);
        Assert.Contains("cannot make it optional", await loose.Content.ReadAsStringAsync());
        // an overlay must name its partner
        Assert.Equal(HttpStatusCode.BadRequest, (await a.Http.PostAsJsonAsync("/api/x12/overlays", new { name = "Nobody", guide = "005010X222A1", content = PayerOverlay })).StatusCode);
        var created = await Post(a.Http, "/api/x12/overlays", new { name = "Test payer", guide = "005010X222A1", isaReceiver = "66783JJT", content = PayerOverlay }, HttpStatusCode.Created);
        var id = created.GetProperty("id").GetGuid();
        Assert.Equal(1, created.GetProperty("version").GetInt32());
        // tenant B sees nothing of it
        Assert.Empty((await Body(await b.Http.GetAsync("/api/x12/overlays"))).EnumerateArray());
        Assert.Equal(HttpStatusCode.NotFound, (await b.Http.GetAsync($"/api/x12/overlays/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.Http.DeleteAsync($"/api/x12/overlays/{id}")).StatusCode);

        object Spec(string name) => new
        {
            name = UniqueName(name),
            config = new
            {
                source = new { type = "channel", settings = new Dictionary<string, string>() },
                x12 = new { enabled = true, ackKind = "auto", rejectInvalid = true, guide = "auto" },
                destinations = new object[] { new { name = "keep", type = "file", settings = new Dictionary<string, string> { ["directory"] = "ov-out", ["fileName"] = "{{messageId}}.edi" } } }
            }
        };
        const string body = "BHT*0019*00*0123*20260102*1200*CH~NM1*41*2*TEST SUBMITTER*****46*TGJ23~PER*IC*JERRY*TE*3055552222~NM1*40*2*TEST RECEIVER*****46*66783JJT~"
            + "HL*1**20*1~NM1*85*2*TEST CLINIC*****XX*1234567893~N3*123 MAIN ST~N4*ANYTOWN*PA*174091234~REF*EI*123456789~"
            + "HL*2*1*22*0~SBR*P*18*******CI~NM1*IL*1*DOE*JANE****MI*M12345~N3*456 OAK ST~N4*ANYTOWN*PA*174091234~DMG*D8*19800101*F~NM1*PR*2*TEST PAYER*****PI*12345~"
            + "CLM*PCN001*100***21:B:1*Y*A*Y*Y~HI*ABK:J449~LX*1~SV1*HC:99213*100*UN*1***1~DTP*472*D8*20260101~";
        string File(string receiver)
        {
            var n = body.Split('~', StringSplitOptions.RemoveEmptyEntries).Length + 2;
            return $"ISA*00*          *00*          *ZZ*TGJ23          *ZZ*{receiver,-15}*260102*1200*^*00501*000000001*0*T*:~GS*HC*TGJ23*{receiver}*20260102*1200*1*X*005010X222A1~ST*837*0001*005010X222A1~"
                + body + $"SE*{n}*0001~GE*1*1~IEA*1*000000001~";
        }
        async Task<JsonElement> Send(TestUser t, Guid ch, string receiver)
        {
            var r = await Post(t.Http, $"/api/channels/{ch}/send", new { content = File(receiver) });
            return await Body(await t.Http.GetAsync($"/api/messages/{r.GetProperty("messageId").GetGuid()}"));
        }
        var chA = await CreateAndDeploy(a, Spec("ov-a"));
        var forPayer = await Send(a, chA, "66783JJT");
        Assert.Equal("ERROR", forPayer.GetProperty("message").GetProperty("status").GetString());
        var validation = forPayer.GetProperty("validation").GetString()!;
        Assert.Contains("with partner overlay Test payer v1", validation);
        Assert.Contains("REF*G1", validation);
        Assert.Contains("Office (11)", validation);
        Assert.Contains("IK5*R*I5~", forPayer.GetProperty("ack").GetString());
        // another receiver: the overlay does not apply, the claim is fine under the shipped guide
        var other = await Send(a, chA, "OTHERPAYER");
        Assert.NotEqual("ERROR", other.GetProperty("message").GetProperty("status").GetString());
        // tenant B's channel ignores tenant A's overlay
        var chB = await CreateAndDeploy(b, Spec("ov-b"));
        Assert.NotEqual("ERROR", (await Send(b, chB, "66783JJT")).GetProperty("message").GetProperty("status").GetString());

        // editing keeps the history; the check endpoint explains problems before saving
        var put = await a.Http.PutAsJsonAsync($"/api/x12/overlays/{id}", new { name = "Test payer", guide = "005010X222A1", isaReceiver = "66783JJT", content = PayerOverlay.Replace("\"22\"", "\"22\", \"11\"") });
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        var detail = await Body(await a.Http.GetAsync($"/api/x12/overlays/{id}"));
        Assert.Equal(2, detail.GetProperty("versions").GetArrayLength());
        var check = await Post(a.Http, "/api/x12/overlays/check", new { guide = "005010X222A1", content = """{ "guide": "005010X222A1", "codeLists": { "CLAIM_FILING": ["QQ"] } }""" });
        Assert.False(check.GetProperty("ok").GetBoolean());
        Assert.Contains("QQ", check.GetProperty("problems")[0].GetString());
    }
}
