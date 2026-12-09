using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace Engine.Core;

/// <summary>
/// Encryption of stored secrets (connector passwords and keys, secret configuration values, MFA secrets, certificate private keys,
/// the mail server password, Git and promotion tokens). A sealed value is <c>enc:v{version}:{base64(nonce, tag, ciphertext)}</c>,
/// AES-256-GCM with the data key of that version. Data keys are kept wrapped (by a master key file or AWS KMS) and loaded by the key ring.
/// Off until a key ring is configured: then values are stored as before.
/// </summary>
public static class SecretBox
{
    public const string Prefix = "enc:v";
    private static readonly Regex Whole = new(@"^enc:v(\d{1,6}):([A-Za-z0-9+/]+={0,2})$", RegexOptions.Compiled);
    /// <summary>Sealed values inside a larger text (a JSON document).</summary>
    public static readonly Regex Inside = new(@"enc:v(\d{1,6}):[A-Za-z0-9+/]+={0,2}", RegexOptions.Compiled);
    private static Func<int, byte[]?>? _keyOf;
    private static Func<int>? _active;

    public static bool Enabled => _keyOf is not null && _active is not null;
    public static int ActiveVersion => _active?.Invoke() ?? 0;

    /// <summary>Called once at start-up by the key ring. Null switches sealing off (values already sealed can then not be read).</summary>
    public static void Configure(Func<int, byte[]?>? keyOf, Func<int>? active) { _keyOf = keyOf; _active = active; }

    public static bool IsSealed(string? v) => v is not null && v.StartsWith(Prefix, StringComparison.Ordinal) && Whole.IsMatch(v);
    public static int? VersionOf(string? v) => v is not null && Whole.Match(v) is { Success: true } m ? int.Parse(m.Groups[1].Value) : null;

    /// <summary>Encrypts with the active data key. Empty values, the mask and values sealed already stay as they are.</summary>
    public static string Seal(string? plain)
    {
        if (string.IsNullOrEmpty(plain) || plain == SecretMasker.Mask || !Enabled || IsSealed(plain)) return plain ?? "";
        var version = _active!();
        var key = _keyOf!(version) ?? throw new SecretKeyMissingException(version);
        var data = Encoding.UTF8.GetBytes(plain);
        var nonce = RandomNumberGenerator.GetBytes(12);
        var cipher = new byte[data.Length]; var tag = new byte[16];
        using (var aes = new AesGcm(key, 16)) aes.Encrypt(nonce, data, cipher, tag, Aad(version));
        return $"{Prefix}{version}:{Convert.ToBase64String([.. nonce, .. tag, .. cipher])}";
    }

    /// <summary>Decrypts a sealed value; anything else is returned unchanged (values stored before encryption was switched on).</summary>
    public static string Open(string? value)
    {
        if (value is null || !value.StartsWith(Prefix, StringComparison.Ordinal)) return value ?? "";
        var m = Whole.Match(value);
        if (!m.Success) return value;
        var version = int.Parse(m.Groups[1].Value);
        var key = _keyOf?.Invoke(version) ?? throw new SecretKeyMissingException(version);
        var all = Convert.FromBase64String(m.Groups[2].Value);
        if (all.Length < 28) throw new CryptographicException("The sealed value is damaged.");
        var plain = new byte[all.Length - 28];
        using (var aes = new AesGcm(key, 16)) aes.Decrypt(all.AsSpan(0, 12), all.AsSpan(28), all.AsSpan(12, 16), plain, Aad(version));
        return Encoding.UTF8.GetString(plain);
    }

    /// <summary>Re-encrypts every sealed value in a text that uses another version than the active one. Returns the new text and how many changed.</summary>
    public static (string Text, int Changed) Reseal(string text)
    {
        if (!Enabled || text.IndexOf(Prefix, StringComparison.Ordinal) < 0) return (text, 0);
        var active = ActiveVersion;
        var n = 0;
        var res = Inside.Replace(text, m =>
        {
            if (int.Parse(m.Groups[1].Value) == active) return m.Value;
            n++;
            return Seal(Open(m.Value));
        });
        return (res, n);
    }

    private static byte[] Aad(int version) => Encoding.ASCII.GetBytes("nexbridge-secret-v" + version);

    /// <summary>Opens the sealed secret settings of a channel configuration in place.</summary>
    public static void OpenSettings(ChannelConfig cfg)
    {
        foreach (var c in new[] { cfg.Source }.Concat<ConnectorConfig>(cfg.Destinations))
            foreach (var k in c.Settings.Keys.ToList())
                if (c.Settings[k] is { } v && v.StartsWith(Prefix, StringComparison.Ordinal)) c.Settings[k] = Open(v);
    }

    /// <summary>A copy of the configuration for the database: secret settings sealed.</summary>
    public static ChannelConfig SealedCopy(ChannelConfig cfg)
    {
        var copy = ChannelConfig.FromJson(cfg.ToJson());
        foreach (var c in new[] { copy.Source }.Concat<ConnectorConfig>(copy.Destinations))
            foreach (var k in c.Settings.Keys.ToList())
                if (SecretMasker.IsSecret(k)) c.Settings[k] = Seal(c.Settings[k]);
        return copy;
    }
}

public sealed class SecretKeyMissingException(int version) : CryptographicException($"Data key version {version} is not available. Check the master key (Security:MasterKeyFile or Security:KmsKeyId).")
{
    public int Version { get; } = version;
}
