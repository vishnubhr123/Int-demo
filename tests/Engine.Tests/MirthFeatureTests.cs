using System.Net.Security;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Connectors;
using Engine.Runtime.Engine;

namespace Engine.Tests;

/// <summary>Mirth features: metadata columns, batch splitting, TOTP, message generator, dependencies, certificates.</summary>
public class MirthFeatureTests
{
    private const string Adt = "MSH|^~\\&|EPIC|HOSP|NB|NB|20260101120000||ADT^A01|CTRL-77|P|2.5.1\rPID|1||MRN-123^^^HOSP^MR~ALT-9||Lee^Ann^M||19800101|F\rPV1|1|I|W1^101";

    [Fact]
    public void Metadata_columns_read_hl7_x12_json_xml_and_patterns()
    {
        Assert.Equal("MRN-123", MetadataExtractor.Value("hl7", "PID.3.1", Adt));
        Assert.Equal("CTRL-77", MetadataExtractor.Value("hl7", "MSH.10", Adt));
        Assert.Equal("Ann", MetadataExtractor.Value("hl7", "PID.5.2", Adt));
        Assert.Equal("ADT", MetadataExtractor.Value("hl7", "MSH.9.1", Adt));
        Assert.Equal("INV-9", MetadataExtractor.Value("x12", "BIG02", "ST*810*1~BIG*20260101*INV-9*20260101*PO-1~SE*2*1~"));
        Assert.Equal("PO-1", MetadataExtractor.Value("x12", "BIG*04", "ST*810*1~BIG*20260101*INV-9*20260101*PO-1~SE*2*1~"));
        Assert.Equal("AB-2", MetadataExtractor.Value("json", "order.lines[1].sku", """{"order":{"lines":[{"sku":"AB-1"},{"sku":"AB-2"}]}}"""));
        Assert.Equal("77", MetadataExtractor.Value("xml", "Order/Header/Id", "<Order><Header><Id>77</Id></Header></Order>"));
        Assert.Equal("x1", MetadataExtractor.Value("xml", "Order/@ref", "<Order ref=\"x1\"/>"));
        Assert.Equal("4711", MetadataExtractor.Value("regex", @"PO-(\d+)", "order PO-4711 received"));
        var all = MetadataExtractor.Extract([new MetadataColumn { Name = "mrn", Kind = "hl7", Path = "PID.3.1" }, new MetadataColumn { Name = "bad", Kind = "json", Path = "a" }], Adt, null);
        Assert.Equal("MRN-123", all["mrn"]);
        Assert.False(all.ContainsKey("bad"));   // not JSON: the column is just empty
        var cfg = new ChannelConfig { Source = new() { Type = "http" }, Destinations = [new() { Name = "d", Type = "file" }], Metadata = [new() { Name = "1bad", Kind = "hl7", Path = "PID.3" }] };
        Assert.Contains(cfg.Validate(), e => e.Contains("1bad"));
    }

    [Fact]
    public void Batch_files_split_into_one_message_each()
    {
        var hl7 = "FHS|^~\\&\rBHS|^~\\&\r" + Adt + "\r" + Adt.Replace("CTRL-77", "CTRL-78") + "\rBTS|2\rFTS|1";
        var parts = BatchSplitter.Split("hl7", hl7);
        Assert.Equal(2, parts.Count);
        Assert.StartsWith("MSH|", parts[1]);
        Assert.Contains("CTRL-78", parts[1]);
        Assert.DoesNotContain("BTS", parts[1]);

        var x12 = "ISA*00*          *00*          *ZZ*A              *ZZ*B              *260101*1200*U*00401*000000009*0*P*>~GS*IN*A*B*20260101*1200*5*X*004010~ST*810*0001~BIG*20260101*I1~SE*3*0001~ST*810*0002~BIG*20260101*I2~SE*3*0002~GE*2*5~IEA*1*000000009~";
        var x = BatchSplitter.Split("x12", x12);
        Assert.Equal(2, x.Count);
        Assert.Contains("BIG*20260101*I2", x[1]);
        Assert.StartsWith("ISA*", x[1]);
        Assert.EndsWith("GE*1*5~IEA*1*000000009~", x[1]);
        Assert.Single(Engine.Formats.X12.X12Parser.Parse(x[0]));

        Assert.Equal(["sku,qty\nA,1", "sku,qty\nB,2"], BatchSplitter.Split("csv", "sku,qty\nA,1\nB,2\n"));
        Assert.Equal(["{\"a\":1}", "{\"a\":2}"], BatchSplitter.Split("json", "[{\"a\":1},{\"a\":2}]"));
        Assert.Equal(2, BatchSplitter.Split("xml", "<Batch><Order id=\"1\"/><Order id=\"2\"/></Batch>", "Order").Count);
        Assert.Equal(["a", "b"], BatchSplitter.Split("lines", "a\n\nb\n"));
    }

    [Fact]
    public void Totp_matches_the_rfc_6238_test_vector_and_allows_one_step_of_clock_drift()
    {
        // RFC 6238 appendix B, SHA1 secret "12345678901234567890", time 59 -> 94287082 (last 6 digits 287082)
        const string secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
        Assert.Equal("287082", Totp.Code(secret, 59 / 30));
        var now = new DateTime(2026, 3, 1, 12, 0, 0, DateTimeKind.Utc);
        var step = new DateTimeOffset(now).ToUnixTimeSeconds() / 30;
        Assert.Equal(step, Totp.Verify(secret, Totp.Code(secret, step), now));
        Assert.Equal(step - 1, Totp.Verify(secret, Totp.Code(secret, step - 1), now));
        Assert.Null(Totp.Verify(secret, Totp.Code(secret, step - 3), now));
        Assert.Null(Totp.Verify(secret, "12345", now));
        Assert.Equal(32, Totp.NewSecret().Length);
        Assert.StartsWith("otpauth://totp/NexBridge:a%40b.c?secret=", Totp.Uri("NexBridge", "a@b.c", "ABC"));
        var p = new SecretProtector(new JwtOptions { Key = "unit-test-key-0123456789abcdef0123456789" });
        var enc = p.Protect(secret);
        Assert.StartsWith("v1:", enc);
        Assert.DoesNotContain(secret, enc);
        Assert.Equal(secret, p.Unprotect(enc));
    }

    [Fact]
    public void Message_generator_makes_valid_test_messages()
    {
        var x12 = MessageGenerator.Generate("x12-810", 3, null, 42);
        Assert.Equal(3, x12.Count);
        foreach (var m in x12) Assert.Empty(Engine.Formats.X12.X12Ack.Describe(Engine.Formats.X12.X12Validator.Validate(Engine.Formats.X12.X12Parser.Parse(m), Engine.Formats.X12.X12Schemas.Default)));
        Assert.All(MessageGenerator.Generate("hl7-adt", 2, null, 1), m => Assert.StartsWith("MSH|^~\\&|GEN", m));
        Assert.Equal(MessageGenerator.Generate("hl7-orm", 2, null, 7), MessageGenerator.Generate("hl7-orm", 2, null, 7));   // same seed, same data
        var t = MessageGenerator.Generate("template", 2, "PO-{{n}} {{digits:4}} {{pick:A|B}}", 3);
        Assert.Matches(@"^PO-2 \d{4} [AB]$", t[1]);
        System.Text.Json.JsonDocument.Parse(MessageGenerator.Generate("json-order", 1, null, 5)[0]);
        Assert.Throws<ArgumentException>(() => MessageGenerator.Generate("nope", 1, null, 1));
    }

    private static ChannelRow Row(string name, params string[] deps) => new()
    {
        Id = Guid.NewGuid(), TenantId = Guid.Empty, Name = name,
        Config = new ChannelConfig { Source = new() { Type = "channel" }, Destinations = [new() { Name = "d", Type = "script" }], DependsOn = [.. deps] }.ToJson()
    };

    [Fact]
    public void Dependencies_start_first_and_circles_are_refused()
    {
        var a = Row("A"); var b = Row("B", "A"); var c = Row("C", "B");
        var (order, problems) = ChannelDependencies.Sort([c, b, a]);
        Assert.Empty(problems);
        Assert.Equal(["A", "B", "C"], order.Select(r => r.Name));
        var (o2, p2) = ChannelDependencies.Sort([Row("X", "Y"), Row("Y", "X"), Row("Z")]);
        Assert.Contains(p2, p => p.Contains("circle"));
        Assert.Equal(["Z"], o2.Select(r => r.Name));
        Assert.Contains(ChannelDependencies.Sort([Row("Q", "missing")]).Problems, p => p.Contains("missing"));
    }

    [Fact]
    public void Certificates_client_pfx_and_a_private_ca_are_read_and_checked()
    {
        using var caKey = RSA.Create(2048);
        var caReq = new CertificateRequest("CN=Partner Test CA", caKey, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        caReq.CertificateExtensions.Add(new X509BasicConstraintsExtension(true, false, 0, true));
        using var ca = caReq.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddYears(1));
        using var leafKey = RSA.Create(2048);
        var leafReq = new CertificateRequest("CN=partner.example", leafKey, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        using var leaf = leafReq.Create(ca, DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddMonths(6), [1, 2, 3, 4]);
        var pem = ca.ExportCertificatePem();
        var cas = Tls.LoadPem(pem);
        Assert.True(Tls.Validate(leaf, SslPolicyErrors.RemoteCertificateChainErrors, cas));
        using var otherKey = RSA.Create(2048);
        using var other = new CertificateRequest("CN=Other CA", otherKey, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1).CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddYears(1));
        Assert.False(Tls.Validate(leaf, SslPolicyErrors.RemoteCertificateChainErrors, Tls.LoadPem(other.ExportCertificatePem())));
        Assert.False(Tls.Validate(leaf, SslPolicyErrors.RemoteCertificateNameMismatch, cas));   // the name is still checked

        using var client = new CertificateRequest("CN=nexbridge-client", RSA.Create(2048), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1).CreateSelfSigned(DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddDays(10));
        var pfx = Convert.ToBase64String(client.Export(X509ContentType.Pfx, "pw"));
        var cfg = new ConnectorConfig { Type = "http", Settings = new() { ["clientCertificate"] = pfx, ["clientCertificatePassword"] = "pw", ["trustedCaCertificate"] = pem } };
        var lines = Tls.Describe(cfg);
        Assert.Contains(lines, l => l.Contains("CN=nexbridge-client") && l.Contains("expires within 30 days"));
        Assert.Contains(lines, l => l.Contains("CN=Partner Test CA"));
        var h = new System.Net.Http.SocketsHttpHandler();
        Tls.Apply(h, cfg);
        Assert.Single(h.SslOptions.ClientCertificates!);
        Assert.NotNull(h.SslOptions.RemoteCertificateValidationCallback);
        Assert.Contains("password", Assert.Throws<ArgumentException>(() => Tls.LoadPfx(pfx, "wrong")).Message);
        Assert.Throws<ArgumentException>(() => Tls.LoadPem("not a cert"));
        Assert.True(SecretMasker.IsSecret("clientCertificate"));
    }
}
