using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    [Fact]
    public async Task Break_glass_gives_designated_users_admin_rights_for_a_while_alerts_and_tags_the_audit()
    {
        var admin = await NewTenantAsync();
        var editor = await NewEditorIn(admin);
        var editorId = (await Body(await admin.Http.GetAsync("/api/users"))).EnumerateArray().Single(u => u.GetProperty("role").GetString() == "Editor").GetProperty("id").GetGuid();
        Assert.True((await admin.Http.PostAsJsonAsync("/api/alert-groups", new { name = "Security", emails = "secops@x.test" })).IsSuccessStatusCode);

        // not designated: refused and audited
        Assert.Equal(HttpStatusCode.Forbidden, (await editor.PostAsJsonAsync("/api/break-glass", new { reason = "Outage INC-1 needs admin" })).StatusCode);
        Assert.Contains("break_glass.refused", await admin.Http.GetStringAsync("/api/audit"));
        Assert.Equal(HttpStatusCode.OK, (await admin.Http.PutAsJsonAsync($"/api/users/{editorId}/break-glass", new { allowed = true })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await editor.PostAsJsonAsync("/api/break-glass", new { reason = "short" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editor.GetAsync("/api/users")).StatusCode);

        var r = await Post(editor, "/api/break-glass", new { reason = "Outage INC-4242: certificates expired", minutes = 999 });
        var grant = r.GetProperty("grant");
        var until = grant.GetProperty("expiresAt").GetDateTime();
        Assert.True(until <= DateTime.UtcNow.AddMinutes(241), "at most 4 hours");
        var elevated = NewClient();
        elevated.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", r.GetProperty("token").GetString());
        Assert.Equal(HttpStatusCode.OK, (await elevated.GetAsync("/api/users")).StatusCode);   // administrator now

        // the security group is told at once
        Assert.Contains("Break-glass access", await admin.Http.GetStringAsync("/api/alerts/events"));
        // every action is tagged
        Assert.Equal(HttpStatusCode.OK, (await elevated.PutAsJsonAsync("/api/config", new { key = "BG_KEY", value = "x", secret = false })).StatusCode);
        var gid = grant.GetProperty("id").GetGuid();
        var audit = (await Body(await admin.Http.GetAsync("/api/audit"))).EnumerateArray().ToList();
        Assert.Contains(audit, a => a.GetProperty("action").GetString() == "break_glass.granted" && a.GetProperty("breakGlassId").GetString() == gid.ToString());
        Assert.Contains(audit, a => a.GetProperty("action").GetString()!.StartsWith("config.") && a.GetProperty("breakGlassId").GetString() == gid.ToString());
        Assert.DoesNotContain(audit, a => a.GetProperty("action").GetString() == "break_glass.refused" && a.GetProperty("breakGlassId").ValueKind != JsonValueKind.Null);
        var grants = await Body(await admin.Http.GetAsync("/api/break-glass"));
        Assert.True(grants.EnumerateArray().Single(g => g.GetProperty("id").GetGuid() == gid).GetProperty("actions").GetInt64() >= 2);

        // ended early: the elevated session stops at once; the normal one keeps working
        await Post(admin.Http, $"/api/break-glass/{gid}/end", new { });
        Assert.Equal(HttpStatusCode.Unauthorized, (await elevated.GetAsync("/api/users")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await editor.GetAsync("/api/channels")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.Http.PostAsJsonAsync("/api/break-glass", new { reason = "admins never need this" })).StatusCode);
    }
}
