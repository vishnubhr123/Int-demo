using System.Net;
using System.Net.Security;
using System.Security.Authentication;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    private static X509Certificate2 MakeCa(string name)
    {
        using var key = RSA.Create(2048);
        var req = new CertificateRequest($"CN={name}", key, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        req.CertificateExtensions.Add(new X509BasicConstraintsExtension(true, false, 0, true));
        req.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.KeyCertSign | X509KeyUsageFlags.CrlSign, true));
        return req.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-90), DateTimeOffset.UtcNow.AddYears(2));
    }
    private static X509Certificate2 MakeLeaf(string name, X509Certificate2? ca, DateTimeOffset from, DateTimeOffset to, bool server = false)
    {
        using var key = RSA.Create(2048);
        var req = new CertificateRequest($"CN={name}", key, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        req.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension([new Oid(server ? "1.3.6.1.5.5.7.3.1" : "1.3.6.1.5.5.7.3.2")], false));
        if (ca is null) return req.CreateSelfSigned(from, to);
        using var signed = req.Create(ca, from, to, RandomNumberGenerator.GetBytes(8));
        return X509CertificateLoader.LoadPkcs12(signed.CopyWithPrivateKey(key).Export(X509ContentType.Pfx, "pw"), "pw", X509KeyStorageFlags.Exportable);
    }

    [Fact]
    public async Task Listeners_require_trusted_client_certificates_when_mutual_tls_is_on()
    {
        var t = await NewTenantAsync();
        using var ca = MakeCa("NexBridge Test Partner CA");
        using var good = MakeLeaf("partner-a", ca, DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(30));
        using var expired = MakeLeaf("partner-old", ca, DateTimeOffset.UtcNow.AddDays(-30), DateTimeOffset.UtcNow.AddDays(-1));
        using var stranger = MakeLeaf("stranger", null, DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(30));
        await Post(t.Http, "/api/certificates", new { name = "partner-ca", kind = "ca", content = ca.ExportCertificatePem() }, HttpStatusCode.Created);

        var ch = await Post(t.Http, "/api/channels", new
        {
            name = UniqueName("mtls-http"), description = "",
            config = new
            {
                source = new { type = "http", settings = new Dictionary<string, string> { ["apiKey"] = "mtls-key-1", ["requireClientCertificate"] = "true", ["trustedCaName"] = "partner-ca" } },
                destinations = new[] { new { name = "keep", type = "file", settings = new Dictionary<string, string> { ["directory"] = "mtls-out", ["fileName"] = "{{messageId}}.txt" } } }
            }
        }, HttpStatusCode.Created);
        var id = ch.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await t.Http.PostAsync($"/api/channels/{id}/deploy", null)).StatusCode);
        async Task<int> Send(X509Certificate2? cert)
        {
            var ctx = await f.Server.SendAsync(c =>
            {
                c.Request.Method = "POST"; c.Request.Path = $"/ingest/{id}";
                c.Request.Headers["X-Api-Key"] = "mtls-key-1"; c.Request.ContentType = "text/plain";
                c.Request.Body = new MemoryStream(Encoding.UTF8.GetBytes("hello over mtls"));
                c.Connection.ClientCertificate = cert;
            });
            return ctx.Response.StatusCode;
        }
        Assert.Equal(403, await Send(null));
        Assert.Equal(403, await Send(stranger));
        Assert.Equal(403, await Send(expired));
        Assert.InRange(await Send(good), 200, 299);

        // pinned: only the listed certificate, even from the trusted CA
        var full = await Body(await t.Http.GetAsync($"/api/channels/{id}"));
        var cfg = System.Text.Json.Nodes.JsonNode.Parse(full.GetProperty("config").GetRawText())!;
        cfg["source"]!["settings"]!["clientCertificateThumbprints"] = expired.Thumbprint;
        Assert.Equal(HttpStatusCode.OK, (await t.Http.PutAsync($"/api/channels/{id}", new StringContent(new System.Text.Json.Nodes.JsonObject { ["name"] = full.GetProperty("name").GetString(), ["description"] = "", ["config"] = cfg }.ToJsonString(), Encoding.UTF8, "application/json"))).StatusCode);
        Assert.Equal(403, await Send(good));
        await t.Http.PostAsync($"/api/channels/{id}/undeploy", null);

        // MLLP over TLS with a required client certificate
        using var serverCert = MakeLeaf("localhost", ca, DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(30), server: true);
        await Post(t.Http, "/api/certificates", new { name = "mllp-server", kind = "client", content = Convert.ToBase64String(serverCert.Export(X509ContentType.Pfx, "srv-pw")), password = "srv-pw" }, HttpStatusCode.Created);
        var port = 17000 + Random.Shared.Next(2000);
        var m = await Post(t.Http, "/api/channels", new
        {
            name = UniqueName("mtls-mllp"), description = "",
            config = new
            {
                source = new { type = "mllp", settings = new Dictionary<string, string> { ["port"] = port.ToString(), ["tls"] = "true", ["clientCertificateName"] = "mllp-server", ["requireClientCertificate"] = "true", ["trustedCaName"] = "partner-ca" } },
                destinations = new[] { new { name = "keep", type = "file", settings = new Dictionary<string, string> { ["directory"] = "mtls-mllp-out", ["fileName"] = "{{messageId}}.hl7" } } }
            }
        }, HttpStatusCode.Created);
        var mid = m.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await t.Http.PostAsync($"/api/channels/{mid}/deploy", null)).StatusCode);
        async Task<string?> Mllp(X509Certificate2? client)
        {
            using var tcp = new TcpClient();
            await tcp.ConnectAsync("127.0.0.1", port);
            using var ssl = new SslStream(tcp.GetStream(), false, (_, _, _, _) => true);
            var opts = new SslClientAuthenticationOptions { TargetHost = "localhost", ClientCertificates = client is null ? null : new X509CertificateCollection { client } };
            try
            {
                await ssl.AuthenticateAsClientAsync(opts);
                var msg = "MSH|^~\\&|LAB|HOSP|NB|NB|20260105||ADT^A01|MSG1|P|2.5\rPID|1||123";
                await ssl.WriteAsync(Encoding.UTF8.GetBytes("\v" + msg + "\u001c\r"));
                var buf = new byte[4096];
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
                var n = await ssl.ReadAsync(buf, cts.Token);
                return n == 0 ? null : Encoding.UTF8.GetString(buf, 0, n);
            }
            catch (Exception ex) when (ex is IOException or AuthenticationException or OperationCanceledException or SocketException) { return null; }
        }
        Assert.Null(await Mllp(stranger));
        Assert.Contains("MSA|AA", await Mllp(good) ?? "");
        await t.Http.PostAsync($"/api/channels/{mid}/undeploy", null);
    }
}
