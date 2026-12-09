using System.Net;
using System.Net.Http.Json;
using System.Text;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    private async Task<(int Code, string Out, string Err)> Nbx(Dictionary<string, string> env, params string[] args)
    {
        var o = new StringWriter(); var e = new StringWriter();
        var code = await global::Nbx.Cli.RunAsync(args, o, e, k => env.GetValueOrDefault(k), f.Server.CreateHandler(), CancellationToken.None);
        return (code, o.ToString(), e.ToString());
    }

    [Fact]
    public async Task Nbx_cli_lists_exports_imports_deploys_sends_tails_and_promotes_without_printing_tokens()
    {
        ((Engine.Api.DevEx.ReleaseTargetClient)f.Services.GetService(typeof(Engine.Api.DevEx.ReleaseTargetClient))!).Handler = f.Server.CreateHandler();
        var a = await NewTenantAsync();
        var tag = UniqueName("cli");
        var chName = await SeedWorkspaceAsync(a, tag);
        var (token, _) = await NewTokenAsync(a.Http, ["channels:read", "channels:deploy", "send", "messages:read", "workspace:read", "workspace:write", "releases"]);
        var env = new Dictionary<string, string> { ["NBX_URL"] = "http://localhost", ["NBX_TOKEN"] = token };
        var all = new StringBuilder();
        async Task<(int Code, string Out, string Err)> Run(params string[] args) { var r = await Nbx(env, args); all.Append(r.Out).Append(r.Err); return r; }

        Assert.Equal(2, (await Nbx(new() { ["NBX_URL"] = "http://localhost" }, "list")).Code);   // no token
        var who = await Run("whoami");
        Assert.Equal(0, who.Code); Assert.Contains(a.Email, who.Out);
        var list = await Run("list");
        Assert.Contains(chName, list.Out);

        var dir = Path.Combine(Path.GetTempPath(), "nbx-" + Guid.NewGuid().ToString("N")[..8]);
        try
        {
            var ex = await Run("export", dir);
            Assert.Equal(0, ex.Code);
            Assert.True(Directory.EnumerateFiles(Path.Combine(dir, "channels"), "*.json").Any());
            Assert.True(File.Exists(Path.Combine(dir, "config-keys.json")));
            Assert.DoesNotContain("Sup3rSecret!pw", string.Concat(Directory.EnumerateFiles(dir, "*.json", SearchOption.AllDirectories).Select(File.ReadAllText)));
            var same = await Run("import", dir);
            Assert.Equal(0, same.Code); Assert.Contains("0 change(s)", same.Out);

            var lib = Directory.EnumerateFiles(Path.Combine(dir, "code-library")).Single();
            File.WriteAllText(lib, File.ReadAllText(lib).Replace("\"helpers\"", "\"helpers from git\""));
            var preview = await Run("import", dir);
            Assert.Contains("~ change code", preview.Out);
            Assert.Contains("+   \"description\": \"helpers from git\"", preview.Out.Replace("      + ", "+ "));
            Assert.DoesNotContain("helpers from git", await a.Http.GetStringAsync("/api/code-library"));   // preview only
            var applied = await Run("import", dir, "--apply");
            Assert.Equal(0, applied.Code); Assert.Contains("applied 1 item", applied.Out);
            Assert.Contains("helpers from git", await a.Http.GetStringAsync("/api/code-library"));

            // a broken file: exit code 3 and the reason
            File.WriteAllText(Path.Combine(dir, "channels", "broken.json"), "{\"kind\":\"channel\",\"name\":\"broken\",\"config\":{\"source\":{\"type\":\"file\"},\"destinations\":[]}}");
            var bad = await Run("import", dir, "--apply");
            Assert.Equal(3, bad.Code); Assert.Contains("At least one destination", bad.Out);
        }
        finally { try { Directory.Delete(dir, true); } catch { /* best effort */ } }

        var dep = await Run("deploy", chName);
        Assert.Equal(0, dep.Code); Assert.Contains("DEPLOYED", dep.Out);
        var msgFile = Path.Combine(Path.GetTempPath(), $"nbx-{Guid.NewGuid():N}.json");
        await File.WriteAllTextAsync(msgFile, "{\"x\":\"from nbx\"}");
        try { Assert.Equal(0, (await Run("send", chName, msgFile)).Code); } finally { File.Delete(msgFile); }
        var tail = await Eventually(async () => { var r = await Run("tail", "--channel", chName, "--once"); return r.Out.Contains(chName) ? r.Out : null; });
        Assert.Contains(chName, tail);
        Assert.Equal(0, (await Run("undeploy", chName)).Code);

        // releases: create and promote to another tenant (token from another variable)
        var b = await NewTenantAsync();
        await b.Http.PutAsJsonAsync("/api/config", new { key = "WS_HOST", value = "prod", secret = false });
        var (bToken, _) = await NewTokenAsync(b.Http, ["workspace:read", "workspace:write"]);
        env["NBX_TARGET_TOKEN"] = bToken;
        Assert.Equal(0, (await Run("release", "create", $"cli {tag}", "--channel", chName, "--note", "from the CLI")).Code);
        var prom = await Run("release", "promote", $"cli {tag}", "--target", "http://localhost");
        Assert.Equal(0, prom.Code); Assert.Contains("waits for approval", prom.Out); Assert.Contains("+ add channel", prom.Out);
        Assert.Contains("PENDING", (await Run("release", "promotions")).Out);

        // a token without the scope: the server's refusal is shown
        var (readOnly, _) = await NewTokenAsync(a.Http, ["channels:read"]);
        var denied = await Nbx(new() { ["NBX_URL"] = "http://localhost", ["NBX_TOKEN"] = readOnly }, "export", Path.Combine(Path.GetTempPath(), "nbx-never"));
        Assert.Equal(1, denied.Code); Assert.Contains("workspace:read", denied.Err);

        Assert.DoesNotContain(token, all.ToString());
        Assert.DoesNotContain(bToken, all.ToString());
    }
}
