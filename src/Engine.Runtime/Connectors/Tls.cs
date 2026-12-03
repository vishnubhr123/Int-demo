using System.Net.Http;
using System.Net.Security;
using System.Security.Cryptography.X509Certificates;
using Engine.Core;

namespace Engine.Runtime.Connectors;

/// <summary>
/// Certificates for HTTPS connections (Mirth SSL Manager): a client certificate for mutual TLS, and a CA certificate to trust
/// for partners whose servers use a private certificate authority. Settings (all optional):
/// clientCertificate (Base64 PFX/PKCS#12), clientCertificatePassword, trustedCaCertificate (PEM).
/// </summary>
public static class Tls
{
    public static readonly string[] SettingKeys = ["clientCertificate", "clientCertificatePassword", "trustedCaCertificate"];

    public static void Apply(SocketsHttpHandler h, ConnectorConfig? cfg)
    {
        if (cfg is null) return;
        if (cfg.Get("clientCertificate") is { Length: > 0 } pfx)
        {
            var cert = LoadPfx(pfx, cfg.Get("clientCertificatePassword"));
            h.SslOptions.ClientCertificates = new X509CertificateCollection { cert };
        }
        if (cfg.Get("trustedCaCertificate") is { Length: > 0 } pem)
        {
            var cas = LoadPem(pem);
            h.SslOptions.RemoteCertificateValidationCallback = (_, cert, _, errors) => Validate(cert, errors, cas);
        }
    }

    public static X509Certificate2 LoadPfx(string base64, string password)
    {
        byte[] bytes;
        try { bytes = Convert.FromBase64String(base64.Trim()); }
        catch (FormatException) { throw new ArgumentException("The client certificate must be a PFX (PKCS#12) file encoded as Base64."); }
        try { return X509CertificateLoader.LoadPkcs12(bytes, password, X509KeyStorageFlags.EphemeralKeySet); }
        catch (System.Security.Cryptography.CryptographicException ex) { throw new ArgumentException("The client certificate could not be opened (wrong password or not a PFX file): " + ex.Message); }
    }

    public static X509Certificate2Collection LoadPem(string pem)
    {
        var c = new X509Certificate2Collection();
        try { c.ImportFromPem(pem); }
        catch (System.Security.Cryptography.CryptographicException ex) { throw new ArgumentException("The trusted CA certificate is not a PEM certificate: " + ex.Message); }
        if (c.Count == 0) throw new ArgumentException("The trusted CA certificate is empty. Paste the PEM text (-----BEGIN CERTIFICATE-----).");
        return c;
    }

    /// <summary>The server certificate must chain to one of the given CAs (name and dates are still checked).</summary>
    public static bool Validate(System.Security.Cryptography.X509Certificates.X509Certificate? cert, SslPolicyErrors errors, X509Certificate2Collection cas)
    {
        if (errors == SslPolicyErrors.None) return true;
        if (cert is null || errors.HasFlag(SslPolicyErrors.RemoteCertificateNameMismatch) || errors.HasFlag(SslPolicyErrors.RemoteCertificateNotAvailable)) return false;
        using var chain = new X509Chain();
        chain.ChainPolicy.TrustMode = X509ChainTrustMode.CustomRootTrust;
        chain.ChainPolicy.CustomTrustStore.AddRange(cas);
        chain.ChainPolicy.RevocationMode = X509RevocationMode.NoCheck;
        return chain.Build(cert as X509Certificate2 ?? X509CertificateLoader.LoadCertificate(cert.GetRawCertData()));
    }

    /// <summary>What the certificates say (for the connection test).</summary>
    public static List<string> Describe(ConnectorConfig cfg)
    {
        var l = new List<string>();
        if (cfg.Get("clientCertificate") is { Length: > 0 } pfx)
        {
            using var c = LoadPfx(pfx, cfg.Get("clientCertificatePassword"));
            l.Add($"Client certificate {c.Subject}, valid until {c.NotAfter:yyyy-MM-dd}{(c.NotAfter < DateTime.Now.AddDays(30) ? " (expires within 30 days)" : "")}{(c.HasPrivateKey ? "" : " (no private key: it cannot be used)")}");
        }
        if (cfg.Get("trustedCaCertificate") is { Length: > 0 } pem)
            foreach (var c in LoadPem(pem)) l.Add($"Trusts CA {c.Subject}, valid until {c.NotAfter:yyyy-MM-dd}");
        return l;
    }
}
