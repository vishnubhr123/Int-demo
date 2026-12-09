using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Core;

namespace Engine.Api.DevEx;

public sealed class ReleaseOptions
{
    /// <summary>Base URLs that may be promotion targets even on a private network (for example this installation's own address, for tenant to tenant).</summary>
    public List<string> TrustedTargets { get; set; } = [];
}

/// <summary>Calls the workspace API of another environment (another installation, or another tenant here) with that environment's API token.</summary>
public sealed class ReleaseTargetClient(ReleaseOptions options, EngineOptions engine)
{
    /// <summary>Tests point this at the in-memory server.</summary>
    public HttpMessageHandler? Handler { get; set; }

    public sealed record Response(int Status, JsonNode? Body);

    public async Task<Response> PostAsync(string baseUrl, string token, string path, object body, CancellationToken ct)
    {
        var url = await CheckAsync(baseUrl, ct);
        using var http = new HttpClient(Handler ?? new SocketsHttpHandler { AllowAutoRedirect = false, ConnectTimeout = TimeSpan.FromSeconds(15) }, disposeHandler: Handler is null) { Timeout = TimeSpan.FromSeconds(120) };
        using var req = new HttpRequestMessage(HttpMethod.Post, new Uri(url, path)) { Content = JsonContent.Create(body) };
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var res = await http.SendAsync(req, ct);
        var text = await res.Content.ReadAsStringAsync(ct);
        JsonNode? node = null;
        try { node = text.Length > 0 ? JsonNode.Parse(text) : null; } catch (JsonException) { node = new JsonObject { ["error"] = text.Length > 300 ? text[..300] : text }; }
        return new Response((int)res.StatusCode, node);
    }

    /// <summary>An http(s) base URL; private addresses only when trusted (or allowed for all connectors).</summary>
    public async Task<Uri> CheckAsync(string baseUrl, CancellationToken ct)
    {
        if (!Uri.TryCreate((baseUrl ?? "").Trim().TrimEnd('/') + "/", UriKind.Absolute, out var u) || u.Scheme is not ("https" or "http") || !string.IsNullOrEmpty(u.UserInfo))
            throw new ArgumentException("The target must be an address such as https://nexbridge.prod.example.com.");
        var trusted = options.TrustedTargets.Any(t => u.ToString().StartsWith(t.TrimEnd('/') + "/", StringComparison.OrdinalIgnoreCase));
        if (!trusted && Handler is null) await NetworkGuard.EnsureAllowedAsync(u.Host, engine, ct);
        return u;
    }
}
