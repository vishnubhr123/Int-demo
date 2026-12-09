using System.Security.Cryptography;
using System.Text;
using Dapper;
using Engine.Core;
using Engine.Data;

namespace Engine.Api.Auth;

/// <summary>Time-based one-time passwords (RFC 6238: 6 digits, 30 seconds, HMAC-SHA1), as used by Microsoft and Google Authenticator.</summary>
public static class Totp
{
    private const string B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    public static string NewSecret()
    {
        var bytes = RandomNumberGenerator.GetBytes(20);
        var sb = new StringBuilder();
        int buffer = 0, bits = 0;
        foreach (var b in bytes)
        {
            buffer = (buffer << 8) | b; bits += 8;
            while (bits >= 5) { sb.Append(B32[(buffer >> (bits - 5)) & 31]); bits -= 5; }
        }
        if (bits > 0) sb.Append(B32[(buffer << (5 - bits)) & 31]);
        return sb.ToString();
    }

    private static byte[] Decode(string s)
    {
        s = s.Trim().TrimEnd('=').Replace(" ", "").ToUpperInvariant();
        var out_ = new List<byte>();
        int buffer = 0, bits = 0;
        foreach (var ch in s)
        {
            var v = B32.IndexOf(ch);
            if (v < 0) throw new FormatException("Not a base32 secret.");
            buffer = (buffer << 5) | v; bits += 5;
            if (bits >= 8) { out_.Add((byte)(buffer >> (bits - 8))); bits -= 8; }
        }
        return [.. out_];
    }

    public static string Code(string secret, long step)
    {
        Span<byte> counter = stackalloc byte[8];
        for (var i = 7; i >= 0; i--) { counter[i] = (byte)step; step >>= 8; }
        var hash = HMACSHA1.HashData(Decode(secret), counter);
        var o = hash[^1] & 0x0F;
        var bin = ((hash[o] & 0x7F) << 24) | (hash[o + 1] << 16) | (hash[o + 2] << 8) | hash[o + 3];
        return (bin % 1_000_000).ToString("D6");
    }

    /// <summary>Accepts the current code and one step either side (clock drift). Returns the matched step, or null.</summary>
    public static long? Verify(string secret, string? code, DateTime nowUtc)
    {
        code = (code ?? "").Replace(" ", "");
        if (code.Length != 6 || !code.All(char.IsAsciiDigit)) return null;
        var step = new DateTimeOffset(nowUtc).ToUnixTimeSeconds() / 30;
        for (var d = -1; d <= 1; d++)
            if (CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(Code(secret, step + d)), Encoding.ASCII.GetBytes(code))) return step + d;
        return null;
    }

    public static string Uri(string issuer, string account, string secret) =>
        $"otpauth://totp/{System.Uri.EscapeDataString(issuer)}:{System.Uri.EscapeDataString(account)}?secret={secret}&issuer={System.Uri.EscapeDataString(issuer)}&algorithm=SHA1&digits=6&period=30";
}

/// <summary>
/// Encrypts small secrets at rest (MFA secrets, Git and promotion tokens). With encryption of stored secrets on, they are sealed with the
/// data key ring (<see cref="SecretBox"/>); otherwise AES-GCM with a key derived from the token signing key ("v1:", also readable with the previous signing keys).
/// </summary>
public sealed class SecretProtector(JwtOptions jwt)
{
    private readonly byte[] _key = Derive(jwt.Key);
    private readonly byte[][] _previous = jwt.PreviousKeys.Where(k => !string.IsNullOrWhiteSpace(k)).Select(Derive).ToArray();
    private static byte[] Derive(string signingKey) => HKDF.DeriveKey(HashAlgorithmName.SHA256, Encoding.UTF8.GetBytes(signingKey), 32, info: Encoding.UTF8.GetBytes("nexbridge-secrets-v1"));

    public string Protect(string plain)
    {
        if (SecretBox.Enabled) return SecretBox.Seal(plain);
        var nonce = RandomNumberGenerator.GetBytes(12);
        var data = Encoding.UTF8.GetBytes(plain);
        var cipher = new byte[data.Length]; var tag = new byte[16];
        using var aes = new AesGcm(_key, 16);
        aes.Encrypt(nonce, data, cipher, tag);
        return "v1:" + Convert.ToBase64String([.. nonce, .. tag, .. cipher]);
    }

    public string? Unprotect(string? stored)
    {
        if (SecretBox.IsSealed(stored)) return SecretBox.Open(stored);
        if (stored is null || !stored.StartsWith("v1:")) return null;
        var all = Convert.FromBase64String(stored[3..]);
        var plain = new byte[all.Length - 28];
        foreach (var key in _previous.Prepend(_key))
        {
            try
            {
                using var aes = new AesGcm(key, 16);
                aes.Decrypt(all.AsSpan(0, 12), all.AsSpan(28), all.AsSpan(12, 16), plain);
                return Encoding.UTF8.GetString(plain);
            }
            catch (AuthenticationTagMismatchException) { /* try the previous signing key */ }
        }
        throw new CryptographicException("The stored secret cannot be read with the current or previous signing keys.");
    }
}
/// <summary>Two-step sign-in per user. A code can be used once (the last accepted time step is remembered).</summary>
public sealed class MfaRepo(Db db)
{
    public async Task SetAsync(Guid tenantId, Guid userId, string? secret, bool enabled, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update users set totp_secret=@secret, totp_enabled=@enabled, totp_last_step=null where id=@userId", new { userId, secret, enabled });
    }

    /// <summary>Records the time step of an accepted code; false when that code (or a later one) was already used.</summary>
    public async Task<bool> UseStepAsync(Guid userId, long step, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return await c.ExecuteAsync("update users set totp_last_step=@step where id=@userId and (totp_last_step is null or totp_last_step < @step)", new { userId, step }) == 1;
    }
}
