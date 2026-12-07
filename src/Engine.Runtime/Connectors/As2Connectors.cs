using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using Engine.Core;
using Microsoft.Extensions.Logging;

namespace Engine.Runtime.Connectors;

/// <summary>One AS2 receipt record: an outgoing message and the partner's receipt, or an incoming message and our receipt.</summary>
public sealed record As2ReceiptRecord(Guid TenantId, Guid ChannelId, string Direction, Guid? MessageId, string As2MessageId, string Partner,
    string? Mic, string MicAlg, string Status, string Detail, string? Mdn);

/// <summary>Where AS2 receipts are kept (set at start-up to the database store).</summary>
public interface IAs2ReceiptStore
{
    Task SaveAsync(As2ReceiptRecord r, CancellationToken ct);
    /// <summary>The waiting outgoing record for an asynchronous receipt, or null.</summary>
    Task<As2ReceiptRecord?> FindOutgoingAsync(Guid tenantId, string as2MessageId, CancellationToken ct);
}

public static class As2Receipts
{
    public static IAs2ReceiptStore? Store { get; set; }
}

/// <summary>HTTP client for AS2 that only connects to addresses the network guard allows (no private addresses unless enabled).</summary>
public static class As2Http
{
    public static HttpClient Create(EngineOptions options, ConnectorConfig? tls, int timeoutSeconds)
    {
        var handler = new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            ConnectTimeout = TimeSpan.FromSeconds(15),
            ConnectCallback = async (context, ct) =>
            {
                var host = context.DnsEndPoint.Host;
                await NetworkGuard.EnsureAllowedAsync(host, options, ct);
                var addrs = await Dns.GetHostAddressesAsync(host, ct);
                var socket = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
                try { await socket.ConnectAsync(addrs, context.DnsEndPoint.Port, ct); return new NetworkStream(socket, ownsSocket: true); }
                catch { socket.Dispose(); throw; }
            }
        };
        Tls.Apply(handler, tls);
        return new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(Math.Clamp(timeoutSeconds, 5, 600)) };
    }

    /// <summary>Our certificate (PFX with key) and the partner's certificate (PEM), as filled in from the Certificates page.</summary>
    public static (X509Certificate2? Own, X509Certificate2? Partner) Certificates(ConnectorConfig cfg)
    {
        var own = cfg.Get("as2OwnCertificate") is { Length: > 0 } pfx ? Tls.LoadPfx(pfx, cfg.Get("as2OwnCertificatePassword")) : null;
        X509Certificate2? partner = null;
        if (cfg.Get("as2PartnerCertificate") is { Length: > 0 } pem) partner = Tls.LoadPem(pem)[0];
        return (own, partner);
    }
}

/// <summary>
/// AS2 Sender: signs and/or encrypts (optionally compresses) the message, posts it to the partner, and checks the receipt.
/// A synchronous receipt is checked at once (wrong MIC, a refusal or a bad signature fail the delivery, which is retried).
/// An asynchronous receipt is recorded as waiting and matched when the partner posts it to /as2/{channel id}/mdn.
/// </summary>
public sealed class As2Destination : IResponseDestination
{
    private readonly ConnectorContext _ctx;
    private readonly HttpClient _http;
    public As2Destination(ConnectorContext ctx)
    {
        _ctx = ctx;
        _http = As2Http.Create(ctx.Options, ctx.Config, ctx.Config.GetInt("timeoutSeconds", 60));
    }

    public Task SendAsync(OutboundMessage m, CancellationToken ct) => SendForResponseAsync(m, ct);

    public async Task<string?> SendForResponseAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = _ctx.Config;
        var url = Templates.Render(cfg.Require("url"), m, _ctx.ChannelName);
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || (uri.Scheme != "http" && uri.Scheme != "https"))
            throw new ArgumentException("The partner's AS2 URL must be an absolute http(s) URL.");
        var (own, partner) = As2Http.Certificates(cfg);
        var mdn = cfg.Get("mdn", "sync").ToLowerInvariant();
        var opts = new As2.OutgoingOptions(
            From: cfg.Require("as2From"), To: cfg.Require("as2To"),
            ContentType: cfg.Get("contentType", "application/edi-x12"),
            FileName: Templates.SafeFileName(Templates.Render(cfg.Get("fileName", "{{messageId}}.edi"), m, _ctx.ChannelName)),
            Sign: cfg.GetBool("sign", true), Encrypt: cfg.GetBool("encrypt", true), Compress: cfg.GetBool("compress", false),
            HashAlg: cfg.Get("signingAlgorithm", "sha-256"), Cipher: cfg.Get("encryptionAlgorithm", "aes256"),
            Own: own, Partner: partner, Mdn: mdn, SignedMdn: cfg.GetBool("signedMdn", true),
            AsyncMdnUrl: cfg.Get("asyncMdnUrl"), Subject: Templates.Render(cfg.Get("subject", "AS2 message {{messageId}}"), m, _ctx.ChannelName));
        var built = As2.Build(PayloadCodec.Encode(m.Content, cfg.Get("contentMode", "text")), opts, Environment.MachineName.ToLowerInvariant());

        using var req = new HttpRequestMessage(HttpMethod.Post, uri);
        req.Content = new ByteArrayContent(built.Body);
        foreach (var (k, v) in built.Headers)
        {
            if (k.Equals("Content-Type", StringComparison.OrdinalIgnoreCase) || k.Equals("Content-Disposition", StringComparison.OrdinalIgnoreCase))
                req.Content.Headers.TryAddWithoutValidation(k, v);
            else req.Headers.TryAddWithoutValidation(k, v);
        }
        if (cfg.Get("username") is { Length: > 0 } user)
            req.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes($"{user}:{cfg.Get("password")}")));

        using var resp = await _http.SendAsync(req, ct);
        var body = await resp.Content.ReadAsByteArrayAsync(ct);
        if (!resp.IsSuccessStatusCode)
            throw new HttpRequestException($"The partner's AS2 server answered {(int)resp.StatusCode}: {Encoding.UTF8.GetString(body, 0, Math.Min(body.Length, 300))}");
        var partnerName = cfg.Get("as2To");
        if (mdn == "none")
        {
            await Record(m, built, partnerName, "sent", "Sent; no receipt requested.", null, ct);
            return Json(built.MessageId, "sent", null, "No receipt requested.");
        }
        if (mdn == "async")
        {
            await Record(m, built, partnerName, "waiting", "Sent; waiting for the partner's receipt.", null, ct);
            return Json(built.MessageId, "waiting", null, "Waiting for the asynchronous receipt.");
        }
        var type = resp.Content.Headers.TryGetValues("Content-Type", out var tv) ? string.Join(", ", tv) : "";
        var result = As2.ReadMdn(type, body, partner, cfg.GetBool("signedMdn", true), built.Mic);
        await Record(m, built, partnerName, result.Ok ? "ok" : "failed", result.Detail, Encoding.UTF8.GetString(body), ct);
        if (!result.Ok) throw new InvalidOperationException("AS2 receipt: " + result.Detail);
        return Json(built.MessageId, "processed", result.Mic == built.Mic, result.Detail);
    }

    private async Task Record(OutboundMessage m, As2.OutgoingMessage built, string partner, string status, string detail, string? mdn, CancellationToken ct)
    {
        if (As2Receipts.Store is not { } store) return;
        try { await store.SaveAsync(new As2ReceiptRecord(_ctx.TenantId, _ctx.ChannelId, "out", m.MessageId, built.MessageId, partner, built.Mic, built.MicAlg, status, detail, mdn), ct); }
        catch (Exception ex) { _ctx.Logger.LogWarning(ex, "Could not record the AS2 receipt for {Id}", built.MessageId); }
    }

    private static string Json(string id, string receipt, bool? micOk, string detail) => JsonSerializer.Serialize(new { as2MessageId = id, receipt, micMatches = micOk, detail });

    public ValueTask DisposeAsync() { _http.Dispose(); return ValueTask.CompletedTask; }
}
