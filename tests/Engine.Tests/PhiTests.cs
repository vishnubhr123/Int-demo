using System.Net;
using System.Net.Http.Json;
using Engine.Core;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    private const string Claim837 = "ISA*00*          *00*          *ZZ*SUBMITTER      *ZZ*PAYER          *260105*1200*^*00501*000000777*0*T*:~GS*HC*SUBMITTER*PAYER*20260105*1200*777*X*005010X222A1~ST*837*0001*005010X222A1~BHT*0019*00*REF777*20260105*1200*CH~NM1*IL*1*DOE*JOHN****MI*123456789~N3*12 MAIN STREET~DMG*D8*19700101*M~CLM*PATACCT77*150***11:B:1*Y*A*Y*Y~SE*8*0001~GE*1*777~IEA*1*000000777~";

    [Fact]
    public void Phi_masker_keeps_structure_and_leaves_other_messages_alone()
    {
        var m = PhiMasker.Mask(Claim837);
        Assert.Contains("NM1*IL*1******MI*~", m);
        Assert.DoesNotContain("DOE", m); Assert.DoesNotContain("123456789", m); Assert.DoesNotContain("MAIN STREET", m); Assert.DoesNotContain("19700101", m);
        Assert.Contains("ISA*00*", m); Assert.Contains("ST*837*0001", m);   // envelope kept
        var hl7 = "MSH|^~\\&|LAB|HOSP|EHR|HOSP|20260105||ORU^R01|1|P|2.5\rPID|1||MRN123^^^HOSP||DOE^JANE||19800202|F\rOBX|1|NM|GLU||98|mg/dL";
        var h = PhiMasker.Mask(hl7);
        Assert.Contains("PID|1||^^^||^||", h);
        Assert.DoesNotContain("JANE", h); Assert.DoesNotContain("MRN123", h); Assert.DoesNotContain("|98|", h);
        Assert.Contains("OBX|1|NM|GLU||", h);
        var fhir = "{\"resourceType\":\"Patient\",\"id\":\"p1\",\"name\":[{\"family\":\"Doe\",\"given\":[\"Jane\"]}],\"birthDate\":\"1980-02-02\",\"gender\":\"female\"}";
        var fm = PhiMasker.Mask(fhir);
        Assert.Contains("\"resourceType\":\"Patient\"", fm); Assert.Contains("female", fm);
        Assert.DoesNotContain("Doe", fm); Assert.DoesNotContain("Jane", fm); Assert.DoesNotContain("1980", fm);
        var invoice = "ISA*00*          *00*          *ZZ*S              *ZZ*R              *261027*2134*U*00401*000000001*0*P*>~GS*IN*S*R*20261027*2134*1*X*004010~ST*810*0001~BIG*20261027*INV1~SE*3*0001~GE*1*1~IEA*1*000000001~";
        Assert.False(PhiMasker.IsHealthcare(invoice));
        Assert.Equal(invoice, PhiMasker.Mask(invoice));
    }

    [Fact]
    public async Task View_phi_permission_masks_healthcare_messages_in_the_api_and_exports_and_audits_unmasked_views()
    {
        var t = await NewTenantAsync();
        var viewerEmail = $"v-{Guid.NewGuid():N}"[..10] + "@x.test";
        await Post(t.Http, "/api/users", new { email = viewerEmail, displayName = "Viewer", role = "Viewer", password = "Tmp!Passw0rd12" }, HttpStatusCode.Created);
        var viewer = await LoginAsync(viewerEmail, "Tmp!Passw0rd12");
        var ch = await Post(t.Http, "/api/channels", FileToFileChannel(UniqueName("phi"), "phi-in", "phi-out"), HttpStatusCode.Created);
        var cid = ch.GetProperty("id").GetGuid();
        await t.Http.PostAsync($"/api/channels/{cid}/deploy", null);
        Directory.CreateDirectory(TenantPath(t.TenantId, "phi-in"));
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "phi-in/claim.txt"), Claim837);
        var mid = await Eventually(async () =>
        {
            var l = await Body(await t.Http.GetAsync($"/api/messages?channelId={cid}"));
            return l.GetProperty("total").GetInt64() > 0 ? l.GetProperty("items")[0].GetProperty("id").GetString() : null;
        });
        await t.Http.PostAsync($"/api/channels/{cid}/undeploy", null);

        // off by default: everyone sees the content, and the view is audited as a view of PHI
        Assert.Contains("DOE", await viewer.GetStringAsync($"/api/messages/{mid}"));
        Assert.Contains("message.viewed_phi", await t.Http.GetStringAsync("/api/audit"));

        Assert.Equal(HttpStatusCode.OK, (await t.Http.PutAsJsonAsync("/api/security/settings", new { maskPhi = true })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.PutAsJsonAsync("/api/security/settings", new { maskPhi = false })).StatusCode);
        var masked = await viewer.GetStringAsync($"/api/messages/{mid}");
        Assert.DoesNotContain("DOE", masked); Assert.DoesNotContain("123456789", masked);
        Assert.Contains("NM1*IL*1******MI*", masked);
        // administrators need the permission too; exports are masked the same way
        Assert.DoesNotContain("DOE", await t.Http.GetStringAsync($"/api/messages/{mid}"));
        Assert.DoesNotContain("DOE", await t.Http.GetStringAsync($"/api/messages/export?channelId={cid}"));

        var adminId = (await Body(await t.Http.GetAsync("/api/users"))).EnumerateArray().Single(u => u.GetProperty("email").GetString() == t.Email).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await t.Http.PutAsJsonAsync($"/api/users/{adminId}/view-phi", new { allowed = true })).StatusCode);
        Assert.Contains("DOE", await t.Http.GetStringAsync($"/api/messages/{mid}"));
        Assert.DoesNotContain("DOE", await viewer.GetStringAsync($"/api/messages/{mid}"));
        var audit = await t.Http.GetStringAsync("/api/audit");
        Assert.Contains("phi.permission_granted", audit);
        Assert.Contains((await Body(await t.Http.GetAsync("/api/audit"))).EnumerateArray(), a => a.GetProperty("action").GetString() == "message.viewed" && a.GetProperty("detail").GetString()!.Replace(" ", "").Contains("\"masked\":true"));
    }
}
