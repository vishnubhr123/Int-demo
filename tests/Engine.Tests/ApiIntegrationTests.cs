using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Dapper;
using Engine.Core;
using Engine.Data;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Engine.Runtime.Ai;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Npgsql;

namespace Engine.Tests;

public sealed class FakeAiProvider : IAiProvider
{
    public bool Enabled { get; set; }
    public bool Available => Enabled;
    public string Name => "fake";
    public Func<string, string> Responder { get; set; } = _ => "";
    public List<string> Prompts { get; } = new();
    public Task<string> CompleteAsync(string system, string user, CancellationToken ct) { Prompts.Add(user); return Task.FromResult(Responder(user)); }
}

/// <summary>Boots the API against a throw-away PostgreSQL database on localhost (docker compose up postgres).</summary>
public sealed class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string SuperEmail = "super@test.local";
    public const string SuperPassword = "Sup3r!Passw0rd";
    public const string PreviousJwtKey = "previous-test-signing-key-0123456789abcdef";
    public string DataRoot { get; } = Path.Combine(Path.GetTempPath(), "nb-tests-" + Guid.NewGuid().ToString("N"));
    private readonly string _dbName = "nb_test_" + Guid.NewGuid().ToString("N")[..12];
    private const string AdminCs = "Host=localhost;Port=5432;Database=postgres;Username=nexbridge;Password=nexbridge_dev";

    public FakeAiProvider Ai { get; } = new();
    public FakeIdp Idp { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
        => builder.ConfigureTestServices(s => s.AddSingleton<IAiProvider>(Ai));

    public async Task InitializeAsync()
    {
        await using var c = new NpgsqlConnection(AdminCs);
        await c.OpenAsync();
        await c.ExecuteAsync($"create database {_dbName}");
        void Set(string k, string v) => Environment.SetEnvironmentVariable(k, v);
        Set("ConnectionStrings__Owner", $"Host=localhost;Port=5432;Database={_dbName};Username=nexbridge;Password=nexbridge_dev");
        Set("ConnectionStrings__App", $"Host=localhost;Port=5432;Database={_dbName};Username=nexbridge_app;Password=app_dev_pw_ChangeMe1");
        Set("Jwt__Key", "integration-test-signing-key-0123456789abcdef");
        Set("Seed__AdminEmail", SuperEmail);
        Set("Seed__AdminPassword", SuperPassword);
        Set("Engine__DataRoot", DataRoot);
        Set("Engine__AllowPrivateNetworkTargets", "true");
        // the fixture creates its own database, so it always migrates (whatever the shell has set)
        Set("Db__AutoMigrate", "true");
        Set("Engine__NodeName", "");
        Set("Engine__AllowAbsolutePaths", "false");
        Set("Engine__AllowCSharpScripts", "true");
        Set("RateLimits__LoginPerMinute", "1000");
        Set("Git__AllowLocalRemotes", "true");
        // the whole suite runs with encryption of stored secrets on, and with a previous token signing key
        Set("Security__MasterKeyFile", Path.Combine(DataRoot, "keys", "master.key"));
        Set("Security__ResealSeconds", "2");
        Set("Jwt__PreviousKeys__0", PreviousJwtKey);
        Set("Sso__Enabled", "true"); Set("Sso__Authority", Idp.Authority); Set("Sso__ClientId", Idp.ClientId); Set("Sso__ClientSecret", Idp.ClientSecret);
        Set("Sso__AutoProvision", "true"); Set("Sso__AllowedDomains__0", "acme-sso.test"); Set("Sso__TenantSlug", "sso-co");
        Set("Sso__GroupRoles__nexbridge-admins", "TenantAdmin");
        // directory sign-in against the OpenLDAP container of infra/local
        Set("Ldap__Enabled", "true"); Set("Ldap__Host", "localhost"); Set("Ldap__Port", "389");
        Set("Ldap__BindDn", "cn=admin,dc=example,dc=org"); Set("Ldap__BindPassword", "admin_dev"); Set("Ldap__BaseDn", "dc=example,dc=org");
        Set("Ldap__AutoProvision", "true"); Set("Ldap__TenantSlug", "ldap-co"); Set("Ldap__GroupRoles__nexbridge-editors", "Editor"); Set("Ldap__TimeoutSeconds", "5");
        _ = Server; // boot
    }

    public new async Task DisposeAsync()
    {
        await base.DisposeAsync();
        Idp.Dispose();
        NpgsqlConnection.ClearAllPools();
        await using var c = new NpgsqlConnection(AdminCs);
        await c.OpenAsync();
        await c.ExecuteAsync($"drop database if exists {_dbName} with (force)");
        try { Directory.Delete(DataRoot, true); } catch { /* best effort */ }
    }
}

public sealed class TestUser(HttpClient http, Guid tenantId, string email)
{
    public HttpClient Http { get; } = http;
    public Guid TenantId { get; } = tenantId;
    public string Email { get; } = email;
}

public partial class ApiIntegrationTests(ApiFactory f) : IClassFixture<ApiFactory>
{
    private const string Pw = "Str0ng!Passw0rd1";
    private static readonly JsonSerializerOptions J = new(JsonSerializerDefaults.Web);

    private HttpClient NewClient() => f.CreateClient();

    private static async Task<JsonElement> Body(HttpResponseMessage r)
    {
        var s = await r.Content.ReadAsStringAsync();
        return string.IsNullOrEmpty(s) ? default : JsonDocument.Parse(s).RootElement.Clone();
    }

    private async Task<HttpClient> LoginAsync(string email, string password, string? newPassword = null)
    {
        var c = NewClient();
        var r = await c.PostAsJsonAsync("/api/auth/login", new { email, password });
        Assert.True(r.StatusCode == HttpStatusCode.OK, $"login {email}: {(int)r.StatusCode} {(await r.Content.ReadAsStringAsync()).Split('\n')[0]}");
        var b = await Body(r);
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", b.GetProperty("token").GetString());
        if (b.GetProperty("user").GetProperty("mustChangePassword").GetBoolean())
        {
            var np = newPassword ?? Pw;
            var cp = await c.PostAsJsonAsync("/api/auth/change-password", new { currentPassword = password, newPassword = np });
            Assert.Equal(HttpStatusCode.OK, cp.StatusCode);
            return await LoginAsync(email, np);
        }
        return c;
    }

    private async Task<HttpClient> SuperAsync()
    {
        // first call changes the seeded password; later calls use the new one
        var c = NewClient();
        var r = await c.PostAsJsonAsync("/api/auth/login", new { email = ApiFactory.SuperEmail, password = ApiFactory.SuperPassword });
        if (r.StatusCode == HttpStatusCode.OK) return await LoginAsync(ApiFactory.SuperEmail, ApiFactory.SuperPassword, "Sup3r!NewPassw0rd");
        return await LoginAsync(ApiFactory.SuperEmail, "Sup3r!NewPassw0rd");
    }

    private async Task<TestUser> NewTenantAsync(string role = "TenantAdmin")
    {
        var sup = await SuperAsync();
        var slug = "t" + Guid.NewGuid().ToString("N")[..10];
        var adminEmail = $"admin@{slug}.test";
        var r = await sup.PostAsJsonAsync("/api/tenants", new { name = slug, slug, adminEmail, adminPassword = "Tmp!Passw0rd12" });
        Assert.Equal(HttpStatusCode.Created, r.StatusCode);
        var tid = (await Body(r)).GetProperty("id").GetGuid();
        var admin = await LoginAsync(adminEmail, "Tmp!Passw0rd12");
        if (role == "TenantAdmin") return new TestUser(admin, tid, adminEmail);
        var email = $"{role.ToLower()}@{slug}.test";
        var ur = await admin.PostAsJsonAsync("/api/users", new { email, displayName = role, role, password = "Tmp!Passw0rd12" });
        Assert.Equal(HttpStatusCode.Created, ur.StatusCode);
        return new TestUser(await LoginAsync(email, "Tmp!Passw0rd12"), tid, email);
    }

    private static object FileToFileChannel(string name, string inDir, string outDir, string? transform = null, string? filter = null, string? source = null) => new
    {
        name,
        description = "test",
        config = new
        {
            source = new { type = source ?? "file", settings = new Dictionary<string, string> { ["directory"] = inDir, ["pattern"] = "*.txt", ["pollSeconds"] = "1" } },
            filter = filter is null ? null : new { language = "javascript", code = filter },
            transformer = transform is null ? null : new { language = "javascript", code = transform },
            destinations = new[] { new { name = "out", type = "file", settings = new Dictionary<string, string> { ["directory"] = outDir, ["fileName"] = "{{source.filename}}" } } },
            maxRetries = 1,
            retryBackoffSeconds = 1
        }
    };

    private string TenantPath(Guid tid, string rel) => Path.Combine(f.DataRoot, tid.ToString("N"), rel);

    private static async Task<T> Eventually<T>(Func<Task<T?>> probe, int seconds = 20) where T : class
    {
        var end = DateTime.UtcNow.AddSeconds(seconds);
        while (DateTime.UtcNow < end)
        {
            var v = await probe();
            if (v is not null) return v;
            await Task.Delay(250);
        }
        throw new TimeoutException("Condition was not met in time.");
    }

    private static async Task<T> EventuallyV<T>(Func<Task<T?>> probe, int seconds = 20) where T : struct
    {
        var end = DateTime.UtcNow.AddSeconds(seconds);
        while (DateTime.UtcNow < end)
        {
            var v = await probe();
            if (v is not null) return v.Value;
            await Task.Delay(250);
        }
        throw new TimeoutException("Condition was not met in time.");
    }

    private async Task<Guid> CreateAndDeploy(TestUser u, object body)
    {
        var r = await u.Http.PostAsJsonAsync("/api/channels", body);
        Assert.Equal(HttpStatusCode.Created, r.StatusCode);
        var id = (await Body(r)).GetProperty("id").GetGuid();
        var d = await u.Http.PostAsync($"/api/channels/{id}/deploy", null);
        Assert.Equal(HttpStatusCode.OK, d.StatusCode);
        return id;
    }

    // ---------------- auth ----------------

    [Fact]
    public async Task Unauthenticated_requests_are_rejected()
    {
        var c = NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync("/api/channels")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await c.GetAsync("/health")).StatusCode);
    }

    [Fact]
    public async Task Wrong_password_returns_generic_401_and_account_locks_after_five_failures()
    {
        var t = await NewTenantAsync();
        var c = NewClient();
        for (var i = 0; i < 5; i++)
        {
            var r = await c.PostAsJsonAsync("/api/auth/login", new { email = t.Email, password = "wrong-Password1!" });
            Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
        }
        var locked = await c.PostAsJsonAsync("/api/auth/login", new { email = t.Email, password = Pw });
        Assert.Equal(HttpStatusCode.Unauthorized, locked.StatusCode);
        var unknown = await c.PostAsJsonAsync("/api/auth/login", new { email = "nobody@nowhere.test", password = "x" });
        Assert.Equal((await Body(locked)).GetProperty("error").GetString(), (await Body(unknown)).GetProperty("error").GetString());
    }

    [Fact]
    public async Task Temporary_password_must_be_changed_before_anything_else()
    {
        var sup = await SuperAsync();
        var slug = "t" + Guid.NewGuid().ToString("N")[..10];
        await sup.PostAsJsonAsync("/api/tenants", new { name = slug, slug, adminEmail = $"a@{slug}.test", adminPassword = "Tmp!Passw0rd12" });
        var c = NewClient();
        var login = await Body(await c.PostAsJsonAsync("/api/auth/login", new { email = $"a@{slug}.test", password = "Tmp!Passw0rd12" }));
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", login.GetProperty("token").GetString());
        var blocked = await c.GetAsync("/api/channels");
        Assert.Equal(HttpStatusCode.Forbidden, blocked.StatusCode);
        Assert.Equal("password_change_required", (await Body(blocked)).GetProperty("code").GetString());
        var weak = await c.PostAsJsonAsync("/api/auth/change-password", new { currentPassword = "Tmp!Passw0rd12", newPassword = "short" });
        Assert.Equal(HttpStatusCode.BadRequest, weak.StatusCode);
    }

    [Fact]
    public async Task Roles_are_enforced()
    {
        var viewer = await NewTenantAsync("Viewer");
        var body = FileToFileChannel("r-" + Guid.NewGuid().ToString("N")[..6], "in", "out");
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.Http.PostAsJsonAsync("/api/channels", body)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await viewer.Http.GetAsync("/api/channels")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.Http.GetAsync("/api/users")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.Http.GetAsync("/api/tenants")).StatusCode);

        var editor = await NewTenantAsync("Editor");
        Assert.Equal(HttpStatusCode.Created, (await editor.Http.PostAsJsonAsync("/api/channels", body)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await editor.Http.GetAsync("/api/audit")).StatusCode);
    }

    [Fact]
    public async Task Only_platform_admin_can_save_csharp_scripts()
    {
        var editor = await NewTenantAsync("Editor");
        var body = new
        {
            name = "cs-" + Guid.NewGuid().ToString("N")[..6],
            config = new
            {
                source = new { type = "file", settings = new Dictionary<string, string> { ["directory"] = "in" } },
                transformer = new { language = "csharp", code = "msg = msg + \"x\";" },
                destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "out" } } }
            }
        };
        Assert.Equal(HttpStatusCode.Forbidden, (await editor.Http.PostAsJsonAsync("/api/channels", body)).StatusCode);
        var test = await editor.Http.PostAsJsonAsync("/api/scripts/test", new { language = "csharp", kind = "transform", code = "msg = \"x\";", input = "a" });
        Assert.Equal(HttpStatusCode.Forbidden, test.StatusCode);
    }

    // ---------------- tenant isolation ----------------

    [Fact]
    public async Task Tenants_cannot_see_each_others_data_via_api_or_directly_in_the_database()
    {
        var a = await NewTenantAsync();
        var b = await NewTenantAsync();
        var r = await a.Http.PostAsJsonAsync("/api/channels", FileToFileChannel("iso-" + Guid.NewGuid().ToString("N")[..6], "in", "out"));
        var id = (await Body(r)).GetProperty("id").GetGuid();

        Assert.Equal(HttpStatusCode.NotFound, (await b.Http.GetAsync($"/api/channels/{id}")).StatusCode);
        var list = await Body(await b.Http.GetAsync("/api/channels"));
        Assert.DoesNotContain(list.EnumerateArray(), x => x.GetProperty("id").GetGuid() == id);
        Assert.Equal(HttpStatusCode.NotFound, (await b.Http.PostAsync($"/api/channels/{id}/deploy", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.Http.DeleteAsync($"/api/channels/{id}")).StatusCode);
        // a tenant admin cannot impersonate through the header
        var req = new HttpRequestMessage(HttpMethod.Get, "/api/channels");
        req.Headers.Add("X-Tenant-Id", a.TenantId.ToString());
        var spoof = await Body(await b.Http.SendAsync(req));
        Assert.DoesNotContain(spoof.EnumerateArray(), x => x.GetProperty("id").GetGuid() == id);

        var db = f.Services.GetRequiredService<Db>();
        await using (var conn = await db.OpenTenantAsync(b.TenantId))
            Assert.Equal(0, await conn.ExecuteScalarAsync<int>("select count(*) from channels where id=@id", new { id }));
        await using (var conn = await db.OpenTenantAsync(a.TenantId))
            Assert.Equal(1, await conn.ExecuteScalarAsync<int>("select count(*) from channels where id=@id", new { id }));
        // writing a row that belongs to another tenant is rejected by the policy
        await using (var conn = await db.OpenTenantAsync(b.TenantId))
            await Assert.ThrowsAsync<PostgresException>(() => conn.ExecuteAsync(
                "insert into channels(tenant_id, name, config) values (@t, 'x', '{}'::jsonb)", new { t = a.TenantId }));
        // no tenant context at all sees nothing
        await using (var raw = new NpgsqlConnection(f.Services.GetRequiredService<DbOptions>().App))
        {
            await raw.OpenAsync();
            Assert.Equal(0, await raw.ExecuteScalarAsync<int>("select count(*) from channels"));
        }
    }

    // ---------------- engine ----------------

    [Fact]
    public async Task File_channel_transforms_and_delivers_and_records_the_message()
    {
        var t = await NewTenantAsync();
        var name = "e2e-" + Guid.NewGuid().ToString("N")[..6];
        var id = await CreateAndDeploy(t, FileToFileChannel(name, "in", "out", transform: "return msg.toUpperCase();"));
        Directory.CreateDirectory(TenantPath(t.TenantId, "in"));
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "in/a.txt"), "hello 810");
        var outFile = TenantPath(t.TenantId, "out/a.txt");

        var content = await Eventually(async () => File.Exists(outFile) ? await File.ReadAllTextAsync(outFile) : null);
        Assert.Equal("HELLO 810", content);
        Assert.True(File.Exists(TenantPath(t.TenantId, "in/processed/a.txt")));

        var msg = await EventuallyV(async () =>
        {
            var l = await Body(await t.Http.GetAsync($"/api/messages?channelId={id}&status=SENT"));
            return l.GetProperty("total").GetInt32() == 1 ? l : (JsonElement?)null;
        });
        var mid = msg.GetProperty("items")[0].GetProperty("id").GetGuid();
        var detail = await Body(await t.Http.GetAsync($"/api/messages/{mid}"));
        Assert.Equal("hello 810", detail.GetProperty("raw").GetString());
        Assert.Equal("HELLO 810", detail.GetProperty("transformed").GetString());
        Assert.Equal("SENT", detail.GetProperty("destinations")[0].GetProperty("status").GetString());

        var dash = await Body(await t.Http.GetAsync("/api/dashboard"));
        Assert.Equal(1, dash.GetProperty("totals").GetProperty("sent").GetInt32());
        var audit = await Body(await t.Http.GetAsync("/api/audit"));
        Assert.Contains(audit.EnumerateArray(), x => x.GetProperty("action").GetString() == "message.viewed");
    }

    [Fact]
    public async Task Filter_stops_message_and_script_error_is_recorded()
    {
        var t = await NewTenantAsync();
        var idF = await CreateAndDeploy(t, FileToFileChannel("flt-" + Guid.NewGuid().ToString("N")[..6], "inf", "outf", filter: "return false;"));
        var idE = await CreateAndDeploy(t, FileToFileChannel("err-" + Guid.NewGuid().ToString("N")[..6], "ine", "oute", transform: "throw new Error('boom');"));
        Directory.CreateDirectory(TenantPath(t.TenantId, "inf"));
        Directory.CreateDirectory(TenantPath(t.TenantId, "ine"));
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "inf/a.txt"), "x");
        await File.WriteAllTextAsync(TenantPath(t.TenantId, "ine/a.txt"), "x");

        await Eventually(async () => (await Body(await t.Http.GetAsync($"/api/messages?channelId={idF}&status=FILTERED"))).GetProperty("total").GetInt32() == 1 ? "ok" : null);
        Assert.False(File.Exists(TenantPath(t.TenantId, "outf/a.txt")));

        var err = await EventuallyV(async () =>
        {
            var l = await Body(await t.Http.GetAsync($"/api/messages?channelId={idE}&status=ERROR"));
            return l.GetProperty("total").GetInt32() == 1 ? l : (JsonElement?)null;
        });
        Assert.Contains("boom", err.GetProperty("items")[0].GetProperty("error").GetString());
        await Eventually(async () => File.Exists(TenantPath(t.TenantId, "ine/error/a.txt")) ? "ok" : null);
    }

    [Fact]
    public async Task Http_ingest_requires_api_key_and_flows_to_destination()
    {
        var t = await NewTenantAsync();
        var body = new
        {
            name = "http-" + Guid.NewGuid().ToString("N")[..6],
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-123456" } },
                transformer = new { language = "javascript", code = "var o = JSON.parse(msg); o.seen = true; return o;" },
                destinations = new[] { new { name = "out", type = "file", settings = new Dictionary<string, string> { ["directory"] = "http-out", ["fileName"] = "{{messageId}}.json" } } }
            }
        };
        var id = await CreateAndDeploy(t, body);
        var anon = NewClient();
        var bad = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{id}") { Content = new StringContent("{\"a\":1}") };
        bad.Headers.Add("X-Api-Key", "wrong");
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.SendAsync(bad)).StatusCode);

        var good = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{id}") { Content = new StringContent("{\"a\":1}") };
        good.Headers.Add("X-Api-Key", "k-123456");
        var resp = await anon.SendAsync(good);
        Assert.Equal(HttpStatusCode.Accepted, resp.StatusCode);
        var mid = (await Body(resp)).GetProperty("messageId").GetGuid();

        var file = TenantPath(t.TenantId, $"http-out/{mid:N}.json");
        var text = await Eventually(async () => File.Exists(file) ? await File.ReadAllTextAsync(file) : null);
        Assert.Equal("{\"a\":1,\"seen\":true}", text);

        // secrets are masked in the API
        var got = await Body(await t.Http.GetAsync($"/api/channels/{id}"));
        Assert.Equal("********", got.GetProperty("config").GetProperty("source").GetProperty("settings").GetProperty("apiKey").GetString());
        // and kept when the masked config is saved back
        var cfg = got.GetProperty("config");
        var put = await t.Http.PutAsJsonAsync($"/api/channels/{id}", new { name = got.GetProperty("name").GetString(), description = "edited", config = cfg });
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        var again = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{id}") { Content = new StringContent("{\"b\":2}") };
        again.Headers.Add("X-Api-Key", "k-123456");
        Assert.Equal(HttpStatusCode.Accepted, (await anon.SendAsync(again)).StatusCode);
    }

    [Fact]
    public async Task Failed_delivery_retries_then_errors_and_can_be_resent_and_reprocessed()
    {
        var t = await NewTenantAsync();
        var body = new
        {
            name = "retry-" + Guid.NewGuid().ToString("N")[..6],
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-retry" } },
                destinations = new[] { new { name = "dead", type = "http", settings = new Dictionary<string, string> { ["url"] = "http://127.0.0.1:1/x", ["timeoutSeconds"] = "2" } } },
                maxRetries = 1,
                retryBackoffSeconds = 1
            }
        };
        var id = await CreateAndDeploy(t, body);
        var req = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{id}") { Content = new StringContent("payload") };
        req.Headers.Add("X-Api-Key", "k-retry");
        var mid = (await Body(await NewClient().SendAsync(req))).GetProperty("messageId").GetGuid();

        var detail = await EventuallyV(async () =>
        {
            var d = await Body(await t.Http.GetAsync($"/api/messages/{mid}"));
            return d.GetProperty("message").GetProperty("status").GetString() == "ERROR" ? d : (JsonElement?)null;
        }, 30);
        var dest = detail.GetProperty("destinations")[0];
        Assert.Equal(2, dest.GetProperty("attempts").GetInt32());
        Assert.False(string.IsNullOrEmpty(dest.GetProperty("lastError").GetString()));

        var resend = await t.Http.PostAsync($"/api/messages/{mid}/destinations/{dest.GetProperty("id").GetGuid()}/resend", null);
        Assert.Equal(HttpStatusCode.Accepted, resend.StatusCode);
        await EventuallyV(async () =>
        {
            var d = await Body(await t.Http.GetAsync($"/api/messages/{mid}"));
            return d.GetProperty("destinations")[0].GetProperty("attempts").GetInt32() >= 1 && d.GetProperty("message").GetProperty("status").GetString() is "ERROR" ? d : (JsonElement?)null;
        }, 30);

        var rp = await t.Http.PostAsync($"/api/messages/{mid}/reprocess", null);
        Assert.Equal(HttpStatusCode.OK, rp.StatusCode);
        var newId = (await Body(rp)).GetProperty("messageId").GetGuid();
        Assert.NotEqual(mid, newId);
        var copy = await Body(await t.Http.GetAsync($"/api/messages/{newId}"));
        Assert.Equal("payload", copy.GetProperty("raw").GetString());
        Assert.Equal(mid, copy.GetProperty("message").GetProperty("originalMessageId").GetGuid());
    }

    [Fact]
    public async Task Connector_paths_cannot_escape_the_tenant_folder()
    {
        var t = await NewTenantAsync();
        var r = await t.Http.PostAsJsonAsync("/api/channels", FileToFileChannel("esc-" + Guid.NewGuid().ToString("N")[..6], "../../../secrets", "out"));
        var id = (await Body(r)).GetProperty("id").GetGuid();
        var dep = await t.Http.PostAsync($"/api/channels/{id}/deploy", null);
        // the file source fails on its first poll; deploy succeeds but nothing is read outside the tenant folder
        Assert.True(dep.StatusCode is HttpStatusCode.OK or HttpStatusCode.UnprocessableEntity);
        var abs = await t.Http.PostAsJsonAsync("/api/channels", FileToFileChannel("abs-" + Guid.NewGuid().ToString("N")[..6], @"C:\Windows", "out"));
        var absId = (await Body(abs)).GetProperty("id").GetGuid();
        await t.Http.PostAsync($"/api/channels/{absId}/deploy", null);
        await Task.Delay(1500);
        Assert.False(Directory.Exists(@"C:\Windows\processed"));
        Assert.False(Directory.Exists(Path.GetFullPath(Path.Combine(f.DataRoot, "..", "secrets"))));
    }

    [Fact]
    public async Task Script_tester_runs_javascript()
    {
        var t = await NewTenantAsync("Editor");
        var r = await Body(await t.Http.PostAsJsonAsync("/api/scripts/test", new { language = "javascript", kind = "transform", code = "return msg.split('*').join('|');", input = "ST*810*0001" }));
        Assert.True(r.GetProperty("ok").GetBoolean());
        Assert.Equal("ST|810|0001", r.GetProperty("output").GetString());
        var bad = await Body(await t.Http.PostAsJsonAsync("/api/scripts/test", new { language = "javascript", kind = "transform", code = "return (;", input = "x" }));
        Assert.False(bad.GetProperty("ok").GetBoolean());
    }

    [Fact]
    public async Task Sftp_destination_uploads_to_the_docker_sftp_server()
    {
        var t = await NewTenantAsync();
        var file = $"sftp-{Guid.NewGuid():N}.txt";
        var body = new
        {
            name = "sftp-" + Guid.NewGuid().ToString("N")[..6],
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-sftp" } },
                destinations = new[]
                {
                    new { name = "sftp", type = "sftp", settings = new Dictionary<string, string>
                    { ["host"] = "localhost", ["port"] = "2222", ["username"] = "partner1", ["password"] = "partner1pw", ["remoteDirectory"] = "/upload", ["fileName"] = file } }
                }
            }
        };
        var id = await CreateAndDeploy(t, body);
        var req = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{id}") { Content = new StringContent("via sftp") };
        req.Headers.Add("X-Api-Key", "k-sftp");
        Assert.Equal(HttpStatusCode.Accepted, (await NewClient().SendAsync(req)).StatusCode);

        var text = await Eventually(async () =>
        {
            try
            {
                using var c = new Renci.SshNet.SftpClient("localhost", 2222, "partner1", "partner1pw");
                c.Connect();
                return c.Exists("/upload/" + file) ? c.ReadAllText("/upload/" + file) : null;
            }
            catch { return null; }
        }, 40);
        Assert.Equal("via sftp", text);
    }

    [Fact]
    public async Task Kafka_destination_feeds_kafka_source_in_another_channel()
    {
        var t = await NewTenantAsync();
        var topic = "nb-test-" + Guid.NewGuid().ToString("N")[..8];
        var producer = new
        {
            name = "kp-" + Guid.NewGuid().ToString("N")[..6],
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-kafka" } },
                destinations = new[] { new { name = "k", type = "kafka", settings = new Dictionary<string, string> { ["bootstrapServers"] = "localhost:9092", ["topic"] = topic } } }
            }
        };
        var consumer = new
        {
            name = "kc-" + Guid.NewGuid().ToString("N")[..6],
            config = new
            {
                source = new { type = "kafka", settings = new Dictionary<string, string> { ["bootstrapServers"] = "localhost:9092", ["topic"] = topic, ["groupId"] = "g-" + topic } },
                destinations = new[] { new { name = "f", type = "file", settings = new Dictionary<string, string> { ["directory"] = "kafka-out", ["fileName"] = "{{source.offset}}.txt" } } }
            }
        };
        var pid = await CreateAndDeploy(t, producer);
        await CreateAndDeploy(t, consumer);
        await Task.Delay(4000); // consumer group join
        var req = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{pid}") { Content = new StringContent("through kafka") };
        req.Headers.Add("X-Api-Key", "k-kafka");
        Assert.Equal(HttpStatusCode.Accepted, (await NewClient().SendAsync(req)).StatusCode);

        var outFile = TenantPath(t.TenantId, "kafka-out/0.txt");
        var text = await Eventually(async () => File.Exists(outFile) ? await File.ReadAllTextAsync(outFile) : null, 60);
        Assert.Equal("through kafka", text);
    }

    [Fact]
    public async Task Channel_versions_are_recorded_on_every_save()
    {
        var t = await NewTenantAsync();
        var body = FileToFileChannel("ver-" + Guid.NewGuid().ToString("N")[..6], "in", "out");
        var created = await Body(await t.Http.PostAsJsonAsync("/api/channels", body));
        var id = created.GetProperty("id").GetGuid();
        var cfg = created.GetProperty("config");
        await t.Http.PutAsJsonAsync($"/api/channels/{id}", new { name = created.GetProperty("name").GetString(), description = "v2", config = cfg });
        var versions = await Body(await t.Http.GetAsync($"/api/channels/{id}/versions"));
        Assert.Equal(2, versions.GetArrayLength());
        Assert.Equal(2, versions[0].GetProperty("revision").GetInt32());
    }
}
