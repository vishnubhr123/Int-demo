using Engine.Core;
using Engine.Runtime.Connectors;
using Engine.Runtime.Scripting;
using Microsoft.Extensions.Logging.Abstractions;

namespace Engine.Tests;

public class ScriptRunnerTests
{
    private static ScriptRunner Runner(int timeout = 5, bool cs = true)
        => new(new EngineOptions { ScriptTimeoutSeconds = timeout, AllowCSharpScripts = cs }, NullLogger<ScriptRunner>.Instance);

    private static ScriptConfig Js(string code) => new() { Language = "javascript", Code = code };
    private static ScriptConfig Cs(string code) => new() { Language = "csharp", Code = code };

    [Fact]
    public async Task Js_transform_returns_new_message()
    {
        var ctx = new ScriptContext { Msg = "abc" };
        Assert.Equal("ABC", await Runner().TransformAsync(Js("return msg.toUpperCase();"), ctx, default));
    }

    [Fact]
    public async Task Js_msg_assignment_without_return_is_used()
    {
        var ctx = new ScriptContext { Msg = "abc" };
        Assert.Equal("abc!", await Runner().TransformAsync(Js("msg = msg + '!';"), ctx, default));
    }

    [Fact]
    public async Task Js_object_result_is_serialized_to_json()
    {
        var ctx = new ScriptContext { Msg = "{\"a\":1}" };
        var res = await Runner().TransformAsync(Js("var o = JSON.parse(msg); o.b = 2; return o;"), ctx, default);
        Assert.Equal("{\"a\":1,\"b\":2}", res);
    }

    [Fact]
    public async Task Js_maps_and_logger_work()
    {
        var ctx = new ScriptContext { Msg = "x", SourceMap = { ["filename"] = "a.edi" } };
        await Runner().TransformAsync(Js("channelMap.put('f', sourceMap.get('filename')); $g('k','v'); logger.info('hi'); return msg;"), ctx, default);
        Assert.Equal("a.edi", ctx.ChannelMap["f"]);
        Assert.Equal("v", ctx.GlobalMap["k"]);
        Assert.Contains("INFO hi", ctx.Logs);
    }

    [Theory]
    [InlineData("return msg.indexOf('810') > -1;", "ST*810", true)]
    [InlineData("return msg.indexOf('810') > -1;", "ST*850", false)]
    [InlineData("return false;", "x", false)]
    [InlineData("var a = 1;", "x", true)]
    public async Task Js_filter(string code, string input, bool expected)
    {
        var ctx = new ScriptContext { Msg = input };
        Assert.Equal(expected, await Runner().FilterAsync(Js(code), ctx, default));
    }

    [Fact]
    public async Task Js_infinite_loop_is_stopped()
    {
        var ctx = new ScriptContext { Msg = "x" };
        var ex = await Assert.ThrowsAsync<ScriptException>(() => Runner(timeout: 1).TransformAsync(Js("while(true){}"), ctx, default));
        Assert.Contains("limit", ex.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Js_syntax_error_is_reported_as_script_exception()
        => await Assert.ThrowsAsync<ScriptException>(() => Runner().TransformAsync(Js("return (;"), new ScriptContext { Msg = "x" }, default));

    [Fact]
    public async Task Js_cannot_reach_dotnet_types()
        => await Assert.ThrowsAsync<ScriptException>(() => Runner().TransformAsync(Js("return System.IO.File.ReadAllText('c:/windows/win.ini');"), new ScriptContext { Msg = "x" }, default));

    [Fact]
    public async Task CSharp_transform_changes_msg()
    {
        var ctx = new ScriptContext { Msg = "abc" };
        Assert.Equal("ABC!", await Runner().TransformAsync(Cs("msg = msg.ToUpper() + \"!\";"), ctx, default));
    }

    [Fact]
    public async Task CSharp_compile_error_is_reported()
        => await Assert.ThrowsAsync<ScriptException>(() => Runner().TransformAsync(Cs("this is not c#"), new ScriptContext { Msg = "x" }, default));

    [Fact]
    public async Task CSharp_disabled_by_option()
        => await Assert.ThrowsAsync<ScriptException>(() => Runner(cs: false).TransformAsync(Cs("msg = \"x\";"), new ScriptContext { Msg = "x" }, default));
}

public class CoreTests
{
    [Fact]
    public void PasswordHasher_roundtrip_and_policy()
    {
        var h = PasswordHasher.Hash("Str0ng!Passw0rd");
        Assert.True(PasswordHasher.Verify("Str0ng!Passw0rd", h));
        Assert.False(PasswordHasher.Verify("wrong", h));
        Assert.NotNull(PasswordHasher.Validate("short"));
        Assert.Null(PasswordHasher.Validate("Str0ng!Passw0rd"));
    }

    [Fact]
    public void PathGuard_blocks_escape_and_absolute()
    {
        var o = new EngineOptions { DataRoot = Path.Combine(Path.GetTempPath(), "nbroot") };
        var tid = Guid.NewGuid();
        Assert.StartsWith(Path.GetFullPath(o.DataRoot), PathGuard.Resolve(o, tid, "in/810"));
        Assert.Throws<ArgumentException>(() => PathGuard.Resolve(o, tid, "../../etc"));
        Assert.Throws<ArgumentException>(() => PathGuard.Resolve(o, tid, @"C:\Windows"));
        o.AllowAbsolutePaths = true;
        Assert.Equal(@"C:\Windows", PathGuard.Resolve(o, tid, @"C:\Windows"));
    }

    [Fact]
    public async Task NetworkGuard_blocks_metadata_always_and_private_when_disabled()
    {
        var strict = new EngineOptions();
        await Assert.ThrowsAsync<InvalidOperationException>(() => NetworkGuard.EnsureAllowedAsync("169.254.169.254", strict, default));
        await Assert.ThrowsAsync<InvalidOperationException>(() => NetworkGuard.EnsureAllowedAsync("127.0.0.1", strict, default));
        await Assert.ThrowsAsync<InvalidOperationException>(() => NetworkGuard.EnsureAllowedAsync("10.1.2.3", strict, default));
        await NetworkGuard.EnsureAllowedAsync("8.8.8.8", strict, default);
        var loose = new EngineOptions { AllowPrivateNetworkTargets = true };
        await NetworkGuard.EnsureAllowedAsync("127.0.0.1", loose, default);
        await Assert.ThrowsAsync<InvalidOperationException>(() => NetworkGuard.EnsureAllowedAsync("169.254.169.254", loose, default));
    }

    [Fact]
    public void Templates_render_and_sanitize()
    {
        var m = new OutboundMessage(Guid.Parse("11111111-1111-1111-1111-111111111111"), Guid.NewGuid(), "d", "c",
            new Dictionary<string, string> { ["filename"] = "..\\..\\evil.edi" }, new Dictionary<string, string> { ["k"] = "v" });
        Assert.Equal("11111111111111111111111111111111_v", Templates.Render("{{messageId}}_{{map.k}}", m, "ch"));
        Assert.Equal("evil.edi", Templates.SafeFileName(Templates.Render("{{source.filename}}", m, "ch")));
    }

    [Fact]
    public void SecretMasker_masks_and_restores()
    {
        var cfg = new ChannelConfig
        {
            Source = new ConnectorConfig { Type = "sftp", Settings = { ["host"] = "h", ["password"] = "secret" } },
            Destinations = [new DestinationConfig { Name = "a", Type = "http", Settings = { ["token"] = "t0k", ["url"] = "u" } }]
        };
        var masked = SecretMasker.MaskCopy(cfg);
        Assert.Equal("********", masked.Source.Settings["password"]);
        Assert.Equal("h", masked.Source.Settings["host"]);
        SecretMasker.RestoreMasked(masked, cfg);
        Assert.Equal("secret", masked.Source.Settings["password"]);
        Assert.Equal("t0k", masked.Destinations[0].Settings["token"]);
    }

    [Fact]
    public void Mllp_ack_has_msa_with_control_id()
    {
        const string msg = "MSH|^~\\&|LAB|FAC|EHR|HOSP|20260101||ORU^R01|CTRL123|P|2.5\rPID|1";
        var ack = Mllp.BuildAck(msg, "AA", null);
        Assert.Contains("MSA|AA|CTRL123", ack);
        Assert.Equal("AA", Mllp.AckCode(ack));
    }

    [Fact]
    public void Glob_matches()
    {
        Assert.True(Glob.IsMatch("a.edi", "*.edi"));
        Assert.False(Glob.IsMatch("a.csv", "*.edi"));
        Assert.True(Glob.IsMatch("anything", "*"));
    }

    [Fact]
    public void ChannelConfig_validation()
    {
        Assert.NotEmpty(new ChannelConfig().Validate());
        var ok = new ChannelConfig
        {
            Source = new ConnectorConfig { Type = "file" },
            Destinations = [new DestinationConfig { Name = "x", Type = "file" }]
        };
        Assert.Empty(ok.Validate());
    }
}
