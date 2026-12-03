using System.Collections.Concurrent;
using Microsoft.Extensions.Logging;
namespace Engine.Runtime.Engine;

public sealed record LogLine(DateTime At, string Level, string Category, string Text);

/// <summary>The last lines the server wrote (Mirth "Server Log"). Kept in memory on each node; it contains every tenant, so only platform administrators read it.</summary>
public sealed class ServerLog : ILoggerProvider
{
    private readonly ConcurrentQueue<LogLine> _lines = new();
    public const int Max = 2000;

    public IReadOnlyList<LogLine> Recent(int n) => _lines.Reverse().Take(n).ToList();

    internal void Add(LogLine l)
    {
        _lines.Enqueue(l);
        while (_lines.Count > Max && _lines.TryDequeue(out _)) { }
    }

    public ILogger CreateLogger(string categoryName) => new Writer(this, categoryName);
    public void Dispose() { }

    private sealed class Writer(ServerLog log, string category) : ILogger
    {
        private readonly string _short = category[(category.LastIndexOf('.') + 1)..];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel level) => level >= LogLevel.Information;
        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? ex, Func<TState, Exception?, string> fmt)
        {
            if (!IsEnabled(level)) return;
            var text = fmt(state, ex);
            if (ex is not null) text += " | " + ex.GetType().Name + ": " + ex.Message;
            log.Add(new LogLine(DateTime.UtcNow, level.ToString().ToUpperInvariant(), _short, text.Length > 2000 ? text[..2000] : text));
        }
    }
}

public sealed record ConnectionEvent(DateTime At, Guid ChannelId, string Channel, string Connector, string Event, string Detail);

/// <summary>What each connector did recently, per tenant (Mirth "Connection Log"): files read, messages received, deliveries sent or failed.</summary>
public sealed class ConnectionLog
{
    private readonly ConcurrentDictionary<Guid, ConcurrentQueue<ConnectionEvent>> _byTenant = new();
    public const int MaxPerTenant = 1000;

    public void Add(Guid tenantId, Guid channelId, string channel, string connector, string evt, string detail = "")
    {
        var q = _byTenant.GetOrAdd(tenantId, _ => new());
        q.Enqueue(new ConnectionEvent(DateTime.UtcNow, channelId, channel, connector, evt, detail.Length > 500 ? detail[..500] : detail));
        while (q.Count > MaxPerTenant && q.TryDequeue(out _)) { }
    }

    public IReadOnlyList<ConnectionEvent> Recent(Guid tenantId, int n, Guid? channelId = null) =>
        _byTenant.TryGetValue(tenantId, out var q) ? q.Reverse().Where(e => channelId is null || e.ChannelId == channelId).Take(n).ToList() : [];
}
