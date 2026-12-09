using System.Net;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Confluent.Kafka;
using Engine.Core;
using Microsoft.Extensions.Logging;
using System.Data.Common;
using Npgsql;

namespace Engine.Runtime.Connectors;

/// <summary>Passive source. The API endpoint POST /ingest/{channelId} hands messages to it.</summary>
public sealed class HttpSource(ConnectorContext ctx) : ISourceConnector
{
    private MessageSink? _sink;
    public Task StartAsync(MessageSink sink, CancellationToken ct) { _sink = sink; return Task.CompletedTask; }

    public bool CheckKey(string? presented)
    {
        var expected = ctx.Config.Get("apiKey");
        if (string.IsNullOrEmpty(expected) || string.IsNullOrEmpty(presented)) return false;
        var a = SHA256.HashData(Encoding.UTF8.GetBytes(expected));
        var b = SHA256.HashData(Encoding.UTF8.GetBytes(presented));
        return CryptographicOperations.FixedTimeEquals(a, b);
    }

    public bool RequiresClientCertificate => ctx.Config.Get("requireClientCertificate").Equals("true", StringComparison.OrdinalIgnoreCase);
    /// <summary>Inbound mutual TLS: why the caller's certificate is refused, or null.</summary>
    public string? ClientCertificateProblem(System.Security.Cryptography.X509Certificates.X509Certificate2? cert) => Tls.CheckClient(cert, ctx.Config);

    public Task<SinkResult> ReceiveAsync(InboundMessage m, CancellationToken ct)
        => _sink is null ? throw new InvalidOperationException("Channel is not started.") : _sink(m, ct);

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

public sealed class HttpDestination : IResponseDestination
{
    private readonly ConnectorContext _ctx;
    private readonly HttpClient _http;

    public HttpDestination(ConnectorContext ctx)
    {
        _ctx = ctx;
        var handler = new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            ConnectTimeout = TimeSpan.FromSeconds(15),
            ConnectCallback = async (context, ct) =>
            {
                var host = context.DnsEndPoint.Host;
                await NetworkGuard.EnsureAllowedAsync(host, ctx.Options, ct);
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
        Tls.Apply(handler, ctx.Config);
        _http = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(ctx.Config.GetInt("timeoutSeconds", 30)) };
    }

    public Task SendAsync(OutboundMessage m, CancellationToken ct) => SendForResponseAsync(m, ct);

    public async Task<string?> SendForResponseAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = _ctx.Config;
        var url = Templates.Render(cfg.Require("url"), m, _ctx.ChannelName);
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || (uri.Scheme != "http" && uri.Scheme != "https"))
            throw new ArgumentException("Destination url must be an absolute http(s) URL.");
        using var req = new HttpRequestMessage(new HttpMethod(cfg.Get("method", "POST").ToUpperInvariant()), uri);
        var contentType = cfg.Get("contentType", "text/plain");
        req.Content = new StringContent(m.Content, Encoding.UTF8);
        req.Content.Headers.ContentType = MediaTypeHeaderValue.Parse(contentType);
        foreach (var line in cfg.Get("headers").Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var i = line.IndexOf(':');
            if (i > 0) req.Headers.TryAddWithoutValidation(line[..i].Trim(), Templates.Render(line[(i + 1)..].Trim(), m, _ctx.ChannelName));
        }
        switch (cfg.Get("authType", "none").ToLowerInvariant())
        {
            case "basic":
                req.Headers.Authorization = new AuthenticationHeaderValue("Basic",
                    Convert.ToBase64String(Encoding.UTF8.GetBytes($"{cfg.Get("username")}:{cfg.Get("password")}")));
                break;
            case "bearer":
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cfg.Get("token"));
                break;
        }
        using var resp = await _http.SendAsync(req, ct);
        var body = await resp.Content.ReadAsStringAsync(ct);
        if (!resp.IsSuccessStatusCode)
            throw new HttpRequestException($"HTTP {(int)resp.StatusCode} from destination: {(body.Length > 300 ? body[..300] : body)}");
        return body;
    }

    public ValueTask DisposeAsync() { _http.Dispose(); return ValueTask.CompletedTask; }
}

public static class Mllp
{
    public const byte StartBlock = 0x0B, EndBlock = 0x1C, CarriageReturn = 0x0D;

    public static async Task<string?> ReadFrameAsync(Stream s, int maxBytes, CancellationToken ct)
    {
        var buf = new byte[4096];
        var ms = new MemoryStream();
        var started = false;
        while (true)
        {
            var n = await s.ReadAsync(buf, ct);
            if (n == 0) return null;
            for (var i = 0; i < n; i++)
            {
                var b = buf[i];
                if (!started) { if (b == StartBlock) started = true; continue; }
                if (b == EndBlock) { return Encoding.UTF8.GetString(ms.ToArray()); }
                if (b == CarriageReturn && ms.Length > 0 && i > 0 && buf[i - 1] == EndBlock) continue;
                ms.WriteByte(b);
                if (ms.Length > maxBytes) throw new InvalidDataException("MLLP frame too large.");
            }
        }
    }

    public static async Task WriteFrameAsync(Stream s, string message, CancellationToken ct)
    {
        var body = Encoding.UTF8.GetBytes(message);
        var frame = new byte[body.Length + 3];
        frame[0] = StartBlock;
        Buffer.BlockCopy(body, 0, frame, 1, body.Length);
        frame[^2] = EndBlock;
        frame[^1] = CarriageReturn;
        await s.WriteAsync(frame, ct);
        await s.FlushAsync(ct);
    }

    public static string BuildAck(string msg, string code, string? text)
    {
        var first = msg.Replace("\r\n", "\r").Replace('\n', '\r').Split('\r')[0];
        var sep = first.Length > 3 && first.StartsWith("MSH") ? first[3] : '|';
        var f = first.Split(sep);
        string F(int i) => i < f.Length ? f[i] : "";
        var version = F(11) is { Length: > 0 } v ? v : "2.5";
        var ts = DateTime.UtcNow.ToString("yyyyMMddHHmmss");
        var s = sep.ToString();
        return $"MSH{s}^~\\&{s}{F(5)}{s}{F(6)}{s}{F(3)}{s}{F(4)}{s}{ts}{s}{s}ACK{s}{Guid.NewGuid():N}{s}P{s}{version}\r" +
               $"MSA{s}{code}{s}{F(9)}{s}{text}\r";
    }

    public static string AckCode(string ack)
    {
        foreach (var seg in ack.Replace("\r\n", "\r").Replace('\n', '\r').Split('\r'))
            if (seg.StartsWith("MSA")) { var p = seg.Split(seg.Length > 3 ? seg[3] : '|'); return p.Length > 1 ? p[1] : ""; }
        return "";
    }
}

public sealed class MllpSource(ConnectorContext ctx) : ISourceConnector
{
    private TcpListener? _listener;
    private CancellationTokenSource? _cts;
    private Task? _accept;

    public Task StartAsync(MessageSink sink, CancellationToken ct)
    {
        var cfg = ctx.Config;
        var bind = IPAddress.Parse(cfg.Get("bindAddress", "0.0.0.0"));
        _listener = new TcpListener(bind, cfg.GetInt("port", 6661));
        _listener.Start();
        _cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var token = _cts.Token;
        _accept = Task.Run(async () =>
        {
            while (!token.IsCancellationRequested)
            {
                TcpClient client;
                try { client = await _listener.AcceptTcpClientAsync(token); }
                catch (OperationCanceledException) { break; }
                catch (Exception ex) { ctx.Logger.LogWarning(ex, "MLLP accept failed"); continue; }
                _ = Task.Run(() => HandleAsync(client, sink, token), token);
            }
        }, token);
        return Task.CompletedTask;
    }

    private async Task HandleAsync(TcpClient client, MessageSink sink, CancellationToken ct)
    {
        using (client)
        {
            try
            {
                var remote = client.Client.RemoteEndPoint?.ToString() ?? "";
                Stream stream = client.GetStream();
                if (ctx.Config.Get("tls").Equals("true", StringComparison.OrdinalIgnoreCase))
                {
                    var serverCert = ctx.Config.Get("clientCertificate") is { Length: > 0 } pfx ? Tls.LoadPfxForServer(pfx, ctx.Config.Get("clientCertificatePassword"))
                        : throw new InvalidOperationException("MLLP with TLS needs a server certificate (Server certificate from the store).");
                    var ssl = new System.Net.Security.SslStream(stream, false, (_, _, _, _) => true);   // the client certificate is checked below
                    stream = ssl;
                    var require = ctx.Config.Get("requireClientCertificate").Equals("true", StringComparison.OrdinalIgnoreCase);
                    using (var hs = CancellationTokenSource.CreateLinkedTokenSource(ct))
                    {
                        hs.CancelAfter(TimeSpan.FromSeconds(30));
                        await ssl.AuthenticateAsServerAsync(new System.Net.Security.SslServerAuthenticationOptions { ServerCertificate = serverCert, ClientCertificateRequired = require, CertificateRevocationCheckMode = System.Security.Cryptography.X509Certificates.X509RevocationMode.NoCheck }, hs.Token);
                    }
                    var peer = ssl.RemoteCertificate is null ? null : ssl.RemoteCertificate as System.Security.Cryptography.X509Certificates.X509Certificate2 ?? System.Security.Cryptography.X509Certificates.X509CertificateLoader.LoadCertificate(ssl.RemoteCertificate.GetRawCertData());
                    if (Tls.CheckClient(peer, ctx.Config) is { } why)
                    {
                        ctx.Logger.LogWarning("MLLP connection from {Remote} to channel {Channel} refused: {Reason}", remote, ctx.ChannelName, why);
                        return;
                    }
                }
                else if (ctx.Config.Get("requireClientCertificate").Equals("true", StringComparison.OrdinalIgnoreCase))
                {
                    ctx.Logger.LogWarning("MLLP connection from {Remote} to channel {Channel} refused: client certificates need TLS switched on", remote, ctx.ChannelName);
                    return;
                }
                while (!ct.IsCancellationRequested)
                {
                    var frame = await Mllp.ReadFrameAsync(stream, ctx.Options.MaxMessageBytes, ct);
                    if (frame is null) break;
                    string ack;
                    try
                    {
                        var res = await sink(new InboundMessage(frame, new Dictionary<string, string> { ["remoteAddress"] = remote, ["source"] = "mllp" }), ct);
                        // respond from a destination: the downstream system's ACK goes back to the sender
                        ack = res.ResponseFailed ? Mllp.BuildAck(frame, "AE", (res.Response ?? "The destination did not answer").Replace('|', ' ').Replace('\r', ' '))
                            : res.Response is { Length: > 0 } r && r.StartsWith("MSH") ? r
                            : res.Failed ? Mllp.BuildAck(frame, "AE", "Processing error") : Mllp.BuildAck(frame, "AA", null);
                    }
                    catch (Exception ex) when (ex is not OperationCanceledException)
                    {
                        ctx.Logger.LogError(ex, "MLLP processing failed");
                        ack = Mllp.BuildAck(frame, "AR", "Internal error");
                    }
                    await Mllp.WriteFrameAsync(stream, ack, ct);
                }
            }
            catch (OperationCanceledException) { }
            catch (Exception ex) { ctx.Logger.LogDebug(ex, "MLLP connection ended"); }
        }
    }

    public async ValueTask DisposeAsync()
    {
        _cts?.Cancel();
        _listener?.Stop();
        if (_accept is not null) { try { await _accept; } catch { /* stopping */ } }
        _cts?.Dispose();
    }
}

public sealed class MllpDestination(ConnectorContext ctx) : IResponseDestination
{
    public Task SendAsync(OutboundMessage m, CancellationToken ct) => SendForResponseAsync(m, ct);

    public async Task<string?> SendForResponseAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = ctx.Config;
        var host = cfg.Require("host");
        await NetworkGuard.EnsureAllowedAsync(host, ctx.Options, ct);
        using var client = new TcpClient();
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(cfg.GetInt("timeoutSeconds", 30)));
        await client.ConnectAsync(host, cfg.GetInt("port", 2575), timeout.Token);
        var stream = client.GetStream();
        await Mllp.WriteFrameAsync(stream, m.Content.Replace("\r\n", "\r").Replace('\n', '\r'), timeout.Token);
        if (!cfg.GetBool("waitForAck", true)) return null;
        var ack = await Mllp.ReadFrameAsync(stream, 1024 * 1024, timeout.Token) ?? throw new IOException("Connection closed before ACK.");
        var code = Mllp.AckCode(ack);
        if (code is not ("AA" or "CA")) throw new IOException($"Receiver rejected message with ACK code '{code}'.");
        return ack;
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

internal static class KafkaCfg
{
    public static T Apply<T>(T c, ConnectorConfig cfg) where T : ClientConfig
    {
        c.BootstrapServers = cfg.Require("bootstrapServers");
        var user = cfg.Get("username");
        if (!string.IsNullOrEmpty(user))
        {
            c.SecurityProtocol = SecurityProtocol.SaslSsl;
            c.SaslMechanism = SaslMechanism.Plain;
            c.SaslUsername = user;
            c.SaslPassword = cfg.Get("password");
        }
        return c;
    }
}

public sealed class KafkaSource(ConnectorContext ctx) : ISourceConnector
{
    private CancellationTokenSource? _cts;
    private Task? _loop;

    public Task StartAsync(MessageSink sink, CancellationToken ct)
    {
        var cfg = ctx.Config;
        var topic = cfg.Require("topic");
        var conf = KafkaCfg.Apply(new ConsumerConfig
        {
            GroupId = cfg.Get("groupId", $"nexbridge-{ctx.ChannelId:N}"),
            EnableAutoCommit = false,
            AutoOffsetReset = cfg.Get("offsetReset", "earliest").Equals("latest", StringComparison.OrdinalIgnoreCase) ? AutoOffsetReset.Latest : AutoOffsetReset.Earliest
        }, cfg);
        _cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var token = _cts.Token;
        _loop = Task.Run(async () =>
        {
            using var consumer = new ConsumerBuilder<string, string>(conf).Build();
            consumer.Subscribe(topic);
            try
            {
                while (!token.IsCancellationRequested)
                {
                    ConsumeResult<string, string>? r = null;
                    try
                    {
                        r = consumer.Consume(TimeSpan.FromSeconds(1));
                        if (r?.Message is null) continue;
                        var map = new Dictionary<string, string>
                        {
                            ["source"] = "kafka", ["topic"] = r.Topic, ["partition"] = r.Partition.Value.ToString(),
                            ["offset"] = r.Offset.Value.ToString(), ["key"] = r.Message.Key ?? ""
                        };
                        await sink(new InboundMessage(r.Message.Value ?? "", map, r.Message.Key), token);
                        consumer.Commit(r);
                    }
                    catch (OperationCanceledException) { break; }
                    catch (Exception ex)
                    {
                        ctx.Logger.LogWarning(ex, "Kafka consume failed, will retry");
                        if (r is not null) { try { consumer.Seek(r.TopicPartitionOffset); } catch { /* ignore */ } }
                        try { await Task.Delay(TimeSpan.FromSeconds(5), token); } catch (OperationCanceledException) { break; }
                    }
                }
            }
            finally { consumer.Close(); }
        }, token);
        return Task.CompletedTask;
    }

    public async ValueTask DisposeAsync()
    {
        _cts?.Cancel();
        if (_loop is not null) { try { await _loop; } catch { /* stopping */ } }
        _cts?.Dispose();
    }
}

public sealed class KafkaDestination : IDestinationConnector
{
    private readonly ConnectorContext _ctx;
    private readonly IProducer<string, string> _producer;

    public KafkaDestination(ConnectorContext ctx)
    {
        _ctx = ctx;
        var conf = KafkaCfg.Apply(new ProducerConfig { Acks = Acks.All, EnableIdempotence = true, MessageTimeoutMs = 30000 }, ctx.Config);
        _producer = new ProducerBuilder<string, string>(conf).Build();
    }

    public async Task SendAsync(OutboundMessage m, CancellationToken ct)
    {
        var topic = Templates.Render(_ctx.Config.Require("topic"), m, _ctx.ChannelName);
        var key = Templates.Render(_ctx.Config.Get("key", "{{messageId}}"), m, _ctx.ChannelName);
        await _producer.ProduceAsync(topic, new Message<string, string> { Key = key, Value = m.Content }, ct);
    }

    public ValueTask DisposeAsync() { _producer.Flush(TimeSpan.FromSeconds(5)); _producer.Dispose(); return ValueTask.CompletedTask; }
}

/// <summary>Opens a connection for the chosen database product. PostgreSQL and Microsoft SQL Server are supported.</summary>
internal static class Db
{
    /// <summary>postgres, sqlserver, mysql (also MariaDB) or oracle.</summary>
    public static string Kind(ConnectorConfig cfg) => cfg.Get("dbType", "postgres").ToLowerInvariant() switch
    {
        "sqlserver" or "mssql" => "sqlserver",
        "mysql" or "mariadb" => "mysql",
        "oracle" => "oracle",
        _ => "postgres"
    };

    public static async Task<DbConnection> OpenAsync(ConnectorConfig cfg, EngineOptions o, CancellationToken ct)
    {
        var cs = cfg.Require("connectionString");
        var kind = Kind(cfg);
        // a JDBC address (as Mirth stores it, often in a configuration value) with the user and password from the connector
        if (cs.TrimStart().StartsWith("jdbc:", StringComparison.OrdinalIgnoreCase))
            (kind, cs) = global::Engine.Runtime.Scripting.Jdbc.ToConnectionString(cfg.Get("driver"), cs.Trim(), cfg.Get("username"), cfg.Get("password"));
        string[] hosts;
        DbConnection conn;
        switch (kind)
        {
            case "sqlserver":
            {
                var b = new Microsoft.Data.SqlClient.SqlConnectionStringBuilder(cs);
                // "tcp:server,1433" and "server\instance" both reduce to the host name
                hosts = [b.DataSource.Replace("tcp:", "").Split(',')[0].Split('\\')[0]];
                conn = new Microsoft.Data.SqlClient.SqlConnection(cs);
                break;
            }
            case "mysql":
            {
                var b = new MySqlConnector.MySqlConnectionStringBuilder(cs);
                hosts = b.Server.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                conn = new MySqlConnector.MySqlConnection(cs);
                break;
            }
            case "oracle":
            {
                var b = new Oracle.ManagedDataAccess.Client.OracleConnectionStringBuilder(cs);
                // Data Source is host[:port]/service or a full descriptor with HOST=...
                var ds = b.DataSource ?? "";
                var m = System.Text.RegularExpressions.Regex.Matches(ds, @"HOST\s*=\s*([^)\s]+)", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                hosts = m.Count > 0 ? m.Select(x => x.Groups[1].Value).ToArray() : [ds.TrimStart('/').Split('/')[0].Split(':')[0]];
                conn = new Oracle.ManagedDataAccess.Client.OracleConnection(cs);
                break;
            }
            default:
            {
                var b = new NpgsqlConnectionStringBuilder(cs);
                hosts = (b.Host ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                conn = new NpgsqlConnection(cs);
                break;
            }
        }
        try
        {
            foreach (var h in hosts.Where(h => h.Length > 0)) await NetworkGuard.EnsureAllowedAsync(h, o, ct);
            await conn.OpenAsync(ct);
            return conn;
        }
        catch { await conn.DisposeAsync(); throw; }
    }

    /// <summary>A command for SQL written with @name parameters; Oracle gets :name, which is what it understands.</summary>
    public static DbCommand Command(DbConnection conn, string sql, int timeoutSeconds = 60)
    {
        var cmd = conn.CreateCommand();
        cmd.CommandTimeout = timeoutSeconds;
        if (conn is Oracle.ManagedDataAccess.Client.OracleConnection)
        {
            ((Oracle.ManagedDataAccess.Client.OracleCommand)cmd).BindByName = true;
            sql = System.Text.RegularExpressions.Regex.Replace(sql, @"'(?:[^']|'')*'|@(\w+)", x => x.Groups[1].Success ? ":" + x.Groups[1].Value : x.Value);
        }
        cmd.CommandText = sql;
        return cmd;
    }

    /// <summary>A query that only checks the connection works.</summary>
    public static string PingSql(DbConnection conn) => conn is Oracle.ManagedDataAccess.Client.OracleConnection ? "select 1 from dual" : "select 1";

    public static void AddParam(DbCommand cmd, string name, object? value)
    {
        var p = cmd.CreateParameter();
        p.ParameterName = name;
        // Oracle has no uuid type: ids are bound as text there
        p.Value = value is Guid g && cmd is Oracle.ManagedDataAccess.Client.OracleCommand ? g.ToString() : value ?? DBNull.Value;
        cmd.Parameters.Add(p);
    }
}public sealed class DbSource(ConnectorContext ctx) : PollingSource(ctx)
{
    protected override async Task PollAsync(MessageSink sink, CancellationToken ct)
    {
        var cfg = Ctx.Config;
        await using var conn = await Db.OpenAsync(cfg, Ctx.Options, ct);
        var rows = new List<Dictionary<string, object?>>();
        await using (var cmd = Db.Command(conn, cfg.Require("query")))
        {
            await using var r = await cmd.ExecuteReaderAsync(ct);
            while (await r.ReadAsync(ct) && rows.Count < 500)
            {
                var row = new Dictionary<string, object?>();
                for (var i = 0; i < r.FieldCount; i++) row[r.GetName(i)] = r.IsDBNull(i) ? null : r.GetValue(i);
                rows.Add(row);
            }
        }
        var update = cfg.Get("updateStatement");
        foreach (var row in rows)
        {
            await sink(new InboundMessage(JsonSerializer.Serialize(row), new Dictionary<string, string> { ["source"] = "db" }), ct);
            if (string.IsNullOrWhiteSpace(update)) continue;
            await using var up = Db.Command(conn, update);
            foreach (var (k, v) in row)
                if (update.Contains("@" + k, StringComparison.OrdinalIgnoreCase)) Db.AddParam(up, k, v);
            await up.ExecuteNonQueryAsync(ct);
        }
    }
}

public sealed class DbDestination(ConnectorContext ctx) : IDestinationConnector
{
    public async Task SendAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = ctx.Config;
        var sql = cfg.Require("statement");
        await using var conn = await Db.OpenAsync(cfg, ctx.Options, ct);
        await using var cmd = Db.Command(conn, sql);
        void Add(string name, object? v) { if (sql.Contains("@" + name, StringComparison.OrdinalIgnoreCase)) Db.AddParam(cmd, name, v); }
        Add("msg", m.Content);
        Add("messageId", m.MessageId);
        Add("channel", ctx.ChannelName);
        foreach (var (k, v) in m.ChannelMap) Add("map_" + k, v);
        foreach (var (k, v) in m.SourceMap) Add("source_" + k, v);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

/// <summary>Calls a SOAP web service. A plain XML body is wrapped in an envelope; a complete envelope is sent as it is. A SOAP fault makes the delivery fail and retry.</summary>
public sealed class SoapDestination : IResponseDestination
{
    private readonly ConnectorContext _ctx;
    private readonly HttpClient _http;
    public SoapDestination(ConnectorContext ctx) { _ctx = ctx; _http = SafeHttp.Create(ctx.Options, ctx.Config.GetInt("timeoutSeconds", 60), ctx.Config); }

    public Task SendAsync(OutboundMessage m, CancellationToken ct) => SendForResponseAsync(m, ct);

    public async Task<string?> SendForResponseAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = _ctx.Config;
        var url = Templates.Render(cfg.Require("url"), m, _ctx.ChannelName);
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || (uri.Scheme != "http" && uri.Scheme != "https")) throw new ArgumentException("The service address must be an http(s) URL.");
        var v12 = cfg.Get("soapVersion", "1.1") == "1.2";
        var ns = v12 ? "http://www.w3.org/2003/05/soap-envelope" : "http://schemas.xmlsoap.org/soap/envelope/";
        var body = m.Content.TrimStart();
        if (body.StartsWith("<?xml")) body = body[(body.IndexOf("?>") + 2)..].TrimStart();
        var isEnvelope = System.Text.RegularExpressions.Regex.IsMatch(body, @"^<\s*(\w+:)?Envelope\b");
        var xml = isEnvelope ? m.Content : $"<soap:Envelope xmlns:soap=\"{ns}\"><soap:Body>{body}</soap:Body></soap:Envelope>";
        using var req = new HttpRequestMessage(HttpMethod.Post, uri) { Content = new StringContent(xml, Encoding.UTF8) };
        var action = Templates.Render(cfg.Get("soapAction"), m, _ctx.ChannelName);
        if (v12) req.Content.Headers.ContentType = MediaTypeHeaderValue.Parse("application/soap+xml; charset=utf-8" + (action.Length > 0 ? $"; action=\"{action}\"" : ""));
        else { req.Content.Headers.ContentType = MediaTypeHeaderValue.Parse("text/xml; charset=utf-8"); req.Headers.TryAddWithoutValidation("SOAPAction", $"\"{action}\""); }
        SafeHttp.Auth(req, cfg);
        using var resp = await _http.SendAsync(req, ct);
        var text = await resp.Content.ReadAsStringAsync(ct);
        var fault = System.Text.RegularExpressions.Regex.Match(text, @"<(?:\w+:)?(?:faultstring|Text)[^>]*>(?<m>[^<]*)<");
        if (System.Text.RegularExpressions.Regex.IsMatch(text, @"<(?:\w+:)?Fault\b"))
            throw new HttpRequestException("The web service returned a SOAP fault: " + (fault.Success ? fault.Groups["m"].Value : "no details"));
        if (!resp.IsSuccessStatusCode) throw new HttpRequestException($"HTTP {(int)resp.StatusCode} from the web service: {(text.Length > 300 ? text[..300] : text)}");
        // the response is the content of the SOAP Body unless the whole envelope is wanted
        if (cfg.GetBool("responseEnvelope", false)) return text;
        try { return global::Engine.Runtime.Connectors.SoapBody.Of(text); } catch (System.Xml.XmlException) { return text; }
    }

    public ValueTask DisposeAsync() { _http.Dispose(); return ValueTask.CompletedTask; }
}
public sealed class ChannelDestination(ConnectorContext ctx) : IResponseDestination
{
    public Task SendAsync(OutboundMessage m, CancellationToken ct) => SendForResponseAsync(m, ct);

    /// <summary>The response is the other channel's own response (when it responds from a destination) or its message id and status.</summary>
    public async Task<string?> SendForResponseAsync(OutboundMessage m, CancellationToken ct)
    {
        var target = ctx.Config.Get("targetChannel");
        // Mirth's "None": the destination sends nothing itself; its scripts route with router.routeMessage
        if (string.IsNullOrWhiteSpace(target)) return null;
        if (target.Equals(ctx.ChannelName, StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("A Channel Writer cannot send to its own channel.");
        var map = new Dictionary<string, string>
        {
            ["source"] = "channel", ["sourceChannel"] = ctx.ChannelName, ["sourceChannelId"] = ctx.ChannelId.ToString(), ["sourceMessageId"] = m.MessageId.ToString()
        };
        // Mirth passes the channel map on; here it arrives as map.<key> in the receiving channel's source map
        if (ctx.Config.GetBool("passMaps", true)) foreach (var (k, v) in m.ChannelMap) map["map." + k] = v;
        var tpl = ctx.Config.Get("template");
        var content = string.IsNullOrWhiteSpace(tpl) ? m.Content : Templates.Render(tpl.Replace("{{content}}", m.Content), m, ctx.ChannelName);
        var res = await ctx.Router.SubmitAsync(ctx.TenantId, target, new InboundMessage(content, map, m.MessageId.ToString()), ct);
        if (res.Failed) throw new InvalidOperationException($"Target channel '{target}' failed: {res.Error}");
        return res.Response ?? JsonSerializer.Serialize(new { messageId = res.MessageId, status = res.Status });
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

/// <summary>Channel Reader: receives messages other channels send with "Another channel" or router.routeMessage. Starts nothing of its own.</summary>
public sealed class ChannelSource(ConnectorContext ctx) : ISourceConnector
{
    public Task StartAsync(MessageSink sink, CancellationToken ct) => Task.CompletedTask;
    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

/// <summary>Delivers nothing. The destination's transformer script does the work (for example calling router.routeMessage).</summary>
public sealed class ScriptDestination(ConnectorContext ctx) : IDestinationConnector
{
    public Task SendAsync(OutboundMessage m, CancellationToken ct) => Task.CompletedTask;
    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}
/// <summary>JavaScript Reader: runs a script on the polling schedule; each value it returns becomes a message.</summary>
public sealed class ScriptSource(ConnectorContext ctx, Func<CancellationToken, Task<List<string>>> read) : PollingSource(ctx)
{
    protected override async Task PollAsync(MessageSink sink, CancellationToken ct)
    {
        var items = await read(ct);
        foreach (var text in items)
            await sink(new InboundMessage(text, new Dictionary<string, string> { ["source"] = "script" }), ct);
    }
}