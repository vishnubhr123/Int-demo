using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using Engine.Core;
using Engine.Runtime.Scripting;
using Microsoft.Extensions.Logging.Abstractions;

namespace Engine.Tests;

/// <summary>java.io files and streams, Apache POI workbooks, commons-codec Base64 and form posts in Mirth-style scripts. Files stay in the tenant folder.</summary>
public class MirthJavaIoTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "nb-io-" + Guid.NewGuid().ToString("N"));
    private readonly Guid _tenant = Guid.NewGuid();
    private string Tenant(string rel) => Path.Combine(_root, _tenant.ToString("N"), rel);
    private ScriptRunner Runner() => new(new EngineOptions { ScriptTimeoutSeconds = 20, DataRoot = _root, AllowPrivateNetworkTargets = true }, NullLogger<ScriptRunner>.Instance);
    private async Task<ScriptContext> Run(string code)
    {
        var ctx = new ScriptContext { Msg = "x", TenantId = _tenant };
        await Runner().TransformAsync(new ScriptConfig { Language = "mirth", Code = code, InType = "raw" }, ctx, default);
        return ctx;
    }
    public void Dispose() { try { Directory.Delete(_root, true); } catch { } }

    [Fact]
    public async Task Poi_workbook_is_written_as_an_excel_file()
    {
        await Run("""
            var wb = new org.apache.poi.hssf.usermodel.HSSFWorkbook();
            var style = wb.createCellStyle(); style.setFillForegroundColor(IndexedColors.GREY_25_PERCENT.getIndex());
            var sheet = wb.createSheet('Invoices');
            var head = sheet.createRow(0); head.createCell(0).setCellValue('Invoice'); head.createCell(1).setCellValue('Amount'); head.getCell(0).setCellStyle(style);
            var row = sheet.createRow(1); row.createCell(0).setCellValue('INV-1 & <co>'); row.createCell(1).setCellValue(12.5);
            new java.io.File('reports/2026').mkdirs();
            var out = new java.io.FileOutputStream(new java.io.File('reports/2026', 'inv.xls'));
            wb.write(out); out.close(); wb.close();
            return msg;
            """);
        var file = Tenant("reports/2026/inv.xls");
        Assert.True(File.Exists(file));
        using var zip = ZipFile.OpenRead(file);
        Assert.Contains("Invoices", new StreamReader(zip.GetEntry("xl/workbook.xml")!.Open()).ReadToEnd());
        var sheet = new StreamReader(zip.GetEntry("xl/worksheets/sheet1.xml")!.Open()).ReadToEnd();
        Assert.Contains("INV-1 &amp; &lt;co&gt;", sheet);
        Assert.Contains("<v>12.5</v>", sheet);
    }

    [Fact]
    public async Task Binary_http_answer_is_copied_to_a_file_byte_by_byte_and_files_can_be_listed()
    {
        var pdf = new byte[] { 0x25, 0x50, 0x44, 0x46, 0x2D, 0x00, 0xFF, 0x80, 0x0A, 0xE2 };
        using var srv = new HttpListener();
        var l = new TcpListener(IPAddress.Loopback, 0); l.Start(); var port = ((IPEndPoint)l.LocalEndpoint).Port; l.Stop();
        srv.Prefixes.Add($"http://localhost:{port}/"); srv.Start();
        string? form = null;
        var serve = Task.Run(async () =>
        {
            var c = await srv.GetContextAsync();
            using (var sr = new StreamReader(c.Request.InputStream)) form = await sr.ReadToEndAsync();
            c.Response.ContentType = "application/pdf"; await c.Response.OutputStream.WriteAsync(pdf); c.Response.Close();
        });
        var ctx = await Run($$"""
            importPackage(Packages.java.io);
            importPackage(Packages.org.apache.http.message);
            importPackage(Packages.org.apache.http.client.entity);
            var client = new DefaultHttpClient();
            var post = new HttpPost('http://localhost:{{port}}/invoice/pdf');
            var params = new java.util.ArrayList();
            params.add(new BasicNameValuePair('invoice', 'INV 1'));
            params.add(new BasicNameValuePair('format', 'pdf&x'));
            post.setEntity(new UrlEncodedFormEntity(params));
            var res = client.execute(post);
            var bis = new BufferedInputStream(res.getEntity().getContent());
            if (!new File('pdf').exists()) new File('pdf').mkdirs();
            var bos = new BufferedOutputStream(new FileOutputStream(new File('pdf/inv1.pdf')));
            var b;
            while ((b = bis.read()) != -1) bos.write(b);
            bos.close(); bis.close();
            var names = new File('pdf').list();
            channelMap.put('names', names.join(','));
            channelMap.put('size', String(new File('pdf/inv1.pdf').length()));
            var bytes = FileUtil.readBytes('pdf/inv1.pdf');
            channelMap.put('b64', org.apache.commons.codec.binary.Base64.encodeBase64String(bytes));
            return msg;
            """);
        await serve.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal("invoice=INV+1&format=pdf%26x", form);
        Assert.Equal(pdf, await File.ReadAllBytesAsync(Tenant("pdf/inv1.pdf")));
        Assert.Equal("inv1.pdf", ctx.ChannelMap["names"]?.ToString());
        Assert.Equal("10", ctx.ChannelMap["size"]?.ToString());
        Assert.Equal(Convert.ToBase64String(pdf), ctx.ChannelMap["b64"]?.ToString());
    }

    [Fact]
    public async Task Files_cannot_leave_the_tenant_folder_and_operating_system_commands_stay_blocked()
    {
        var ex = await Assert.ThrowsAsync<ScriptException>(() => Run("new java.io.FileWriter('../../escape.txt').close(); return msg;"));
        Assert.Contains("escapes", ex.Message, StringComparison.OrdinalIgnoreCase);
        Assert.NotEmpty(MirthPrelude.Blockers("java.lang.Runtime.getRuntime().exec('cmd');"));
        Assert.Empty(MirthPrelude.Blockers("var f = new java.io.File('/x'); var w = new org.apache.poi.hssf.usermodel.HSSFWorkbook(); var s = org.apache.commons.codec.binary.Base64.encodeBase64String(b);"));
        var mail = await Assert.ThrowsAsync<ScriptException>(() => Run("SMTPConnectionFactory.createSMTPConnection().send('a@b.test', '', 'x@y.test', 'Hi', 'Body'); return msg;"));
        Assert.Contains("E-mail is not available", mail.Message);
    }

    [Fact]
    public async Task A_filter_with_a_very_long_or_chain_parses_and_gives_the_same_answer()
    {
        var ids = Enumerable.Range(1, 120).Select(n => $"trim(msg.toString().split('|')[0]['valueOf']().toUpperCase().toString()) == 'ID{n}'").ToList();
        var code = "function trim(s){ return String(s).trim(); }\nif (" + string.Join(" ||\n ", ids) + ") { channelMap.put('hit', 'yes'); } else { channelMap.put('hit', 'no'); }\nvar s = 'a||b'; channelMap.put('s', s);\nreturn msg;";
        Assert.Null(ScriptRunner.CheckMirthSyntax(code));
        var ctx = new ScriptContext { Msg = "id77|rest", TenantId = _tenant };
        await Runner().TransformAsync(new ScriptConfig { Language = "mirth", Code = code, InType = "raw" }, ctx, default);
        Assert.Equal("yes", ctx.ChannelMap["hit"]?.ToString());
        Assert.Equal("a||b", ctx.ChannelMap["s"]?.ToString());
        var ctx2 = new ScriptContext { Msg = "id999|rest", TenantId = _tenant };
        await Runner().TransformAsync(new ScriptConfig { Language = "mirth", Code = code, InType = "raw" }, ctx2, default);
        Assert.Equal("no", ctx2.ChannelMap["hit"]?.ToString());
        // the Rule Builder's "not equal to any of" becomes a long && chain; it is regrouped the same way
        var notIn = "return (" + string.Join(" && ", Enumerable.Range(1, 400).Select(n => $"String(msg.toString().split('|')[0].toUpperCase()) != 'ID{n}'")) + ");";
        Assert.Null(ScriptRunner.CheckMirthSyntax(notIn));
        Assert.True(await Runner().FilterAsync(new ScriptConfig { Language = "mirth", Code = notIn, InType = "raw" }, new ScriptContext { Msg = "id999|x", TenantId = _tenant }, default));
        Assert.False(await Runner().FilterAsync(new ScriptConfig { Language = "mirth", Code = notIn, InType = "raw" }, new ScriptContext { Msg = "id250|x", TenantId = _tenant }, default));
        // a mix of && and || at one level keeps its precedence and is left as written
        var mixed = "(" + string.Join(" || ", Enumerable.Range(1, 40).Select(n => $"a{n} && b{n}")) + ")";
        Assert.Equal(mixed, MirthPrelude.BalanceOr(mixed));
        // an assignment at the same level is never regrouped
        const string assign = "var v = 0; v = a || b;";
        Assert.Equal(assign, MirthPrelude.BalanceOr(assign));
    }

    [Fact]
    public async Task Runtime_exec_only_creates_folders_and_refuses_other_commands()
    {
        await Run("java.lang.Runtime.getRuntime().exec('mkdir -p vouchers/site1').waitFor(); return msg;");
        Assert.True(Directory.Exists(Tenant("vouchers/site1")));
        var ex = await Assert.ThrowsAsync<ScriptException>(() => Run("java.lang.Runtime.getRuntime().exec('rm -rf /'); return msg;"));
        Assert.Contains("does not run operating-system commands", ex.Message);
        Assert.Empty(MirthPrelude.Blockers("java.lang.Runtime.getRuntime().exec('mkdir -p ' + path);"));
        Assert.NotEmpty(MirthPrelude.Blockers("java.lang.Runtime.getRuntime().exec('sh run.sh');"));
        Assert.NotEmpty(MirthPrelude.Blockers("importPackage(Packages.java.net); var s = new Socket('h', 1);"));
        Assert.Empty(MirthPrelude.Blockers("importPackage(net.sf.json); var o = JSON.parse('{}');"));
    }

    [Fact]
    public async Task Database_connector_takes_a_jdbc_address_from_a_configuration_value()
    {
        const string xml = """
            <channel><id>c3</id><name>DbFromProps</name><enabled>true</enabled>
              <sourceConnector><transportName>Channel Reader</transportName><properties class="com.mirth.connect.connectors.vm.VmReceiverProperties"/></sourceConnector>
              <destinationConnectors><connector><name>Write</name><enabled>true</enabled><transportName>Database Writer</transportName>
                <properties class="com.mirth.connect.connectors.jdbc.DatabaseDispatcherProperties"><driver>com.mysql.cj.jdbc.Driver</driver><url>$props.getProperty('database.url')</url><username>${database.username}</username><password>$('database.password')</password><query>insert into t values (1)</query><useScript>false</useScript></properties>
              </connector></destinationConnectors>
            </channel>
            """;
        var r = Engine.Runtime.Migration.MirthImporter.Import(xml).Single();
        Assert.Empty(r.Unsupported);
        var d = r.Config.Destinations[0];
        Assert.Equal("{{cfg.database.url}}", d.Get("connectionString"));
        Assert.Equal("{{cfg.database.username}}", d.Get("username"));
        Assert.Equal("{{cfg.database.password}}", d.Get("password"));
        Assert.Equal("mysql", d.Get("dbType"));
        Assert.Contains("database.url", r.ConfigKeys);
        // after the values are filled in, the JDBC address connects (the local MariaDB stands in for MySQL)
        var test = await Engine.Runtime.Connectors.ConnectionTester.TestAsync(new ConnectorConfig { Type = "db", Settings = new()
        {
            ["connectionString"] = "jdbc:mysql://localhost:3307/supply?useSSL=false&allowPublicKeyRetrieval=true", ["username"] = "nexbridge", ["password"] = "nexbridge_dev"
        } }, new EngineOptions { AllowPrivateNetworkTargets = true }, default);
        Assert.True(test.Ok, test.Message);
    }

    [Fact]
    public async Task Text_writers_byte_arrays_and_http_util_work()
    {
        var ctx = await Run("""
            var w = new java.io.FileWriter(new java.io.File('out/a.csv'));
            w.write('id,name\n'); w.write('1,Ann\n'); w.close();
            var baos = new java.io.ByteArrayOutputStream(); baos.write(new java.lang.String('héllo').getBytes('UTF-8'));
            channelMap.put('baos', baos.toString());
            channelMap.put('csv', FileUtil.read('out/a.csv'));
            var h = HTTPUtil.parseHeaders('Content-Type: text/xml\nX-Id: 5');
            channelMap.put('hdr', h.get('X-Id'));
            return msg;
            """);
        Assert.Equal("id,name\n1,Ann\n", ctx.ChannelMap["csv"]?.ToString());
        Assert.Equal("héllo", ctx.ChannelMap["baos"]?.ToString());
        Assert.Equal("5", ctx.ChannelMap["hdr"]?.ToString());
    }
}
