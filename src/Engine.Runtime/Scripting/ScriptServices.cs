using System.Data.Common;
using System.Text;
using System.Text.RegularExpressions;
using Engine.Core;
using Engine.Runtime.Connectors;
namespace Engine.Runtime.Scripting;

/// <summary>
/// Database access for scripts, shaped like Mirth's DatabaseConnectionFactory:
/// createDatabaseConnection(driver, jdbcUrl, user, password), executeCachedQuery, executeUpdate, close.
/// PostgreSQL, SQL Server, MySQL/MariaDB and Oracle. Every target goes through the same network guard as connectors.
/// </summary>
public sealed class ScriptDb(EngineOptions options, CancellationToken ct) : IDisposable
{
    private readonly List<DbConnection> _open = new();
    /// <summary>Disposed with the database helper at the end of the run.</summary>
    public ScriptHttp? Http { get; set; }
    public const int MaxRows = 10_000;

    public ScriptDbConnection Open(string driver, string url, string user, string password)
    {
        if (_open.Count >= 5) throw new InvalidOperationException("A script may open at most 5 database connections.");
        var (kind, cs) = Jdbc.ToConnectionString(driver, url, user, password);
        var cfg = new ConnectorConfig { Type = "db", Settings = new() { ["dbType"] = kind, ["connectionString"] = cs } };
        var conn = Db.OpenAsync(cfg, options, ct).GetAwaiter().GetResult();
        _open.Add(conn);
        return new ScriptDbConnection(conn, ct);
    }

    public void Dispose()
    {
        foreach (var c in _open) { try { c.Dispose(); } catch { /* closing */ } }
        _open.Clear();
        Http?.Dispose();
    }
}

public sealed class ScriptDbConnection(DbConnection conn, CancellationToken ct)
{
    private DbCommand Command(string sql, object?[]? args)
    {
        var cmd = Db.Command(conn, sql, 30);
        if (args is { Length: > 0 })
        {
            // Mirth passes values for "?" placeholders as a list; turn them into numbered parameters
            var i = 0;
            cmd.CommandText = Regex.Replace(cmd.CommandText, @"\?", _ => (conn is Oracle.ManagedDataAccess.Client.OracleConnection ? ":p" : "@p") + (i++));
            for (var k = 0; k < args.Length; k++)
            {
                var p = cmd.CreateParameter(); p.ParameterName = "p" + k; p.Value = args[k] ?? DBNull.Value; cmd.Parameters.Add(p);
            }
        }
        return cmd;
    }

    public ScriptResultSet Query(string sql, object?[]? args)
    {
        using var cmd = Command(sql, args);
        using var r = cmd.ExecuteReaderAsync(ct).GetAwaiter().GetResult();
        var cols = Enumerable.Range(0, r.FieldCount).Select(r.GetName).ToArray();
        var rows = new List<object?[]>();
        while (r.ReadAsync(ct).GetAwaiter().GetResult())
        {
            if (rows.Count >= ScriptDb.MaxRows) throw new InvalidOperationException($"The query returned more than {ScriptDb.MaxRows} rows. Add a WHERE clause or a LIMIT.");
            var row = new object?[cols.Length];
            for (var i = 0; i < cols.Length; i++) row[i] = r.IsDBNull(i) ? null : r.GetValue(i);
            rows.Add(row);
        }
        return new ScriptResultSet(cols, rows);
    }

    public int Update(string sql, object?[]? args)
    {
        using var cmd = Command(sql, args);
        return cmd.ExecuteNonQueryAsync(ct).GetAwaiter().GetResult();
    }

    public void Close() => conn.Close();
}

/// <summary>Rows already read into memory, walked like a JDBC result set (next(), getString(...)).</summary>
public sealed class ScriptResultSet(string[] columns, List<object?[]> rows)
{
    private int _pos = -1;
    public bool Next() => ++_pos < rows.Count;
    public void BeforeFirst() => _pos = -1;
    public bool First() { _pos = 0; return rows.Count > 0; }
    public int Size() => rows.Count;
    public string[] Columns() => columns;
    private object? Value(object col)
    {
        if (_pos < 0 || _pos >= rows.Count) throw new InvalidOperationException("Call next() before reading a value.");
        int i;
        if (col is double d) i = (int)d - 1;                      // JDBC columns count from 1
        else if (col is int n) i = n - 1;
        else
        {
            i = Array.FindIndex(columns, c => string.Equals(c, col?.ToString(), StringComparison.OrdinalIgnoreCase));
            if (i < 0) throw new InvalidOperationException($"No column named '{col}'.");
        }
        return rows[_pos][i];
    }
    public string? GetString(object col) => Value(col) switch { null => null, DateTime t => t.ToString("yyyy-MM-dd HH:mm:ss"), var v => Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture) };
    public double GetNumber(object col) => Value(col) is { } v ? Convert.ToDouble(v, System.Globalization.CultureInfo.InvariantCulture) : 0;
    public bool GetBoolean(object col) => Value(col) is { } v && (v is bool b ? b : v.ToString() is "1" or "true" or "t");
    public bool WasNull(object col) => Value(col) is null;
}

public static class Jdbc
{
    /// <summary>Turns a JDBC URL into a .NET connection string. Supports PostgreSQL, SQL Server and jTDS.</summary>
    public static (string Kind, string ConnectionString) ToConnectionString(string driver, string url, string user, string password)
    {
        url = url.Trim();
        var pg = Regex.Match(url, @"^jdbc:postgresql://(?<host>[^:/?]+)(:(?<port>\d+))?/(?<db>[^?;]+)", RegexOptions.IgnoreCase);
        if (pg.Success)
        {
            var b = new Npgsql.NpgsqlConnectionStringBuilder { Host = pg.Groups["host"].Value, Database = pg.Groups["db"].Value, Username = user, Password = password, Timeout = 15 };
            if (pg.Groups["port"].Success) b.Port = int.Parse(pg.Groups["port"].Value);
            return ("postgres", b.ConnectionString);
        }
        var ms = Regex.Match(url, @"^jdbc:(sqlserver|jtds:sqlserver)://(?<host>[^:/;\\]+)(\\(?<inst>[^:;/]+))?(:(?<port>\d+))?(/(?<db>[^;]+))?(?<rest>;.*)?$", RegexOptions.IgnoreCase);
        if (ms.Success)
        {
            var server = ms.Groups["host"].Value + (ms.Groups["inst"].Success ? "\\" + ms.Groups["inst"].Value : "") + (ms.Groups["port"].Success ? "," + ms.Groups["port"].Value : "");
            var b = new Microsoft.Data.SqlClient.SqlConnectionStringBuilder { DataSource = server, UserID = user, Password = password, ConnectTimeout = 15, TrustServerCertificate = true };
            var db = ms.Groups["db"].Value;
            foreach (var part in ms.Groups["rest"].Value.Split(';', StringSplitOptions.RemoveEmptyEntries))
            {
                var kv = part.Split('=', 2);
                if (kv.Length == 2 && kv[0].Trim().Equals("databaseName", StringComparison.OrdinalIgnoreCase)) db = kv[1].Trim();
                if (kv.Length == 2 && kv[0].Trim().Equals("encrypt", StringComparison.OrdinalIgnoreCase)) b.Encrypt = kv[1].Trim().Equals("true", StringComparison.OrdinalIgnoreCase);
            }
            if (db.Length > 0) b.InitialCatalog = db;
            return ("sqlserver", b.ConnectionString);
        }
        // jdbc:mysql://host:3306/db?useSSL=false&... and jdbc:mariadb://... (MySQL Connector/J options are mostly ignored; SSL is kept when asked for)
        var my = Regex.Match(url, @"^jdbc:(mysql|mariadb)://(?<host>[^:/?,]+)(:(?<port>\d+))?(/(?<db>[^?;]*))?(\?(?<q>.*))?$", RegexOptions.IgnoreCase);
        if (my.Success)
        {
            var b = new MySqlConnector.MySqlConnectionStringBuilder { Server = my.Groups["host"].Value, UserID = user, Password = password, ConnectionTimeout = 15, AllowZeroDateTime = true, ConvertZeroDateTime = true };
            if (my.Groups["port"].Success) b.Port = uint.Parse(my.Groups["port"].Value);
            if (my.Groups["db"].Value.Length > 0) b.Database = my.Groups["db"].Value;
            foreach (var part in my.Groups["q"].Value.Split('&', StringSplitOptions.RemoveEmptyEntries))
            {
                var kv = part.Split('=', 2);
                if (kv.Length != 2) continue;
                var k = kv[0].Trim().ToLowerInvariant(); var v = Uri.UnescapeDataString(kv[1].Trim());
                if (k is "usessl" && v.Equals("false", StringComparison.OrdinalIgnoreCase)) b.SslMode = MySqlConnector.MySqlSslMode.None;
                if (k is "usessl" && v.Equals("true", StringComparison.OrdinalIgnoreCase)) b.SslMode = MySqlConnector.MySqlSslMode.Required;
                if (k is "allowpublickeyretrieval" && v.Equals("true", StringComparison.OrdinalIgnoreCase)) b.AllowPublicKeyRetrieval = true;
                if (k is "characterencoding" or "charset") b.CharacterSet = v.Equals("UTF-8", StringComparison.OrdinalIgnoreCase) ? "utf8mb4" : v;
            }
            return ("mysql", b.ConnectionString);
        }
        var ora = Regex.Match(url, @"^jdbc:oracle:thin:@(//)?(?<host>[^:/]+)(:(?<port>\d+))?[:/](?<svc>[^?]+)$", RegexOptions.IgnoreCase);
        if (ora.Success)
            return ("oracle", $"User Id={user};Password={password};Data Source={ora.Groups["host"].Value}:{(ora.Groups["port"].Success ? ora.Groups["port"].Value : "1521")}/{ora.Groups["svc"].Value};Connection Timeout=15");
        throw new InvalidOperationException($"Database address '{Regex.Replace(url, @"password=[^;&]*", "password=***", RegexOptions.IgnoreCase)}' is not supported. Use a PostgreSQL, SQL Server, MySQL/MariaDB or Oracle JDBC address.");
    }
}

/// <summary>Mirth FileUtil, limited to the tenant's data folder (or absolute paths when the server allows them).</summary>
public sealed class ScriptFiles(EngineOptions options, Guid tenantId)
{
    private string Path_(string path)
    {
        if (tenantId == Guid.Empty) throw new InvalidOperationException("File access is not available here.");
        var dir = System.IO.Path.GetDirectoryName(path) ?? "";
        var full = System.IO.Path.Combine(PathGuard.Resolve(options, tenantId, dir.Length == 0 ? "." : dir), System.IO.Path.GetFileName(path));
        return full;
    }
    public string Read(string path) => File.ReadAllText(Path_(path));
    public string ReadBase64(string path) => Convert.ToBase64String(File.ReadAllBytes(Path_(path)));
    public bool Exists(string path) => File.Exists(Path_(path));
    public void Write(string path, bool append, string data)
    {
        var full = Path_(path);
        Directory.CreateDirectory(System.IO.Path.GetDirectoryName(full)!);
        if (append) File.AppendAllText(full, data, Encoding.UTF8); else File.WriteAllText(full, data, Encoding.UTF8);
    }
    public void Delete(string path) { var f = Path_(path); if (File.Exists(f)) File.Delete(f); }
}

/// <summary>HTTP calls for scripts (behind the Apache HttpClient look-alike). Same network guard as the HTTP connector.</summary>
public sealed class ScriptHttp(EngineOptions options, CancellationToken ct) : IDisposable
{
    private HttpClient? _http;
    private int _calls;
    public const int MaxBytes = 20 * 1024 * 1024;

    public ScriptHttpResponse Send(string method, string url, string headersJson, string? body, string? contentType)
    {
        if (++_calls > 100) throw new InvalidOperationException("A script may make at most 100 HTTP calls per run.");
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https")) throw new InvalidOperationException($"'{url}' is not a web address.");
        _http ??= SafeHttp.Create(options, 60);
        using var req = new HttpRequestMessage(new HttpMethod(method), uri);
        var headers = System.Text.Json.JsonSerializer.Deserialize<List<string[]>>(headersJson) ?? [];
        string? ctHeader = contentType;
        foreach (var h in headers)
        {
            if (h.Length != 2) continue;
            if (h[0].Equals("Content-Type", StringComparison.OrdinalIgnoreCase)) { ctHeader ??= h[1]; continue; }
            if (h[0].Equals("Content-Encoding", StringComparison.OrdinalIgnoreCase) || h[0].Equals("Content-Length", StringComparison.OrdinalIgnoreCase)) continue;
            req.Headers.TryAddWithoutValidation(h[0], h[1]);
        }
        if (body is not null)
        {
            req.Content = new StringContent(body, Encoding.UTF8);
            if (ctHeader is not null) { req.Content.Headers.Remove("Content-Type"); req.Content.Headers.TryAddWithoutValidation("Content-Type", ctHeader); }
        }
        using var resp = _http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct).GetAwaiter().GetResult();
        using var stream = resp.Content.ReadAsStream(ct);
        using var ms = new MemoryStream();
        var buf = new byte[81920]; int n;
        while ((n = stream.Read(buf, 0, buf.Length)) > 0) { ms.Write(buf, 0, n); if (ms.Length > MaxBytes) throw new InvalidOperationException("The response is larger than 20 MB."); }
        var text = Encoding.UTF8.GetString(ms.ToArray());
        var outHeaders = resp.Headers.Concat(resp.Content.Headers).SelectMany(h => h.Value.Select(v => new[] { h.Key, v })).ToList();
        return new ScriptHttpResponse((int)resp.StatusCode, resp.ReasonPhrase ?? "", text, System.Text.Json.JsonSerializer.Serialize(outHeaders));
    }

    public void Dispose() => _http?.Dispose();
}
public sealed record ScriptHttpResponse(int Status, string Reason, string Body, string HeadersJson);
/// <summary>
/// Which destinations a message goes to. A source filter or transformer removes destinations by name, or by their number
/// (1 = first destination) as Mirth's metadata ids. Removed destinations are marked Filtered for that message.
/// </summary>
public sealed class DestinationSet(IEnumerable<string> names)
{
    private readonly List<string> _all = names.ToList();
    private readonly HashSet<string> _removed = new(StringComparer.OrdinalIgnoreCase);
    private string? Resolve(string x) => int.TryParse(x, out var n) && n >= 1 && n <= _all.Count ? _all[n - 1] : _all.FirstOrDefault(a => a.Equals(x, StringComparison.OrdinalIgnoreCase));
    public bool Remove(string[] items) { var any = false; foreach (var i in items) if (Resolve(i) is { } n) any |= _removed.Add(n); return any; }
    public void RemoveAll() { foreach (var n in _all) _removed.Add(n); }
    public bool RemoveAllExcept(string[] items)
    {
        var keep = items.Select(Resolve).Where(n => n is not null).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var any = false;
        foreach (var n in _all.Where(n => !keep.Contains(n))) any |= _removed.Add(n);
        return any;
    }
    public bool Contains(string x) => Resolve(x) is { } n && !_removed.Contains(n);
    public int Count() => _all.Count(n => !_removed.Contains(n));
    public bool IsRemoved(string name) => _removed.Contains(name);
}