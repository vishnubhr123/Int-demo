using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;

namespace Engine.Api.DevEx;

public sealed class GitOptions
{
    /// <summary>How often saved changes are committed (seconds). 0 = only when asked (Commit now).</summary>
    public int PollSeconds { get; set; } = 5;
    /// <summary>Allow file:// and local folder remotes (tests, a bare repository on a share). Off by default.</summary>
    public bool AllowLocalRemotes { get; set; }
    public string GitPath { get; set; } = "git";
}

public sealed record GitSecret(string? DeployKey, string? HttpToken);
public sealed record GitDifference(string Path, string Change, List<LineView>? Lines);
public sealed record GitDrift(bool InSync, string? Head, int PendingChanges, List<GitDifference> Differences, string? Error);
public sealed record GitCommitInfo(string Hash, string Author, string Email, DateTime At, string Message);

/// <summary>
/// Git-backed configuration: each saved change (seen in the audit log) is committed to a repository with the author and a message,
/// and pushed when a remote is set. Drift shows where the running configuration and the repository differ.
/// Uses the git command line; the working copy lives under DataRoot/_git, outside every tenant folder.
/// </summary>
public sealed class GitSync(GitStateRepo state, WorkspaceService ws, SecretProtector protector, EngineOptions engine, GitOptions options, ILogger<GitSync> log) : BackgroundService
{
    private static readonly string[] Owned = ["channels", "mappings", "code-library", "alerts"];
    private static readonly string[] OwnedFiles = [WorkspaceService.Manifest, WorkspaceService.ConfigKeysFile];

    public static string? RemoteProblem(string url, bool allowLocal)
    {
        if (url.Length == 0) return null;   // history kept here only
        if (url.StartsWith('-') || url.Contains("::") || url.Any(char.IsWhiteSpace)) return "This remote address is not allowed.";
        if (Regex.IsMatch(url, @"^https://[A-Za-z0-9.-]+(:\d+)?(/[A-Za-z0-9._~/%-]*)?$")) return null;   // no user or password in the address
        if (Regex.IsMatch(url, @"^ssh://[A-Za-z0-9._-]+@[A-Za-z0-9.-]+(:\d+)?/[A-Za-z0-9._~/-]+$")) return null;
        if (Regex.IsMatch(url, @"^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:[A-Za-z0-9._~/-]+$")) return null;
        if (allowLocal && (url.StartsWith("file://") || Path.IsPathRooted(url))) return null;
        return "Use an address such as https://github.com/org/repo.git, ssh://git@host/org/repo.git or git@host:org/repo.git (no password in the address).";
    }

    public static bool ValidBranch(string b) => Regex.IsMatch(b, @"^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$") && !b.Contains("..") && !b.EndsWith(".lock") && !b.EndsWith('/');

    private string Dir(Guid tid) => Path.Combine(Path.GetFullPath(engine.DataRoot), "_git", tid.ToString("N"));

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        if (options.PollSeconds <= 0) return;
        while (!stop.IsCancellationRequested)
        {
            try { await Task.Delay(TimeSpan.FromSeconds(options.PollSeconds), stop); } catch (OperationCanceledException) { return; }
            try
            {
                foreach (var tid in await state.EnabledTenantsAsync(stop)) await SyncAsync(tid, false, stop);
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { log.LogWarning(ex, "Git sync pass failed"); }
        }
    }

    /// <summary>Commits (and pushes) the current configuration when something changed. Returns the new commit, null when nothing changed, or throws <see cref="GitBusyException"/>.</summary>
    public async Task<string?> SyncAsync(Guid tid, bool force, CancellationToken ct)
    {
        var st = await state.GetAsync(tid, ct);
        if (!st.Enabled) return null;
        var pending = await state.PendingChangesAsync(tid, st.LastAuditId, ct);
        if (pending.Count == 0 && st.LastCommit.Length > 0 && !force) return null;
        string? commit = null;
        var locked = await state.WithLockAsync(tid, async () =>
        {
            var secret = Secret(st);
            var dir = Dir(tid);
            var lastId = pending.Count > 0 ? pending[^1].Id : await state.LastAuditIdAsync(tid, ct);
            try
            {
                await PrepareAsync(dir, st, secret, ct);
                WriteFiles(dir, await ws.ExportAsync(tid, ct));
                await Run(dir, secret, ct, "add", "-A");
                var diff = await Run(dir, secret, ct, false, "diff", "--cached", "--quiet");
                if (diff.Code == 0) { await state.RecordAsync(tid, lastId, null, "", ct); return; }   // nothing changed in the files
                var (author, message) = Describe(pending);
                await Run(dir, secret, ct, "commit", "-q", "--no-verify", "--author", author, "-m", message);
                commit = (await Run(dir, secret, ct, "rev-parse", "HEAD")).Out.Trim();
                var error = "";
                if (st.RemoteUrl.Length > 0)
                {
                    var push = await Run(dir, secret, ct, false, "push", "-q", "origin", $"HEAD:refs/heads/{st.Branch}");
                    if (push.Code != 0) error = "Committed here but the push was refused: " + Scrub(push.Err, secret) + " The repository has changes NexBridge does not have; check drift.";
                }
                await state.RecordAsync(tid, lastId, commit, error, ct);
            }
            catch (GitException ex) { await state.RecordAsync(tid, st.LastAuditId, null, Scrub(ex.Message, secret), ct); throw; }
        }, ct);
        if (!locked) throw new GitBusyException();
        return commit;
    }

    public async Task<GitDrift> DriftAsync(Guid tid, CancellationToken ct)
    {
        var st = await state.GetAsync(tid, ct);
        var pending = (await state.PendingChangesAsync(tid, st.LastAuditId, ct)).Count;
        GitDrift? res = null;
        var locked = await state.WithLockAsync(tid, async () =>
        {
            var secret = Secret(st);
            var dir = Dir(tid);
            try { await PrepareAsync(dir, st, secret, ct); }
            catch (GitException ex) { res = new GitDrift(false, null, pending, [], Scrub(ex.Message, secret)); return; }
            var repoFiles = ReadFiles(dir);
            var running = await ws.ExportAsync(tid, ct);
            var diffs = new List<GitDifference>();
            foreach (var p in running.Keys.Union(repoFiles.Keys).Order(StringComparer.Ordinal))
            {
                var inRepo = repoFiles.TryGetValue(p, out var r); var here = running.TryGetValue(p, out var h);
                if (inRepo && here && LineDiff.Same(r!, h!)) continue;
                diffs.Add(!inRepo ? new(p, "only-running", null) : !here ? new(p, "only-repository", null)
                    : new(p, "different", LineDiff.Compute(r!, h!).Select(l => new LineView(l.Kind.ToString(), l.Text)).ToList()));
            }
            var head = await Run(dir, secret, ct, false, "rev-parse", "--verify", "--quiet", "HEAD");
            res = new GitDrift(diffs.Count == 0, head.Code == 0 ? head.Out.Trim() : null, pending, diffs, null);
        }, ct);
        if (!locked) throw new GitBusyException();
        return res!;
    }

    /// <summary>The configuration files in the repository (for an import preview from Git).</summary>
    public async Task<SortedDictionary<string, string>> FilesAsync(Guid tid, CancellationToken ct)
    {
        var st = await state.GetAsync(tid, ct);
        SortedDictionary<string, string>? files = null;
        if (!await state.WithLockAsync(tid, async () => { await PrepareAsync(Dir(tid), st, Secret(st), ct); files = ReadFiles(Dir(tid)); }, ct)) throw new GitBusyException();
        return files!;
    }

    public async Task<List<GitCommitInfo>> LogAsync(Guid tid, int n, CancellationToken ct)
    {
        var dir = Dir(tid);
        if (!Directory.Exists(Path.Combine(dir, ".git"))) return [];
        var r = await Run(dir, null, ct, false, "log", $"-n{Math.Clamp(n, 1, 100)}", "--format=%H%x1f%an%x1f%ae%x1f%aI%x1f%s");
        if (r.Code != 0) return [];
        return r.Out.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(l => l.Split('\x1f')).Where(p => p.Length == 5)
            .Select(p => new GitCommitInfo(p[0], p[1], p[2], DateTimeOffset.Parse(p[3], System.Globalization.CultureInfo.InvariantCulture).UtcDateTime, p[4])).ToList();
    }

    private GitSecret Secret(GitStateRow st) =>
        st.Secret.Length > 0 && protector.Unprotect(st.Secret) is { } json ? JsonSerializer.Deserialize<GitSecret>(json) ?? new(null, null) : new(null, null);

    // ---------------- working copy ----------------

    private async Task PrepareAsync(string dir, GitStateRow st, GitSecret secret, CancellationToken ct)
    {
        Directory.CreateDirectory(dir);
        if (!Directory.Exists(Path.Combine(dir, ".git"))) await Run(dir, secret, ct, "init", "-q", "-b", st.Branch);
        var remotes = (await Run(dir, secret, ct, "remote")).Out.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (st.RemoteUrl.Length == 0)
        {
            if (remotes.Contains("origin")) await Run(dir, secret, ct, "remote", "remove", "origin");
            if ((await Run(dir, secret, ct, false, "rev-parse", "--verify", "--quiet", "HEAD")).Code == 0) await Run(dir, secret, ct, "checkout", "-q", "-f", "-B", st.Branch);
            return;
        }
        await Run(dir, secret, ct, remotes.Contains("origin") ? ["remote", "set-url", "origin", st.RemoteUrl] : ["remote", "add", "origin", st.RemoteUrl]);
        var fetch = await Run(dir, secret, ct, false, "fetch", "-q", "origin");
        if (fetch.Code != 0) throw new GitException("The repository could not be fetched: " + fetch.Err.Trim());
        // start from what the repository has, so a commit always goes on top of it
        if ((await Run(dir, secret, ct, false, "rev-parse", "--verify", "--quiet", $"refs/remotes/origin/{st.Branch}")).Code == 0)
            await Run(dir, secret, ct, "checkout", "-q", "-f", "-B", st.Branch, $"origin/{st.Branch}");
        else if ((await Run(dir, secret, ct, false, "rev-parse", "--verify", "--quiet", "HEAD")).Code == 0)
            await Run(dir, secret, ct, "checkout", "-q", "-f", "-B", st.Branch);
        await Run(dir, secret, ct, false, "clean", "-q", "-f", "-d");
    }

    private static void WriteFiles(string dir, SortedDictionary<string, string> files)
    {
        foreach (var folder in Owned) { var p = Path.Combine(dir, folder); if (Directory.Exists(p)) Directory.Delete(p, true); }
        foreach (var f in OwnedFiles) File.Delete(Path.Combine(dir, f));
        var root = Path.GetFullPath(dir) + Path.DirectorySeparatorChar;
        foreach (var (rel, content) in files)
        {
            var full = Path.GetFullPath(Path.Combine(dir, rel));
            if (!full.StartsWith(root, StringComparison.Ordinal)) continue;   // never outside the working copy
            Directory.CreateDirectory(Path.GetDirectoryName(full)!);
            File.WriteAllText(full, content, new UTF8Encoding(false));
        }
    }

    private static SortedDictionary<string, string> ReadFiles(string dir)
    {
        var res = new SortedDictionary<string, string>(StringComparer.Ordinal);
        foreach (var folder in Owned)
        {
            var p = Path.Combine(dir, folder);
            if (!Directory.Exists(p)) continue;
            foreach (var f in Directory.EnumerateFiles(p, "*.json", SearchOption.AllDirectories))
                res[Path.GetRelativePath(dir, f).Replace('\\', '/')] = File.ReadAllText(f).Replace("\r\n", "\n");
        }
        foreach (var f in OwnedFiles) if (File.Exists(Path.Combine(dir, f))) res[f] = File.ReadAllText(Path.Combine(dir, f)).Replace("\r\n", "\n");
        return res;
    }

    private static (string Author, string Message) Describe(List<AuditRow> pending)
    {
        static string Clean(string s) => Regex.Replace(s, @"[<>\r\n]", "").Trim();
        var email = pending.LastOrDefault()?.UserEmail is { Length: > 0 } e && e.Contains('@') ? Clean(e) : "nexbridge@localhost";
        string Line(AuditRow a)
        {
            string? name = null;
            try { using var d = JsonDocument.Parse(a.Detail); if (d.RootElement.ValueKind == JsonValueKind.Object) foreach (var p in d.RootElement.EnumerateObject()) if (p.Name.Equals("name", StringComparison.OrdinalIgnoreCase) && p.Value.ValueKind == JsonValueKind.String) name = p.Value.GetString(); }
            catch (JsonException) { }
            return $"{a.Action}{(name is null ? "" : " " + Clean(name))}";
        }
        var subject = pending.Count switch { 0 => "NexBridge configuration", 1 => Line(pending[0]), _ => $"{pending.Count} configuration changes" };
        var body = pending.Count > 1 ? "\n\n" + string.Join("\n", pending.Select(a => $"- {a.At:yyyy-MM-dd HH:mm:ss}Z {Clean(a.UserEmail)}: {Line(a)}")) : "";
        return ($"{email} <{email}>", subject + body);
    }

    // ---------------- git command line ----------------

    private Task<(int Code, string Out, string Err)> Run(string dir, GitSecret? secret, CancellationToken ct, params string[] args) => Run(dir, secret, ct, true, args);

    private async Task<(int Code, string Out, string Err)> Run(string dir, GitSecret? secret, CancellationToken ct, bool check, params string[] args)
    {
        var psi = new ProcessStartInfo(options.GitPath) { WorkingDirectory = dir, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true };
        // only https, ssh (and local folders when allowed); never the ext:: transport that runs commands
        foreach (var c in new[] { "protocol.allow=never", "protocol.https.allow=always", "protocol.ssh.allow=always", $"protocol.file.allow={(options.AllowLocalRemotes ? "always" : "never")}",
                     "core.autocrlf=false", "core.hooksPath=", "user.name=NexBridge", "user.email=nexbridge@localhost", "commit.gpgsign=false", "init.defaultBranch=main" })
        { psi.ArgumentList.Add("-c"); psi.ArgumentList.Add(c); }
        foreach (var a in args) psi.ArgumentList.Add(a);
        var env = psi.Environment;
        // this folder is the repository: git never looks above it (for example at a repository the data folder sits in)
        env["GIT_DIR"] = Path.Combine(dir, ".git"); env["GIT_WORK_TREE"] = dir;
        env["GIT_CEILING_DIRECTORIES"] = Path.GetDirectoryName(dir);
        env["GIT_TERMINAL_PROMPT"] = "0"; env["GIT_CONFIG_NOSYSTEM"] = "1"; env["GCM_INTERACTIVE"] = "never";
        string? keyFile = null;
        if (!string.IsNullOrWhiteSpace(secret?.HttpToken))
        {
            // the token goes in an environment setting, not on the command line or in .git/config
            env["GIT_CONFIG_COUNT"] = "1"; env["GIT_CONFIG_KEY_0"] = "http.extraHeader";
            env["GIT_CONFIG_VALUE_0"] = "Authorization: Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes("x-access-token:" + secret.HttpToken.Trim()));
        }
        if (!string.IsNullOrWhiteSpace(secret?.DeployKey))
        {
            keyFile = Path.Combine(Path.GetDirectoryName(dir)!, $".key-{Guid.NewGuid():N}");
            await File.WriteAllTextAsync(keyFile, secret.DeployKey.Replace("\r\n", "\n").TrimEnd() + "\n", ct);
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(keyFile, UnixFileMode.UserRead | UnixFileMode.UserWrite);
            env["GIT_SSH_COMMAND"] = $"ssh -i \"{keyFile}\" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=accept-new";
        }
        try
        {
            using var p = Process.Start(psi) ?? throw new GitException("git could not be started.");
            var outTask = p.StandardOutput.ReadToEndAsync(ct); var errTask = p.StandardError.ReadToEndAsync(ct);
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(120));
            try { await p.WaitForExitAsync(timeout.Token); }
            catch (OperationCanceledException) { try { p.Kill(true); } catch { /* gone */ } throw new GitException($"git {args[0]} took longer than 2 minutes."); }
            var res = (p.ExitCode, await outTask, await errTask);
            if (check && res.ExitCode != 0) throw new GitException($"git {args[0]} failed: {Scrub(res.Item3, secret).Trim()}");
            return res;
        }
        catch (System.ComponentModel.Win32Exception) { throw new GitException("git is not installed on this server (Git:GitPath)."); }
        finally { if (keyFile is not null) try { File.Delete(keyFile); } catch { /* best effort */ } }
    }

    private static string Scrub(string text, GitSecret? s)
    {
        if (!string.IsNullOrEmpty(s?.HttpToken)) text = text.Replace(s.HttpToken, SecretMasker.Mask);
        return text.Length > 500 ? text[..500] : text;
    }
}

public sealed class GitException(string message) : Exception(message);
public sealed class GitBusyException() : Exception("Another server is working on this repository right now. Try again in a moment.");
