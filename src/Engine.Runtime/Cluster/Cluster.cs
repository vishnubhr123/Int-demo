using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using Engine.Data;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
namespace Engine.Runtime.Cluster;

/// <summary>Cluster settings (section "Cluster").</summary>
public sealed class ClusterOptions
{
    /// <summary>Second listener for server-to-server calls and /metrics. 0 = off (one server).</summary>
    public int InternalPort { get; set; }
    /// <summary>The address other servers use to reach this one, for example http://nexbridge-1.nexbridge:8081. Empty = http://machine:port.</summary>
    public string InternalUrl { get; set; } = "";
    /// <summary>Shared secret for server-to-server calls (at least 32 characters). Required when the internal port is on.</summary>
    public string Secret { get; set; } = "";
    /// <summary>How long a stopping server waits for deliveries in progress.</summary>
    public int DrainSeconds { get; set; } = 30;
    public bool Enabled => InternalPort > 0;
    public string EffectiveUrl => InternalUrl.Length > 0 ? InternalUrl.TrimEnd('/') : $"http://{Environment.MachineName.ToLowerInvariant()}:{InternalPort}";
    public void Validate()
    {
        if (Enabled && Secret.Length < 32) throw new InvalidOperationException("Cluster:Secret must be set (at least 32 characters) when Cluster:InternalPort is on. Use an environment variable or a secret store.");
    }
}

/// <summary>This server's state that the readiness check and the engine read.</summary>
public sealed class ClusterState
{
    private volatile bool _draining;
    public bool Draining { get => _draining; set => _draining = value; }
}

/// <summary>
/// Server-to-server signatures: HMAC-SHA256 over method, path, time and the SHA-256 of the body, with the shared secret.
/// A signature older than 60 seconds is refused, so a captured request cannot be replayed later.
/// </summary>
public static class ClusterAuth
{
    public const string NodeHeader = "X-NB-Node", TimeHeader = "X-NB-Time", SignatureHeader = "X-NB-Signature";
    public static string Sign(string secret, string method, string path, long unixTime, ReadOnlySpan<byte> body)
    {
        var bodyHash = Convert.ToHexString(SHA256.HashData(body));
        var text = $"{method.ToUpperInvariant()}\n{path}\n{unixTime}\n{bodyHash}";
        return Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(text)));
    }
    /// <summary>Null when the request is genuine; otherwise why it is refused.</summary>
    public static string? Verify(string secret, string method, string path, string? time, string? signature, ReadOnlySpan<byte> body, DateTimeOffset now)
    {
        if (secret.Length < 32) return "server-to-server calls are not set up";
        if (!long.TryParse(time, out var t)) return "missing time";
        if (Math.Abs(now.ToUnixTimeSeconds() - t) > 60) return "the request is too old (or the clocks differ by more than 60 seconds)";
        if (string.IsNullOrEmpty(signature)) return "missing signature";
        var expected = Sign(secret, method, path, t, body);
        return CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(expected), Encoding.ASCII.GetBytes(signature.ToUpperInvariant())) ? null : "wrong signature";
    }
}

/// <summary>Calls another server's internal endpoint, signed, with a 5 second limit.</summary>
public sealed class ClusterClient(ClusterOptions options, string node)
{
    private static readonly HttpClient Http = new() { Timeout = Timeout.InfiniteTimeSpan };
    public sealed record Answer(bool Reached, int Status, string Body);
    public async Task<Answer> PostAsync(string baseUrl, string path, string body, TimeSpan timeout, CancellationToken ct)
    {
        var bytes = Encoding.UTF8.GetBytes(body);
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        using var req = new HttpRequestMessage(HttpMethod.Post, baseUrl.TrimEnd('/') + path) { Content = new ByteArrayContent(bytes) };
        req.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        req.Headers.Add(ClusterAuth.NodeHeader, node);
        req.Headers.Add(ClusterAuth.TimeHeader, now.ToString(System.Globalization.CultureInfo.InvariantCulture));
        req.Headers.Add(ClusterAuth.SignatureHeader, ClusterAuth.Sign(options.Secret, "POST", path, now, bytes));
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(timeout);
        try
        {
            using var resp = await Http.SendAsync(req, cts.Token);
            return new Answer(true, (int)resp.StatusCode, await resp.Content.ReadAsStringAsync(cts.Token));
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or OperationCanceledException && !ct.IsCancellationRequested)
        {
            return new Answer(false, 0, ex is HttpRequestException h ? h.Message : "no answer");
        }
    }
}

/// <summary>Writes this server's heartbeat every 5 seconds and removes servers silent for 60 seconds.</summary>
public sealed class NodeRegistry : BackgroundService
{
    private readonly NodeRepo nodes; private readonly ClusterOptions options; private readonly ClusterState state; private readonly Engine.EngineManager engine; private readonly ILogger<NodeRegistry> log;
    public NodeRegistry(NodeRepo nodes, ClusterOptions options, ClusterState state, Engine.EngineManager engine, ILogger<NodeRegistry> log)
    {
        (this.nodes, this.options, this.state, this.engine, this.log) = (nodes, options, state, engine, log);
        engine.DrainSeconds = options.DrainSeconds;
    }
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                await nodes.HeartbeatAsync(engine.Node, options.Enabled ? options.EffectiveUrl : "", state.Draining, ct);
                await nodes.RemoveStaleAsync(TimeSpan.FromSeconds(60), ct);
            }
            catch (OperationCanceledException) { break; }
            catch (Exception ex) { log.LogWarning("Node heartbeat failed: {Error}", ex.Message); }
            try { await Task.Delay(TimeSpan.FromSeconds(state.Draining ? 1 : 5), ct); } catch (OperationCanceledException) { break; }
        }
    }
    public override async Task StopAsync(CancellationToken ct)
    {
        await base.StopAsync(ct);
        try { await nodes.RemoveAsync(engine.Node, CancellationToken.None); } catch (Exception ex) { log.LogDebug(ex, "node remove"); }
    }
}
