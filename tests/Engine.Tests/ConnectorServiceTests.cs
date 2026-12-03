using System.DirectoryServices.Protocols;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Dapper;
using Engine.Runtime.Engine;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Tests;

/// <summary>
/// Connectors and sign-in against real servers from infra/local/docker-compose.yml: ActiveMQ (61616), MariaDB as MySQL (3307),
/// OpenLDAP (389) and, when started with --profile oracle, Oracle Free (1521).
/// </summary>
public partial class ApiIntegrationTests
{
    private const string MySqlCs = "Server=localhost;Port=3307;Database=supply;User ID=nexbridge;Password=nexbridge_dev";
    private const string OracleCs = "User Id=nexbridge;Password=nexbridge_dev;Data Source=localhost:1521/FREEPDB1";

    private async Task<Guid> Send(Guid channelId, string apiKey, string body)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, $"/ingest/{channelId}") { Content = new StringContent(body) };
        req.Headers.Add("X-Api-Key", apiKey);
        var r = await NewClient().SendAsync(req);
        Assert.True(r.IsSuccessStatusCode, $"ingest -> {(int)r.StatusCode}");
        return (await Body(r)).GetProperty("messageId").GetGuid();
    }

    /// <summary>Waits for the message status; on timeout the failure shows the message's last state and delivery errors.</summary>
    private async Task<JsonElement> WaitStatus(TestUser t, Guid mid, string status, int seconds = 30)
    {
        JsonElement last = default;
        try
        {
            return await EventuallyV(async () =>
            {
                last = await Body(await t.Http.GetAsync($"/api/messages/{mid}"));
                return last.GetProperty("message").GetProperty("status").GetString() == status ? last : (JsonElement?)null;
            }, seconds);
        }
        catch (TimeoutException)
        {
            var dests = last.ValueKind == JsonValueKind.Object ? string.Join("; ", last.GetProperty("destinations").EnumerateArray().Select(d => $"{d.GetProperty("destinationName")}={d.GetProperty("status")} {d.GetProperty("lastError")}")) : "";
            throw new TimeoutException($"Message {mid} did not reach {status}. Last: {(last.ValueKind == JsonValueKind.Object ? last.GetProperty("message").GetProperty("status").ToString() + " " + last.GetProperty("message").GetProperty("error") : "?")} | {dests}");
        }
    }

    private async Task<JsonElement> TestConnection(TestUser t, string type, Dictionary<string, string> settings, string role = "destination")
        => await Post(t.Http, "/api/connectors/test", new { type, settings, role });

    // ---------- JMS ----------

    [Fact]
    public async Task Jms_sender_puts_messages_on_a_queue_and_the_jms_listener_of_another_channel_reads_them()
    {
        var t = await NewTenantAsync();
        var queue = "nb.test." + Guid.NewGuid().ToString("N")[..8];
        var jms = new Dictionary<string, string> { ["brokerUri"] = "tcp://localhost:61616", ["username"] = "admin", ["password"] = "admin", ["destinationName"] = queue };

        var test = await TestConnection(t, "jms", jms);
        Assert.True(test.GetProperty("ok").GetBoolean(), test.ToString());
        Assert.Contains(queue, test.GetProperty("message").GetString());

        var reader = await CreateAndDeploy(t, new
        {
            name = UniqueName("jms-in"),
            config = new
            {
                source = new { type = "jms", settings = jms },
                destinations = new[] { new { name = "f", type = "file", settings = new Dictionary<string, string> { ["directory"] = "jms-out", ["fileName"] = "{{source.jmsCorrelationId}}.txt" } } }
            }
        });
        var sender = await CreateAndDeploy(t, new
        {
            name = UniqueName("jms-out"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-jms" } },
                destinations = new[] { new { name = "q", type = "jms", settings = new Dictionary<string, string>(jms) { ["properties"] = "orderType=PO\nchannel={{channel}}" } } }
            }
        });
        var mid = await Send(sender, "k-jms", "<po>JMS-1</po>");
        await WaitStatus(t, mid, "SENT");
        // the sender sets the correlation id to its message id, and the reader uses it as the file name
        var file = TenantPath(t.TenantId, $"jms-out/{mid}.txt");
        var text = await Eventually(async () => File.Exists(file) ? await File.ReadAllTextAsync(file) : null, 30);
        Assert.Equal("<po>JMS-1</po>", text);
        var msgs = await Body(await t.Http.GetAsync($"/api/messages?channelId={reader}"));
        var detail = await Body(await t.Http.GetAsync($"/api/messages/{msgs.GetProperty("items")[0].GetProperty("id").GetGuid()}"));
        var sourceMap = detail.GetProperty("message").GetProperty("sourceMap").GetString()!;
        var map = JsonDocument.Parse(sourceMap).RootElement;
        Assert.Equal("PO", map.GetProperty("jms.orderType").GetString());
        Assert.Equal(queue, map.GetProperty("jmsDestination").GetString());

        var bad = await TestConnection(t, "jms", new Dictionary<string, string>(jms) { ["brokerUri"] = "tcp://localhost:61699" });
        Assert.False(bad.GetProperty("ok").GetBoolean());
    }

    // ---------- MySQL / MariaDB and Oracle ----------

    [Fact]
    public async Task Mysql_destination_inserts_rows_and_the_mysql_source_reads_and_marks_them()
    {
        var t = await NewTenantAsync();
        var table = "nb_" + Guid.NewGuid().ToString("N")[..8];
        await using (var c = new MySqlConnector.MySqlConnection(MySqlCs))
        {
            await c.OpenAsync();
            await c.ExecuteAsync($"create table {table} (id int auto_increment primary key, payload text not null, msg_id varchar(64), processed tinyint not null default 0)");
        }
        var db = new Dictionary<string, string> { ["dbType"] = "mysql", ["connectionString"] = MySqlCs };
        var test = await TestConnection(t, "db", db);
        Assert.True(test.GetProperty("ok").GetBoolean(), test.ToString());
        Assert.Contains("mysql", test.GetProperty("message").GetString());

        var writer = await CreateAndDeploy(t, new
        {
            name = UniqueName("my-out"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-my" } },
                destinations = new[] { new { name = "db", type = "db", settings = new Dictionary<string, string>(db) { ["statement"] = $"insert into {table}(payload, msg_id) values (@msg, @messageId)" } } }
            }
        });
        var mid = await Send(writer, "k-my", "{\"sku\":\"AB-1\"}");
        await WaitStatus(t, mid, "SENT");
        await using (var c = new MySqlConnector.MySqlConnection(MySqlCs))
            Assert.Equal(mid.ToString(), await c.ExecuteScalarAsync<string>($"select msg_id from {table} where payload = @p", new { p = "{\"sku\":\"AB-1\"}" }));

        var reader = await CreateAndDeploy(t, new
        {
            name = UniqueName("my-in"),
            config = new
            {
                source = new { type = "db", settings = new Dictionary<string, string>(db) { ["query"] = $"select id, payload from {table} where processed = 0", ["updateStatement"] = $"update {table} set processed = 1 where id = @id", ["pollSeconds"] = "1" } },
                destinations = new[] { new { name = "f", type = "file", settings = new Dictionary<string, string> { ["directory"] = "my-in", ["fileName"] = "{{messageId}}.json" } } }
            }
        });
        await Eventually(async () =>
        {
            await using var c = new MySqlConnector.MySqlConnection(MySqlCs);
            return await c.ExecuteScalarAsync<int>($"select count(*) from {table} where processed = 1") == 1 ? "ok" : null;
        }, 30);
        var dir = TenantPath(t.TenantId, "my-in");
        var row = await Eventually(async () => Directory.Exists(dir) && Directory.GetFiles(dir).Length == 1 ? await File.ReadAllTextAsync(Directory.GetFiles(dir)[0]) : null, 30);
        Assert.Contains("AB-1", row);
        _ = reader;
        await using (var c = new MySqlConnector.MySqlConnection(MySqlCs)) await c.ExecuteAsync($"drop table {table}");

        var wrong = await TestConnection(t, "db", new Dictionary<string, string>(db) { ["connectionString"] = MySqlCs.Replace("nexbridge_dev", "wrong") });
        Assert.False(wrong.GetProperty("ok").GetBoolean());
        Assert.Contains("denied", wrong.GetProperty("message").GetString(), StringComparison.OrdinalIgnoreCase);
    }

    private static async Task<bool> OracleUpAsync()
    {
        try
        {
            using var tcp = new System.Net.Sockets.TcpClient();
            await tcp.ConnectAsync("localhost", 1521).WaitAsync(TimeSpan.FromSeconds(2));
            await using var c = new Oracle.ManagedDataAccess.Client.OracleConnection(OracleCs);
            await c.OpenAsync();
            return true;
        }
        catch { return false; }
    }

    [Fact]
    public async Task Oracle_destination_uses_named_parameters_and_the_connection_test_runs_a_query()
    {
        // Oracle is optional locally (docker compose --profile oracle up -d oracle); without it this test only checks the friendly error
        var t = await NewTenantAsync();
        var db = new Dictionary<string, string> { ["dbType"] = "oracle", ["connectionString"] = OracleCs };
        if (!await OracleUpAsync())
        {
            var down = await TestConnection(t, "db", db);
            Assert.False(down.GetProperty("ok").GetBoolean());
            return;
        }
        var table = "NB_" + Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();
        await using (var c = new Oracle.ManagedDataAccess.Client.OracleConnection(OracleCs))
        {
            await c.OpenAsync();
            await c.ExecuteAsync($"create table {table} (payload varchar2(400), msg_id varchar2(64))");
        }
        var test = await TestConnection(t, "db", db);
        Assert.True(test.GetProperty("ok").GetBoolean(), test.ToString());
        Assert.Contains("oracle", test.GetProperty("message").GetString());
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("ora"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-ora" } },
                destinations = new[] { new { name = "db", type = "db", settings = new Dictionary<string, string>(db) { ["statement"] = $"insert into {table}(payload, msg_id) values (@msg, @messageId)" } } }
            }
        });
        var mid = await Send(id, "k-ora", "oracle row");
        await WaitStatus(t, mid, "SENT", 40);
        await using (var c = new Oracle.ManagedDataAccess.Client.OracleConnection(OracleCs))
        {
            Assert.Equal(mid.ToString(), await c.ExecuteScalarAsync<string>($"select msg_id from {table} where payload = 'oracle row'"));
            await c.ExecuteAsync($"drop table {table}");
        }
    }

    // ---------- Document Writer ----------

    [Fact]
    public async Task Document_writer_creates_pdf_and_rtf_files_from_a_template()
    {
        var t = await NewTenantAsync();
        var folder = new Dictionary<string, string> { ["directory"] = "docs" };
        var ft = await TestConnection(t, "document", folder);
        Assert.True(ft.GetProperty("ok").GetBoolean(), ft.ToString());
        var escape = await TestConnection(t, "document", new Dictionary<string, string> { ["directory"] = "../../etc" });
        Assert.False(escape.GetProperty("ok").GetBoolean());

        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("doc"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-doc" } },
                destinations = new object[]
                {
                    new { name = "pdf", type = "document", settings = new Dictionary<string, string> { ["directory"] = "docs", ["fileName"] = "{{messageId}}.pdf", ["title"] = "Delivery note", ["template"] = "Channel: {{channel}}\n\n{{content}}" } },
                    new { name = "rtf", type = "document", settings = new Dictionary<string, string> { ["directory"] = "docs", ["documentType"] = "rtf", ["fileName"] = "{{messageId}}.rtf" } }
                }
            }
        });
        var mid = await Send(id, "k-doc", "PO 4711: 12 boxes of gloves");
        await WaitStatus(t, mid, "SENT");
        var docs = TenantPath(t.TenantId, "docs");
        Assert.True(File.Exists(Path.Combine(docs, $"{mid:N}.pdf")), "files: " + string.Join(", ", Directory.Exists(docs) ? Directory.GetFiles(docs).Select(Path.GetFileName) : ["(no folder)"]));
        var pdf = await File.ReadAllBytesAsync(TenantPath(t.TenantId, $"docs/{mid:N}.pdf"));
        var text = System.Text.Encoding.Latin1.GetString(pdf);
        Assert.StartsWith("%PDF-1.4", text);
        Assert.Contains("(Delivery note) Tj", text);
        Assert.Contains("PO 4711: 12 boxes of gloves", text);
        var rtf = await File.ReadAllTextAsync(TenantPath(t.TenantId, $"docs/{mid:N}.rtf"));
        Assert.StartsWith(@"{\rtf1", rtf);
        Assert.Contains("PO 4711", rtf);
    }

    // ---------- Test connection for every connector type ----------

    [Fact]
    public async Task Every_connector_type_in_the_catalog_has_a_connection_test()
    {
        var t = await NewTenantAsync();
        var catalog = await Body(await t.Http.GetAsync("/api/connectors"));
        var types = catalog.EnumerateArray().Select(c => (Type: c.GetProperty("type").GetString()!, Role: c.GetProperty("role").GetString()!)).ToList();
        Assert.Contains(types, x => x.Type == "jms");
        Assert.Contains(types, x => x.Type == "document");
        Assert.Contains(catalog.EnumerateArray().First(c => c.GetProperty("type").GetString() == "db").GetProperty("fields")[0].GetProperty("options").EnumerateArray(), o => o.GetString() == "oracle");
        foreach (var (type, role) in types)
        {
            var r = await Post(t.Http, "/api/connectors/test", new { type, settings = new Dictionary<string, string>(), role = role == "source" ? "source" : "destination" });
            // empty settings: the answer is a clear message (missing setting, nothing to connect to...), never "no connection test"
            Assert.DoesNotContain("There is no connection test", r.GetProperty("message").GetString());
        }

        // listeners check their port
        var port = FreePort();
        var free = await TestConnection(t, "mllp", new() { ["port"] = port.ToString() }, "source");
        Assert.True(free.GetProperty("ok").GetBoolean(), free.ToString());
        Assert.Contains($"Port {port} can be opened", free.GetProperty("message").GetString());
        var busy = new System.Net.Sockets.TcpListener(IPAddress.Any, port);
        busy.Start();
        try
        {
            var used = await TestConnection(t, "mllp", new() { ["port"] = port.ToString() }, "source");
            Assert.Contains("already listening", used.GetProperty("message").GetString());
        }
        finally { busy.Stop(); }
        var http = await TestConnection(t, "http", new(), "source");
        Assert.True(http.GetProperty("ok").GetBoolean());

        // file folders are checked inside the tenant area
        Assert.True((await TestConnection(t, "file", new() { ["directory"] = "inbox" }, "source")).GetProperty("ok").GetBoolean());
        // SFTP against the local test server
        var sftp = await TestConnection(t, "sftp", new() { ["host"] = "localhost", ["port"] = "2222", ["username"] = "partner1", ["password"] = "partner1pw", ["remoteDirectory"] = "upload" });
        Assert.True(sftp.GetProperty("ok").GetBoolean(), sftp.ToString());
        // PostgreSQL
        var pg = await TestConnection(t, "db", new() { ["connectionString"] = "Host=localhost;Port=5432;Database=postgres;Username=nexbridge;Password=nexbridge_dev" });
        Assert.True(pg.GetProperty("ok").GetBoolean(), pg.ToString());
        // Kafka
        var kafka = await TestConnection(t, "kafka", new() { ["bootstrapServers"] = "localhost:9092" });
        Assert.True(kafka.GetProperty("ok").GetBoolean(), kafka.ToString());
    }

    // ---------- LDAP ----------

    private static void SeedLdap()
    {
        using var c = new LdapConnection(new LdapDirectoryIdentifier("localhost", 389)) { AuthType = AuthType.Basic };
        c.SessionOptions.ProtocolVersion = 3;
        c.Bind(new NetworkCredential("cn=admin,dc=example,dc=org", "admin_dev"));
        void Add(string dn, params DirectoryAttribute[] attrs)
        {
            try { c.SendRequest(new DeleteRequest(dn)); } catch (DirectoryOperationException) { /* not there yet */ }
            c.SendRequest(new AddRequest(dn, attrs));
        }
        try { c.SendRequest(new AddRequest("ou=people,dc=example,dc=org", new DirectoryAttribute("objectClass", "organizationalUnit"), new DirectoryAttribute("ou", "people"))); } catch (DirectoryOperationException) { }
        try { c.SendRequest(new AddRequest("ou=groups,dc=example,dc=org", new DirectoryAttribute("objectClass", "organizationalUnit"), new DirectoryAttribute("ou", "groups"))); } catch (DirectoryOperationException) { }
        Add("uid=nbtest,ou=people,dc=example,dc=org",
            new DirectoryAttribute("objectClass", "inetOrgPerson"), new DirectoryAttribute("uid", "nbtest"), new DirectoryAttribute("cn", "Nora Directory"),
            new DirectoryAttribute("sn", "Directory"), new DirectoryAttribute("mail", "nora@ldap-co.test"), new DirectoryAttribute("userPassword", "Ldap!Passw0rd"));
        Add("cn=nexbridge-editors,ou=groups,dc=example,dc=org",
            new DirectoryAttribute("objectClass", "groupOfNames"), new DirectoryAttribute("cn", "nexbridge-editors"), new DirectoryAttribute("member", "uid=nbtest,ou=people,dc=example,dc=org"));
    }

    [Fact]
    public async Task Ldap_user_signs_in_with_the_directory_password_and_gets_the_role_of_their_group()
    {
        SeedLdap();
        var sup = await SuperAsync();
        var r = await sup.PostAsJsonAsync("/api/tenants", new { name = "LDAP Co", slug = "ldap-co", adminEmail = "admin@ldap-co.test", adminPassword = "Tmp!Passw0rd12" });
        Assert.True(r.StatusCode is HttpStatusCode.Created or HttpStatusCode.Conflict or HttpStatusCode.BadRequest, $"{(int)r.StatusCode}");

        var wrong = await NewClient().PostAsJsonAsync("/api/auth/login", new { email = "nora@ldap-co.test", password = "not-it" });
        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
        // a filter injection attempt finds nobody
        var inject = await NewClient().PostAsJsonAsync("/api/auth/login", new { email = "*)(uid=*", password = "Ldap!Passw0rd" });
        Assert.Equal(HttpStatusCode.Unauthorized, inject.StatusCode);

        // sign in with the user name; the account is created from the directory entry
        var ok = await NewClient().PostAsJsonAsync("/api/auth/login", new { email = "nbtest", password = "Ldap!Passw0rd" });
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        var me = (await Body(ok)).GetProperty("user");
        Assert.Equal("nora@ldap-co.test", me.GetProperty("email").GetString());
        Assert.Equal("Editor", me.GetProperty("role").GetString());
        Assert.False(me.GetProperty("mustChangePassword").GetBoolean());
        // and again with the e-mail address, now that the account exists
        Assert.Equal(HttpStatusCode.OK, (await NewClient().PostAsJsonAsync("/api/auth/login", new { email = "nora@ldap-co.test", password = "Ldap!Passw0rd" })).StatusCode);
    }

    // ---------- per-channel data pruning ----------

    [Fact]
    public async Task Each_channel_keeps_messages_and_content_for_its_own_number_of_days()
    {
        var t = await NewTenantAsync();
        object Channel(string name, string key, object extra) => new
        {
            name = UniqueName(name),
            config = new Dictionary<string, object?>
            {
                ["source"] = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = key } },
                ["destinations"] = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "prune-" + key, ["fileName"] = "{{messageId}}.txt" } } },
            }.Concat(extra.GetType().GetProperties().Select(p => new KeyValuePair<string, object?>(p.Name, p.GetValue(extra)))).ToDictionary()
        };
        var bad = await t.Http.PostAsJsonAsync("/api/channels", Channel("prune-bad", "kx", new { retentionDays = 5, contentRetentionDays = 9 }));
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);

        var shortLived = await CreateAndDeploy(t, Channel("prune-2d", "k2", new { retentionDays = 2, archiveBeforePrune = false }));
        var forever = await CreateAndDeploy(t, Channel("prune-never", "k0", new { retentionDays = 0 }));
        var bodiesOnly = await CreateAndDeploy(t, Channel("prune-content", "kc", new { contentRetentionDays = 1 }));
        var m1 = await Send(shortLived, "k2", "short");
        var m2 = await Send(forever, "k0", "forever");
        var m3 = await Send(bodiesOnly, "kc", "patient data");
        foreach (var m in new[] { m1, m2, m3 }) await WaitStatus(t, m, "SENT");

        var db = f.Services.GetRequiredService<Engine.Data.Db>();
        await using (var c = await db.OpenSystemAsync())
            await c.ExecuteAsync("update messages set received_at = now() - interval '3 days' where id = any(@ids)", new { ids = new[] { m1, m2, m3 } });
        var removed = await f.Services.GetRequiredService<MessageArchiver>().RunAsync(t.TenantId);
        Assert.Equal(1, removed);
        Assert.Equal(HttpStatusCode.NotFound, (await t.Http.GetAsync($"/api/messages/{m1}")).StatusCode);
        Assert.Equal("forever", (await Body(await t.Http.GetAsync($"/api/messages/{m2}"))).GetProperty("raw").GetString());
        var emptied = await Body(await t.Http.GetAsync($"/api/messages/{m3}"));
        Assert.Equal("SENT", emptied.GetProperty("message").GetProperty("status").GetString());
        Assert.Equal(JsonValueKind.Null, emptied.GetProperty("raw").ValueKind);
        // the channel chose not to archive, so nothing was written for it
        var archive = TenantPath(t.TenantId, "archive");
        Assert.False(Directory.Exists(archive) && Directory.GetFiles(archive).Length > 0);
    }

    // ---------- message viewer ----------

    [Fact]
    public async Task Message_viewer_describes_dicom_content()
    {
        var t = await NewTenantAsync();
        var id = await CreateAndDeploy(t, new
        {
            name = UniqueName("view"),
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "k-view" } },
                destinations = new[] { new { name = "o", type = "script", settings = new Dictionary<string, string>() } }
            }
        });
        var ds = new FellowOakDicom.DicomDataset
        {
            { FellowOakDicom.DicomTag.SOPClassUID, FellowOakDicom.DicomUID.SecondaryCaptureImageStorage },
            { FellowOakDicom.DicomTag.SOPInstanceUID, FellowOakDicom.DicomUIDGenerator.GenerateDerivedFromUUID() },
            { FellowOakDicom.DicomTag.PatientID, "PAT-VIEW" },
        };
        using var ms = new MemoryStream();
        await new FellowOakDicom.DicomFile(ds).SaveAsync(ms);
        var mid = await Send(id, "k-view", Convert.ToBase64String(ms.ToArray()));
        await WaitStatus(t, mid, "SENT");
        var v = await Body(await t.Http.GetAsync($"/api/messages/{mid}/view"));
        Assert.Equal("dicom", v.GetProperty("kind").GetString());
        Assert.Contains(v.GetProperty("tags").EnumerateArray(), x => x.GetProperty("value").GetString() == "PAT-VIEW");
        var text = await Send(id, "k-view", "plain text");
        await WaitStatus(t, text, "SENT");
        Assert.Equal("text", (await Body(await t.Http.GetAsync($"/api/messages/{text}/view"))).GetProperty("kind").GetString());
    }
}
