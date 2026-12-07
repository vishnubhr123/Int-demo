using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using Engine.Runtime.Connectors;
namespace Engine.Tests;
/// <summary>AS2 messages and receipts between two parties with made-up self-signed certificates.</summary>
public class As2Tests
{
    private static (X509Certificate2 Own, X509Certificate2 Public) Party(string name)
    {
        using var rsa = RSA.Create(2048);
        var req = new CertificateRequest($"CN={name}", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        req.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature | X509KeyUsageFlags.KeyEncipherment, false));
        using var cert = req.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddYears(1));
        // through the same loaders as the Certificates page: PFX (Base64) with key, PEM without
        var own = Tls.LoadPfx(Convert.ToBase64String(cert.Export(X509ContentType.Pfx, "pw")), "pw");
        var pub = Tls.LoadPem(cert.ExportCertificatePem())[0];
        return (own, pub);
    }
    private static readonly (X509Certificate2 Own, X509Certificate2 Public) A = Party("Sender A"), B = Party("Receiver B");
    private const string Edi = "ISA*00*          *00*          *ZZ*SENDER         *ZZ*RECEIVER       *261207*1200*U*00401*000000001*0*T*>~GS*IN*S*R*20261207*1200*1*X*004010~ST*810*0001~SE*2*0001~GE*1*1~IEA*1*000000001~";

    private static As2.OutgoingOptions Opts(bool sign = true, bool encrypt = true, bool compress = false, string hash = "sha-256", string cipher = "aes256") =>
        new("SENDER A", "RECEIVER-B", "application/edi-x12", "inv.edi", sign, encrypt, compress, hash, cipher, A.Own, B.Public, "sync", true, null, "test");

    [Theory]
    [InlineData(true, true, false, "sha-256", "aes256")]
    [InlineData(true, true, true, "sha-256", "aes128")]
    [InlineData(true, false, false, "sha-512", "aes256")]
    [InlineData(false, true, false, "sha1", "3des")]
    [InlineData(false, true, true, "sha-384", "aes192")]
    [InlineData(false, false, false, "sha-256", "aes256")]
    public void Message_round_trip_and_receipt_mic_match(bool sign, bool encrypt, bool compress, string hash, string cipher)
    {
        var m = As2.Build(Encoding.UTF8.GetBytes(Edi), Opts(sign, encrypt, compress, hash, cipher));
        Assert.Equal("\"SENDER A\"", m.Headers["AS2-From"]);
        var got = As2.Open(m.Headers["Content-Type"], m.Body, B.Own, A.Public, requireSigned: sign, requireEncrypted: encrypt, micAlg: hash, m.Headers.GetValueOrDefault("Content-Disposition"));
        Assert.Null(got.Error);
        Assert.Equal(Edi, Encoding.UTF8.GetString(got.Content));
        Assert.Equal("inv.edi", got.FileName);
        Assert.Equal(sign, got.Signed); Assert.Equal(encrypt, got.Encrypted); Assert.Equal(compress, got.Compressed);
        Assert.Equal(m.Mic, got.Mic);

        var mdn = As2.BuildMdn("RECEIVER-B", m.MessageId, got.Mic, got.MicAlg, null, null, sign: true, B.Own);
        var read = As2.ReadMdn(mdn.ContentType, mdn.Body, B.Public, requireSigned: true, expectedMic: m.Mic);
        Assert.True(read.Ok, read.Detail);
        Assert.Equal(m.MessageId, read.OriginalMessageId);
    }

    [Fact]
    public void Wrong_partner_certificate_tampering_and_policy_are_refused()
    {
        var m = As2.Build(Encoding.UTF8.GetBytes(Edi), Opts());
        // signed by A, but the receiver expects another partner
        var other = Party("Someone else");
        Assert.Equal("authentication-failed", As2.Open(m.Headers["Content-Type"], m.Body, B.Own, other.Public, true, true, null).Error);
        // encrypted for B, opened with another key
        Assert.Equal("decryption-failed", As2.Open(m.Headers["Content-Type"], m.Body, other.Own, A.Public, true, true, null).Error);
        // a changed byte in a signed (not encrypted) message
        var s = As2.Build(Encoding.UTF8.GetBytes(Edi), Opts(encrypt: false));
        var bad = (byte[])s.Body.Clone();
        var at = Encoding.ASCII.GetString(bad).IndexOf("ST*810", StringComparison.Ordinal);
        bad[at + 3] = (byte)'9';
        Assert.Equal("authentication-failed", As2.Open(s.Headers["Content-Type"], bad, B.Own, A.Public, true, false, null).Error);
        // the partnership requires signing and encryption
        var plain = As2.Build(Encoding.UTF8.GetBytes(Edi), Opts(sign: false, encrypt: false));
        Assert.Equal("decryption-failed", As2.Open(plain.Headers["Content-Type"], plain.Body, B.Own, A.Public, true, true, null).Error);
        Assert.Equal("authentication-failed", As2.Open(plain.Headers["Content-Type"], plain.Body, B.Own, A.Public, true, false, null).Error);
    }

    [Fact]
    public void Receipts_with_errors_wrong_mic_or_missing_signature_fail()
    {
        var refused = As2.BuildMdn("B", "<1@x>", null, "sha-256", "decryption-failed", "no key", true, B.Own);
        var r1 = As2.ReadMdn(refused.ContentType, refused.Body, B.Public, true, "abc");
        Assert.False(r1.Ok); Assert.Contains("decryption-failed", r1.Detail);
        var okMdn = As2.BuildMdn("B", "<1@x>", "AAAA", "sha-256", null, null, true, B.Own);
        Assert.False(As2.ReadMdn(okMdn.ContentType, okMdn.Body, B.Public, true, "BBBB").Ok);
        Assert.False(As2.ReadMdn(okMdn.ContentType, okMdn.Body, A.Public, true, "AAAA").Ok);   // signed by B, checked against A
        var unsigned = As2.BuildMdn("B", "<1@x>", "AAAA", "sha-256", null, null, false, null);
        Assert.False(As2.ReadMdn(unsigned.ContentType, unsigned.Body, B.Public, true, "AAAA").Ok);
        Assert.True(As2.ReadMdn(unsigned.ContentType, unsigned.Body, null, false, "AAAA").Ok);
    }

    [Fact]
    public void Receipt_options_and_ids()
    {
        Assert.Equal((true, "sha-512"), As2.ReceiptOptions("signed-receipt-protocol=optional, pkcs7-signature; signed-receipt-micalg=optional, sha512, sha1"));
        Assert.Equal((false, "sha-256"), As2.ReceiptOptions(null));
        Assert.Equal("A B", As2.UnquoteId("\"A B\""));
        Assert.Equal("ACME", As2.QuoteId("ACME"));
        var c = As2.Compress(Encoding.UTF8.GetBytes(Edi));
        Assert.Equal(Edi, Encoding.UTF8.GetString(As2.Decompress(c)));
    }
}
