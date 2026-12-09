using System.Net;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Amazon.S3;
using Amazon.S3.Model;
using Engine.Core;
using Engine.Mapping;
using FellowOakDicom;
using FellowOakDicom.Network;
using FellowOakDicom.Network.Client;
using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Logging;
using MimeKit;

namespace Engine.Runtime.Connectors;

internal static class SafeHttp
{
    /// <summary>HttpClient that re-checks the target address at connect time (blocks metadata/private ranges, defeats DNS rebinding).</summary>
    public static HttpClient Create(EngineOptions o, int timeoutSeconds, ConnectorConfig? cfg = null)
    {
        var handler = new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate | DecompressionMethods.Brotli,
            ConnectTimeout = TimeSpan.FromSeconds(15),
            ConnectCallback = async (context, ct) =>
            {
                var host = context.DnsEndPoint.Host;
                await NetworkGuard.EnsureAllowedAsync(host, o, ct);
                var addrs = await Dns.GetHostAddressesAsync(host, ct);
                var socket = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
                try
                {
                    await socket.ConnectAsync(addrs, context.DnsEndPoint.Port, ct);
                    return new NetworkStream(socket, ownsSocket: true);
                }
                catch { socket.Dispose(); throw; }
            }
        };
        Tls.Apply(handler, cfg);
        return new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(timeoutSeconds) };
    }

    public static void Auth(HttpRequestMessage req, ConnectorConfig cfg)
    {
        switch (cfg.Get("authType", "none").ToLowerInvariant())
        {
            case "basic":
                req.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes($"{cfg.Get("username")}:{cfg.Get("password")}")));
                break;
            case "bearer":
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cfg.Get("token"));
                break;
            case "apikey":
                req.Headers.TryAddWithoutValidation(cfg.Get("apiKeyHeader", "X-Api-Key"), cfg.Get("apiKey"));
                break;
        }
        foreach (var line in cfg.Get("headers").Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var i = line.IndexOf(':');
            if (i > 0) req.Headers.TryAddWithoutValidation(line[..i].Trim(), line[(i + 1)..].Trim());
        }
    }
}

/// <summary>Pulls data from a REST API on a schedule. Each item of the JSON array found at itemsPath becomes one message.</summary>
public sealed class ApiSource : PollingSource
{
    private readonly HttpClient _http;
    private readonly HashSet<string> _seen = new();
    private readonly Queue<string> _seenOrder = new();

    public ApiSource(ConnectorContext ctx) : base(ctx) => _http = SafeHttp.Create(ctx.Options, ctx.Config.GetInt("timeoutSeconds", 30), ctx.Config);

    protected override async Task PollAsync(MessageSink sink, CancellationToken ct)
    {
        var cfg = Ctx.Config;
        var url = cfg.Require("url").Replace("{{date}}", DateTime.UtcNow.ToString("yyyyMMdd")).Replace("{{since}}", Uri.EscapeDataString(DateTime.UtcNow.AddSeconds(-Math.Max(1, cfg.GetInt("pollSeconds", 60))).ToString("o")));
        using var req = new HttpRequestMessage(new HttpMethod(cfg.Get("method", "GET")), url);
        SafeHttp.Auth(req, cfg);
        if (cfg.Get("body").Length > 0) req.Content = new StringContent(cfg.Get("body"), Encoding.UTF8, cfg.Get("contentType", "application/json"));
        using var resp = await _http.SendAsync(req, ct);
        var text = await resp.Content.ReadAsStringAsync(ct);
        if (!resp.IsSuccessStatusCode) throw new HttpRequestException($"API returned HTTP {(int)resp.StatusCode}: {(text.Length > 200 ? text[..200] : text)}");
        if (text.Length > Ctx.Options.MaxMessageBytes) throw new InvalidDataException("API response is larger than the maximum message size.");

        var itemsPath = cfg.Get("itemsPath");
        var items = new List<string>();
        if (itemsPath.Length == 0) items.Add(text);
        else
        {
            var root = JsonNode.Parse(text);
            foreach (var n in PathEval.Select(Ctx2(root), itemsPath)) if (n is not null) items.Add(n is JsonValue v && v.TryGetValue<string>(out var s) ? s : n.ToJsonString());
        }
        var idPath = cfg.Get("idPath");
        foreach (var item in items)
        {
            ct.ThrowIfCancellationRequested();
            string? key = null;
            if (idPath.Length > 0 && itemsPath.Length > 0)
            {
                try { key = PathEval.FirstScalar(Ctx2(JsonNode.Parse(item)), idPath); } catch (JsonException) { }
                if (key is not null && _seen.Contains(key)) continue; // already delivered; avoid duplicates between polls
            }
            var map = new Dictionary<string, string> { ["source"] = "api", ["url"] = url };
            var res = await sink(new InboundMessage(item, map, key), ct);
            if (key is not null && !res.Failed)
            {
                _seen.Add(key); _seenOrder.Enqueue(key);
                while (_seenOrder.Count > 10_000) _seen.Remove(_seenOrder.Dequeue());
            }
        }
    }

    private static Ctx Ctx2(JsonNode? n) => Mapping.Ctx.ForRoot(n);
}

internal static class S3Factory
{
    public static AmazonS3Client Create(ConnectorConfig cfg)
    {
        var conf = new AmazonS3Config();
        var endpoint = cfg.Get("endpoint");
        if (endpoint.Length > 0) { conf.ServiceURL = endpoint; conf.ForcePathStyle = true; }
        else conf.RegionEndpoint = Amazon.RegionEndpoint.GetBySystemName(cfg.Get("region", "us-east-1"));
        // empty keys fall back to the default AWS credential chain (IAM role on EKS/ECS)
        return cfg.Get("accessKey").Length > 0
            ? new AmazonS3Client(cfg.Get("accessKey"), cfg.Get("secretKey"), conf)
            : new AmazonS3Client(conf);
    }
}

public sealed class S3Source(ConnectorContext ctx) : PollingSource(ctx)
{
    protected override async Task PollAsync(MessageSink sink, CancellationToken ct)
    {
        var cfg = Ctx.Config;
        using var s3 = S3Factory.Create(cfg);
        var bucket = cfg.Require("bucket");
        var prefix = cfg.Get("prefix");
        var mode = cfg.Get("contentMode", "text");
        var list = await s3.ListObjectsV2Async(new ListObjectsV2Request { BucketName = bucket, Prefix = prefix, MaxKeys = 100 }, ct);
        foreach (var obj in (list.S3Objects ?? []).Where(o => (o.Size ?? 0) > 0 && !o.Key.EndsWith('/') && !o.Key.Contains("/processed/") && !o.Key.Contains("/error/")
                     && Glob.IsMatch(Path.GetFileName(o.Key), cfg.Get("pattern", "*"))))
        {
            if ((obj.Size ?? 0) > Ctx.Options.MaxMessageBytes) continue;
            using var resp = await s3.GetObjectAsync(bucket, obj.Key, ct);
            using var ms = new MemoryStream();
            await resp.ResponseStream.CopyToAsync(ms, ct);
            var map = new Dictionary<string, string> { ["source"] = "s3", ["bucket"] = bucket, ["key"] = obj.Key, ["filename"] = Path.GetFileName(obj.Key) };
            var res = await sink(new InboundMessage(PayloadCodec.Decode(ms.ToArray(), mode), map), ct);
            if (!res.Failed && cfg.Get("afterRead", "move").Equals("delete", StringComparison.OrdinalIgnoreCase))
            {
                await s3.DeleteObjectAsync(bucket, obj.Key, ct);
                continue;
            }
            var dest = $"{prefix.TrimEnd('/')}{(prefix.Length > 0 ? "/" : "")}{(res.Failed ? "error" : "processed")}/{Path.GetFileName(obj.Key)}";
            await s3.CopyObjectAsync(bucket, obj.Key, bucket, dest, ct);
            await s3.DeleteObjectAsync(bucket, obj.Key, ct);
        }
    }
}

public sealed class S3Destination(ConnectorContext ctx) : IDestinationConnector
{
    public async Task SendAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = ctx.Config;
        using var s3 = S3Factory.Create(cfg);
        var key = Templates.Render(cfg.Get("key", "{{date}}/{{messageId}}.dat"), m, ctx.ChannelName).TrimStart('/');
        if (key.Contains("..")) throw new ArgumentException("S3 key may not contain '..'.");
        using var ms = new MemoryStream(PayloadCodec.Encode(FileBody.Of(ctx, m), cfg.Get("contentMode", "text")));
        var req = new PutObjectRequest { BucketName = cfg.Require("bucket"), Key = key, InputStream = ms };
        if (cfg.Get("kmsKeyId").Length > 0) { req.ServerSideEncryptionMethod = ServerSideEncryptionMethod.AWSKMS; req.ServerSideEncryptionKeyManagementServiceKeyId = cfg.Get("kmsKeyId"); }
        else req.ServerSideEncryptionMethod = ServerSideEncryptionMethod.AES256;
        await s3.PutObjectAsync(req, ct);
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

public sealed class SmtpDestination(ConnectorContext ctx) : IDestinationConnector
{
    public async Task SendAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = ctx.Config;
        var msg = Build(cfg, m, ctx.ChannelName);
        var host = cfg.Get("host");
        if (host.Length == 0)
        {
            // the mail server from the Settings page
            if (Engine.Mailer.Server is not { } server) throw new InvalidOperationException("Enter the SMTP server, or set up the mail server on the Settings page.");
            await server.SendMimeAsync(msg, ct);
            return;
        }
        if (msg.From.Count == 0) throw new InvalidOperationException("Enter the From address (or leave the SMTP server empty to use the Settings page).");
        await NetworkGuard.EnsureAllowedAsync(host, ctx.Options, ct);
        using var smtp = new SmtpClient();
        var tls = cfg.Get("security", "auto").ToLowerInvariant() switch
        {
            "none" => SecureSocketOptions.None, "starttls" => SecureSocketOptions.StartTls, "ssl" => SecureSocketOptions.SslOnConnect, _ => SecureSocketOptions.Auto
        };
        smtp.Timeout = cfg.GetInt("timeoutSeconds", 30) * 1000;
        await smtp.ConnectAsync(host, cfg.GetInt("port", 587), tls, ct);
        if (cfg.Get("username").Length > 0) await smtp.AuthenticateAsync(cfg.Get("username"), cfg.Get("password"), ct);
        await smtp.SendAsync(msg, ct);
        await smtp.DisconnectAsync(true, ct);
    }
    private static readonly char[] AddressSeparators = [',', ';'];
    private static void AddAll(InternetAddressList list, string value)
    {
        foreach (var a in value.Split(AddressSeparators, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)) list.Add(MailboxAddress.Parse(a));
    }
    /// <summary>Builds the e-mail: recipients, subject, body, and the message as an attachment when "attach as" is set.</summary>
    public static MimeMessage Build(ConnectorConfig cfg, OutboundMessage m, string channel)
    {
        var msg = new MimeMessage();
        var from = Templates.Render(cfg.Get("from"), m, channel).Trim();
        if (from.Length > 0) msg.From.Add(MailboxAddress.Parse(from));
        AddAll(msg.To, Templates.Render(cfg.Require("to"), m, channel));
        AddAll(msg.Cc, Templates.Render(cfg.Get("cc"), m, channel));
        AddAll(msg.Bcc, Templates.Render(cfg.Get("bcc"), m, channel));
        AddAll(msg.ReplyTo, Templates.Render(cfg.Get("replyTo"), m, channel));
        if (msg.To.Count == 0) throw new InvalidOperationException("The e-mail has no recipient (To is empty after the {{...}} values were filled in).");
        msg.Subject = Templates.Render(cfg.Get("subject", "NexBridge message {{messageId}}"), m, channel).Replace('\r', ' ').Replace('\n', ' ');
        var html = cfg.Get("html") == "true";
        var body = new BodyBuilder();
        string text;
        if (cfg.Get("attachAs").Length > 0)
        {
            text = Templates.Render(cfg.Get("body", "See attachment."), m, channel);
            var name = Templates.SafeFileName(Templates.Render(cfg.Get("attachAs"), m, channel));
            byte[] bytes;
            if (cfg.Get("attachContent") == "base64")
            {
                try { bytes = Convert.FromBase64String(m.Content.Trim()); }
                catch (FormatException) { throw new InvalidOperationException("The attachment is set to Base64, but the message is not Base64. Read the file in binary mode, or set the attachment content to text."); }
            }
            else bytes = Encoding.UTF8.GetBytes(m.Content);
            body.Attachments.Add(name, bytes);
        }
        else text = string.IsNullOrEmpty(cfg.Get("body")) ? m.Content : Templates.Render(cfg.Get("body"), m, channel).Replace("{{content}}", m.Content);
        if (html) body.HtmlBody = text; else body.TextBody = text;
        msg.Body = body.ToMessageBody();
        return msg;
    }
    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}
// ---------------- DICOM ----------------

/// <summary>DICOM Storage SCP. Each received instance becomes one message: a Part-10 file as base64 plus readable metadata in the source map.</summary>
public sealed class DicomSource(ConnectorContext ctx) : ISourceConnector
{
    private IDicomServer? _server;

    public Task StartAsync(MessageSink sink, CancellationToken ct)
    {
        var state = new DicomHandlerState(sink, ctx);
        _server = DicomServerFactory.Create<NexStoreScp>(ctx.Config.GetInt("port", 11112), userState: state);
        if (_server.Exception is { } ex) throw new InvalidOperationException("DICOM listener could not start: " + ex.Message, ex);
        return Task.CompletedTask;
    }

    public ValueTask DisposeAsync()
    {
        _server?.Dispose();
        return ValueTask.CompletedTask;
    }
}

public sealed record DicomHandlerState(MessageSink Sink, ConnectorContext Ctx);

public sealed class NexStoreScp(INetworkStream stream, Encoding fallbackEncoding, ILogger log, DicomServiceDependencies deps)
    : DicomService(stream, fallbackEncoding, log, deps), IDicomServiceProvider, IDicomCStoreProvider, IDicomCEchoProvider
{
    public Task OnReceiveAssociationRequestAsync(DicomAssociation association)
    {
        foreach (var pc in association.PresentationContexts)
        {
            if (pc.AbstractSyntax == DicomUID.Verification)
                pc.AcceptTransferSyntaxes(DicomTransferSyntax.ExplicitVRLittleEndian, DicomTransferSyntax.ImplicitVRLittleEndian);
            else if (pc.AbstractSyntax.StorageCategory != DicomStorageCategory.None)
                pc.AcceptTransferSyntaxes(DicomTransferSyntax.ExplicitVRLittleEndian, DicomTransferSyntax.ImplicitVRLittleEndian, DicomTransferSyntax.ExplicitVRBigEndian);
            else pc.SetResult(DicomPresentationContextResult.RejectAbstractSyntaxNotSupported);
        }
        return SendAssociationAcceptAsync(association);
    }

    public Task OnReceiveAssociationReleaseRequestAsync() => SendAssociationReleaseResponseAsync();
    public void OnReceiveAbort(DicomAbortSource source, DicomAbortReason reason) { }
    public void OnConnectionClosed(Exception? exception) { }
    public Task OnCStoreRequestExceptionAsync(string tempFileName, Exception e) => Task.CompletedTask;
    public Task<DicomCEchoResponse> OnCEchoRequestAsync(DicomCEchoRequest request) => Task.FromResult(new DicomCEchoResponse(request, DicomStatus.Success));

    public async Task<DicomCStoreResponse> OnCStoreRequestAsync(DicomCStoreRequest request)
    {
        if (UserState is not DicomHandlerState state) return new DicomCStoreResponse(request, DicomStatus.ProcessingFailure);
        try
        {
            var file = new DicomFile(request.Dataset);
            using var ms = new MemoryStream();
            await file.SaveAsync(ms);
            if (ms.Length > state.Ctx.Options.MaxMessageBytes) return new DicomCStoreResponse(request, DicomStatus.ResourceLimitation);
            var ds = request.Dataset;
            string G(DicomTag t) => ds.TryGetString(t, out var s) ? s : "";
            var map = new Dictionary<string, string>
            {
                ["source"] = "dicom", ["callingAE"] = Association.CallingAE, ["calledAE"] = Association.CalledAE,
                ["sopClassUid"] = request.SOPClassUID.UID, ["sopInstanceUid"] = G(DicomTag.SOPInstanceUID),
                ["patientId"] = G(DicomTag.PatientID), ["studyInstanceUid"] = G(DicomTag.StudyInstanceUID), ["modality"] = G(DicomTag.Modality),
                ["filename"] = G(DicomTag.SOPInstanceUID) + ".dcm"
            };
            var res = await state.Sink(new InboundMessage(Convert.ToBase64String(ms.ToArray()), map, G(DicomTag.SOPInstanceUID)), CancellationToken.None);
            return new DicomCStoreResponse(request, res.Failed ? DicomStatus.ProcessingFailure : DicomStatus.Success);
        }
        catch (Exception)
        {
            return new DicomCStoreResponse(request, DicomStatus.ProcessingFailure);
        }
    }
}
public sealed class DicomDestination(ConnectorContext ctx) : IDestinationConnector
{
    public async Task SendAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = ctx.Config;
        var host = cfg.Require("host");
        await NetworkGuard.EnsureAllowedAsync(host, ctx.Options, ct);
        var bytes = Convert.FromBase64String(m.Content);
        using var ms = new MemoryStream(bytes);
        var file = await DicomFile.OpenAsync(ms);
        var client = DicomClientFactory.Create(host, cfg.GetInt("port", 104), false, cfg.Get("callingAE", "NEXBRIDGE"), cfg.Get("calledAE", "ANY-SCP"));
        DicomStatus? status = null;
        var request = new DicomCStoreRequest(file) { OnResponseReceived = (_, r) => status = r.Status };
        await client.AddRequestAsync(request);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(cfg.GetInt("timeoutSeconds", 60)));
        await client.SendAsync(timeout.Token);
        if (status is null || status.State != DicomState.Success) throw new IOException($"DICOM receiver rejected the image: {status?.ToString() ?? "no response"}.");
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

/// <summary>
/// Sends FHIR resources to a FHIR server. A Bundle of type transaction or batch is posted to the base address;
/// any other resource is created (POST) or, when it has an id, updated (PUT). Failures include the server's OperationOutcome text.
/// </summary>
public sealed class FhirDestination : IResponseDestination
{
    private readonly ConnectorContext _ctx;
    private readonly HttpClient _http;
    public FhirDestination(ConnectorContext ctx) { _ctx = ctx; _http = SafeHttp.Create(ctx.Options, ctx.Config.GetInt("timeoutSeconds", 60), ctx.Config); }

    public Task SendAsync(OutboundMessage m, CancellationToken ct) => SendForResponseAsync(m, ct);

    public async Task<string?> SendForResponseAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = _ctx.Config;
        var baseUrl = Templates.Render(cfg.Require("baseUrl"), m, _ctx.ChannelName).TrimEnd('/');
        if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var b) || (b.Scheme != "http" && b.Scheme != "https")) throw new ArgumentException("The FHIR server address must be an http(s) URL.");
        JsonNode? res;
        try { res = JsonNode.Parse(m.Content); }
        catch (JsonException) { throw new ArgumentException("The message is not valid JSON, so it cannot be sent as a FHIR resource."); }
        var type = res?["resourceType"]?.ToString();
        if (string.IsNullOrEmpty(type)) throw new ArgumentException("The message has no resourceType, so it is not a FHIR resource.");
        var id = res?["id"]?.ToString();
        var isBundleCall = type == "Bundle" && res?["type"]?.ToString() is "transaction" or "batch";
        var (method, url) = isBundleCall ? (HttpMethod.Post, baseUrl) : !string.IsNullOrEmpty(id) && cfg.Get("update", "true") != "false" ? (HttpMethod.Put, $"{baseUrl}/{type}/{Uri.EscapeDataString(id)}") : (HttpMethod.Post, $"{baseUrl}/{type}");
        using var req = new HttpRequestMessage(method, url) { Content = new StringContent(m.Content, Encoding.UTF8) };
        req.Content.Headers.ContentType = MediaTypeHeaderValue.Parse("application/fhir+json; charset=utf-8");
        req.Headers.Accept.ParseAdd("application/fhir+json");
        SafeHttp.Auth(req, cfg);
        using var resp = await _http.SendAsync(req, ct);
        var text = await resp.Content.ReadAsStringAsync(ct);
        if (resp.IsSuccessStatusCode) return text;
        string detail = text.Length > 300 ? text[..300] : text;
        try
        {
            var outcome = JsonNode.Parse(text);
            if (outcome?["resourceType"]?.ToString() == "OperationOutcome")
                detail = string.Join("; ", (outcome["issue"] as JsonArray ?? []).Select(i => $"{i?["severity"]}: {i?["diagnostics"] ?? i?["details"]?["text"] ?? i?["code"]}"));
        }
        catch (JsonException) { }
        throw new HttpRequestException($"The FHIR server answered HTTP {(int)resp.StatusCode}: {detail}");
    }

    public ValueTask DisposeAsync() { _http.Dispose(); return ValueTask.CompletedTask; }
}
/// <summary>Large message bodies in S3 (gzip). Configure a lifecycle rule on the bucket to expire old objects.</summary>
public sealed class S3BlobStore(string bucket, string region) : global::Engine.Data.IBlobStore
{
    private readonly AmazonS3Client _s3 = new(new AmazonS3Config { RegionEndpoint = Amazon.RegionEndpoint.GetBySystemName(region) });
    public async Task<string> PutAsync(Guid tenantId, string text, CancellationToken ct)
    {
        var key = $"{tenantId:N}/{DateTime.UtcNow:yyyy/MM/dd}/{Guid.NewGuid():N}.gz";
        using var ms = new MemoryStream();
        await using (var gz = new System.IO.Compression.GZipStream(ms, System.IO.Compression.CompressionLevel.Fastest, leaveOpen: true))
        await using (var w = new StreamWriter(gz, new UTF8Encoding(false)))
            await w.WriteAsync(text.AsMemory(), ct);
        ms.Position = 0;
        await _s3.PutObjectAsync(new PutObjectRequest { BucketName = bucket, Key = key, InputStream = ms, ServerSideEncryptionMethod = ServerSideEncryptionMethod.AES256 }, ct);
        return key;
    }
    public async Task<string> GetAsync(Guid tenantId, string key, CancellationToken ct)
    {
        if (!key.StartsWith(tenantId.ToString("N") + "/", StringComparison.Ordinal)) throw new UnauthorizedAccessException("Not this tenant's message body.");
        using var resp = await _s3.GetObjectAsync(bucket, key, ct);
        await using var gz = new System.IO.Compression.GZipStream(resp.ResponseStream, System.IO.Compression.CompressionMode.Decompress);
        using var r = new StreamReader(gz, Encoding.UTF8);
        return await r.ReadToEndAsync(ct);
    }
    // old objects are removed by the bucket's lifecycle rule
    public Task<int> PruneAsync(int olderThanDays, CancellationToken ct) => Task.FromResult(0);
}