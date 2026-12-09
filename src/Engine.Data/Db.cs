using Dapper;
using Npgsql;

namespace Engine.Data;

public sealed class DbOptions
{
    /// <summary>Runtime connection. Must be a NON-superuser role so row-level security applies.</summary>
    public string App { get; set; } = "";
    /// <summary>Owner connection used only for migrations.</summary>
    public string Owner { get; set; } = "";
}

public sealed class Db : IAsyncDisposable
{
    private readonly NpgsqlDataSource _app;
    public DbOptions Options { get; }

    static Db()
    {
        DefaultTypeMap.MatchNamesWithUnderscores = true;
    }

    public Db(DbOptions options)
    {
        Options = options;
        // PostgreSQL allows about 100 connections in total. Keep this node well under that so a burst
        // of traffic waits for a free connection instead of failing; several nodes share the server.
        var b = new NpgsqlConnectionStringBuilder(options.App);
        if (!options.App.Contains("Maximum Pool Size", StringComparison.OrdinalIgnoreCase) && !options.App.Contains("MaxPoolSize", StringComparison.OrdinalIgnoreCase))
            b.MaxPoolSize = 40;
        if (!options.App.Contains("Timeout", StringComparison.OrdinalIgnoreCase)) b.Timeout = 30;
        _app = NpgsqlDataSource.Create(b.ConnectionString);
    }

    /// <summary>Connection scoped to one tenant. Row-level security hides every other tenant.</summary>
    public Task<NpgsqlConnection> OpenTenantAsync(Guid tenantId, CancellationToken ct = default)
        => OpenAsync(tenantId, false, ct);

    /// <summary>Cross-tenant connection for trusted server code only (login lookup, dispatcher, super admin).</summary>
    public Task<NpgsqlConnection> OpenSystemAsync(CancellationToken ct = default)
        => OpenAsync(null, true, ct);
    /// <summary>Connection for a partner portal session: row-level security shows only this partner's messages and acknowledgments.</summary>
    public Task<NpgsqlConnection> OpenPartnerAsync(Guid tenantId, Guid partnerId, CancellationToken ct = default)
        => OpenAsync(tenantId, false, ct, partnerId);

    private async Task<NpgsqlConnection> OpenAsync(Guid? tenantId, bool bypass, CancellationToken ct, Guid? partnerId = null)
    {
        var conn = await _app.OpenConnectionAsync(ct);
        try
        {
            await using var cmd = new NpgsqlCommand("select set_config('app.tenant_id', @t, false), set_config('app.bypass', @b, false), set_config('app.partner_id', @p, false)", conn);
            cmd.Parameters.AddWithValue("t", tenantId?.ToString() ?? "");
            cmd.Parameters.AddWithValue("b", bypass ? "on" : "off");
            // set on every open: a pooled connection must never keep the previous session's partner
            cmd.Parameters.AddWithValue("p", partnerId?.ToString() ?? "");
            await cmd.ExecuteNonQueryAsync(ct);
            return conn;
        }
        catch
        {
            await conn.DisposeAsync();
            throw;
        }
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();
}
