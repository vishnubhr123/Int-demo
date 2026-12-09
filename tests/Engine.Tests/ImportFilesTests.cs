using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    private static string MirthChannel(string id, string name) => $"""
        <channel version="4.1.0"><id>{id}</id><name>{name}</name><description>from Mirth</description>
          <sourceConnector version="4.1.0"><name>sourceConnector</name><properties class="com.mirth.connect.connectors.vm.VmReceiverProperties" version="4.1.0"></properties><transportName>Channel Reader</transportName><mode>SOURCE</mode><enabled>true</enabled></sourceConnector>
          <destinationConnectors><connector version="4.1.0"><name>Out</name><properties class="com.mirth.connect.connectors.file.FileDispatcherProperties"><scheme>FILE</scheme><host>out</host><outputPattern>a.txt</outputPattern><template>${"$"}{"{"}message.encodedData{"}"}</template></properties><transportName>File Writer</transportName><mode>DESTINATION</mode><enabled>true</enabled></connector></destinationConnectors>
        </channel>
        """;

    private async Task<JsonElement> ImportFiles(HttpClient http, bool create, params (string Name, byte[] Bytes)[] files)
    {
        using var form = new MultipartFormDataContent();
        foreach (var (n, b) in files) { var c = new ByteArrayContent(b); c.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream"); form.Add(c, "files", n); }
        var r = await http.PostAsync($"/api/import/files?create={(create ? "true" : "false")}", form);
        var text = await r.Content.ReadAsStringAsync();
        Assert.True(r.IsSuccessStatusCode, $"{(int)r.StatusCode} {text}");
        return JsonDocument.Parse(text).RootElement.Clone();
    }

    [Fact]
    public async Task Import_takes_any_file_type_recognises_it_by_content_and_creates_the_channels()
    {
        var t = await NewTenantAsync();
        var tag = UniqueName("imp");
        // a Mirth channel saved with a .txt name and a byte order mark, a Mirth channel group (two channels), a server backup with a code template and an alert
        var one = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(MirthChannel("aaaaaaaa-0000-0000-0000-000000000001", $"{tag} single"))).ToArray();
        var group = Encoding.UTF8.GetBytes($"<list>{MirthChannel("aaaaaaaa-0000-0000-0000-000000000002", $"{tag} g1")}{MirthChannel("aaaaaaaa-0000-0000-0000-000000000003", $"{tag} g2")}</list>");
        var backup = Encoding.UTF8.GetBytes($"""
            <serverConfiguration version="4.1.0"><channels>{MirthChannel("11111111-aaaa-bbbb-cccc-000000000856", $"{tag} backup")}</channels>
            <codeTemplateLibraries><codeTemplateLibrary version="4.5.0"><name>Helpers</name><codeTemplates><codeTemplate version="4.5.0"><name>{tag}fn</name><properties class="com.mirth.connect.model.codetemplates.BasicCodeTemplateProperties"><type>FUNCTION</type><code>function {tag.Replace("-", "")}() {"{"} return 1; {"}"}</code></properties></codeTemplate></codeTemplates></codeTemplateLibrary></codeTemplateLibraries>
            <alerts>{ScriptErrorReportTests.MirthAlertXml.Replace("<list>", "").Replace("</list>", "")}</alerts></serverConfiguration>
            """);
        // a NexBridge channel file (exported from another NexBridge)
        var src = await Post(t.Http, "/api/channels", FileToFileChannel($"{tag} nb", "in", "out"), HttpStatusCode.Created);
        var nbFile = Encoding.UTF8.GetBytes(await t.Http.GetStringAsync($"/api/channels/{src.GetProperty("id").GetGuid()}/export"));
        // a ZIP holding another Mirth channel and a NexBridge channel
        using var zipMs = new MemoryStream();
        using (var zip = new ZipArchive(zipMs, ZipArchiveMode.Create, true))
        {
            using (var w = new StreamWriter(zip.CreateEntry("exports/zipped.xml").Open())) w.Write(MirthChannel("aaaaaaaa-0000-0000-0000-000000000004", $"{tag} zipped"));
            using (var w = new StreamWriter(zip.CreateEntry("exports/nb.json").Open())) w.Write(Encoding.UTF8.GetString(nbFile));
        }
        var x12 = Encoding.UTF8.GetBytes("ISA*00*          *00*          *ZZ*S              *ZZ*R              *261027*2134*U*00401*000000001*0*P*>~");

        var files = new (string, byte[])[] { ("single.txt", one), ("group.xml", group), ("backup.xml", backup), ("channel.json", nbFile), ("bundle.zip", zipMs.ToArray()), ("invoice.edi", x12), ("broken.zip", [(byte)'P', (byte)'K', 3, 4, 9, 9]) };
        var check = await ImportFiles(t.Http, false, files);
        Assert.False(check.GetProperty("created").GetBoolean());
        Assert.Equal(7, check.GetProperty("channelsFound").GetInt32());   // single, g1, g2, backup, nb, zipped, nb in the zip
        var before = (await Body(await t.Http.GetAsync("/api/channels"))).GetArrayLength();
        var byFile = check.GetProperty("files").EnumerateArray().ToList();
        Assert.Contains(byFile, f => f.GetProperty("file").GetString() == "invoice.edi" && f.GetProperty("error").GetString()!.Contains("X12"));
        Assert.Contains(byFile, f => f.GetProperty("file").GetString() == "broken.zip" && f.GetProperty("error").GetString()!.Contains("damaged"));
        Assert.Contains(byFile, f => f.GetProperty("kind").GetString() == "mirth-code-templates");
        Assert.Contains(byFile, f => f.GetProperty("kind").GetString() == "mirth-alerts");

        var made = await ImportFiles(t.Http, true, files);
        Assert.Equal(7, made.GetProperty("channelsCreated").GetInt32());
        var names = (await Body(await t.Http.GetAsync("/api/channels"))).EnumerateArray().Select(c => c.GetProperty("name").GetString()!).ToList();
        Assert.Equal(before + 7, names.Count);
        foreach (var n in new[] { "single", "g1", "g2", "backup", "zipped" }) Assert.Contains($"{tag} {n}", names);
        Assert.Contains(names, n => n.StartsWith($"{tag} nb (imported"));   // same name again: a unique name
        Assert.Contains($"{tag}fn", await t.Http.GetStringAsync("/api/code-library"));
        // the alert found the channel imported in the same run
        var alert = (await Body(await t.Http.GetAsync("/api/alerts"))).EnumerateArray().Single(a => a.GetProperty("name").GetString() == "Supplier Errors");
        Assert.True(alert.GetProperty("enabled").GetBoolean());
        // imported channels start switched off
        var imported = (await Body(await t.Http.GetAsync("/api/channels"))).EnumerateArray().Single(c => c.GetProperty("name").GetString() == $"{tag} zipped");
        Assert.NotEqual("DEPLOYED", imported.GetProperty("state").GetProperty("state").GetString());
        // viewers can look but not create
        var viewer = await NewTenantAsync("Viewer");
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.Http.PostAsync("/api/import/files?create=true", new MultipartFormDataContent { { new ByteArrayContent(one), "files", "x.xml" } })).StatusCode);
    }
}
