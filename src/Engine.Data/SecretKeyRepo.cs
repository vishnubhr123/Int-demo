using Dapper;
using Engine.Core;

namespace Engine.Data;

public sealed class SecretKeyRow
{
    public int Version { get; set; }
    /// <summary>The data key, encrypted by the master key (file) or by AWS KMS. Never the plain key.</summary>
    public string Wrapped { get; set; } = "";
    public string WrappedBy { get; set; } = "";
    public bool Active { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? RetiredAt { get; set; }
}

/// <summary>Data keys for encryption of stored secrets (server-wide, not tenant data), and the sealed values that use them.</summary>
public sealed class SecretKeyRepo(Db db)
{
    public async Task<List<SecretKeyRow>> ListAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<SecretKeyRow>("select version, wrapped, wrapped_by, active, created_at, retired_at from secret_keys order by version")).ToList();
    }

    /// <summary>Adds a data key and makes it the active one.</summary>
    public async Task<int> AddAsync(string wrapped, string wrappedBy, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        await c.ExecuteAsync("lock table secret_keys in exclusive mode", transaction: tx);
        await c.ExecuteAsync("update secret_keys set active = false where active", transaction: tx);
        var v = await c.ExecuteScalarAsync<int>("insert into secret_keys(wrapped, wrapped_by, active) values (@wrapped, @wrappedBy, true) returning version", new { wrapped, wrappedBy }, tx);
        await tx.CommitAsync(ct);
        return v;
    }

    public async Task RetireAsync(int version, CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        await c.ExecuteAsync("update secret_keys set retired_at = coalesce(retired_at, now()) where version = @version and not active", new { version });
    }

    /// <summary>Where sealed or still plain secrets are stored: table, key column, value column.</summary>
    public static readonly (string Table, string Key, string Column)[] Places =
    [
        ("channels", "id", "config"), ("channel_versions", "id", "config"), ("config_values", "tenant_id::text || '/' || key", "value"),
        ("users", "id", "totp_secret"), ("git_state", "tenant_id", "secret"), ("release_promotions", "id", "target_token"),
        ("certificates", "id", "content"), ("certificates", "id", "password"), ("server_settings", "id", "settings")
    ];

    /// <summary>How many stored values use each data key version.</summary>
    public async Task<Dictionary<int, long>> CountByVersionAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        var res = new Dictionary<int, long>();
        foreach (var (t, _, col) in Places)
            foreach (var (v, n) in await c.QueryAsync<(string V, long N)>($"select m[1], count(*) from {t}, regexp_matches({col}::text, 'enc:v([0-9]+):', 'g') as m where {col}::text like '%enc:v%' group by 1", commandTimeout: 120))
                res[int.Parse(v)] = res.GetValueOrDefault(int.Parse(v)) + n;
        return res;
    }

    /// <summary>Re-encrypts up to <paramref name="batch"/> rows per place whose values use an older data key. Returns the number of values changed.</summary>
    public async Task<int> ResealBatchAsync(int batch, CancellationToken ct = default)
    {
        if (!SecretBox.Enabled) return 0;
        var active = SecretBox.ActiveVersion;
        var total = 0;
        await using var c = await db.OpenSystemAsync(ct);
        foreach (var (t, key, col) in Places)
        {
            var rows = await c.QueryAsync<(string K, string V)>(
                $"select {key}::text, {col}::text from {t} where {col}::text like '%enc:v%' and {col}::text ~ @other limit @batch",
                new { other = $"enc:v(?!{active}:)[0-9]+:", batch });
            foreach (var (k, v) in rows)
            {
                var (text, n) = SecretBox.Reseal(v);
                if (n == 0) continue;
                var cast = col is "config" or "settings" ? "::jsonb" : "";
                await c.ExecuteAsync($"update {t} set {col} = @text{cast} where {key}::text = @k", new { text, k });
                total += n;
            }
        }
        return total;
    }

    /// <summary>Converts values protected the older way ("v1:", MFA secrets and tokens) to sealed values, with the caller's decryption. Returns the number changed.</summary>
    public async Task<int> UpgradeLegacyAsync(Func<string, string?> unprotect, int batch, CancellationToken ct = default)
    {
        if (!SecretBox.Enabled) return 0;
        var n = 0;
        await using var c = await db.OpenSystemAsync(ct);
        foreach (var (t, key, col) in new[] { ("users", "id", "totp_secret"), ("git_state", "tenant_id", "secret"), ("release_promotions", "id", "target_token") })
            foreach (var (k, v) in await c.QueryAsync<(string K, string V)>($"select {key}::text, {col} from {t} where {col} like 'v1:%' limit @batch", new { batch }))
            {
                if (unprotect(v) is not { } plain) continue;
                await c.ExecuteAsync($"update {t} set {col} = @s where {key}::text = @k", new { s = SecretBox.Seal(plain), k });
                n++;
            }
        return n;
    }

    /// <summary>Seals secrets that were stored before encryption was switched on (channel settings, secret configuration values, private keys). Returns the number of rows changed.</summary>
    public async Task<int> SealPlainAsync(int batch, CancellationToken ct = default)
    {
        if (!SecretBox.Enabled) return 0;
        var n = 0;
        await using var c = await db.OpenSystemAsync(ct);
        foreach (var t in new[] { "channels", "channel_versions" })
        {
            // rows with a secret-looking setting that has a plain, non-empty value
            var rows = await c.QueryAsync<(string Id, string Config)>(
                $"""
                select id::text, config::text from {t} x where exists (
                  select 1 from (select x.config->'source'->'settings' s union all select d->'settings' from jsonb_array_elements(coalesce(x.config->'destinations', '[]'::jsonb)) d) cs,
                                jsonb_each_text(coalesce(cs.s, jsonb_build_object())) kv
                  where kv.value <> '' and kv.value <> '********' and kv.value not like 'enc:v%'
                    and kv.key ~* '(password|privatekey|apikey|connectionstring|token|secret|passphrase|clientcertificate)')
                limit @batch
                """, new { batch });
            foreach (var (id, raw) in rows)
            {
                var cfg = System.Text.Json.JsonSerializer.Deserialize<ChannelConfig>(raw, ChannelConfig.Json) ?? new();
                await c.ExecuteAsync($"update {t} set config = @cfg::jsonb where id::text = @id", new { cfg = cfg.ToStorageJson(), id });
                n++;
            }
        }
        foreach (var (k, v) in await c.QueryAsync<(string K, string V)>("select tenant_id::text || '/' || key, value from config_values where secret and value <> '' and value not like 'enc:v%' limit @batch", new { batch }))
        {
            await c.ExecuteAsync("update config_values set value = @s where tenant_id::text || '/' || key = @k", new { s = SecretBox.Seal(v), k });
            n++;
        }
        foreach (var (id, content, pw) in await c.QueryAsync<(Guid Id, string Content, string Password)>(
            "select id, content, password from certificates where (has_private_key and content not like 'enc:v%') or (password <> '' and password not like 'enc:v%') limit @batch", new { batch }))
        {
            await c.ExecuteAsync("update certificates set content = @c2, password = @p2 where id = @id", new { id, c2 = SecretBox.Seal(content), p2 = SecretBox.Seal(pw) });
            n++;
        }
        return n;
    }
}
