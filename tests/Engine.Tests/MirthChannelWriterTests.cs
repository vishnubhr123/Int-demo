using Engine.Core;
using Engine.Runtime.Scripting;
using Microsoft.Extensions.Logging.Abstractions;
using Engine.Runtime.Migration;
namespace Engine.Tests;
/// <summary>Mirth Channel Writers import as Channel Writers, including ones whose channel is "None" (the script routes).</summary>
public class MirthChannelWriterTests
{
    private const string Xml = """
        <list>
        <channel><id>a1</id><name>Splitter</name><enabled>true</enabled>
          <sourceConnector><transportName>Channel Reader</transportName><properties class="com.mirth.connect.connectors.vm.VmReceiverProperties"/></sourceConnector>
          <destinationConnectors>
            <connector><name>none</name><enabled>true</enabled><transportName>Channel Writer</transportName><properties class="com.mirth.connect.connectors.vm.VmDispatcherProperties"><channelId>none</channelId><channelTemplate>${message.encodedData}</channelTemplate></properties></connector>
            <connector><name>fixed</name><enabled>true</enabled><transportName>Channel Writer</transportName><properties class="com.mirth.connect.connectors.vm.VmDispatcherProperties"><channelId>b2</channelId><channelTemplate>${message.encodedData}</channelTemplate></properties></connector>
          </destinationConnectors>
        </channel>
        <channel><id>b2</id><name>Writer</name><enabled>true</enabled>
          <sourceConnector><transportName>Channel Reader</transportName><properties class="com.mirth.connect.connectors.vm.VmReceiverProperties"/></sourceConnector>
          <destinationConnectors/>
        </channel>
        </list>
        """;

    [Fact]
    public void Channel_writer_with_none_stays_a_channel_writer_and_a_fixed_one_points_at_the_channel_name()
    {
        var r = MirthImporter.Import(Xml).Single(x => x.Name == "Splitter");
        var none = r.Config.Destinations.Single(d => d.Name == "none");
        var fixedOne = r.Config.Destinations.Single(d => d.Name == "fixed");
        Assert.Equal("channel", none.Type);
        Assert.Equal("", none.Settings["targetChannel"]);
        Assert.Equal("channel", fixedOne.Type);
        Assert.Equal("Writer", fixedOne.Settings["targetChannel"]);
    }

    [Fact]
    public void File_writer_template_and_file_name_come_from_the_channel_map()
    {
        const string xml = """
            <channel><id>w1</id><name>W</name><enabled>true</enabled>
              <sourceConnector><transportName>Channel Reader</transportName><properties class="com.mirth.connect.connectors.vm.VmReceiverProperties"/></sourceConnector>
              <destinationConnectors>
                <connector><name>Invoice</name><enabled>true</enabled><transportName>File Writer</transportName><properties class="com.mirth.connect.connectors.file.FileDispatcherProperties"><scheme>FILE</scheme><host>out</host><outputPattern>${outFile}</outputPattern><template>${outInvoice}</template></properties></connector>
                <connector><name>Plain</name><enabled>true</enabled><transportName>File Writer</transportName><properties class="com.mirth.connect.connectors.file.FileDispatcherProperties"><scheme>FILE</scheme><host>out</host><outputPattern>a.txt</outputPattern><template>${message.encodedData}</template></properties></connector>
              </destinationConnectors>
            </channel>
            """;
        var r = MirthImporter.Import(xml).Single();
        var inv = r.Config.Destinations.Single(d => d.Name == "Invoice");
        Assert.Equal("{{map.outFile}}", inv.Settings["fileName"]);
        Assert.Equal("{{map.outInvoice}}", inv.Settings["template"]);
        Assert.False(r.Config.Destinations.Single(d => d.Name == "Plain").Settings.ContainsKey("template"));
    }

    [Fact]
    public async Task Connector_message_gives_the_raw_data_to_the_script()
    {
        var runner = new ScriptRunner(new EngineOptions { ScriptTimeoutSeconds = 10 }, NullLogger<ScriptRunner>.Instance);
        var ctx = new ScriptContext { Msg = "ISA*00~" };
        await runner.TransformAsync(new ScriptConfig { Language = "mirth", InType = "raw", Code = """
            channelMap.put('raw', String(connectorMessage.getRawData()));
            channelMap.put('raw2', String(connectorMessage.getRaw().getContent()));
            return msg;
            """ }, ctx, default);
        Assert.Equal("ISA*00~", ctx.ChannelMap["raw"]?.ToString());
        Assert.Equal("ISA*00~", ctx.ChannelMap["raw2"]?.ToString());
    }
}
