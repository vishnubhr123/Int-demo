using Engine.Core;
using Engine.Runtime.Scripting;
using Microsoft.Extensions.Logging.Abstractions;
namespace Engine.Tests;

/// <summary>Scripts written the way Mirth Connect scripts are written (E4X-style msg/tmp) run unchanged.</summary>
public class MirthDialectTests
{
    private static ScriptRunner Runner() => new(new EngineOptions { ScriptTimeoutSeconds = 5 }, NullLogger<ScriptRunner>.Instance);
    private const string Po = "ISA*00*          *00*          *ZZ*BUYER          *ZZ*SUPPLIER       *260105*0930*U*00401*000000101*0*P*>~GS*PO*BUYER*SUPPLIER*20260105*0930*101*X*004010~ST*850*0001~BEG*00*SA*PO-5001**20260105~PO1*1*6*CA*12.50**VN*A100~PO1*2*3*CA*7.25**VN*B200~CTT*2~SE*7*0001~GE*1*101~IEA*1*000000101~";
    private const string Hl7 = "MSH|^~\\&|LAB|FAC|EHR|HOSP|20260101||ADT^A08|C1|P|2.5\rPID|1||123^^^MRN~456||Smith^John^Q||19800203|M\rPV1|1|I";

    private static ScriptConfig S(string code, string inType, string outType = "", string tmpl = "") =>
        new() { Language = "mirth", Code = code, InType = inType, OutType = outType, OutTemplate = tmpl };

    private static async Task<bool> Filter(string code, string text, string type)
        => await Runner().FilterAsync(S(code, type), new ScriptContext { Msg = text }, default);

    [Fact]
    public async Task X12_elements_are_read_with_msg_indexing()
    {
        Assert.True(await Filter("return msg['ISA']['ISA.06']['ISA.06.1'].toString().trim() == 'BUYER';", Po, "EDI/X12"));
        Assert.True(await Filter("return msg['ST'][0]['ST.01']['ST.01.1'].toString() == '850';", Po, "EDI/X12"));
        Assert.True(await Filter("return msg['PO1'].length() == 2;", Po, "EDI/X12"));
        Assert.True(await Filter("return msg['PO1'][1]['PO1.07']['PO1.07.1'].toString() == 'B200';", Po, "EDI/X12"));
        Assert.False(await Filter("return msg['ISA']['ISA.06']['ISA.06.1'] == 'OTHER';", Po, "EDI/X12"));
        Assert.True(await Filter("return msg['NOPE']['NOPE.01'].toString() == '';", Po, "EDI/X12"));
    }

    [Fact]
    public async Task For_each_loops_and_numbers_work()
    {
        const string code = "var total = 0; for each (var line in msg['PO1']) { total += parseInt(line['PO1.02']['PO1.02.1'].toString()); } return total == 9;";
        Assert.True(await Filter(code, Po, "EDI/X12"));
    }

    [Fact]
    public async Task Hl7_field_is_changed_and_written_back()
    {
        var ctx = new ScriptContext { Msg = Hl7 };
        var code = "msg['PID']['PID.5']['PID.5.1'] = 'JONES'; msg['PID']['PID.8']['PID.8.1'] = 'F'; msg['MSH']['MSH.9']['MSH.9.2'] = 'A01';";
        var outText = await Runner().TransformAsync(S(code, "HL7V2"), ctx, default);
        var lines = outText.Split('\r', StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal("MSH|^~\\&|LAB|FAC|EHR|HOSP|20260101||ADT^A01|C1|P|2.5", lines[0]);
        Assert.Equal("PID|1||123^^^MRN~456||JONES^John^Q||19800203|F", lines[1]);
        Assert.Equal("PV1|1|I", lines[2]);
    }

    [Fact]
    public async Task X12_outbound_is_built_from_a_template_with_message_builder_assignments()
    {
        const string template = "ISA*00*          *00*          *ZZ*X              *ZZ*Y              *260101*0000*U*00401*000000001*0*P*:~GS*PO*X*Y*20260101*0000*1*X*004010~ST*850*0001~BEG*00*SA*0**20260101~SE*3*0001~GE*1*1~IEA*1*000000001~";
        var code = "tmp['ISA']['ISA.07']['ISA.07.1'] = 'ZZ'; tmp['ISA']['ISA.08']['ISA.08.1'] = msg['ISA']['ISA.08']['ISA.08.1'].toString(); tmp['BEG']['BEG.03']['BEG.03.1'] = msg['BEG']['BEG.03']['BEG.03.1'].toString();";
        var outText = await Runner().TransformAsync(S(code, "EDI/X12", "EDI/X12", template), new ScriptContext { Msg = Po }, default);
        var segs = outText.Split('~', StringSplitOptions.RemoveEmptyEntries);
        Assert.StartsWith("ISA*00*", segs[0]);
        Assert.Contains("*SUPPLIER       *", segs[0]);            // copied from the incoming message
        Assert.Equal("BEG*00*SA*PO-5001**20260101", segs.First(s => s.StartsWith("BEG")));
    }

    [Fact]
    public async Task Xml_messages_are_navigated_and_created_like_e4x()
    {
        const string cxml = "<cXML><Header><From><Credential domain=\"DUNS\"><Identity>12345</Identity></Credential></From></Header><Request><Item qty=\"4\">Gloves</Item></Request></cXML>";
        Assert.True(await Filter("return msg['Header']['From']['Credential']['Identity'].toString() == '12345';", cxml, "XML"));
        Assert.True(await Filter("return msg.Request.Item.@qty == '4' && msg.Request.Item == 'Gloves';", cxml, "XML"));
        var outText = await Runner().TransformAsync(S("tmp = new XML('<out/>'); tmp['id'] = msg['Header']['From']['Credential']['Identity'].toString(); tmp['note']['text'] = 'ok'; tmp.appendChild(new XML('<extra a=\"1\"/>'));", "XML"), new ScriptContext { Msg = cxml }, default);
        Assert.Equal("<out><id>12345</id><note><text>ok</text></note><extra a=\"1\" /></out>", outText);
    }

    [Fact]
    public async Task Mirth_globals_and_java_style_helpers_exist()
    {
        var ctx = new ScriptContext { Msg = "hello" };
        var outText = await Runner().TransformAsync(S("channelMap.put('k', 'v1'); globalChannelMap.put('g', 'v2'); logger.info('x'); return null;", "RAW"), ctx, default);
        Assert.Equal("hello", outText);
        Assert.Equal("v1", ctx.ChannelMap["k"]);
        var ctx2 = new ScriptContext { Msg = "x" };
        ctx2.ChannelMap["k"] = "v1";
        Assert.True(await Runner().FilterAsync(S("return $('k') == 'v1' && 'Abc'.equalsIgnoreCase('aBC') && DateUtil.getCurrentDate('yyyyMMdd').length == 8;", "RAW"), ctx2, default));
    }

    [Fact]
    public async Task Xml_literals_and_embedded_expressions_work()
    {
        const string code = "var data = <data/>; var n = 3; var name = 'A&B'; data.item = <item id=\"{n}\"><name>{name}</name><note>fixed</note></item>; tmp = data;";
        var outText = await Runner().TransformAsync(S(code, "XML"), new ScriptContext { Msg = "<x/>" }, default);
        Assert.Equal("<data><item id=\"3\"><name>A&amp;B</name><note>fixed</note></item></data>", outText);
        Assert.Null(ScriptRunner.CheckMirthSyntax("var list = <items/>; for (var i = 0; i < 3; i++) { if (i <5) { list.x = <x>{i}</x>; } }"));
        Assert.Empty(MirthPrelude.Blockers("var a = <a>{b}</a>;"));
    }

    [Fact]
    public async Task Router_sends_text_to_another_channel_by_name()
    {
        var sent = new List<(string Name, string Text)>();
        var ctx = new ScriptContext { Msg = "<x/>", Route = (n, t) => sent.Add((n, t)) };
        await Runner().TransformAsync(S("var dest = 'Orders out'; router.routeMessage(dest, msg);", "XML"), ctx, default);
        Assert.Single(sent);
        Assert.Equal("Orders out", sent[0].Name);
        Assert.Equal("<x/>", sent[0].Text);
    }

    [Fact]
    public void Jdbc_addresses_become_connection_strings()
    {
        var (k1, pg) = Jdbc.ToConnectionString("org.postgresql.Driver", "jdbc:postgresql://db.local:5433/orders", "u", "p");
        Assert.Equal("postgres", k1);
        Assert.Contains("Host=db.local", pg); Assert.Contains("Port=5433", pg); Assert.Contains("Database=orders", pg);
        var (k2, ms) = Jdbc.ToConnectionString("", "jdbc:sqlserver://sql1:1433;databaseName=Supply;encrypt=false", "sa", "x");
        Assert.Equal("sqlserver", k2);
        Assert.Contains("sql1,1433", ms); Assert.Contains("Supply", ms);
        // MySQL/MariaDB and Oracle are supported since the interface inventory needed them; other products are refused
        Assert.Equal("mysql", Jdbc.ToConnectionString("", "jdbc:mysql://h/db", "u", "p").Kind);
        Assert.Throws<InvalidOperationException>(() => Jdbc.ToConnectionString("", "jdbc:db2://h:50000/db", "u", "p"));
    }

    [Fact]
    public async Task Database_queries_and_configuration_values_work_from_mirth_scripts()
    {
        var runner = new ScriptRunner(new EngineOptions { ScriptTimeoutSeconds = 10, AllowPrivateNetworkTargets = true }, NullLogger<ScriptRunner>.Instance);
        var ctx = new ScriptContext { Msg = "x", Config = new Dictionary<string, string> { ["DB.url"] = "jdbc:postgresql://localhost:5432/nexbridge", ["DB.user"] = "nexbridge_app", ["DB.pw"] = "app_dev_pw_ChangeMe1" } };
        const string code = """
            var props = globalMap.get('props');
            var db = DatabaseConnectionFactory.createDatabaseConnection('org.postgresql.Driver', props.getProperty('DB.url'), $cfg('DB.user'), configurationMap.get('DB.pw'));
            var rs = db.executeCachedQuery("select 41 + 1 as answer, 'gloves' as item union all select 7, ?", ['masks']);
            var out = [];
            while (rs.next()) out.push(rs.getString('item') + '=' + rs.getInt(1));
            db.close();
            return out.join(',');
            """;
        var outText = await runner.TransformAsync(new ScriptConfig { Language = "mirth", Code = code, InType = "RAW" }, ctx, default);
        Assert.Equal("gloves=42,masks=7", outText);
    }

    [Fact]
    public async Task Javascript_reader_returns_one_message_per_item()
    {
        var items = await Runner().ReadAsync(new ScriptConfig { Language = "mirth", Code = "var x = new XML('<a/>'); x.b = 1; return ['one', {k: 2}, x, null];" }, new ScriptContext(), default);
        Assert.Equal(new[] { "one", "{\"k\":2}", "<a><b>1</b></a>" }, items);
        Assert.Empty(await Runner().ReadAsync(new ScriptConfig { Language = "mirth", Code = "return;" }, new ScriptContext(), default));
    }
    [Fact]
    public async Task Apache_httpclient_style_calls_work_and_java_collections_exist()
    {
        using var hook = new System.Net.HttpListener();
        var port = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0); port.Start(); var p = ((System.Net.IPEndPoint)port.LocalEndpoint).Port; port.Stop();
        hook.Prefixes.Add($"http://localhost:{p}/"); hook.Start();
        string? gotHeader = null, gotBody = null;
        var serve = Task.Run(async () =>
        {
            for (var i = 0; i < 2; i++)
            {
                var c = await hook.GetContextAsync();
                gotHeader ??= c.Request.Headers["X-EMAIL"];
                if (c.Request.HttpMethod == "POST") { using var sr = new StreamReader(c.Request.InputStream); gotBody = await sr.ReadToEndAsync(); }
                var bytes = System.Text.Encoding.UTF8.GetBytes(c.Request.HttpMethod == "GET" ? "line one\nline two" : "{\"ok\":1}");
                c.Response.ContentType = "text/plain"; c.Response.OutputStream.Write(bytes); c.Response.Close();
            }
        });
        var runner = new ScriptRunner(new EngineOptions { ScriptTimeoutSeconds = 10, AllowPrivateNetworkTargets = true }, NullLogger<ScriptRunner>.Instance);
        var code = $$"""
            importPackage(Packages.org.apache.http);
            importPackage(Packages.org.apache.http.client.methods);
            importPackage(Packages.org.apache.http.impl.client);
            importPackage(Packages.java.io);
            var httpclient = new DefaultHttpClient();
            var httpget = new HttpGet('http://localhost:{{p}}/items');
            httpget.setHeader('X-EMAIL', globalMap.get('props').getProperty('webapp.authUserName'));
            var response = httpclient.execute(httpget);
            var br = new BufferedReader(new InputStreamReader(response.getEntity().getContent()));
            var line, lines = new java.util.ArrayList();
            while ((line = br.readLine()) != null) lines.add(line);
            var post = new HttpPost('http://localhost:{{p}}/save');
            post.setEntity(new StringEntity('{"a":1}', 'application/json'));
            var r2 = httpclient.execute(post);
            var map = new java.util.HashMap(); map.put('n', lines.size());
            httpclient.getConnectionManager().shutdown();
            return response.getStatusLine().getStatusCode() + '|' + map.get('n') + '|' + lines.get(1) + '|' + EntityUtils.toString(r2.getEntity());
            """;
        Assert.Empty(MirthPrelude.Blockers(code));
        var ctx = new ScriptContext { Config = new Dictionary<string, string> { ["webapp.authUserName"] = "mirth@site" } };
        var outText = await runner.TransformAsync(new ScriptConfig { Language = "mirth", Code = code, InType = "RAW" }, ctx, default);
        await serve;
        Assert.Equal("200|2|line two|{\"ok\":1}", outText);
        Assert.Equal("mirth@site", gotHeader);
        Assert.Equal("{\"a\":1}", gotBody);
        Assert.NotEmpty(MirthPrelude.Blockers("var s = new java.net.Socket('h', 1);"));   // java.io.File is provided now; sockets are not
    }
    [Fact]
    public void Scripts_that_need_java_are_reported_and_xml_syntax_is_accepted()
    {
        Assert.Contains("Java classes", MirthPrelude.Blockers("var k = new Packages.java.security.KeyStore('x');"));
        Assert.Empty(MirthPrelude.Blockers("var c = DatabaseConnectionFactory.createDatabaseConnection(a,b,c,d); var rs = c.executeCachedQuery(q);"));
        Assert.NotEmpty(MirthPrelude.Blockers("var s = c.getConnection().prepareStatement(q);"));
        Assert.Empty(MirthPrelude.Blockers("var a = msg['A']['B'].toString(); if (a < 5 && a > 1) { return true; }"));
        Assert.Null(ScriptRunner.CheckMirthSyntax("for each (var x in msg['A']) { logger.info(x); } var y = msg.B.@id;"));
        Assert.NotNull(ScriptRunner.CheckMirthSyntax("var x = ;;; {"));
    }
}
