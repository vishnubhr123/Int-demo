using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Engine.Api.Auth;
using Engine.Data;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    private HttpClient ScimClient(string token)
    {
        var c = NewClient();
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return c;
    }
    private static StringContent ScimBody(object o) => new(JsonSerializer.Serialize(o), Encoding.UTF8, "application/scim+json");
    private static async Task<JsonElement> ScimOk(HttpResponseMessage r, HttpStatusCode want = HttpStatusCode.OK)
    {
        var text = await r.Content.ReadAsStringAsync();
        Assert.True(r.StatusCode == want, $"{(int)r.StatusCode} {text}");
        return string.IsNullOrEmpty(text) ? default : JsonDocument.Parse(text).RootElement.Clone();
    }

    [Fact]
    public async Task Scim_provisions_users_and_groups_maps_groups_to_roles_and_deactivation_ends_sessions()
    {
        var t = await NewTenantAsync();
        var token = (await Post(t.Http, "/api/scim/token", new { })).GetProperty("token").GetString()!;
        Assert.StartsWith("nbs_", token);
        Assert.DoesNotContain(token, await t.Http.GetStringAsync("/api/scim/token"));
        var scim = ScimClient(token);
        Assert.Equal(HttpStatusCode.Unauthorized, (await NewClient().GetAsync("/scim/v2/Users")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await ScimClient(token[..^3] + "abc").GetAsync("/scim/v2/Users")).StatusCode);
        Assert.Contains("patch", await scim.GetStringAsync("/scim/v2/ServiceProviderConfig"));

        var email = $"scim-{Guid.NewGuid():N}"[..14] + "@acme-idp.test";
        var created = await ScimOk(await scim.PostAsync("/scim/v2/Users", ScimBody(new
        {
            schemas = new[] { "urn:ietf:params:scim:schemas:core:2.0:User" }, userName = email, externalId = "okta-123",
            name = new { givenName = "Ada", familyName = "Byron" }, displayName = "Ada Byron", emails = new[] { new { value = email, primary = true } }, active = true
        })), HttpStatusCode.Created);
        var uid = created.GetProperty("id").GetString()!;
        Assert.Equal("Viewer", created.GetProperty("roles")[0].GetProperty("value").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await scim.PostAsync("/scim/v2/Users", ScimBody(new { userName = email }))).StatusCode);
        var found = await ScimOk(await scim.GetAsync($"/scim/v2/Users?filter={Uri.EscapeDataString($"userName eq \"{email}\"")}"));
        Assert.Equal(1, found.GetProperty("totalResults").GetInt32());
        Assert.Equal(1, (await ScimOk(await scim.GetAsync($"/scim/v2/Users?filter={Uri.EscapeDataString("externalId eq \"okta-123\"")}"))).GetProperty("totalResults").GetInt32());

        // another tenant's token does not see this user
        var other = await NewTenantAsync();
        var otherToken = (await Post(other.Http, "/api/scim/token", new { })).GetProperty("token").GetString()!;
        Assert.Equal(HttpStatusCode.NotFound, (await ScimClient(otherToken).GetAsync($"/scim/v2/Users/{uid}")).StatusCode);
        Assert.DoesNotContain(email, (await ScimOk(await ScimClient(otherToken).GetAsync("/scim/v2/Users"))).ToString());

        // a group mapped to a role (Sso:GroupRoles nexbridge-admins = TenantAdmin) raises the member's role; leaving it lowers it again
        var group = await ScimOk(await scim.PostAsync("/scim/v2/Groups", ScimBody(new { displayName = "nexbridge-admins", members = new[] { new { value = uid } } })), HttpStatusCode.Created);
        var gid = group.GetProperty("id").GetString()!;
        string RoleOf(JsonElement users) => users.EnumerateArray().Single(u => u.GetProperty("email").GetString() == email).GetProperty("role").GetString()!;
        Assert.Equal("TenantAdmin", RoleOf(await Body(await t.Http.GetAsync("/api/users"))));
        Assert.Contains("nexbridge-admins", await scim.GetStringAsync($"/scim/v2/Users/{uid}"));
        await ScimOk(await scim.PatchAsync($"/scim/v2/Groups/{gid}", ScimBody(new { schemas = new[] { "urn:ietf:params:scim:api:messages:2.0:PatchOp" }, Operations = new[] { new { op = "remove", path = $"members[value eq \"{uid}\"]" } } })));
        Assert.Equal("Viewer", RoleOf(await Body(await t.Http.GetAsync("/api/users"))));
        await ScimOk(await scim.PatchAsync($"/scim/v2/Groups/{gid}", ScimBody(new { Operations = new object[] { new { op = "add", path = "members", value = new[] { new { value = uid } } } } })));
        Assert.Equal("TenantAdmin", RoleOf(await Body(await t.Http.GetAsync("/api/users"))));

        // the user signs in (SSO); then the identity provider deactivates them: the session ends at once on this server (within 30 s on every server)
        var user = (await f.Services.GetRequiredService<UserRepo>().FindByEmailAsync(email))!;
        var tenant = (await f.Services.GetRequiredService<TenantRepo>().GetAsync(t.TenantId))!;
        var session = NewClient();
        session.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", f.Services.GetRequiredService<TokenService>().Create(user, tenant).Token);
        Assert.Equal(HttpStatusCode.OK, (await session.GetAsync("/api/auth/me")).StatusCode);
        var off = await ScimOk(await scim.PatchAsync($"/scim/v2/Users/{uid}", ScimBody(new { schemas = new[] { "urn:ietf:params:scim:api:messages:2.0:PatchOp" }, Operations = new[] { new { op = "replace", path = "active", value = (object)false } } })));
        Assert.False(off.GetProperty("active").GetBoolean());
        Assert.Equal(HttpStatusCode.Unauthorized, (await session.GetAsync("/api/auth/me")).StatusCode);
        Assert.Contains("scim.user_deactivated", await t.Http.GetStringAsync("/api/audit"));

        // Okta style (no path) reactivates; an old token stays ended, a new sign-in works
        var on = await ScimOk(await scim.PatchAsync($"/scim/v2/Users/{uid}", ScimBody(new { Operations = new[] { new { op = "replace", value = new { active = true, displayName = "Ada Lovelace" } } } })));
        Assert.True(on.GetProperty("active").GetBoolean());
        Assert.Equal("Ada Lovelace", on.GetProperty("displayName").GetString());
        Assert.Equal(HttpStatusCode.Unauthorized, (await session.GetAsync("/api/auth/me")).StatusCode);
        await Task.Delay(1100);   // token times have whole seconds
        var fresh = NewClient();
        fresh.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", f.Services.GetRequiredService<TokenService>().Create((await f.Services.GetRequiredService<UserRepo>().FindByEmailAsync(email))!, tenant).Token);
        Assert.Equal(HttpStatusCode.OK, (await fresh.GetAsync("/api/auth/me")).StatusCode);

        // delete: switched off, gone for SCIM, sessions end
        Assert.Equal(HttpStatusCode.NoContent, (await scim.DeleteAsync($"/scim/v2/Users/{uid}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await scim.GetAsync($"/scim/v2/Users/{uid}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await fresh.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await scim.DeleteAsync($"/scim/v2/Groups/{gid}")).StatusCode);

        // revoking the SCIM token stops provisioning
        Assert.Equal(HttpStatusCode.NoContent, (await t.Http.DeleteAsync("/api/scim/token")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await scim.GetAsync("/scim/v2/Users")).StatusCode);
    }
}
