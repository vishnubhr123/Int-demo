using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Engine.Api.Auth;
using Engine.Data;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    private static string PartnerPo(string sender, string po) =>
        $"ISA*00*          *00*          *ZZ*{sender,-15}*ZZ*US             *260105*1200*U*00401*000000101*0*T*>~GS*PO*{sender}*US*20260105*1200*101*X*004010~ST*850*0001~BEG*00*SA*{po}**20260105~SE*3*0001~GE*1*101~IEA*1*000000101~";

    /// <summary>Signs in as a partner user: changes the temporary password, sets up two-step sign-in, signs in with a code.</summary>
    private async Task<(HttpClient Http, string Secret)> PartnerSignInAsync(string email, string temp)
    {
        var c = NewClient();
        async Task<JsonElement> Login(string pw, string? code = null)
        {
            c.DefaultRequestHeaders.Authorization = null;   // a new sign-in, as the browser does it
            var r = await c.PostAsJsonAsync("/api/auth/login", new { email, password = pw, code });
            if (!r.IsSuccessStatusCode) File.WriteAllText(Path.Combine(Path.GetTempPath(), "nb-login.txt"), $"{(int)r.StatusCode} {pw} {await r.Content.ReadAsStringAsync()}");
            Assert.True(r.IsSuccessStatusCode, "login failed");
            return await Body(r);
        }
        var first = await Login(temp);
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", first.GetProperty("token").GetString());
        const string pw = "Partner!Strong#Pass77";
        Assert.True((await c.PostAsJsonAsync("/api/auth/change-password", new { currentPassword = temp, newPassword = pw })).IsSuccessStatusCode);
        var second = await Login(pw);
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", second.GetProperty("token").GetString());
        // before two-step sign-in: the portal is closed, staff screens do not exist
        var blocked = await c.GetAsync("/api/partner/me");
        Assert.Equal(HttpStatusCode.Forbidden, blocked.StatusCode);
        Assert.Contains("mfa_setup_required", await blocked.Content.ReadAsStringAsync());
        var setup = await Body(await c.PostAsJsonAsync("/api/auth/mfa/setup", new { }));
        var secret = setup.GetProperty("secret").GetString()!;
        var step = DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 30;
        Assert.True((await c.PostAsJsonAsync("/api/auth/mfa/enable", new { code = Totp.Code(secret, step) })).IsSuccessStatusCode);
        var third = await Login(pw, Totp.Code(secret, step + 1));
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", third.GetProperty("token").GetString());
        return (c, secret);
    }

    [Fact]
    public async Task Partner_portal_shows_only_the_partners_own_files_lets_it_upload_and_moves_to_production_with_four_eyes()
    {
        var t = await NewTenantAsync();
        object Spec(string name) => new
        {
            name = UniqueName(name),
            config = new
            {
                source = new { type = "channel", settings = new Dictionary<string, string>() },
                x12 = new { enabled = true, ackKind = "997", rejectInvalid = false },
                destinations = new object[] { new { name = "keep", type = "file", settings = new Dictionary<string, string> { ["directory"] = "pp-" + name, ["fileName"] = "{{messageId}}.edi" } } }
            }
        };
        var test = await CreateAndDeploy(t, Spec("test"));
        var prod = await CreateAndDeploy(t, Spec("prod"));
        var a = await Post(t.Http, "/api/portal-partners", new { name = "Partner A", isaIds = new[] { "PARTNERA" }, testChannelId = test, prodChannelId = prod, slo = new { ackMinutes = 30, maxErrorPercent = 5 } }, HttpStatusCode.Created);
        var aId = a.GetProperty("id").GetGuid();
        var b = await Post(t.Http, "/api/portal-partners", new { name = "Partner B", isaIds = new[] { "PARTNERB" }, testChannelId = test }, HttpStatusCode.Created);
        // ids cannot be shared between partners
        Assert.Equal(HttpStatusCode.Conflict, (await t.Http.PostAsJsonAsync("/api/portal-partners", new { name = "Copy", isaIds = new[] { "partnera" } })).StatusCode);
        // files from both partners arrive on a staff channel
        await Post(t.Http, $"/api/channels/{test}/send", new { content = PartnerPo("PARTNERA", "PO-A1") });
        await Post(t.Http, $"/api/channels/{test}/send", new { content = PartnerPo("PARTNERB", "PO-B1") });

        var invite = await Post(t.Http, $"/api/portal-partners/{aId}/users", new { email = $"edi-{Guid.NewGuid():N}@partner-a.test" }, HttpStatusCode.Created);
        var (pa, _) = await PartnerSignInAsync(invite.GetProperty("email").GetString()!, invite.GetProperty("temporaryPassword").GetString()!);
        var me = await Body(await pa.GetAsync("/api/partner/me"));
        Assert.Equal("Partner A", me.GetProperty("name").GetString());
        Assert.Equal("test", me.GetProperty("stage").GetString());
        Assert.DoesNotContain("PARTNERB", me.GetRawText());

        // only its own messages, and no internal parts
        var list = await Body(await pa.GetAsync("/api/partner/messages"));
        var mine = list.GetProperty("items").EnumerateArray().ToList();
        Assert.Single(mine);
        Assert.Equal("X12 850", mine[0].GetProperty("documentType").GetString());
        var detail = await Body(await pa.GetAsync($"/api/partner/messages/{mine[0].GetProperty("id").GetGuid()}"));
        Assert.Contains("PO-A1", detail.GetProperty("content").GetString());
        Assert.Contains("ST*997", detail.GetProperty("acknowledgment").GetString());
        Assert.False(detail.TryGetProperty("destinations", out _));
        Assert.False(detail.TryGetProperty("transformed", out _));

        // the database enforces it too: a partner session cannot read another partner's rows, even when asking for them
        var db = f.Services.GetRequiredService<Db>();
        await using (var c = await db.OpenPartnerAsync(t.TenantId, aId))
        {
            Assert.Equal(0L, await Dapper.SqlMapper.ExecuteScalarAsync<long>(c, "select count(*) from messages where partner_id = @b", new { b = b.GetProperty("id").GetGuid() }));
            Assert.Equal(0L, await Dapper.SqlMapper.ExecuteScalarAsync<long>(c, "select count(*) from message_content mc join messages m on m.id = mc.message_id where m.partner_id is distinct from @aId", new { aId }));
            Assert.Equal(1L, await Dapper.SqlMapper.ExecuteScalarAsync<long>(c, "select count(*) from portal_partners"));
        }

        // staff screens do not exist for partners, and the attempt is audited
        Assert.Equal(HttpStatusCode.NotFound, (await pa.GetAsync("/api/channels")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await pa.GetAsync("/api/portal-partners")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await pa.GetAsync("/api/users")).StatusCode);
        await Eventually(async () => (await t.Http.GetStringAsync("/api/audit")).Contains("partner.denied") ? "ok" : null);
        // partner users are not in the staff user list and cannot be changed there
        Assert.DoesNotContain("@partner-a.test", await t.Http.GetStringAsync("/api/users"));

        // upload: checked, sent to the test path, answered with the 997
        var bad = await pa.PostAsJsonAsync("/api/partner/upload", new { fileName = "run.exe", content = "MZ" });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        var up = await Body(await pa.PostAsJsonAsync("/api/partner/upload", new { fileName = "PO-A2.edi", content = PartnerPo("PARTNERA", "PO-A2") }));
        Assert.Equal("test", up.GetProperty("stage").GetString());
        Assert.Contains("ST*997", up.GetProperty("acknowledgment").GetString());
        var stored = await Body(await t.Http.GetAsync($"/api/messages/{up.GetProperty("messageId").GetGuid()}"));
        Assert.Equal(test, stored.GetProperty("message").GetProperty("channelId").GetGuid());

        // production: the checklist first, then another person approves
        var early = await pa.PostAsJsonAsync("/api/partner/onboarding/request-production", new { });
        Assert.Equal(HttpStatusCode.Conflict, early.StatusCode);
        foreach (var item in new[] { "contacts", "connection", "test-sent", "test-accepted", "go-live-date" })
            Assert.True((await t.Http.PutAsJsonAsync($"/api/portal-partners/{aId}/onboarding", new { item, done = true })).IsSuccessStatusCode);
        Assert.True((await pa.PostAsJsonAsync("/api/partner/onboarding/request-production", new { })).IsSuccessStatusCode);
        var self = await t.Http.PostAsJsonAsync($"/api/portal-partners/{aId}/approve", new { });
        Assert.Equal(HttpStatusCode.Conflict, self.StatusCode);
        Assert.Contains("Another person", await self.Content.ReadAsStringAsync());
        var second = $"admin2-{Guid.NewGuid():N}@x.test";
        Assert.True((await t.Http.PostAsJsonAsync("/api/users", new { email = second, displayName = "Second", role = "TenantAdmin", password = "Second!Strong#Pass1" })).IsSuccessStatusCode);
        var other = await LoginAsync(second, "Second!Strong#Pass1");
        var approved = await Body(await other.PostAsJsonAsync($"/api/portal-partners/{aId}/approve", new { }));
        Assert.Equal("production", approved.GetProperty("stage").GetString());
        Assert.Equal(second, approved.GetProperty("approvedBy").GetString());
        var upProd = await Body(await pa.PostAsJsonAsync("/api/partner/upload", new { fileName = "PO-A3.edi", content = PartnerPo("PARTNERA", "PO-A3") }));
        Assert.Equal("production", upProd.GetProperty("stage").GetString());
        // rollback to test
        Assert.Equal("test", (await Body(await other.PostAsJsonAsync($"/api/portal-partners/{aId}/rollback", new { }))).GetProperty("stage").GetString());
        // service levels with actuals, for the partner and for staff
        var slos = await Body(await pa.GetAsync("/api/partner/slos"));
        Assert.Equal(30, slos.GetProperty("targets").GetProperty("ackMinutes").GetInt32());
        Assert.True(slos.GetProperty("last30").GetProperty("messages").GetInt32() >= 3);   // PO-A1, and the two uploads
        var staff = await Body(await t.Http.GetAsync($"/api/portal-partners/{aId}"));
        Assert.Single(staff.GetProperty("users").EnumerateArray());
    }
}
