using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    private static string GitCli(string cwd, params string[] args)
    {
        var psi = new ProcessStartInfo("git") { WorkingDirectory = cwd, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
        foreach (var a in new[] { "-c", "user.name=Partner Dev", "-c", "user.email=dev@partner.test", "-c", "core.autocrlf=false", "-c", "protocol.file.allow=always" }.Concat(args)) psi.ArgumentList.Add(a);
        psi.Environment["GIT_CEILING_DIRECTORIES"] = Path.GetTempPath();
        using var p = Process.Start(psi)!;
        var o = p.StandardOutput.ReadToEnd(); var e = p.StandardError.ReadToEnd();
        p.WaitForExit();
        Assert.True(p.ExitCode == 0, $"git {string.Join(' ', args)}: {e}");
        return o;
    }

    [Fact]
    public async Task Git_commits_each_saved_change_with_its_author_and_shows_drift()
    {
        var t = await NewTenantAsync();
        var root = Path.Combine(Path.GetTempPath(), "nb-git-" + Guid.NewGuid().ToString("N")[..8]);
        var bare = Path.Combine(root, "remote.git");
        Directory.CreateDirectory(bare);
        GitCli(bare, "init", "-q", "--bare", "-b", "main");
        try
        {
            // remotes that could run commands or carry passwords are refused
            Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PutAsJsonAsync("/api/git", new { enabled = true, remoteUrl = "ext::sh -c touch% /tmp/x", branch = "main" })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PutAsJsonAsync("/api/git", new { enabled = true, remoteUrl = "https://user:pw@github.com/x/y.git" })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PutAsJsonAsync("/api/git", new { enabled = true, remoteUrl = "--upload-pack=evil" })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await t.Http.PutAsJsonAsync("/api/git", new { enabled = true, remoteUrl = bare, branch = "-x" })).StatusCode);

            var tag = UniqueName("g");
            var chName = await SeedWorkspaceAsync(t, tag);
            Assert.Equal(HttpStatusCode.OK, (await t.Http.PutAsJsonAsync("/api/git", new { enabled = true, remoteUrl = bare, branch = "main", httpToken = "ghp_example_token_value" })).StatusCode);
            var settings = await t.Http.GetStringAsync("/api/git");
            Assert.DoesNotContain("ghp_example_token_value", settings);

            var first = await Post(t.Http, "/api/git/sync", new { });
            var hash = first.GetProperty("commit").GetString();
            Assert.False(string.IsNullOrEmpty(hash));
            var files = GitCli(bare, "ls-tree", "-r", "--name-only", "main");
            Assert.Contains("channels/", files); Assert.Contains("mappings/", files); Assert.Contains("code-library/", files); Assert.Contains("alerts/", files);
            var chFile = files.Split('\n').Single(l => l.StartsWith("channels/")).Trim();
            var content = GitCli(bare, "show", $"main:{chFile}");
            Assert.Contains(chName, content);
            Assert.DoesNotContain("Sup3rSecret!pw", content);
            Assert.Equal(t.Email, GitCli(bare, "log", "-1", "--format=%ae", "main").Trim());

            // nothing changed: no new commit
            Assert.Equal(JsonValueKind.Null, (await Post(t.Http, "/api/git/sync", new { })).GetProperty("commit").ValueKind);
            var drift = await Body(await t.Http.GetAsync("/api/git/drift"));
            Assert.True(drift.GetProperty("inSync").GetBoolean(), drift.ToString());

            // a saved change is committed by the background sync, with what changed in the message
            var ch = (await Body(await t.Http.GetAsync("/api/channels"))).EnumerateArray().Single();
            var id = ch.GetProperty("id").GetGuid();
            var full = await Body(await t.Http.GetAsync($"/api/channels/{id}"));
            Assert.Equal(HttpStatusCode.OK, (await t.Http.PutAsJsonAsync($"/api/channels/{id}", new { name = chName, description = "changed for git", config = full.GetProperty("config") })).StatusCode);
            var subject = await Eventually(async () =>
            {
                var s = GitCli(bare, "log", "-1", "--format=%s", "main").Trim();
                return s.StartsWith("channel.updated") ? s : null;
            }, 30);
            Assert.Contains(chName, subject);
            Assert.Contains("changed for git", GitCli(bare, "show", $"main:{chFile}"));
            var log = await Body(await t.Http.GetAsync("/api/git/log"));
            Assert.True(log.GetArrayLength() >= 2);

            // someone edits the repository directly: drift shows the file
            var clone = Path.Combine(root, "clone");
            GitCli(root, "clone", "-q", "-b", "main", bare, clone);
            File.WriteAllText(Path.Combine(clone, chFile.Replace('/', Path.DirectorySeparatorChar)), File.ReadAllText(Path.Combine(clone, chFile.Replace('/', Path.DirectorySeparatorChar))).Replace("changed for git", "edited in git"));
            GitCli(clone, "commit", "-q", "-am", "edit in the repository");
            GitCli(clone, "push", "-q", "origin", "main");
            var d2 = await Body(await t.Http.GetAsync("/api/git/drift"));
            Assert.False(d2.GetProperty("inSync").GetBoolean());
            var diff = d2.GetProperty("differences").EnumerateArray().Single();
            Assert.Equal(chFile, diff.GetProperty("path").GetString());
            Assert.Equal("different", diff.GetProperty("change").GetString());

            // the repository's files can be previewed as an import
            var repoFiles = (await Body(await t.Http.GetAsync("/api/git/files"))).GetProperty("files");
            var plan = await Post(t.Http, "/api/workspace/plan", new { files = repoFiles });
            Assert.Equal(1, plan.GetProperty("changes").GetInt32());
        }
        finally
        {
            await t.Http.PutAsJsonAsync("/api/git", new { enabled = false, remoteUrl = "", branch = "main" });
            try { foreach (var f2 in Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories)) File.SetAttributes(f2, FileAttributes.Normal); Directory.Delete(root, true); } catch { /* best effort */ }
        }
    }
}
