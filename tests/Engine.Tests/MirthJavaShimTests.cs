using System.Net;
using System.Net.Sockets;
using Engine.Core;
using Engine.Runtime.Migration;
using Engine.Runtime.Scripting;
using Microsoft.Extensions.Logging.Abstractions;

namespace Engine.Tests;

/// <summary>
/// The Java patterns found in the Mirth code templates of the interface inventory (java.net.URL with HttpURLConnection,
/// OutputStreamWriter, BufferedReader, ResponseFactory, String.length(), SimpleDateFormat, MySQL through DatabaseConnectionFactory)
/// run in NexBridge. The scripts here copy the structure of those templates with made-up values; nothing calls a real system.
/// </summary>
public class MirthJavaShimTests
{
    private static ScriptRunner Runner() => new(new EngineOptions { ScriptTimeoutSeconds = 15, AllowPrivateNetworkTargets = true }, NullLogger<ScriptRunner>.Instance);

    // same shape as the inventory's "API Request Function" template
    private const string ApiRequestFn = """
        function apiRequestFn(destURL, data, requestMethod, authUserName, contentType){
          if(destURL != '' && data != '' && authUserName != '' && contentType != '' && requestMethod != ''){
            var url = new java.net.URL(destURL);
            var conn = url.openConnection();
            conn.setDoOutput(true);
            conn.setDoInput(true);
            conn.setRequestMethod(requestMethod);
            conn.setRequestProperty("Content-length", data.length());
            conn.setRequestProperty("X-IP", globalMap.get('props').getProperty('webapp.authIP'));
            var authPassword = '';
            if(authUserName == "cs"){
              authUserName = globalMap.get('props').getProperty('webapp.authUserName');
              authPassword = globalMap.get('props').getProperty('webapp.authPassword');
            }
            conn.setRequestProperty("X-EMAIL", authUserName);
            conn.setRequestProperty("X-PASSWORD", authPassword);
            if(contentType == "cXML"){ conn.setRequestProperty("Content-type", "text/xml"); }
            var outStream = conn.getOutputStream();
            var outWriter = new java.io.OutputStreamWriter(outStream);
            outWriter.write(data);
            outWriter.close();
            var respCode = conn.getResponseCode();
            var inputStream = conn.getInputStream();
            var streamReader = new java.io.InputStreamReader(inputStream);
            var respStream = new java.io.BufferedReader(streamReader);
            var buffer = '';
            var line = null;
            while ((line = respStream.readLine()) != null){ buffer = buffer + line; }
            channelMap.put('RESPONSE', buffer);
            responseMap.put('WEBSVC', ResponseFactory.getSentResponse(buffer));
            respStream.close();
            channelMap.put('CODE', String(respCode));
          }
        }
        """;

    [Fact]
    public async Task Java_url_connection_helper_posts_and_reads_the_answer()
    {
        using var srv = new HttpListener();
        var l = new TcpListener(IPAddress.Loopback, 0); l.Start(); var port = ((IPEndPoint)l.LocalEndpoint).Port; l.Stop();
        srv.Prefixes.Add($"http://localhost:{port}/");
        srv.Start();
        string? method = null, body = null, email = null, ip = null, ctype = null;
        var serve = Task.Run(async () =>
        {
            var c = await srv.GetContextAsync();
            method = c.Request.HttpMethod; email = c.Request.Headers["X-EMAIL"]; ip = c.Request.Headers["X-IP"]; ctype = c.Request.ContentType;
            using (var sr = new StreamReader(c.Request.InputStream)) body = await sr.ReadToEndAsync();
            var b = "<ok>\n<id>INV-1</id>\n</ok>"u8.ToArray();
            c.Response.StatusCode = 200; await c.Response.OutputStream.WriteAsync(b); c.Response.Close();
        });
        var ctx = new ScriptContext
        {
            Msg = "<cXML/>",
            Config = new Dictionary<string, string> { ["webapp.authIP"] = "10.0.0.9", ["webapp.authUserName"] = "svc@test.local", ["webapp.authPassword"] = "pw" }
        };
        var code = ApiRequestFn + $"\napiRequestFn('http://localhost:{port}/api/invoice', msg.toString(), 'POST', 'cs', 'cXML'); return msg;";
        await Runner().TransformAsync(new ScriptConfig { Language = "mirth", Code = code, InType = "raw" }, ctx, default);
        await serve.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal("POST", method);
        Assert.Equal("<cXML/>", body);
        Assert.Equal("svc@test.local", email);
        Assert.Equal("10.0.0.9", ip);
        Assert.StartsWith("text/xml", ctype);
        Assert.Equal("<ok><id>INV-1</id></ok>", ctx.ChannelMap["RESPONSE"]?.ToString());
        Assert.Equal("200", ctx.ChannelMap["CODE"]?.ToString());
    }

    [Fact]
    public void The_inventory_patterns_are_no_longer_blockers()
    {
        Assert.Empty(MirthPrelude.Blockers(ApiRequestFn));
        Assert.Null(ScriptRunner.CheckMirthSyntax(ApiRequestFn));
        Assert.Contains(".__len()", MirthPrelude.Rewrite("var n = data.length();"));
        // classes that are still not imitated stay blockers
        Assert.NotEmpty(MirthPrelude.Blockers("var x = new org.apache.pdfbox.pdmodel.PDDocument();"));
        Assert.NotEmpty(MirthPrelude.Blockers("java.lang.Runtime.getRuntime().exec('ls');"));
    }

    [Fact]
    public async Task Simple_date_format_and_length_calls_work_like_java()
    {
        var ctx = new ScriptContext { Msg = "abcde" };
        var code = """
            var f = new java.text.SimpleDateFormat('yyyyMMdd');
            var d = f.parse('20260304');
            channelMap.put('back', f.format(d));
            channelMap.put('len', String(msg.toString().length()));
            var sb = new java.lang.StringBuilder('xy'); sb.append('z');
            channelMap.put('sb', String(sb.length()));
            var list = new java.util.ArrayList(); list.add(1); list.add(2);
            channelMap.put('arr', String([1,2,3].length));
            return msg;
            """;
        await Runner().TransformAsync(new ScriptConfig { Language = "mirth", Code = code, InType = "raw" }, ctx, default);
        Assert.Equal("20260304", ctx.ChannelMap["back"]?.ToString());
        Assert.Equal("5", ctx.ChannelMap["len"]?.ToString());
        Assert.Equal("3", ctx.ChannelMap["sb"]?.ToString());
        Assert.Equal("3", ctx.ChannelMap["arr"]?.ToString());
    }

    [Fact]
    public async Task Database_helper_opens_a_mysql_jdbc_address()
    {
        // the MariaDB container of infra/local stands in for the MySQL database the templates query
        var ctx = new ScriptContext { Msg = "x" };
        var code = """
            var db = DatabaseConnectionFactory.createDatabaseConnection('com.mysql.cj.jdbc.Driver', 'jdbc:mysql://localhost:3307/supply?useSSL=false&allowPublicKeyRetrieval=true', 'nexbridge', 'nexbridge_dev');
            var rs = db.executeCachedQuery("select 'A-1' as sku, 3 as qty");
            while (rs.next()) { channelMap.put('sku', rs.getString('sku')); channelMap.put('qty', String(rs.getInt('qty'))); }
            db.close();
            return msg;
            """;
        await Runner().TransformAsync(new ScriptConfig { Language = "mirth", Code = code, InType = "raw" }, ctx, default);
        Assert.Equal("A-1", ctx.ChannelMap["sku"]?.ToString());
        Assert.Equal("3", ctx.ChannelMap["qty"]?.ToString());
        Assert.Equal("mysql", Jdbc.ToConnectionString("com.mysql.cj.jdbc.Driver", "jdbc:mysql://db.local:3306/hybrent", "u", "p").Kind);
        Assert.Equal("oracle", Jdbc.ToConnectionString("oracle.jdbc.OracleDriver", "jdbc:oracle:thin:@db.local:1521/ORCL", "u", "p").Kind);
    }

    [Fact]
    public async Task Serializer_factory_turns_hl7_xml_back_into_hl7_text()
    {
        const string hl7 = "MSH|^~\\&|A|B|C|D|20260101||MFN^M01|1|P|2.5\rMFE|MAD|||ITEM-1";
        var ctx = new ScriptContext { Msg = hl7 };
        var code = """
            var x = new XML(SerializerFactory.getSerializer('HL7V2').toXML(msg.toString()));
            x['MFE']['MFE.4']['MFE.4.1'] = 'ITEM-2';
            channelMap.put('out', SerializerFactory.getSerializer('HL7V2').fromXML(x.copy()));
            return msg;
            """;
        await Runner().TransformAsync(new ScriptConfig { Language = "mirth", Code = code, InType = "raw" }, ctx, default);
        var lines = ctx.ChannelMap["out"]!.ToString()!.Split('\r', StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal("MSH|^~\\&|A|B|C|D|20260101||MFN^M01|1|P|2.5", lines[0]);
        Assert.Equal("MFE|MAD|||ITEM-2", lines[1]);
        Assert.Empty(MirthPrelude.Blockers("var s = SerializerFactory.getSerializer('HL7V2').fromXML(tmp);"));
        Assert.NotEmpty(MirthPrelude.Blockers("var s = SerializerFactory.getDefaultSerializationProperties('HL7V2');"));
    }

    [Fact]
    public async Task Regex_literals_with_quotes_do_not_confuse_xml_literals()
    {
        var ctx = new ScriptContext { Msg = "x" };
        var code = """
            var clean = "a'b#d".replace(/[&\/\\#,+()$~%.'":*?<>{}]/g, '');
            var half = 10 / 2;
            var pkg = <PKG/>;
            pkg['PKG.1']['PKG.1.1'] = "1";
            channelMap.put('clean', clean);
            channelMap.put('half', String(half));
            channelMap.put('pkg', pkg.toXMLString());
            return msg;
            """;
        Assert.Null(ScriptRunner.CheckMirthSyntax(code));
        await Runner().TransformAsync(new ScriptConfig { Language = "mirth", Code = code, InType = "raw" }, ctx, default);
        Assert.Equal("abd", ctx.ChannelMap["clean"]?.ToString());
        Assert.Equal("5", ctx.ChannelMap["half"]?.ToString());
        Assert.Contains("PKG.1.1", ctx.ChannelMap["pkg"]?.ToString());
    }

    [Fact]
    public async Task Basic_auth_with_java_strings_and_base64_namespaces_and_raw_messages_work()
    {
        using var srv = new HttpListener();
        var l = new TcpListener(IPAddress.Loopback, 0); l.Start(); var port = ((IPEndPoint)l.LocalEndpoint).Port; l.Stop();
        srv.Prefixes.Add($"http://localhost:{port}/");
        srv.Start();
        string? auth = null, body = null;
        var serve = Task.Run(async () =>
        {
            var c = await srv.GetContextAsync();
            auth = c.Request.Headers["Authorization"];
            using (var sr = new StreamReader(c.Request.InputStream)) body = await sr.ReadToEndAsync();
            c.Response.StatusCode = 200; await c.Response.OutputStream.WriteAsync("OK"u8.ToArray()); c.Response.Close();
        });
        var routed = new List<(string, string)>();
        var ctx = new ScriptContext { Msg = "<OrderRequest/>", Route = (n, t) => routed.Add((n, t)) };
        var code = $$"""
            var credentials = 'user1:secret1';
            var javaString = new java.lang.String(credentials);
            var encoded = java.util.Base64.getEncoder().encodeToString(javaString.getBytes('UTF-8'));
            var url = new java.net.URL('http://localhost:{{port}}/cxml');
            var connection = url.openConnection();
            connection = connection instanceof java.net.HttpURLConnection ? connection : null;
            connection.setRequestMethod('POST');
            connection.setDoOutput(true);
            connection.setRequestProperty('Authorization', 'Basic ' + encoded);
            var outputStream = connection.getOutputStream();
            outputStream.write(new java.lang.String(msg.toString()).getBytes('UTF-8'));
            outputStream.close();
            var ok = connection.getResponseCode() == java.net.HttpURLConnection.HTTP_OK;
            var name = new XML('<Name>Ann</Name>');
            name.addNamespace(new Namespace('lang', 'http://www.w3.org/XML/1998/namespace'));
            router.routeMessage('ACK writer', new RawMessage('ISA*00~', null, null));
            channelMap.put('ok', String(ok));
            return msg;
            """;
        await Runner().TransformAsync(new ScriptConfig { Language = "mirth", Code = code, InType = "raw" }, ctx, default);
        await serve.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal("Basic " + Convert.ToBase64String("user1:secret1"u8.ToArray()), auth);
        Assert.Equal("<OrderRequest/>", body);
        Assert.Equal("true", ctx.ChannelMap["ok"]?.ToString());
        Assert.Equal(("ACK writer", "ISA*00~"), routed.Single());
    }

    [Fact]
    public void Mapper_steps_with_only_a_default_value_use_it_as_an_expression()
    {
        const string xml = """
            <channel><id>c2</id><name>Mapper</name><enabled>true</enabled>
              <sourceConnector><transportName>Channel Reader</transportName><properties class="com.mirth.connect.connectors.vm.VmReceiverProperties"/>
                <transformer><elements>
                  <com.mirth.connect.plugins.mapper.MapperStep><name>RHMID</name><enabled>true</enabled><variable>RHMID</variable><mapping></mapping><defaultValue>"CINBEA"</defaultValue><scope>CHANNEL</scope></com.mirth.connect.plugins.mapper.MapperStep>
                  <com.mirth.connect.plugins.mapper.MapperStep><name>file</name><enabled>true</enabled><variable>src</variable><mapping>sourceMap.get('missing')</mapping><defaultValue>'none'</defaultValue><scope>CHANNEL</scope></com.mirth.connect.plugins.mapper.MapperStep>
                </elements></transformer>
              </sourceConnector>
              <destinationConnectors><connector><name>d</name><enabled>true</enabled><transportName>Channel Writer</transportName><properties class="com.mirth.connect.connectors.vm.VmDispatcherProperties"><channelId>none</channelId></properties></connector></destinationConnectors>
            </channel>
            """;
        var r = MirthImporter.Import(xml).Single();
        var t = r.Config.Transformer!;
        Assert.True(t.Enabled, string.Join(" | ", r.Warnings));
        Assert.Null(ScriptRunner.CheckMirthSyntax(t.Code));
        var ctx = new ScriptContext { Msg = "<x/>" };
        Runner().TransformAsync(t, ctx, default).GetAwaiter().GetResult();
        Assert.Equal("CINBEA", ctx.ChannelMap["RHMID"]?.ToString());
        Assert.Equal("none", ctx.ChannelMap["src"]?.ToString());
    }

    [Fact]
    public async Task Preprocessor_that_changes_the_message_variable_keeps_its_change()
    {
        const string xml = """
            <channel><id>c4</id><name>Pre</name><enabled>true</enabled>
              <preprocessingScript>// Modify the message variable below to pre process data
            message = message.replace(/[\x00-\x08]|[\x0B-\x0C]|[\x0E-\x1F]/g, '');
            return message;</preprocessingScript>
              <sourceConnector><transportName>Channel Reader</transportName><properties class="com.mirth.connect.connectors.vm.VmReceiverProperties"/></sourceConnector>
              <destinationConnectors><connector><name>d</name><enabled>true</enabled><transportName>Channel Writer</transportName><properties class="com.mirth.connect.connectors.vm.VmDispatcherProperties"><channelId>none</channelId></properties></connector></destinationConnectors>
            </channel>
            """;
        var r = MirthImporter.Import(xml).Single();
        var pre = r.Config.Preprocessor!;
        Assert.True(pre.Enabled);
        var ctx = new ScriptContext { Msg = "ISA*00\u0001*X~\u0007" };
        Assert.Equal("ISA*00*X~", await Runner().TransformAsync(pre, ctx, default));
    }

    [Fact]
    public void Importer_maps_mysql_and_oracle_jdbc_addresses_of_database_connectors()
    {
        const string xml = """
            <channel><id>c1</id><name>DbWriter</name><enabled>true</enabled>
              <sourceConnector><transportName>Channel Reader</transportName><properties class="com.mirth.connect.connectors.vm.VmReceiverProperties"/></sourceConnector>
              <destinationConnectors><connector><name>Write</name><enabled>true</enabled><transportName>Database Writer</transportName>
                <properties class="com.mirth.connect.connectors.jdbc.DatabaseDispatcherProperties"><driver>com.mysql.cj.jdbc.Driver</driver><url>jdbc:mysql://db.local:3306/hybrent</url><username>u</username><password>p</password><query>insert into t values (1)</query><useScript>false</useScript></properties>
              </connector></destinationConnectors>
            </channel>
            """;
        var r = MirthImporter.Import(xml).Single();
        Assert.Empty(r.Unsupported);
        Assert.Equal("mysql", r.Config.Destinations[0].Get("dbType"));
        Assert.Contains("Server=db.local", r.Config.Destinations[0].Get("connectionString"));
    }
}
