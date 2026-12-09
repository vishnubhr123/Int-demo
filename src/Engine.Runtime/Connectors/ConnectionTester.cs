using System.Diagnostics;
using System.Net.Sockets;
using Amazon.S3;
using Amazon.S3.Model;
using Confluent.Kafka;
using Engine.Core;
using FellowOakDicom.Network;
using FellowOakDicom.Network.Client;
using FluentFTP;
using MailKit.Net.Smtp;
using MailKit.Security;
using Renci.SshNet;
namespace Engine.Runtime.Connectors;

public sealed record ConnectionTestResult(bool Ok, string Message, long Milliseconds, List<string> Steps);

/// <summary>
/// Checks that a connector can reach its system with the settings entered, before a channel is switched on.
/// Never sends business data. Outbound targets go through the same network guard as real traffic.
/// </summary>
public static class ConnectionTester
{
    public static async Task<ConnectionTestResult> TestAsync(ConnectorConfig cfg, EngineOptions o, CancellationToken ct, Guid? tenantId = null, string role = "destination")
    {
        var steps = new List<string>();
        var sw = Stopwatch.StartNew();
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(20));
        try
        {
            var type = (cfg.Type ?? "").ToLowerInvariant();
            var listener = role == "source" && type is "http" or "soap" or "fhir" or "mllp" or "dicom" or "astm" or "as2";
            var msg = listener ? await Listener(type, cfg, steps, cts.Token) : type switch
            {
                "sftp" => await Sftp(cfg, o, steps, cts.Token),
                "ftp" or "ftps" => await Ftp(cfg, o, steps, cts.Token),
                "http" or "api" or "soap" or "fhir" or "as2" => await Http(cfg, o, steps, cts.Token),
                "mllp" => await Tcp(cfg.Require("host"), cfg.GetInt("port", 2575), o, steps, cts.Token),
                "astm" => await Tcp(cfg.Require("host"), cfg.GetInt("port", 5000), o, steps, cts.Token),
                "serial" => SerialCheck(cfg, o, steps),
                "kafka" => await Kafka(cfg, o, steps, cts.Token),
                "db" or "postgres" => await Database(cfg, o, steps, cts.Token),
                "smtp" or "email" => await Smtp(cfg, o, steps, cts.Token),
                "s3" => await S3(cfg, steps, cts.Token),
                "dicom" or "dicom-qr" or "dicom-find" => await Dicom(cfg, o, steps, cts.Token),
                "jms" => await JmsCheck(cfg, o, steps, cts.Token),
                "imap" => await Imap(cfg, o, steps, cts.Token),
                "file" or "document" => Folder(cfg, o, tenantId, steps),
                "channel" or "script" => "Nothing to connect to.",
                var t => throw new ArgumentException($"There is no connection test for '{t}'.")
            };
            return new ConnectionTestResult(true, msg, sw.ElapsedMilliseconds, steps);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return new ConnectionTestResult(false, "No answer within 20 seconds. Check the address, the port and any firewall.", sw.ElapsedMilliseconds, steps);
        }
        catch (Exception ex)
        {
            return new ConnectionTestResult(false, Friendly(ex), sw.ElapsedMilliseconds, steps);
        }
    }

    private static string Friendly(Exception ex)
    {
        var e = ex is AggregateException a && a.InnerException is not null ? a.InnerException : ex;
        return e switch
        {
            SocketException s when s.SocketErrorCode == SocketError.ConnectionRefused => "Connection refused. The address is reachable but nothing is listening on that port.",
            SocketException s when s.SocketErrorCode is SocketError.HostNotFound or SocketError.NoData => "The host name was not found.",
            SocketException s => $"Network error: {s.SocketErrorCode}.",
            Renci.SshNet.Common.SshAuthenticationException => "The server refused the user name, password or key.",
            _ => e.Message
        };
    }

    private static async Task<string> Tcp(string host, int port, EngineOptions o, List<string> steps, CancellationToken ct)
    {
        await NetworkGuard.EnsureAllowedAsync(host, o, ct);
        steps.Add($"Address {host} is allowed");
        using var c = new TcpClient();
        await c.ConnectAsync(host, port, ct);
        steps.Add($"Connected to port {port}");
        return $"Connected to {host}:{port}.";
    }

    private static async Task<string> Sftp(ConnectorConfig cfg, EngineOptions o, List<string> steps, CancellationToken ct)
    {
        var host = cfg.Require("host"); var port = cfg.GetInt("port", 22); var user = cfg.Require("username");
        await NetworkGuard.EnsureAllowedAsync(host, o, ct);
        steps.Add("Address is allowed");
        var methods = new List<AuthenticationMethod>();
        if (cfg.Get("privateKey").Length > 0)
        {
            using var ms = new MemoryStream(System.Text.Encoding.UTF8.GetBytes(cfg.Get("privateKey")));
            var pass = cfg.Get("passphrase");
            methods.Add(new PrivateKeyAuthenticationMethod(user, string.IsNullOrEmpty(pass) ? new PrivateKeyFile(ms) : new PrivateKeyFile(ms, pass)));
        }
        if (cfg.Get("password").Length > 0) methods.Add(new PasswordAuthenticationMethod(user, cfg.Get("password")));
        if (methods.Count == 0) throw new ArgumentException("SFTP needs a password or a private key.");
        using var client = new SftpClient(new ConnectionInfo(host, port, user, methods.ToArray()) { Timeout = TimeSpan.FromSeconds(15) });
        await Task.Run(client.Connect, ct);
        steps.Add("Signed in");
        var dir = cfg.Get("remoteDirectory", ".");
        if (dir.Length == 0) dir = ".";
        var count = 0;
        await foreach (var _ in client.ListDirectoryAsync(dir, ct)) { if (++count >= 50) break; }
        steps.Add($"Opened folder '{dir}' ({count}{(count >= 50 ? "+" : "")} entries)");
        client.Disconnect();
        return $"Signed in to {host} and opened '{dir}'.";
    }

    private static async Task<string> Ftp(ConnectorConfig cfg, EngineOptions o, List<string> steps, CancellationToken ct)
    {
        var host = cfg.Require("host");
        await NetworkGuard.EnsureAllowedAsync(host, o, ct);
        steps.Add("Address is allowed");
        using var client = new AsyncFtpClient(host, cfg.Get("username", "anonymous"), cfg.Get("password"), cfg.GetInt("port", 21));
        client.Config.ConnectTimeout = 15000;
        client.Config.ValidateAnyCertificate = cfg.GetBool("acceptAnyCertificate", false);
        client.Config.EncryptionMode = cfg.Get("encryption", "none").ToLowerInvariant() switch
        {
            "explicit" or "tls" => FtpEncryptionMode.Explicit, "implicit" => FtpEncryptionMode.Implicit, _ => FtpEncryptionMode.None
        };
        await client.Connect(ct);
        steps.Add("Signed in");
        var dir = cfg.Get("remoteDirectory", "/");
        var items = await client.GetListing(dir.Length == 0 ? "/" : dir, ct);
        steps.Add($"Opened folder '{dir}' ({items.Length} entries)");
        await client.Disconnect(ct);
        return $"Signed in to {host} and opened '{dir}'.";
    }

    private static async Task<string> Http(ConnectorConfig cfg, EngineOptions o, List<string> steps, CancellationToken ct)
    {
        var url = cfg.Get("url");
        if (url.Length == 0) url = cfg.Get("baseUrl");
        if (!Uri.TryCreate(url.Replace("{{", "").Replace("}}", ""), UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
            throw new ArgumentException("Enter a full web address that starts with http:// or https://.");
        foreach (var line in Tls.Describe(cfg)) steps.Add(line);
        using var http = SafeHttp.Create(o, 15, cfg);
        using var req = new HttpRequestMessage(HttpMethod.Head, new Uri(uri.GetLeftPart(UriPartial.Path)));
        if (cfg.Get("token").Length > 0) req.Headers.TryAddWithoutValidation("Authorization", "Bearer " + cfg.Get("token"));
        else if (cfg.Get("username").Length > 0) req.Headers.TryAddWithoutValidation("Authorization", "Basic " + Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(cfg.Get("username") + ":" + cfg.Get("password"))));
        using var resp = await http.SendAsync(req, ct);
        var code = (int)resp.StatusCode;
        steps.Add($"The server answered with status {code}");
        // any answer proves the address works; 401 and 403 mean the server wants credentials
        return code switch
        {
            401 or 403 => $"The server is reachable but refused the credentials (status {code}).",
            405 or 404 => $"The server is reachable (status {code} for a test request).",
            >= 500 => $"The server is reachable but reports an error (status {code}).",
            _ => $"The server is reachable (status {code})."
        };
    }

    private static async Task<string> Kafka(ConnectorConfig cfg, EngineOptions o, List<string> steps, CancellationToken ct)
    {
        var servers = cfg.Require("bootstrapServers");
        foreach (var s in servers.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)) await NetworkGuard.EnsureAllowedAsync(s.Split(':')[0], o, ct);
        steps.Add("Addresses are allowed");
        return await Task.Run(() =>
        {
            using var admin = new AdminClientBuilder(KafkaCfg.Apply(new AdminClientConfig(), cfg)).Build();
            var md = admin.GetMetadata(TimeSpan.FromSeconds(10));
            steps.Add($"Cluster answered: {md.Brokers.Count} broker(s), {md.Topics.Count} topic(s)");
            var topic = cfg.Get("topic");
            if (topic.Length > 0 && md.Topics.All(t => t.Topic != topic)) return $"Connected, but topic '{topic}' does not exist yet.";
            return $"Connected to {md.Brokers.Count} broker(s).";
        }, ct);
    }

    private static async Task<string> Database(ConnectorConfig cfg, EngineOptions o, List<string> steps, CancellationToken ct)
    {
        await using var conn = await Db.OpenAsync(cfg, o, ct);
        steps.Add("Connected and signed in");
        await using var cmd = Db.Command(conn, Db.PingSql(conn), 10);
        await cmd.ExecuteScalarAsync(ct);
        steps.Add("A test query ran");
        return $"Connected to the {Db.Kind(cfg)} database.";
    }

    /// <summary>Listeners wait for partners to connect. The test checks the port can be opened here (or is already open, for a deployed channel).</summary>
    private static async Task<string> Listener(string type, ConnectorConfig cfg, List<string> steps, CancellationToken ct)
    {
        if (type is "fhir")
        {
            steps.Add("Resources arrive on the NexBridge web address; no extra port is needed");
            return "Partners send FHIR resources to /fhir/{channel id}/{type}; the CapabilityStatement is at /fhir/{channel id}/metadata.";
        }
        if (type is "http" or "soap")
        {
            steps.Add("Messages arrive on the NexBridge web address; no extra port is needed");
            return type == "soap" ? "Partners call /ws/{channel id} on this server (WSDL at ?wsdl). Nothing else to open." : "Partners POST to /ingest/{channel id} on this server. Nothing else to open.";
        }
        var port = cfg.GetInt("port", type == "mllp" ? 6661 : type == "astm" ? 5000 : 11112);
        if (port is < 1 or > 65535) throw new ArgumentException("The port must be between 1 and 65535.");
        var bind = System.Net.IPAddress.TryParse(cfg.Get("bindAddress", "0.0.0.0"), out var ip) ? ip : System.Net.IPAddress.Any;
        try
        {
            var l = new TcpListener(bind, port);
            l.Start(); l.Stop();
            steps.Add($"Port {port} is free on this server");
            return $"Port {port} can be opened. Partners connect to this server on port {port}.";
        }
        catch (SocketException s) when (s.SocketErrorCode == SocketError.AddressAlreadyInUse)
        {
            steps.Add($"Port {port} is already open");
            // a deployed channel holds its own port; confirm something answers there
            using var c = new TcpClient();
            await c.ConnectAsync(System.Net.IPAddress.Loopback, port, ct);
            steps.Add("A listener answers on it");
            return $"Port {port} is already listening (a deployed channel or another program). If this channel is not deployed yet, pick another port.";
        }
    }

    private static async Task<string> Imap(ConnectorConfig cfg, EngineOptions o, List<string> steps, CancellationToken ct)
    {
        using var client = await EmailSource.ConnectAsync(cfg, o, ct);
        steps.Add("Connected and signed in");
        var folder = await client.GetFolderAsync(cfg.Get("folder", "INBOX"), ct);
        await folder.OpenAsync(MailKit.FolderAccess.ReadOnly, ct);
        steps.Add($"Opened {folder.FullName}: {folder.Count} mail(s), {folder.Unread} unread");
        await client.DisconnectAsync(true, ct);
        return $"Signed in and opened {folder.FullName} ({folder.Count} mails).";
    }

    private static async Task<string> JmsCheck(ConnectorConfig cfg, EngineOptions o, List<string> steps, CancellationToken ct)
    {
        using var conn = await Jms.ConnectAsync(cfg, o, ct);
        steps.Add("Connected and signed in to the broker");
        using var session = await conn.CreateSessionAsync(Apache.NMS.AcknowledgementMode.AutoAcknowledge);
        steps.Add("Session opened");
        var name = cfg.Get("destinationName");
        if (name.Length == 0) return "Connected to the broker.";
        var dest = Jms.Destination(session, cfg);
        // a producer resolves the queue or topic without sending anything
        using var producer = await session.CreateProducerAsync(dest);
        steps.Add($"{(dest is Apache.NMS.ITopic ? "Topic" : "Queue")} '{name}' is available");
        return $"Connected to the broker and opened '{name}'.";
    }

    /// <summary>Local and mounted folders: the path must be inside the tenant's data root and the server must be able to write there.</summary>
    private static string SerialCheck(ConnectorConfig cfg, EngineOptions o, List<string> steps)
    {
        if (!o.AllowSerialPorts) throw new InvalidOperationException("Serial ports are switched off on this server (Engine:AllowSerialPorts).");
        var name = cfg.Require("portName");
        var ports = System.IO.Ports.SerialPort.GetPortNames();
        steps.Add(ports.Length == 0 ? "This server has no serial ports" : "Serial ports on this server: " + string.Join(", ", ports));
        if (!ports.Contains(name, StringComparer.OrdinalIgnoreCase)) throw new InvalidOperationException($"There is no port {name} on this server.");
        using var p = Serial.Open(cfg, o);
        steps.Add($"{name} opened at {p.BaudRate} baud");
        return $"Port {name} can be opened.";
    }

    private static string Folder(ConnectorConfig cfg, EngineOptions o, Guid? tenantId, List<string> steps)
    {
        var dir = cfg.Get("directory");
        if (dir.Length == 0) dir = cfg.Get("inputDirectory");
        if (dir.Length == 0) dir = cfg.Get("outputDirectory");
        if (dir.Length == 0) throw new ArgumentException("Enter a folder.");
        if (tenantId is not { } tenant) return "Local folders are checked when the channel is deployed.";
        var full = PathGuard.Resolve(o, tenant, dir);
        steps.Add("The folder is inside this tenant's data area");
        Directory.CreateDirectory(full);
        var probe = Path.Combine(full, ".nexbridge-test-" + Guid.NewGuid().ToString("N"));
        File.WriteAllText(probe, "");
        File.Delete(probe);
        steps.Add("The server can create and delete files there");
        return $"The folder '{dir}' is ready.";
    }

    private static async Task<string> Smtp(ConnectorConfig cfg, EngineOptions o, List<string> steps, CancellationToken ct)
    {
        var host = cfg.Get("host");
        if (host.Length == 0)
        {
            steps.Add("No SMTP server entered: the mail server on the Settings page is used");
            return "This destination uses the mail server on the Settings page. Use Send test e-mail there to check it.";
        }
        await NetworkGuard.EnsureAllowedAsync(host, o, ct);
        steps.Add("Address is allowed");
        using var smtp = new SmtpClient { Timeout = 15000 };
        var tls = cfg.Get("security", "auto").ToLowerInvariant() switch { "none" => SecureSocketOptions.None, "starttls" => SecureSocketOptions.StartTls, "ssl" => SecureSocketOptions.SslOnConnect, _ => SecureSocketOptions.Auto };
        await smtp.ConnectAsync(host, cfg.GetInt("port", 587), tls, ct);
        steps.Add("Connected");
        if (cfg.Get("username").Length > 0) { await smtp.AuthenticateAsync(cfg.Get("username"), cfg.Get("password"), ct); steps.Add("Signed in"); }
        await smtp.DisconnectAsync(true, ct);
        return $"Connected to the mail server {host}.";
    }

    private static async Task<string> S3(ConnectorConfig cfg, List<string> steps, CancellationToken ct)
    {
        var bucket = cfg.Require("bucket");
        using var s3 = S3Factory.Create(cfg);
        var list = await s3.ListObjectsV2Async(new ListObjectsV2Request { BucketName = bucket, Prefix = cfg.Get("prefix"), MaxKeys = 5 }, ct);
        steps.Add($"Bucket '{bucket}' answered ({list.KeyCount} object(s) under the prefix, first 5 checked)");
        return $"Bucket '{bucket}' can be read with the current credentials.";
    }

    private static async Task<string> Dicom(ConnectorConfig cfg, EngineOptions o, List<string> steps, CancellationToken ct)
    {
        var host = cfg.Require("host");
        await NetworkGuard.EnsureAllowedAsync(host, o, ct);
        steps.Add("Address is allowed");
        var client = DicomClientFactory.Create(host, cfg.GetInt("port", 104), false, cfg.Get("callingAE", "NEXBRIDGE"), cfg.Get("calledAE", "ANY-SCP"));
        DicomStatus? status = null;
        await client.AddRequestAsync(new FellowOakDicom.Network.DicomCEchoRequest { OnResponseReceived = (_, r) => status = r.Status });
        await client.SendAsync(ct);
        steps.Add("Association accepted");
        return status is { } s && s == DicomStatus.Success ? $"{host} answered the DICOM echo." : $"{host} answered, status: {status}.";
    }
}

public sealed record AwsCheck(string Name, bool Ok, string Detail, long Milliseconds);

/// <summary>Answers "can this server talk to AWS?": which credentials it found, who it is, and whether S3 and Bedrock answer.</summary>
public static class AwsDiagnostics
{
    public static async Task<List<AwsCheck>> RunAsync(string region, string? bucket, CancellationToken ct)
    {
        var results = new List<AwsCheck>();
        async Task Step(string name, Func<Task<string>> f)
        {
            var sw = Stopwatch.StartNew();
            try { results.Add(new AwsCheck(name, true, await f(), sw.ElapsedMilliseconds)); }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested) { results.Add(new AwsCheck(name, false, "No answer within 15 seconds.", sw.ElapsedMilliseconds)); }
            catch (Exception ex) { results.Add(new AwsCheck(name, false, ex.Message, sw.ElapsedMilliseconds)); }
        }
        var reg = Amazon.RegionEndpoint.GetBySystemName(string.IsNullOrWhiteSpace(region) ? "us-east-1" : region);
        string Env(string k) => Environment.GetEnvironmentVariable(k) ?? "";

        await Step("Credentials source", () =>
        {
            var found = new List<string>();
            if (Env("AWS_ACCESS_KEY_ID").Length > 0) found.Add("access key in environment");
            if (Env("AWS_WEB_IDENTITY_TOKEN_FILE").Length > 0) found.Add("web identity (EKS service account)");
            if (Env("AWS_CONTAINER_CREDENTIALS_RELATIVE_URI").Length > 0 || Env("AWS_CONTAINER_CREDENTIALS_FULL_URI").Length > 0) found.Add("container role (ECS/Fargate)");
            if (Env("AWS_PROFILE").Length > 0) found.Add("profile " + Env("AWS_PROFILE"));
            if (found.Count == 0) found.Add("none set in the environment; the instance role or a credentials file may still apply");
            return Task.FromResult(string.Join(", ", found));
        });
        await Step("Who am I (STS)", async () =>
        {
            using var sts = new Amazon.SecurityToken.AmazonSecurityTokenServiceClient(new Amazon.SecurityToken.AmazonSecurityTokenServiceConfig { RegionEndpoint = reg });
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct); cts.CancelAfter(TimeSpan.FromSeconds(15));
            var id = await sts.GetCallerIdentityAsync(new Amazon.SecurityToken.Model.GetCallerIdentityRequest(), cts.Token);
            return $"account {id.Account}, {id.Arn}";
        });
        await Step(string.IsNullOrWhiteSpace(bucket) ? "S3 reachable" : $"S3 bucket '{bucket}'", async () =>
        {
            using var s3 = new AmazonS3Client(new AmazonS3Config { RegionEndpoint = reg });
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct); cts.CancelAfter(TimeSpan.FromSeconds(15));
            if (string.IsNullOrWhiteSpace(bucket)) { var b = await s3.ListBucketsAsync(cts.Token); return $"{b.Buckets?.Count ?? 0} bucket(s) visible"; }
            var l = await s3.ListObjectsV2Async(new ListObjectsV2Request { BucketName = bucket, MaxKeys = 1 }, cts.Token);
            return $"readable ({l.KeyCount} object(s) in the first page)";
        });
        await Step("Bedrock endpoint", async () =>
        {
            var host = $"bedrock-runtime.{reg.SystemName}.amazonaws.com";
            using var c = new TcpClient();
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct); cts.CancelAfter(TimeSpan.FromSeconds(10));
            await c.ConnectAsync(host, 443, cts.Token);
            return $"{host} accepts connections";
        });
        return results;
    }
}