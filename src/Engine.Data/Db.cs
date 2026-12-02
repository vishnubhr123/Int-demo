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
        _app = NpgsqlDataSource.Create(options.App);
    }

    /// <summary>Connection scoped to one tenant. Row-level security hides every other tenant.</summary>
    public Task<NpgsqlConnection> OpenTenantAsync(Guid tenantId, CancellationToken ct = default)
        => OpenAsync(tenantId, false, ct);

    /// <summary>Cross-tenant connection for trusted server code only (login lookup, dispatcher, super admin).</summary>
    public Task<NpgsqlConnection> OpenSystemAsync(CancellationToken ct = default)
        => OpenAsync(null, true, ct);

    private async Task<NpgsqlConnection> OpenAsync(Guid? tenantId, bool bypass, CancellationToken ct)
    {
        var conn = await _app.OpenConnectionAsync(ct);
        try
        {
            await using var cmd = new NpgsqlCommand("select set_config('app.tenant_id', @t, false), set_config('app.bypass', @b, false)", conn);
            cmd.Parameters.AddWithValue("t", tenantId?.ToString() ?? "");
            cmd.Parameters.AddWithValue("b", bypass ? "on" : "off");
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
