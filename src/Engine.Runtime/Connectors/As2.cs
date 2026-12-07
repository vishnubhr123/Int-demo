using System.Formats.Asn1;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Security.Cryptography.Pkcs;
using System.Security.Cryptography.X509Certificates;
using System.Text;

namespace Engine.Runtime.Connectors;

/// <summary>
/// AS2 (RFC 4130): S/MIME signed and/or encrypted (and optionally compressed, RFC 5402) messages over HTTP, with signed or
/// unsigned receipts (MDN, RFC 3798) returned on the same connection (synchronous) or posted back later (asynchronous).
/// </summary>
public static class As2
{
    public const string Version = "1.2";
    private const string IdData = "1.2.840.113549.1.7.1";
    private const string IdCompressedData = "1.2.840.113549.1.9.16.1.9";
    private const string IdZlib = "1.2.840.113549.1.9.16.3.8";
    private static readonly byte[] Crlf = "\r\n"u8.ToArray();

    // ------------------------------------------------------------------ algorithms

    /// <summary>Hash names as AS2 uses them (sha-256, sha256, sha1 ...) to the .NET name and OID.</summary>
    public static (HashAlgorithmName Name, string Oid, string Label) Hash(string? name) => (name ?? "sha-256").Trim().ToLowerInvariant().Replace("-", "") switch
    {
        "sha1" => (HashAlgorithmName.SHA1, "1.3.14.3.2.26", "sha1"),
        "sha384" => (HashAlgorithmName.SHA384, "2.16.840.1.101.3.4.2.2", "sha-384"),
        "sha512" => (HashAlgorithmName.SHA512, "2.16.840.1.101.3.4.2.3", "sha-512"),
        "sha256" or "" => (HashAlgorithmName.SHA256, "2.16.840.1.101.3.4.2.1", "sha-256"),
        var other => throw new ArgumentException($"Unsupported AS2 hash algorithm '{other}'. Use sha-256, sha-384, sha-512 or sha1.")
    };

    public static string CipherOid(string? name) => (name ?? "aes256").Trim().ToLowerInvariant().Replace("-", "").Replace("_", "") switch
    {
        "aes128" or "aes128cbc" => "2.16.840.1.101.3.4.1.2",
        "aes192" or "aes192cbc" => "2.16.840.1.101.3.4.1.22",
        "aes256" or "aes256cbc" or "" => "2.16.840.1.101.3.4.1.42",
        "3des" or "tripledes" or "desede3cbc" => "1.2.840.113549.3.7",
        var other => throw new ArgumentException($"Unsupported AS2 encryption algorithm '{other}'. Use aes128, aes192, aes256 or 3des.")
    };

    /// <summary>The MIC: Base64 of the hash of the bytes.</summary>
    public static string Mic(byte[] data, string? alg) => Convert.ToBase64String(CryptographicOperations.HashData(Hash(alg).Name, data));

    // ------------------------------------------------------------------ MIME helpers

    /// <summary>A MIME entity: headers (in order) and body bytes.</summary>
    public sealed class Entity
    {
        public List<KeyValuePair<string, string>> Headers { get; } = [];
        public byte[] Body { get; set; } = [];
        public string? Header(string name) => Headers.FirstOrDefault(h => h.Key.Equals(name, StringComparison.OrdinalIgnoreCase)).Value;
        public string ContentType => Header("Content-Type") ?? "text/plain";
        public string MediaType => ContentType.Split(';')[0].Trim().ToLowerInvariant();
        public string? Param(string name) => As2.Param(ContentType, name);
        /// <summary>The entity as bytes: headers, empty line, body.</summary>
        public byte[] ToBytes()
        {
            using var ms = new MemoryStream();
            foreach (var (k, v) in Headers) { var b = Encoding.ASCII.GetBytes($"{k}: {v}\r\n"); ms.Write(b); }
            ms.Write(Crlf);
            ms.Write(Body);
            return ms.ToArray();
        }
    }

    /// <summary>A parameter of a header value (boundary, smime-type, micalg, filename ...), quotes removed.</summary>
    public static string? Param(string? header, string name)
    {
        if (header is null) return null;
        foreach (var part in SplitParams(header).Skip(1))
        {
            var eq = part.IndexOf('=');
            if (eq > 0 && part[..eq].Trim().Equals(name, StringComparison.OrdinalIgnoreCase)) return part[(eq + 1)..].Trim().Trim('"');
        }
        return null;
    }

    private static IEnumerable<string> SplitParams(string s)
    {
        var sb = new StringBuilder(); var quoted = false;
        foreach (var ch in s)
        {
            if (ch == '"') quoted = !quoted;
            if (ch == ';' && !quoted) { yield return sb.ToString(); sb.Clear(); } else sb.Append(ch);
        }
        yield return sb.ToString();
    }

    /// <summary>Reads headers up to the first empty line (CRLF or LF line ends, folded lines joined); the rest is the body.</summary>
    public static Entity ParseEntity(byte[] data)
    {
        var e = new Entity();
        var i = 0; string? cur = null;
        while (i < data.Length)
        {
            var end = Array.IndexOf(data, (byte)'\n', i);
            if (end < 0) end = data.Length;
            var lineEnd = end > i && data[end - 1] == '\r' ? end - 1 : end;
            var line = Encoding.Latin1.GetString(data, i, lineEnd - i);
            i = Math.Min(end + 1, data.Length);
            if (line.Length == 0) { if (cur is not null) Add(e, cur); cur = null; e.Body = data[i..]; return e; }
            if (char.IsWhiteSpace(line[0]) && cur is not null) cur += " " + line.Trim();
            else { if (cur is not null) Add(e, cur); cur = line; }
        }
        if (cur is not null) Add(e, cur);
        return e;
        static void Add(Entity e, string h) { var c = h.IndexOf(':'); if (c > 0) e.Headers.Add(new(h[..c].Trim(), h[(c + 1)..].Trim())); }
    }

    /// <summary>The parts of a multipart body, each exactly as sent (what a signature covers).</summary>
    public static List<byte[]> SplitMultipart(byte[] body, string boundary)
    {
        var delim = Encoding.ASCII.GetBytes("--" + boundary);
        var parts = new List<byte[]>();
        var starts = new List<int>();
        for (var i = 0; (i = IndexOf(body, delim, i)) >= 0; i += delim.Length)
            if (i == 0 || body[i - 1] == '\n') starts.Add(i);
        for (var k = 0; k + 1 < starts.Count; k++)
        {
            var s = starts[k] + delim.Length;
            if (s + 1 < body.Length && body[s] == '-' && body[s + 1] == '-') break;
            while (s < body.Length && (body[s] == ' ' || body[s] == '\t')) s++;
            if (s < body.Length && body[s] == '\r') s++;
            if (s < body.Length && body[s] == '\n') s++;
            var e = starts[k + 1];
            if (e > 0 && body[e - 1] == '\n') e--;
            if (e > 0 && body[e - 1] == '\r') e--;
            parts.Add(body[s..Math.Max(s, e)]);
        }
        return parts;
    }

    private static int IndexOf(byte[] hay, byte[] needle, int from)
    {
        for (var i = from; i <= hay.Length - needle.Length; i++)
        {
            var j = 0;
            while (j < needle.Length && hay[i + j] == needle[j]) j++;
            if (j == needle.Length) return i;
        }
        return -1;
    }

    private static byte[] Multipart(string boundary, params byte[][] parts)
    {
        using var ms = new MemoryStream();
        foreach (var p in parts) { ms.Write(Encoding.ASCII.GetBytes("--" + boundary + "\r\n")); ms.Write(p); ms.Write(Crlf); }
        ms.Write(Encoding.ASCII.GetBytes("--" + boundary + "--\r\n"));
        return ms.ToArray();
    }

    private static string NewBoundary() => "----=_Part_" + Guid.NewGuid().ToString("N");

    /// <summary>Decodes a part body by its Content-Transfer-Encoding (binary, 8bit, 7bit, base64, quoted-printable).</summary>
    public static byte[] Decode(Entity e)
    {
        var cte = (e.Header("Content-Transfer-Encoding") ?? "binary").Trim().ToLowerInvariant();
        if (cte == "base64") return Convert.FromBase64String(Encoding.ASCII.GetString(e.Body).Replace("\r", "").Replace("\n", "").Trim());
        if (cte == "quoted-printable")
        {
            var s = Encoding.Latin1.GetString(e.Body).Replace("=\r\n", "").Replace("=\n", "");
            using var ms = new MemoryStream();
            for (var i = 0; i < s.Length; i++)
            {
                if (s[i] == '=' && i + 2 < s.Length && Uri.IsHexDigit(s[i + 1]) && Uri.IsHexDigit(s[i + 2])) { ms.WriteByte(Convert.ToByte(s.Substring(i + 1, 2), 16)); i += 2; }
                else ms.WriteByte((byte)s[i]);
            }
            return ms.ToArray();
        }
        return e.Body;
    }

    /// <summary>AS2 names with spaces or special characters are quoted in headers.</summary>
    public static string QuoteId(string id) => id.Any(c => c is ' ' or '"' or '\\' or '(' or ')' or ',' or ';' or ':' or '<' or '>' or '@') ? "\"" + id.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"" : id;
    public static string UnquoteId(string? id) => (id ?? "").Trim() is var s && s.Length >= 2 && s[0] == '"' && s[^1] == '"' ? s[1..^1].Replace("\\\"", "\"").Replace("\\\\", "\\") : (id ?? "").Trim();

    // ------------------------------------------------------------------ CMS

    public static byte[] SignDetached(byte[] data, X509Certificate2 own, string? hashAlg)
    {
        if (!own.HasPrivateKey) throw new ArgumentException("The signing certificate has no private key. Upload our certificate as a PFX with its key.");
        var cms = new SignedCms(new ContentInfo(data), detached: true);
        var signer = new CmsSigner(SubjectIdentifierType.IssuerAndSerialNumber, own) { DigestAlgorithm = new Oid(Hash(hashAlg).Oid), IncludeOption = X509IncludeOption.EndCertOnly };
        signer.SignedAttributes.Add(new Pkcs9SigningTime(DateTime.UtcNow));
        cms.ComputeSignature(signer, silent: true);
        return cms.Encode();
    }

    /// <summary>Checks a detached signature and that it was made with the partner's certificate.</summary>
    public static void VerifyDetached(byte[] data, byte[] signature, X509Certificate2 partner)
    {
        var cms = new SignedCms(new ContentInfo(data), detached: true);
        cms.Decode(signature);
        cms.CheckSignature(new X509Certificate2Collection(partner), verifySignatureOnly: true);
        foreach (var si in cms.SignerInfos)
        {
            var used = si.Certificate;
            // without an embedded certificate CheckSignature only finds the signer in the partner's certificate, so it is the partner's
            if (used is not null && !used.RawData.AsSpan().SequenceEqual(partner.RawData)) throw new CryptographicException("The message was signed with a different certificate than the partner's.");
        }
    }

    public static byte[] Encrypt(byte[] data, X509Certificate2 partner, string? cipher)
    {
        var cms = new EnvelopedCms(new ContentInfo(new Oid(IdData), data), new AlgorithmIdentifier(new Oid(CipherOid(cipher))));
        cms.Encrypt(new CmsRecipient(SubjectIdentifierType.IssuerAndSerialNumber, partner));
        return cms.Encode();
    }

    public static byte[] Decrypt(byte[] der, X509Certificate2 own)
    {
        var cms = new EnvelopedCms();
        cms.Decode(der);
        using var key = own.GetRSAPrivateKey() ?? throw new CryptographicException("Our certificate has no RSA private key to decrypt with.");
        foreach (var r in cms.RecipientInfos)
        {
            try { cms.Decrypt(r, key); return cms.ContentInfo.Content; }
            catch (CryptographicException) { /* try the next recipient */ }
        }
        throw new CryptographicException("The message is not encrypted for our certificate.");
    }

    /// <summary>RFC 5402 compressed-data with zlib.</summary>
    public static byte[] Compress(byte[] data)
    {
        using var z = new MemoryStream();
        using (var zs = new ZLibStream(z, CompressionLevel.Optimal, leaveOpen: true)) zs.Write(data);
        var w = new AsnWriter(AsnEncodingRules.DER);
        using (w.PushSequence())
        {
            w.WriteObjectIdentifier(IdCompressedData);
            using (w.PushSequence(new Asn1Tag(TagClass.ContextSpecific, 0, true)))
            using (w.PushSequence())
            {
                w.WriteInteger(0);
                using (w.PushSequence()) w.WriteObjectIdentifier(IdZlib);
                using (w.PushSequence())
                {
                    w.WriteObjectIdentifier(IdData);
                    using (w.PushSequence(new Asn1Tag(TagClass.ContextSpecific, 0, true))) w.WriteOctetString(z.ToArray());
                }
            }
        }
        return w.Encode();
    }

    public static byte[] Decompress(byte[] der)
    {
        var ci = new AsnReader(der, AsnEncodingRules.BER).ReadSequence();
        if (ci.ReadObjectIdentifier() != IdCompressedData) throw new InvalidDataException("Not compressed data.");
        var cd = ci.ReadSequence(new Asn1Tag(TagClass.ContextSpecific, 0, true)).ReadSequence();
        cd.ReadInteger();
        if (cd.ReadSequence().ReadObjectIdentifier() != IdZlib) throw new InvalidDataException("Only zlib compression is supported.");
        var eci = cd.ReadSequence();
        eci.ReadObjectIdentifier();
        var wrapped = eci.ReadSequence(new Asn1Tag(TagClass.ContextSpecific, 0, true));
        byte[] packed;
        if (wrapped.PeekTag().IsConstructed)
        {
            // BER constructed octet string: the pieces in order
            using var acc = new MemoryStream();
            var pieces = wrapped.ReadSequence(new Asn1Tag(UniversalTagNumber.OctetString, true));
            while (pieces.HasData) acc.Write(pieces.ReadOctetString());
            packed = acc.ToArray();
        }
        else packed = wrapped.ReadOctetString();
        using var zs = new ZLibStream(new MemoryStream(packed), CompressionMode.Decompress);
        using var o = new MemoryStream();
        zs.CopyTo(o);
        return o.ToArray();
    }

    // ------------------------------------------------------------------ outgoing message

    public sealed record OutgoingOptions(string From, string To, string ContentType, string? FileName, bool Sign, bool Encrypt, bool Compress,
        string HashAlg, string Cipher, X509Certificate2? Own, X509Certificate2? Partner, string Mdn, bool SignedMdn, string? AsyncMdnUrl, string Subject);

    public sealed record OutgoingMessage(string MessageId, Dictionary<string, string> Headers, byte[] Body, string Mic, string MicAlg);

    /// <summary>Builds the HTTP headers and body of an AS2 message, and the MIC the partner's receipt must return.</summary>
    public static OutgoingMessage Build(byte[] payload, OutgoingOptions o, string? host = null)
    {
        var content = new Entity();
        content.Headers.Add(new("Content-Type", o.ContentType));
        content.Headers.Add(new("Content-Transfer-Encoding", "binary"));
        if (!string.IsNullOrWhiteSpace(o.FileName)) content.Headers.Add(new("Content-Disposition", $"attachment; filename=\"{o.FileName}\""));
        content.Body = payload;
        var entity = content;
        // the MIC covers the content with its MIME headers (signed or encrypted) or only the content (neither)
        var mic = o.Sign || o.Encrypt ? Mic(content.ToBytes(), o.HashAlg) : Mic(payload, o.HashAlg);
        if (o.Compress)
        {
            entity = new Entity();
            entity.Headers.Add(new("Content-Type", "application/pkcs7-mime; smime-type=compressed-data; name=\"smime.p7z\""));
            entity.Headers.Add(new("Content-Transfer-Encoding", "binary"));
            entity.Headers.Add(new("Content-Disposition", "attachment; filename=\"smime.p7z\""));
            entity.Body = Compress(content.ToBytes());
            // compressed before signing / encrypting: the MIC covers the compressed entity, as the receiver sees it
            if (o.Sign || o.Encrypt) mic = Mic(entity.ToBytes(), o.HashAlg);
        }
        if (o.Sign)
        {
            var own = o.Own ?? throw new ArgumentException("Signing needs our certificate (with its private key).");
            var signed = entity.ToBytes();
            var sig = new Entity();
            sig.Headers.Add(new("Content-Type", "application/pkcs7-signature; name=\"smime.p7s\""));
            sig.Headers.Add(new("Content-Transfer-Encoding", "base64"));
            sig.Headers.Add(new("Content-Disposition", "attachment; filename=\"smime.p7s\""));
            sig.Body = Encoding.ASCII.GetBytes(Convert.ToBase64String(SignDetached(signed, own, o.HashAlg), Base64FormattingOptions.InsertLineBreaks));
            var b = NewBoundary();
            entity = new Entity();
            entity.Headers.Add(new("Content-Type", $"multipart/signed; protocol=\"application/pkcs7-signature\"; micalg={Hash(o.HashAlg).Label}; boundary=\"{b}\""));
            entity.Body = Multipart(b, signed, sig.ToBytes());
        }
        if (o.Encrypt)
        {
            var partner = o.Partner ?? throw new ArgumentException("Encryption needs the partner's certificate.");
            var enc = new Entity();
            enc.Headers.Add(new("Content-Type", "application/pkcs7-mime; smime-type=enveloped-data; name=\"smime.p7m\""));
            enc.Headers.Add(new("Content-Transfer-Encoding", "binary"));
            enc.Headers.Add(new("Content-Disposition", "attachment; filename=\"smime.p7m\""));
            enc.Body = Encrypt(entity.ToBytes(), partner, o.Cipher);
            entity = enc;
        }
        var id = $"<NEXBRIDGE-{Guid.NewGuid():N}@{(string.IsNullOrWhiteSpace(host) ? "nexbridge" : host)}>";
        var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["AS2-Version"] = Version, ["AS2-From"] = QuoteId(o.From), ["AS2-To"] = QuoteId(o.To), ["Message-ID"] = id,
            ["Subject"] = o.Subject, ["Date"] = DateTime.UtcNow.ToString("r"), ["MIME-Version"] = "1.0", ["Content-Type"] = entity.ContentType,
        };
        if (entity.Header("Content-Disposition") is { } cd) headers["Content-Disposition"] = cd;
        if (!o.Mdn.Equals("none", StringComparison.OrdinalIgnoreCase))
        {
            headers["Disposition-Notification-To"] = string.IsNullOrWhiteSpace(o.AsyncMdnUrl) ? "nexbridge@localhost" : o.AsyncMdnUrl!;
            if (o.SignedMdn) headers["Disposition-Notification-Options"] = $"signed-receipt-protocol=optional, pkcs7-signature; signed-receipt-micalg=optional, {Hash(o.HashAlg).Label}";
            if (o.Mdn.Equals("async", StringComparison.OrdinalIgnoreCase))
                headers["Receipt-Delivery-Option"] = !string.IsNullOrWhiteSpace(o.AsyncMdnUrl) ? o.AsyncMdnUrl! : throw new ArgumentException("An asynchronous receipt needs the URL where the partner sends it.");
        }
        return new OutgoingMessage(id, headers, entity.Body, mic, Hash(o.HashAlg).Label);
    }

    // ------------------------------------------------------------------ incoming message

    public sealed class Received
    {
        public byte[] Content { get; set; } = [];
        public string ContentType { get; set; } = "";
        public string? FileName { get; set; }
        public bool Signed { get; set; }
        public bool Encrypted { get; set; }
        public bool Compressed { get; set; }
        public string? Mic { get; set; }
        public string MicAlg { get; set; } = "sha-256";
        /// <summary>Null when the message was accepted; otherwise the MDN error (decryption-failed, authentication-failed, integrity-check-failed, ...).</summary>
        public string? Error { get; set; }
        public string? ErrorText { get; set; }
    }

    /// <summary>Opens an incoming AS2 message: decrypts, checks the signature, decompresses. Never throws for partner errors; see Error.</summary>
    public static Received Open(string contentType, byte[] body, X509Certificate2? own, X509Certificate2? partner, bool requireSigned, bool requireEncrypted, string? micAlg, string? contentDisposition = null)
    {
        var r = new Received { MicAlg = Hash(micAlg).Label };
        var e = new Entity { Body = body };
        e.Headers.Add(new("Content-Type", contentType));
        if (!string.IsNullOrWhiteSpace(contentDisposition)) e.Headers.Add(new("Content-Disposition", contentDisposition));
        byte[]? signedBytes = null, firstContentBytes = null;
        try
        {
            for (var depth = 0; depth < 6; depth++)
            {
                var type = e.MediaType;
                var smime = (e.Param("smime-type") ?? "").ToLowerInvariant();
                if (type is "application/pkcs7-mime" or "application/x-pkcs7-mime" && smime is "compressed-data")
                {
                    r.Compressed = true;
                    e = ParseEntity(Decompress(Decode(e)));
                    continue;
                }
                if (type is "application/pkcs7-mime" or "application/x-pkcs7-mime")
                {
                    if (own is null) return Fail(r, "decryption-failed", "The message is encrypted but no certificate of ours is set up to decrypt it.");
                    byte[] plain;
                    try { plain = Decrypt(Decode(e), own); }
                    catch (CryptographicException ex) { return Fail(r, "decryption-failed", "The message could not be decrypted: " + ex.Message); }
                    r.Encrypted = true;
                    e = ParseEntity(plain);
                    firstContentBytes ??= plain;
                    continue;
                }
                if (type == "multipart/signed")
                {
                    var boundary = e.Param("boundary") ?? throw new InvalidDataException("multipart/signed without a boundary.");
                    var parts = SplitMultipart(e.Body, boundary);
                    if (parts.Count < 2) return Fail(r, "integrity-check-failed", "The signed message does not have two parts.");
                    if (partner is null) return Fail(r, "authentication-failed", "The message is signed but the partner's certificate is not set up.");
                    var sigPart = ParseEntity(parts[1]);
                    try { VerifyDetached(parts[0], Decode(sigPart), partner); }
                    catch (CryptographicException) when (TryCanonical(parts[0], Decode(sigPart), partner) is { } fixedBytes) { parts[0] = fixedBytes; }
                    catch (CryptographicException ex) { return Fail(r, "authentication-failed", "The signature does not match the partner's certificate or the content: " + ex.Message); }
                    r.Signed = true;
                    signedBytes = parts[0];
                    e = ParseEntity(parts[0]);
                    continue;
                }
                break;
            }
            if (requireEncrypted && !r.Encrypted) return Fail(r, "decryption-failed", "The partnership requires encrypted messages.");
            if (requireSigned && !r.Signed) return Fail(r, "authentication-failed", "The partnership requires signed messages.");
            r.Content = Decode(e);
            r.ContentType = e.ContentType;
            r.FileName = Param(e.Header("Content-Disposition"), "filename");
            // MIC: over what was signed; else over the decrypted entity; else over the content
            r.Mic = Mic(signedBytes ?? firstContentBytes ?? r.Content, micAlg);
            return r;
        }
        catch (Exception ex) when (ex is InvalidDataException or FormatException or AsnContentException or CryptographicException)
        {
            return Fail(r, "unexpected-processing-error", "The message could not be read: " + ex.Message);
        }
    }

    /// <summary>Some senders sign with LF line ends in the MIME headers and send CRLF (or the reverse). Tries the other form.</summary>
    private static byte[]? TryCanonical(byte[] part, byte[] sig, X509Certificate2 partner)
    {
        var s = Encoding.Latin1.GetString(part);
        foreach (var alt in new[] { s.Replace("\r\n", "\n").Replace("\n", "\r\n"), s.Replace("\r\n", "\n") })
        {
            var b = Encoding.Latin1.GetBytes(alt);
            if (b.AsSpan().SequenceEqual(part)) continue;
            try { VerifyDetached(b, sig, partner); return b; } catch (CryptographicException) { }
        }
        return null;
    }

    private static Received Fail(Received r, string error, string text) { r.Error = error; r.ErrorText = text; return r; }

    /// <summary>What the sender asked for: a signed receipt and which hash for the MIC.</summary>
    public static (bool Signed, string MicAlg) ReceiptOptions(string? dispositionOptions)
    {
        if (string.IsNullOrWhiteSpace(dispositionOptions)) return (false, "sha-256");
        var signed = dispositionOptions.Contains("pkcs7-signature", StringComparison.OrdinalIgnoreCase);
        var alg = "sha-256";
        var i = dispositionOptions.IndexOf("signed-receipt-micalg", StringComparison.OrdinalIgnoreCase);
        if (i >= 0)
        {
            var v = dispositionOptions[(dispositionOptions.IndexOf('=', i) + 1)..].Split(';')[0];
            foreach (var cand in v.Split(',').Select(x => x.Trim()).Where(x => x.Length > 0 && !x.Equals("required", StringComparison.OrdinalIgnoreCase) && !x.Equals("optional", StringComparison.OrdinalIgnoreCase)))
            {
                try { alg = Hash(cand).Label; break; } catch (ArgumentException) { }
            }
        }
        return (signed, alg);
    }

    // ------------------------------------------------------------------ receipts (MDN)

    public sealed record Mdn(string ContentType, byte[] Body);

    /// <summary>Builds the receipt for a received message: processed, or processed/error with the reason.</summary>
    public static Mdn BuildMdn(string ourId, string originalMessageId, string? mic, string micAlg, string? error, string? errorText, bool sign, X509Certificate2? own)
    {
        var disposition = error is null ? "automatic-action/MDN-sent-automatically; processed" : $"automatic-action/MDN-sent-automatically; processed/error: {error}";
        var human = new Entity();
        human.Headers.Add(new("Content-Type", "text/plain; charset=us-ascii"));
        human.Headers.Add(new("Content-Transfer-Encoding", "7bit"));
        human.Body = Encoding.ASCII.GetBytes(error is null
            ? $"The AS2 message {originalMessageId} was received and checked. This is not a guarantee that it was processed by the business application.\r\n"
            : $"The AS2 message {originalMessageId} could not be accepted: {errorText}\r\n");
        var machine = new Entity();
        machine.Headers.Add(new("Content-Type", "message/disposition-notification"));
        machine.Headers.Add(new("Content-Transfer-Encoding", "7bit"));
        var sb = new StringBuilder();
        sb.Append("Reporting-UA: NexBridge\r\n");
        sb.Append($"Original-Recipient: rfc822; {ourId}\r\n");
        sb.Append($"Final-Recipient: rfc822; {ourId}\r\n");
        sb.Append($"Original-Message-ID: {originalMessageId}\r\n");
        if (mic is not null && error is null) sb.Append($"Received-Content-MIC: {mic}, {micAlg}\r\n");
        sb.Append($"Disposition: {disposition}\r\n");
        machine.Body = Encoding.ASCII.GetBytes(sb.ToString());
        var b = NewBoundary();
        var report = new Entity();
        report.Headers.Add(new("Content-Type", $"multipart/report; report-type=disposition-notification; boundary=\"{b}\""));
        report.Body = Multipart(b, human.ToBytes(), machine.ToBytes());
        if (!sign || own is null) return new Mdn(report.ContentType, report.Body);
        var signed = report.ToBytes();
        var sig = new Entity();
        sig.Headers.Add(new("Content-Type", "application/pkcs7-signature; name=\"smime.p7s\""));
        sig.Headers.Add(new("Content-Transfer-Encoding", "base64"));
        sig.Headers.Add(new("Content-Disposition", "attachment; filename=\"smime.p7s\""));
        sig.Body = Encoding.ASCII.GetBytes(Convert.ToBase64String(SignDetached(signed, own, micAlg), Base64FormattingOptions.InsertLineBreaks));
        var sb2 = NewBoundary();
        return new Mdn($"multipart/signed; protocol=\"application/pkcs7-signature\"; micalg={micAlg}; boundary=\"{sb2}\"", Multipart(sb2, signed, sig.ToBytes()));
    }

    public sealed record MdnResult(bool Ok, bool Signed, string OriginalMessageId, string Disposition, string? Mic, string Detail);

    /// <summary>Reads a partner's receipt: checks its signature (when <paramref name="partner"/> is given), the disposition and the MIC.</summary>
    public static MdnResult ReadMdn(string contentType, byte[] body, X509Certificate2? partner, bool requireSigned, string? expectedMic)
    {
        var e = new Entity { Body = body };
        e.Headers.Add(new("Content-Type", contentType));
        var signed = false;
        if (e.MediaType == "multipart/signed")
        {
            var parts = SplitMultipart(e.Body, e.Param("boundary") ?? "");
            if (parts.Count < 2) return new(false, false, "", "", null, "The signed receipt does not have two parts.");
            if (partner is null) return new(false, false, "", "", null, "The receipt is signed but the partner's certificate is not set up.");
            try { VerifyDetached(parts[0], Decode(ParseEntity(parts[1])), partner); }
            catch (CryptographicException) when (TryCanonical(parts[0], Decode(ParseEntity(parts[1])), partner) is not null) { }
            catch (CryptographicException ex) { return new(false, false, "", "", null, "The receipt's signature is not valid: " + ex.Message); }
            signed = true;
            e = ParseEntity(parts[0]);
        }
        if (requireSigned && !signed) return new(false, false, "", "", null, "A signed receipt was requested but the receipt is not signed.");
        if (e.MediaType != "multipart/report") return new(false, signed, "", "", null, $"The answer is not an AS2 receipt (content type {e.MediaType}).");
        var fields = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var p in SplitMultipart(e.Body, e.Param("boundary") ?? ""))
        {
            var pe = ParseEntity(p);
            if (pe.MediaType != "message/disposition-notification") continue;
            foreach (var h in ParseEntity(Decode(pe).Concat("\r\n\r\n"u8.ToArray()).ToArray()).Headers) fields[h.Key] = h.Value;
        }
        var disposition = fields.GetValueOrDefault("Disposition") ?? "";
        var original = fields.GetValueOrDefault("Original-Message-ID") ?? "";
        var mic = fields.GetValueOrDefault("Received-Content-MIC")?.Split(',')[0].Trim();
        var status = disposition.Contains(';') ? disposition[(disposition.IndexOf(';') + 1)..].Trim() : disposition;
        if (!status.StartsWith("processed", StringComparison.OrdinalIgnoreCase) || status.Contains("error", StringComparison.OrdinalIgnoreCase) || status.Contains("failure", StringComparison.OrdinalIgnoreCase))
            return new(false, signed, original, disposition, mic, "The partner did not accept the message: " + status);
        if (expectedMic is not null && mic is not null && mic != expectedMic)
            return new(false, signed, original, disposition, mic, "The partner's receipt has a different MIC: the content changed on the way or was read differently.");
        return new(true, signed, original, disposition, mic, signed ? "Signed receipt: processed." : "Receipt: processed.");
    }
}
