using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Nbx;

/// <summary>
/// nbx: the NexBridge command line. Signs in with a scoped API token from an environment variable (never from the command line,
/// so it stays out of shell history and process lists) and never prints it.
/// </summary>
public static class Cli
{
    public const string Usage = """
        nbx - NexBridge command line

        Sign-in:  set NBX_URL (for example https://nexbridge.example.com) and NBX_TOKEN (an API token, nbt_...).
                  --url URL overrides NBX_URL; --token-env NAME reads the token from another variable.

          nbx whoami
          nbx list                                      channels with their state
          nbx deploy <channel> | nbx undeploy <channel> by name or id
          nbx send <channel> <file|-> [--map key=value]  send a message (- reads standard input)
          nbx tail [--channel C] [--status S] [--once] [--interval SECONDS]
          nbx export <folder>                           the configuration as files (no secrets)
          nbx import <folder> [--apply]                 show the differences; --apply applies all or nothing
          nbx release list | promotions
          nbx release create <name> [--channel C]... [--mapping M]... [--code L]... [--alert A]... [--key K]... [--note TEXT]
          nbx release promote <release> --target URL [--target-token-env NAME]   (default NBX_TARGET_TOKEN)
          nbx release approve|reject|rollback <promotion id>

        Exit codes: 0 done, 1 failed, 2 wrong usage, 3 the import or promotion has problems.
        """;

    private static readonly string[] Flags = ["--apply", "--once", "--json", "--help"];
    private static readonly string[] Owned = ["channels", "mappings", "code-library", "alerts"];
    private static readonly Regex SafePath = new(@"^(?:[a-z0-9-]+/)?[a-z0-9][a-z0-9-]*\.json$", RegexOptions.Compiled);

    private sealed class Args
    {
        public List<string> Positional { get; } = [];
        public Dictionary<string, List<string>> Options { get; } = new(StringComparer.Ordinal);
        public HashSet<string> Set { get; } = [];
        public string? One(string k) => Options.TryGetValue(k, out var v) ? v[^1] : null;
        public List<string> Many(string k) => Options.TryGetValue(k, out var v) ? v : [];
    }

    private static Args Parse(string[] argv)
    {
        var a = new Args();
        for (var i = 0; i < argv.Length; i++)
        {
            var s = argv[i];
            if (Flags.Contains(s) || s == "-h") { a.Set.Add(s == "-h" ? "--help" : s); continue; }
            if (s.StartsWith("--") && s.Length > 2)
            {
                var eq = s.IndexOf('=');
                var (k, v) = eq > 0 ? (s[..eq], s[(eq + 1)..]) : (s, i + 1 < argv.Length ? argv[++i] : throw new UsageException($"{s} needs a value."));
                if (!a.Options.TryGetValue(k, out var list)) a.Options[k] = list = [];
                list.Add(v);
                continue;
            }
            a.Positional.Add(s);
        }
        return a;
    }

    public static async Task<int> RunAsync(string[] argv, TextWriter stdout, TextWriter stderr, Func<string, string?> env, HttpMessageHandler? handler, CancellationToken ct)
    {
        string? token = null;
        string Scrub(string s) => token is { Length: > 0 } ? s.Replace(token, "********") : s;
        try
        {
            var a = Parse(argv);
            if (a.Positional.Count == 0 || a.Set.Contains("--help") || a.Positional[0] == "help") { await stdout.WriteLineAsync(Usage); return a.Positional.Count == 0 && !a.Set.Contains("--help") ? 2 : 0; }
            var url = a.One("--url") ?? env("NBX_URL");
            token = env(a.One("--token-env") ?? "NBX_TOKEN");
            if (string.IsNullOrWhiteSpace(url)) throw new UsageException("Set NBX_URL or use --url.");
            if (string.IsNullOrWhiteSpace(token)) throw new UsageException($"Set {a.One("--token-env") ?? "NBX_TOKEN"} to an API token (nbt_...).");
            using var http = Client(url, token.Trim(), handler);
            var cmd = a.Positional[0];
            var rest = a.Positional.Skip(1).ToList();
            var o = new Out(stdout, Scrub);
            return cmd switch
            {
                "whoami" => await WhoAmI(http, o, ct),
                "list" or "channels" => await List(http, o, ct),
                "deploy" or "undeploy" => await Deploy(http, o, cmd, Need(rest, 0, "channel"), ct),
                "send" => await Send(http, o, Need(rest, 0, "channel"), Need(rest, 1, "file"), a.Many("--map"), ct),
                "tail" => await Tail(http, o, a, ct),
                "export" => await Export(http, o, Need(rest, 0, "folder"), ct),
                "import" => await Import(http, o, Need(rest, 0, "folder"), a.Set.Contains("--apply"), ct),
                "release" => await Release(http, o, rest, a, env, ct),
                _ => throw new UsageException($"Unknown command '{cmd}'. Run nbx --help.")
            };
        }
        catch (UsageException ex) { await stderr.WriteLineAsync(Scrub(ex.Message)); return 2; }
        catch (ApiException ex) { await stderr.WriteLineAsync(Scrub(ex.Message)); return ex.Code; }
        catch (HttpRequestException ex) { await stderr.WriteLineAsync(Scrub("Could not reach NexBridge: " + ex.Message)); return 1; }
        catch (IOException ex) { await stderr.WriteLineAsync(Scrub(ex.Message)); return 1; }
        catch (OperationCanceledException) { return 0; }
    }

    private sealed class Out(TextWriter w, Func<string, string> scrub)
    {
        public Task Line(string s = "") => w.WriteLineAsync(scrub(s));
    }

    private static string Need(List<string> rest, int i, string what) => i < rest.Count ? rest[i] : throw new UsageException($"Give the {what}. Run nbx --help.");

    private static HttpClient Client(string url, string token, HttpMessageHandler? handler)
    {
        if (!Uri.TryCreate(url.TrimEnd('/') + "/", UriKind.Absolute, out var u) || u.Scheme is not ("http" or "https")) throw new UsageException("NBX_URL must be an address such as https://nexbridge.example.com.");
        var http = handler is null ? new HttpClient(new SocketsHttpHandler { AllowAutoRedirect = false }) : new HttpClient(handler, false);
        http.BaseAddress = u;
        http.Timeout = TimeSpan.FromSeconds(120);
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        http.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("nbx", "0.1"));
        return http;
    }

    private static async Task<JsonNode?> Call(HttpClient http, HttpMethod method, string path, object? body, CancellationToken ct, params int[] okAlso)
    {
        using var req = new HttpRequestMessage(method, path.TrimStart('/'));
        if (body is not null) req.Content = JsonContent.Create(body);
        using var res = await http.SendAsync(req, ct);
        var text = await res.Content.ReadAsStringAsync(ct);
        JsonNode? node = null;
        try { node = text.Length > 0 ? JsonNode.Parse(text) : null; } catch (JsonException) { }
        if (res.IsSuccessStatusCode || okAlso.Contains((int)res.StatusCode)) return node;
        var msg = (string?)node?["error"] ?? (text.Length > 200 ? text[..200] : text);
        throw new ApiException($"{(int)res.StatusCode} {res.ReasonPhrase}: {msg}".TrimEnd(' ', ':'), (int)res.StatusCode == 422 ? 3 : 1, node);
    }

    // ---------------- commands ----------------

    private static async Task<int> WhoAmI(HttpClient http, Out o, CancellationToken ct)
    {
        var me = await Call(http, HttpMethod.Get, "api/auth/me", null, ct);
        await o.Line($"{(string?)me?["email"]} ({(string?)me?["role"]}) in {(string?)me?["tenantName"]}");
        return 0;
    }

    private static async Task<JsonArray> Channels(HttpClient http, CancellationToken ct) => (await Call(http, HttpMethod.Get, "api/channels", null, ct))?.AsArray() ?? [];

    private static async Task<int> List(HttpClient http, Out o, CancellationToken ct)
    {
        var rows = (await Channels(http, ct)).Select(c => (Name: (string?)c?["name"] ?? "", State: StateText(c?["state"]), Id: (string?)c?["id"] ?? "")).ToList();
        var w = Math.Max(4, rows.Count == 0 ? 0 : rows.Max(r => r.Name.Length));
        await o.Line($"{"NAME".PadRight(w)}  {"STATE",-12}  ID");
        foreach (var r in rows.OrderBy(r => r.Name, StringComparer.OrdinalIgnoreCase)) await o.Line($"{r.Name.PadRight(w)}  {r.State,-12}  {r.Id}");
        return 0;
    }

    private static string? StateText(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : (string?)n?["state"];

    private static async Task<string> ChannelId(HttpClient http, string nameOrId, CancellationToken ct)
    {
        if (Guid.TryParse(nameOrId, out var g)) return g.ToString();
        var all = await Channels(http, ct);
        var hits = all.Where(c => string.Equals((string?)c?["name"], nameOrId, StringComparison.OrdinalIgnoreCase)).ToList();
        return hits.Count == 1 ? (string)hits[0]!["id"]! : throw new ApiException($"No channel named '{nameOrId}'.", 1, null);
    }

    private static async Task<int> Deploy(HttpClient http, Out o, string cmd, string channel, CancellationToken ct)
    {
        var id = await ChannelId(http, channel, ct);
        var r = await Call(http, HttpMethod.Post, $"api/channels/{id}/{cmd}", null, ct);
        await o.Line($"{channel}: {StateText(r?["state"]) ?? (cmd == "deploy" ? "deployed" : "undeployed")}{((string?)r?["error"] is { Length: > 0 } e ? " - " + e : "")}");
        return 0;
    }

    private static async Task<int> Send(HttpClient http, Out o, string channel, string file, List<string> map, CancellationToken ct)
    {
        var content = file == "-" ? await Console.In.ReadToEndAsync(ct) : await File.ReadAllTextAsync(file, ct);
        var sourceMap = new Dictionary<string, string>();
        foreach (var kv in map)
        {
            var i = kv.IndexOf('=');
            if (i <= 0) throw new UsageException("--map takes key=value.");
            sourceMap[kv[..i]] = kv[(i + 1)..];
        }
        if (file != "-") sourceMap.TryAdd("filename", Path.GetFileName(file));
        var id = await ChannelId(http, channel, ct);
        var r = await Call(http, HttpMethod.Post, $"api/channels/{id}/send", new { content, sourceMap }, ct);
        await o.Line($"sent: message {(string?)r?["messageId"] ?? r?.ToJsonString()}");
        return 0;
    }

    private static async Task<int> Tail(HttpClient http, Out o, Args a, CancellationToken ct)
    {
        var q = new List<string> { "limit=50" };
        if (a.One("--channel") is { } ch) q.Add("channelId=" + await ChannelId(http, ch, ct));
        if (a.One("--status") is { } st) q.Add("status=" + Uri.EscapeDataString(st.ToUpperInvariant()));
        var interval = TimeSpan.FromSeconds(Math.Clamp(int.TryParse(a.One("--interval"), out var s) ? s : 2, 1, 300));
        var seen = new HashSet<string>();
        var first = true;
        while (!ct.IsCancellationRequested)
        {
            var items = (await Call(http, HttpMethod.Get, "api/messages?" + string.Join("&", q), null, ct))?["items"]?.AsArray() ?? [];
            var fresh = items.Where(m => seen.Add((string?)m?["id"] ?? "")).Reverse().ToList();
            foreach (var m in first ? fresh.TakeLast(10) : fresh)
                await o.Line($"{(DateTime?)m?["receivedAt"]:yyyy-MM-dd HH:mm:ss}  {(string?)m?["status"],-9}  {(string?)m?["channelName"]}  {(string?)m?["id"]}{((string?)m?["error"] is { Length: > 0 } e ? "  " + e.Split('\n')[0] : "")}");
            first = false;
            if (a.Set.Contains("--once")) break;
            await Task.Delay(interval, ct);
        }
        return 0;
    }

    private static async Task<int> Export(HttpClient http, Out o, string folder, CancellationToken ct)
    {
        var files = (await Call(http, HttpMethod.Get, "api/workspace/export", null, ct))?["files"]?.AsObject() ?? throw new ApiException("The server sent no files.", 1, null);
        var root = Path.GetFullPath(folder);
        Directory.CreateDirectory(root);
        // the folder mirrors the server: files of removed items go too
        foreach (var d in Owned) if (Directory.Exists(Path.Combine(root, d))) foreach (var f in Directory.EnumerateFiles(Path.Combine(root, d), "*.json")) File.Delete(f);
        var n = 0;
        foreach (var (rel, content) in files)
        {
            if (!SafePath.IsMatch(rel)) { await o.Line($"skipped unexpected path {rel}"); continue; }
            var full = Path.GetFullPath(Path.Combine(root, rel));
            if (!full.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.Ordinal)) continue;
            Directory.CreateDirectory(Path.GetDirectoryName(full)!);
            await File.WriteAllTextAsync(full, (string?)content ?? "", new UTF8Encoding(false), ct);
            n++;
        }
        await o.Line($"exported {n} files to {root}");
        return 0;
    }

    private static Dictionary<string, string> ReadFolder(string folder)
    {
        var root = Path.GetFullPath(folder);
        if (!Directory.Exists(root)) throw new IOException($"There is no folder {root}.");
        var files = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var d in Owned.Where(d => Directory.Exists(Path.Combine(root, d))))
            foreach (var f in Directory.EnumerateFiles(Path.Combine(root, d), "*.json"))
                files[$"{d}/{Path.GetFileName(f)}"] = File.ReadAllText(f);
        foreach (var f in new[] { "config-keys.json", "nexbridge.json" }) if (File.Exists(Path.Combine(root, f))) files[f] = File.ReadAllText(Path.Combine(root, f));
        return files;
    }

    private static async Task PrintPlan(Out o, JsonNode plan)
    {
        foreach (var i in plan["items"]?.AsArray() ?? [])
        {
            var action = (string?)i?["action"];
            if (action == "same") continue;
            await o.Line($"{(action == "add" ? "+" : "~")} {action} {(string?)i?["kind"]} {(string?)i?["name"]}  ({(string?)i?["path"]})");
            foreach (var l in i?["lines"]?.AsArray().Where(l => (string?)l?["kind"] != " ") ?? []) await o.Line($"      {(string?)l?["kind"]} {(string?)l?["text"]}");
        }
        foreach (var b in plan["blocking"]?.AsArray() ?? []) await o.Line($"! {(string?)b}");
        foreach (var w in plan["warnings"]?.AsArray() ?? []) await o.Line($"warning: {(string?)w}");
        await o.Line($"{(int?)plan["changes"] ?? 0} change(s){(plan["canApply"]?.GetValue<bool>() == true ? "" : "; cannot apply")}");
    }

    private static async Task<int> Import(HttpClient http, Out o, string folder, bool apply, CancellationToken ct)
    {
        var files = ReadFolder(folder);
        var plan = (await Call(http, HttpMethod.Post, "api/workspace/plan", new { files }, ct))!;
        await PrintPlan(o, plan);
        if (plan["canApply"]?.GetValue<bool>() != true) return 3;
        if (!apply || (int?)plan["changes"] == 0) return 0;
        var r = await Call(http, HttpMethod.Post, "api/workspace/apply", new { files, planHash = (string?)plan["planHash"], source = "nbx import" }, ct);
        await o.Line($"applied {(int?)r?["applied"]} item(s); roll back with the console or POST /api/workspace/applies/{(string?)r?["applyId"]}/rollback");
        foreach (var e in r?["deployErrors"]?.AsArray() ?? []) await o.Line($"warning: {(string?)e}");
        return 0;
    }

    private static async Task<int> Release(HttpClient http, Out o, List<string> rest, Args a, Func<string, string?> env, CancellationToken ct)
    {
        var sub = Need(rest, 0, "release command (list, create, promote, approve, reject, rollback, promotions)");
        switch (sub)
        {
            case "list":
                foreach (var r in (await Call(http, HttpMethod.Get, "api/releases", null, ct))?.AsArray() ?? [])
                    await o.Line($"{(string?)r?["name"]}  {(string?)r?["id"]}  {string.Join(", ", r?["items"]?.AsArray().Select(i => $"{(string?)i?["kind"]} {(string?)i?["name"]}") ?? [])}");
                return 0;
            case "promotions":
                foreach (var p in (await Call(http, HttpMethod.Get, "api/releases/promotions", null, ct))?.AsArray() ?? [])
                    await o.Line($"{(string?)p?["id"]}  {(string?)p?["status"],-11}  {(string?)p?["releaseName"]} -> {(string?)p?["targetUrl"]}  by {(string?)p?["requestedBy"]}");
                return 0;
            case "create":
            {
                var r = await Call(http, HttpMethod.Post, "api/releases", new
                {
                    name = Need(rest, 1, "release name"), note = a.One("--note"), channels = a.Many("--channel"), mappings = a.Many("--mapping"),
                    codeLibrary = a.Many("--code"), alerts = a.Many("--alert"), configKeys = a.Many("--key")
                }, ct);
                await o.Line($"release {(string?)r?["name"]} created ({(string?)r?["id"]}) with {r?["items"]?.AsArray().Count} item(s)");
                return 0;
            }
            case "promote":
            {
                var name = Need(rest, 1, "release");
                var target = a.One("--target") ?? throw new UsageException("Give --target URL.");
                var tokenVar = a.One("--target-token-env") ?? "NBX_TARGET_TOKEN";
                var targetToken = env(tokenVar) ?? throw new UsageException($"Set {tokenVar} to an API token of the target (workspace:read and workspace:write).");
                var all = (await Call(http, HttpMethod.Get, "api/releases", null, ct))?.AsArray() ?? [];
                var rel = all.FirstOrDefault(r => (string?)r?["id"] == name || string.Equals((string?)r?["name"], name, StringComparison.OrdinalIgnoreCase)) ?? throw new ApiException($"No release '{name}'.", 1, null);
                try
                {
                    var p = await Call(http, HttpMethod.Post, $"api/releases/{(string?)rel["id"]}/promotions", new { targetUrl = target, token = targetToken }, ct);
                    await PrintPlan(o, p!["plan"]!);
                    await o.Line($"promotion {(string?)p["id"]} waits for approval by someone else: nbx release approve {(string?)p["id"]}");
                    return 0;
                }
                catch (ApiException ex) when (ex.Body?["plan"] is { } plan) { await PrintPlan(o, plan); throw; }
            }
            case "approve" or "reject" or "rollback":
            {
                var id = Need(rest, 1, "promotion id");
                var r = await Call(http, HttpMethod.Post, $"api/releases/promotions/{id}/{sub}", new { }, ct);
                await o.Line($"promotion {id}: {(string?)(r?["promotion"] ?? r)?["status"]}");
                return 0;
            }
            default: throw new UsageException($"Unknown release command '{sub}'.");
        }
    }
}

public sealed class UsageException(string message) : Exception(message);
public sealed class ApiException(string message, int code, JsonNode? body) : Exception(message)
{
    public int Code { get; } = code;
    public JsonNode? Body { get; } = body;
}
