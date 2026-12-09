using System.Collections.Concurrent;
using System.Security.Cryptography;
using Amazon.KeyManagementService;
using Amazon.KeyManagementService.Model;
using Engine.Core;
using Engine.Data;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Engine.Runtime.Security;

/// <summary>Encryption of stored secrets. Off unless a master key file or a KMS key is set.</summary>
public sealed class EncryptionOptions
{
    /// <summary>File with the 32-byte master key (base64) that wraps the data keys. Created when missing. Keep it outside the database backups.</summary>
    public string MasterKeyFile { get; set; } = "";
    /// <summary>AWS KMS key (id, ARN or alias) that wraps the data keys instead of a file.</summary>
    public string KmsKeyId { get; set; } = "";
    /// <summary>KMS endpoint for tests (LocalStack); empty = the AWS endpoint of the region.</summary>
    public string KmsEndpoint { get; set; } = "";
    public string KmsRegion { get; set; } = "us-east-1";
    /// <summary>How often old values are re-encrypted after a rotation and plain values sealed (seconds).</summary>
    public int ResealSeconds { get; set; } = 60;
    public bool Enabled => MasterKeyFile.Length > 0 || KmsKeyId.Length > 0;
    public string Mode => KmsKeyId.Length > 0 ? "kms" : MasterKeyFile.Length > 0 ? "file" : "off";
}

public interface IKeyWrapper
{
    string Name { get; }
    Task<string> WrapAsync(byte[] dataKey, CancellationToken ct);
    Task<byte[]> UnwrapAsync(string wrapped, CancellationToken ct);
}

/// <summary>Wraps data keys with AES-256-GCM under a master key kept in a file.</summary>
public sealed class FileKeyWrapper : IKeyWrapper
{
    private readonly byte[] _master;
    public string Name => "file";
    public FileKeyWrapper(string path)
    {
        if (!File.Exists(path))
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path))!);
            File.WriteAllText(path, Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)));
            if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        }
        _master = Convert.FromBase64String(File.ReadAllText(path).Trim());
        if (_master.Length != 32) throw new InvalidOperationException("The master key file must hold 32 bytes as base64.");
    }
    public Task<string> WrapAsync(byte[] dataKey, CancellationToken ct)
    {
        var nonce = RandomNumberGenerator.GetBytes(12); var cipher = new byte[dataKey.Length]; var tag = new byte[16];
        using var aes = new AesGcm(_master, 16);
        aes.Encrypt(nonce, dataKey, cipher, tag);
        return Task.FromResult(Convert.ToBase64String([.. nonce, .. tag, .. cipher]));
    }
    public Task<byte[]> UnwrapAsync(string wrapped, CancellationToken ct)
    {
        var all = Convert.FromBase64String(wrapped);
        var key = new byte[all.Length - 28];
        using var aes = new AesGcm(_master, 16);
        aes.Decrypt(all.AsSpan(0, 12), all.AsSpan(28), all.AsSpan(12, 16), key);
        return Task.FromResult(key);
    }
}

/// <summary>Wraps data keys with an AWS KMS key (Encrypt / Decrypt); the plain data key never leaves the server's memory.</summary>
public sealed class KmsKeyWrapper(EncryptionOptions o) : IKeyWrapper
{
    private readonly AmazonKeyManagementServiceClient _kms = o.KmsEndpoint.Length > 0
        ? new AmazonKeyManagementServiceClient(new Amazon.Runtime.BasicAWSCredentials("test", "test"), new AmazonKeyManagementServiceConfig { ServiceURL = o.KmsEndpoint, AuthenticationRegion = o.KmsRegion })
        : new AmazonKeyManagementServiceClient(new AmazonKeyManagementServiceConfig { RegionEndpoint = Amazon.RegionEndpoint.GetBySystemName(o.KmsRegion) });
    public string Name => "kms:" + o.KmsKeyId;
    public async Task<string> WrapAsync(byte[] dataKey, CancellationToken ct)
    {
        var r = await _kms.EncryptAsync(new EncryptRequest { KeyId = o.KmsKeyId, Plaintext = new MemoryStream(dataKey) }, ct);
        return Convert.ToBase64String(r.CiphertextBlob.ToArray());
    }
    public async Task<byte[]> UnwrapAsync(string wrapped, CancellationToken ct)
    {
        var r = await _kms.DecryptAsync(new DecryptRequest { CiphertextBlob = new MemoryStream(Convert.FromBase64String(wrapped)), KeyId = o.KmsKeyId }, ct);
        return r.Plaintext.ToArray();
    }
}

/// <summary>
/// The data keys (versions), loaded from the database and unwrapped with the master key. Rotation adds a version and makes it active;
/// older versions stay readable, and the background job re-encrypts their values until none are left.
/// </summary>
public sealed class KeyRing(SecretKeyRepo repo, EncryptionOptions o, ILogger<KeyRing> log)
{
    private readonly ConcurrentDictionary<int, byte[]> _keys = new();
    private readonly SemaphoreSlim _gate = new(1, 1);
    private IKeyWrapper? _wrap;
    private volatile int _active;

    public bool Enabled => _wrap is not null;
    public int Active => _active;
    public string Mode => o.Mode;

    /// <summary>Switches sealing on (when configured): loads or creates the data keys.</summary>
    public async Task InitAsync(CancellationToken ct = default)
    {
        if (!o.Enabled || _wrap is not null) return;
        _wrap = o.KmsKeyId.Length > 0 ? new KmsKeyWrapper(o) : new FileKeyWrapper(o.MasterKeyFile);
        await ReloadAsync(ct);
        if (_active == 0) await RotateAsync(ct);
        SecretBox.Configure(Get, () => _active);
        log.LogInformation("Encryption of stored secrets is on ({Mode}), data key version {Version}", _wrap.Name, _active);
    }

    private byte[]? Get(int version)
    {
        if (_keys.TryGetValue(version, out var k)) return k;
        // another server may have rotated since the last reload
        ReloadAsync(CancellationToken.None).GetAwaiter().GetResult();
        return _keys.GetValueOrDefault(version);
    }

    public async Task ReloadAsync(CancellationToken ct)
    {
        if (_wrap is null) return;
        await _gate.WaitAsync(ct);
        try
        {
            var rows = await repo.ListAsync(ct);
            foreach (var r in rows.Where(r => !_keys.ContainsKey(r.Version)))
            {
                try { _keys[r.Version] = await _wrap.UnwrapAsync(r.Wrapped, ct); }
                catch (Exception ex) when (ex is CryptographicException or AmazonKeyManagementServiceException) { log.LogError(ex, "Data key version {Version} could not be unwrapped with {Wrapper}", r.Version, _wrap.Name); }
            }
            var active = rows.Where(r => r.Active && _keys.ContainsKey(r.Version)).Select(r => r.Version).DefaultIfEmpty(0).Max();
            if (active > 0) _active = active;
        }
        finally { _gate.Release(); }
    }

    /// <summary>A new data key becomes active. Returns its version.</summary>
    public async Task<int> RotateAsync(CancellationToken ct = default)
    {
        if (_wrap is null) throw new InvalidOperationException("Encryption of stored secrets is off (set Security:MasterKeyFile or Security:KmsKeyId).");
        var key = RandomNumberGenerator.GetBytes(32);
        var v = await repo.AddAsync(await _wrap.WrapAsync(key, ct), _wrap.Name, ct);
        _keys[v] = key;
        _active = v;
        return v;
    }
}

/// <summary>Picks up rotations made on other servers, re-encrypts values that use an older data key, and seals secrets stored in plain text before encryption was on.</summary>
public sealed class SecretResealService(KeyRing ring, SecretKeyRepo repo, EncryptionOptions o, Db db, ILogger<SecretResealService> log) : BackgroundService
{
    /// <summary>Set by the API: reads values protected the older way, so they can be sealed.</summary>
    public Func<string, string?>? Legacy { get; set; }

    /// <summary>Runs one pass now (tests, and after a rotation). Returns the number of values changed.</summary>
    public async Task<int> PassAsync(CancellationToken ct)
    {
        if (!ring.Enabled) return 0;
        await ring.ReloadAsync(ct);
        await using var c = await db.OpenSystemAsync(ct);
        // one server at a time
        if (!await Dapper.SqlMapper.ExecuteScalarAsync<bool>(c, "select pg_try_advisory_lock(hashtext('nb-reseal'))")) return 0;
        try
        {
            var total = 0;
            for (var i = 0; i < 1000; i++)
            {
                var n = await repo.ResealBatchAsync(200, ct) + await repo.SealPlainAsync(200, ct) + (Legacy is null ? 0 : await repo.UpgradeLegacyAsync(Legacy, 200, ct));
                total += n;
                if (n == 0) break;
            }
            // versions nobody uses any more are marked retired (kept, so old backups stay readable)
            var used = await repo.CountByVersionAsync(ct);
            foreach (var k in (await repo.ListAsync(ct)).Where(k => !k.Active && k.RetiredAt is null && used.GetValueOrDefault(k.Version) == 0)) await repo.RetireAsync(k.Version, ct);
            if (total > 0) log.LogInformation("Re-encrypted or sealed {Count} stored secrets with data key version {Version}", total, ring.Active);
            return total;
        }
        finally { await Dapper.SqlMapper.ExecuteAsync(c, "select pg_advisory_unlock(hashtext('nb-reseal'))"); }
    }

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        if (!o.Enabled) return;
        while (!stop.IsCancellationRequested)
        {
            try { await PassAsync(stop); }
            catch (Exception ex) when (ex is not OperationCanceledException) { log.LogWarning(ex, "Re-encryption pass failed"); }
            try { await Task.Delay(TimeSpan.FromSeconds(Math.Max(1, o.ResealSeconds)), stop); } catch (OperationCanceledException) { return; }
        }
    }
}
