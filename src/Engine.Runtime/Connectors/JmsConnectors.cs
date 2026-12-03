using Apache.NMS;
using Apache.NMS.ActiveMQ;
using Engine.Core;
using Microsoft.Extensions.Logging;
namespace Engine.Runtime.Connectors;

/// <summary>JMS over ActiveMQ OpenWire (ActiveMQ Classic and Artemis with OpenWire, Amazon MQ for ActiveMQ).</summary>
internal static class Jms
{
    public static async Task<IConnection> ConnectAsync(ConnectorConfig cfg, EngineOptions o, CancellationToken ct)
    {
        var uri = cfg.Require("brokerUri");
        if (!Uri.TryCreate(uri.Replace("failover:(", "").TrimEnd(')').Split(',')[0], UriKind.Absolute, out var u)) throw new ArgumentException("Broker address must look like tcp://host:61616 or ssl://host:61617.");
        await NetworkGuard.EnsureAllowedAsync(u.Host, o, ct);
        var factory = new ConnectionFactory(uri);
        var user = cfg.Get("username");
        var conn = user.Length > 0 ? await factory.CreateConnectionAsync(user, cfg.Get("password")) : await factory.CreateConnectionAsync();
        if (cfg.Get("clientId") is { Length: > 0 } id) conn.ClientId = id;
        await conn.StartAsync();
        return conn;
    }

    public static IDestination Destination(ISession s, ConnectorConfig cfg)
    {
        var name = cfg.Require("destinationName");
        return cfg.Get("destinationType", "queue").Equals("topic", StringComparison.OrdinalIgnoreCase) ? s.GetTopic(name) : s.GetQueue(name);
    }
}

/// <summary>JMS Listener: takes messages from a queue or topic. A message is acknowledged only after it is stored, so nothing is lost if the server stops.</summary>
public sealed class JmsSource(ConnectorContext ctx) : ISourceConnector
{
    private CancellationTokenSource? _cts;
    private Task? _loop;

    public Task StartAsync(MessageSink sink, CancellationToken ct)
    {
        _cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var token = _cts.Token;
        _loop = Task.Run(async () =>
        {
            while (!token.IsCancellationRequested)
            {
                try { await RunAsync(sink, token); }
                catch (OperationCanceledException) when (token.IsCancellationRequested) { break; }
                catch (Exception ex)
                {
                    ctx.Logger.LogWarning(ex, "JMS source of channel {Channel} lost its connection; retrying", ctx.ChannelName);
                    try { await Task.Delay(TimeSpan.FromSeconds(5), token); } catch (OperationCanceledException) { break; }
                }
            }
        }, token);
        return Task.CompletedTask;
    }

    private async Task RunAsync(MessageSink sink, CancellationToken ct)
    {
        var cfg = ctx.Config;
        using var conn = await Jms.ConnectAsync(cfg, ctx.Options, ct);
        using var session = await conn.CreateSessionAsync(AcknowledgementMode.ClientAcknowledge);
        var dest = Jms.Destination(session, cfg);
        var selector = cfg.Get("selector");
        var subscription = cfg.Get("subscriptionName");
        using var consumer = dest is ITopic topic && subscription.Length > 0
            ? await session.CreateDurableConsumerAsync(topic, subscription, selector.Length > 0 ? selector : null)
            : await session.CreateConsumerAsync(dest, selector.Length > 0 ? selector : null);
        while (!ct.IsCancellationRequested)
        {
            var m = await consumer.ReceiveAsync(TimeSpan.FromSeconds(2));
            if (m is null) continue;
            var text = m switch
            {
                ITextMessage t => t.Text ?? "",
                IBytesMessage b => Convert.ToBase64String(b.Content),
                _ => m.ToString() ?? ""
            };
            var map = new Dictionary<string, string> { ["source"] = "jms", ["jmsMessageId"] = m.NMSMessageId ?? "", ["jmsDestination"] = cfg.Get("destinationName") };
            if (m.NMSCorrelationID is { Length: > 0 } corr) map["jmsCorrelationId"] = corr;
            foreach (var key in m.Properties.Keys) map["jms." + key] = m.Properties[key.ToString()!]?.ToString() ?? "";
            var res = await sink(new InboundMessage(text, map, m.NMSCorrelationID, string.IsNullOrEmpty(m.NMSMessageId) ? null : "jms|" + m.NMSMessageId), ct);
            // a message is acknowledged once it is safely stored; on a processing error it is stored as an error, so it is acknowledged too
            await m.AcknowledgeAsync();
            _ = res;
        }
    }

    public async ValueTask DisposeAsync()
    {
        _cts?.Cancel();
        if (_loop is not null) { try { await _loop; } catch { /* stopping */ } }
        _cts?.Dispose();
    }
}

/// <summary>JMS Sender: puts each message on a queue or topic as a persistent text message.</summary>
public sealed class JmsDestination(ConnectorContext ctx) : IDestinationConnector
{
    private IConnection? _conn;
    private readonly SemaphoreSlim _lock = new(1, 1);

    private async Task<IConnection> ConnAsync(CancellationToken ct)
    {
        if (_conn is { IsStarted: true }) return _conn;
        await _lock.WaitAsync(ct);
        try
        {
            if (_conn is { IsStarted: true }) return _conn;
            _conn?.Dispose();
            _conn = await Jms.ConnectAsync(ctx.Config, ctx.Options, ct);
            return _conn;
        }
        finally { _lock.Release(); }
    }

    public async Task SendAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = ctx.Config;
        var conn = await ConnAsync(ct);
        try
        {
            using var session = await conn.CreateSessionAsync(AcknowledgementMode.AutoAcknowledge);
            using var producer = await session.CreateProducerAsync(Jms.Destination(session, cfg));
            producer.DeliveryMode = MsgDeliveryMode.Persistent;
            var msg = await session.CreateTextMessageAsync(m.Content);
            msg.NMSCorrelationID = m.MessageId.ToString();
            foreach (var line in cfg.Get("properties").Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                var i = line.IndexOf('=');
                if (i > 0) msg.Properties.SetString(line[..i].Trim(), Templates.Render(line[(i + 1)..].Trim(), m, ctx.ChannelName));
            }
            await producer.SendAsync(msg);
        }
        catch
        {
            // drop the connection so the next attempt reconnects
            try { _conn?.Dispose(); } catch { }
            _conn = null;
            throw;
        }
    }

    public ValueTask DisposeAsync() { try { _conn?.Dispose(); } catch { } return ValueTask.CompletedTask; }
}
