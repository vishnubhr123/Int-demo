using System.IO.Ports;
using System.Net;
using System.Net.Sockets;
using System.Text;
using Engine.Core;
using Microsoft.Extensions.Logging;

namespace Engine.Runtime.Connectors;

/// <summary>
/// ASTM E1381 (CLSI LIS01-A2) low-level protocol used by laboratory analysers, over TCP or a serial port.
/// A message is sent as ENQ, numbered frames (STX FN text ETB|ETX checksum CR LF) each acknowledged with ACK, then EOT.
/// The message content is the ASTM E1394 records (H, P, O, R, C, L...) separated by CR.
/// </summary>
public static class Astm
{
    public const byte ENQ = 0x05, ACK = 0x06, NAK = 0x15, EOT = 0x04, STX = 0x02, ETX = 0x03, ETB = 0x17, CR = 0x0D, LF = 0x0A;
    /// <summary>Most text in one frame (E1381 allows 247 bytes per frame including control characters).</summary>
    public const int MaxFrameText = 240;

    public static string Checksum(ReadOnlySpan<byte> fnToEnd)
    {
        var sum = 0;
        foreach (var b in fnToEnd) sum = (sum + b) & 0xFF;
        return sum.ToString("X2");
    }

    /// <summary>Builds the frames for one message: every record ends with CR, long records are split over frames (ETB), the last frame of a record ends with ETX.</summary>
    public static List<byte[]> Frames(string message)
    {
        var frames = new List<byte[]>();
        var records = message.Replace("\r\n", "\r").Replace('\n', '\r').Split('\r', StringSplitOptions.RemoveEmptyEntries);
        var fn = 1;
        foreach (var rec in records)
        {
            var text = rec + "\r";
            for (var i = 0; i < text.Length; i += MaxFrameText)
            {
                var part = text.Substring(i, Math.Min(MaxFrameText, text.Length - i));
                var last = i + MaxFrameText >= text.Length;
                var body = new List<byte> { (byte)('0' + fn) };
                body.AddRange(Encoding.Latin1.GetBytes(part));
                body.Add(last ? ETX : ETB);
                var cs = Checksum(body.ToArray());
                var f = new List<byte> { STX };
                f.AddRange(body);
                f.AddRange(Encoding.ASCII.GetBytes(cs));
                f.Add(CR); f.Add(LF);
                frames.Add(f.ToArray());
                fn = (fn + 1) % 8;
            }
        }
        return frames;
    }

    /// <summary>Sends one message. Throws when the receiver does not accept the session or a frame after 6 tries.</summary>
    public static async Task SendAsync(Stream s, string message, TimeSpan timeout, CancellationToken ct)
    {
        var reader = new ByteReader(s);
        await WriteAsync(s, [ENQ], ct);
        var a = await reader.ReadAsync(timeout, ct);
        if (a == NAK) throw new IOException("The instrument is busy (it answered NAK to ENQ). The message will be tried again.");
        if (a != ACK) throw new IOException($"The receiver did not accept the session (answered 0x{a:X2} instead of ACK).");
        foreach (var f in Frames(message))
        {
            var ok = false;
            for (var attempt = 0; attempt < 6 && !ok; attempt++)
            {
                await WriteAsync(s, f, ct);
                var r = await reader.ReadAsync(timeout, ct);
                if (r == ACK) ok = true;
                else if (r == EOT) throw new IOException("The receiver stopped the transfer (EOT).");
            }
            if (!ok) throw new IOException("The receiver refused a frame 6 times (NAK).");
        }
        await WriteAsync(s, [EOT], ct);
    }

    /// <summary>Receives one message: waits for ENQ, acknowledges valid frames, returns the records at EOT. Null when the connection closed.</summary>
    public static async Task<string?> ReceiveAsync(Stream s, int maxBytes, CancellationToken ct, ByteReader? reader = null)
    {
        reader ??= new ByteReader(s);
        int b;
        do { b = await reader.ReadAsync(null, ct); if (b < 0) return null; } while (b != ENQ);
        await WriteAsync(s, [ACK], ct);
        var text = new StringBuilder();
        var expected = 1;
        while (true)
        {
            b = await reader.ReadAsync(TimeSpan.FromSeconds(30), ct);
            if (b < 0) return null;
            if (b == EOT) return text.ToString().TrimEnd('\r');
            if (b == ENQ) { await WriteAsync(s, [ACK], ct); continue; }
            if (b != STX) continue;
            var frame = new List<byte>();
            int end;
            while (true)
            {
                end = await reader.ReadAsync(TimeSpan.FromSeconds(30), ct);
                if (end < 0) return null;
                if (end is ETX or ETB) { frame.Add((byte)end); break; }
                frame.Add((byte)end);
                if (frame.Count > 64 * 1024) throw new InvalidDataException("ASTM frame too large.");
            }
            var c1 = await reader.ReadAsync(TimeSpan.FromSeconds(30), ct);
            var c2 = await reader.ReadAsync(TimeSpan.FromSeconds(30), ct);
            // CR LF after the checksum
            var cr = await reader.ReadAsync(TimeSpan.FromSeconds(30), ct);
            if (cr == CR) await reader.ReadAsync(TimeSpan.FromSeconds(30), ct);
            var got = $"{(char)c1}{(char)c2}".ToUpperInvariant();
            var fn = frame.Count > 0 ? frame[0] - '0' : -1;
            if (got != Checksum(frame.ToArray()) || fn < 0 || fn > 7)
            {
                await WriteAsync(s, [NAK], ct);
                continue;
            }
            // a repeated frame (our ACK was lost) is acknowledged again but not added twice
            if (fn == (expected + 7) % 8) { await WriteAsync(s, [ACK], ct); continue; }
            text.Append(Encoding.Latin1.GetString(frame.ToArray(), 1, frame.Count - 2));
            if (text.Length > maxBytes) throw new InvalidDataException("ASTM message too large.");
            expected = (fn + 1) % 8;
            await WriteAsync(s, [ACK], ct);
        }
    }

    private static async Task WriteAsync(Stream s, byte[] data, CancellationToken ct)
    {
        await s.WriteAsync(data, ct);
        await s.FlushAsync(ct);
    }
}

/// <summary>Reads single bytes from a stream with an optional timeout per byte. Returns -1 when the stream ended.</summary>
public sealed class ByteReader(Stream s)
{
    private readonly byte[] _buf = new byte[4096];
    private int _pos, _len;

    public async Task<int> ReadAsync(TimeSpan? timeout, CancellationToken ct)
    {
        if (_pos < _len) return _buf[_pos++];
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        if (timeout is { } t) cts.CancelAfter(t);
        try { _len = await s.ReadAsync(_buf, cts.Token); }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { throw new TimeoutException("No answer from the other side in time."); }
        _pos = 0;
        if (_len <= 0) return -1;
        return _buf[_pos++];
    }
}

/// <summary>ASTM listener: laboratory instruments connect over TCP and send results.</summary>
public sealed class AstmSource(ConnectorContext ctx) : ISourceConnector
{
    private TcpListener? _listener;
    private CancellationTokenSource? _cts;
    private Task? _accept;

    public Task StartAsync(MessageSink sink, CancellationToken ct)
    {
        _listener = new TcpListener(IPAddress.Parse(ctx.Config.Get("bindAddress", "0.0.0.0")), ctx.Config.GetInt("port", 5000));
        _listener.Start();
        _cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var token = _cts.Token;
        _accept = Task.Run(async () =>
        {
            while (!token.IsCancellationRequested)
            {
                TcpClient client;
                try { client = await _listener.AcceptTcpClientAsync(token); }
                catch (OperationCanceledException) { break; }
                catch (Exception ex) { ctx.Logger.LogWarning(ex, "ASTM accept failed"); continue; }
                _ = Task.Run(() => HandleAsync(client, sink, token), token);
            }
        }, token);
        return Task.CompletedTask;
    }

    private async Task HandleAsync(TcpClient client, MessageSink sink, CancellationToken ct)
    {
        using (client)
        {
            var remote = client.Client.RemoteEndPoint?.ToString() ?? "";
            try
            {
                var stream = client.GetStream();
                var reader = new ByteReader(stream);
                while (!ct.IsCancellationRequested)
                {
                    var msg = await Astm.ReceiveAsync(stream, ctx.Options.MaxMessageBytes, ct, reader);
                    if (msg is null) break;
                    if (msg.Length == 0) continue;
                    await sink(new InboundMessage(msg, new Dictionary<string, string> { ["source"] = "astm", ["remoteAddress"] = remote }), ct);
                }
            }
            catch (OperationCanceledException) { }
            catch (Exception ex) { ctx.Logger.LogDebug(ex, "ASTM connection ended"); }
        }
    }

    public async ValueTask DisposeAsync()
    {
        _cts?.Cancel();
        _listener?.Stop();
        if (_accept is not null) { try { await _accept; } catch { /* stopping */ } }
        _cts?.Dispose();
    }
}

/// <summary>Sends ASTM messages (for example orders) to an instrument or middleware over TCP.</summary>
public sealed class AstmDestination(ConnectorContext ctx) : IDestinationConnector
{
    public async Task SendAsync(OutboundMessage m, CancellationToken ct)
    {
        var host = ctx.Config.Require("host");
        await NetworkGuard.EnsureAllowedAsync(host, ctx.Options, ct);
        using var client = new TcpClient();
        var timeout = TimeSpan.FromSeconds(ctx.Config.GetInt("timeoutSeconds", 15));
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(timeout * 4);
        await client.ConnectAsync(host, ctx.Config.GetInt("port", 5000), cts.Token);
        await Astm.SendAsync(client.GetStream(), m.Content, timeout, cts.Token);
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

/// <summary>Opens a serial (RS-232) port with the connector's settings.</summary>
internal static class Serial
{
    public static SerialPort Open(ConnectorConfig cfg, EngineOptions o)
    {
        if (!o.AllowSerialPorts) throw new InvalidOperationException("Serial ports are switched off on this server. An administrator can allow them with Engine:AllowSerialPorts=true on the machine the device is plugged into.");
        var name = cfg.Require("portName");
        if (!System.Text.RegularExpressions.Regex.IsMatch(name, @"^(COM\d{1,3}|/dev/tty[A-Za-z0-9]{1,12})$", System.Text.RegularExpressions.RegexOptions.IgnoreCase))
            throw new ArgumentException("Port name must look like COM3 (Windows) or /dev/ttyUSB0 (Linux).");
        var p = new SerialPort(name, cfg.GetInt("baudRate", 9600),
            Enum.TryParse<Parity>(cfg.Get("parity", "None"), true, out var par) ? par : Parity.None,
            cfg.GetInt("dataBits", 8),
            cfg.Get("stopBits", "One") switch { "Two" or "2" => StopBits.Two, "OnePointFive" or "1.5" => StopBits.OnePointFive, _ => StopBits.One })
        {
            Handshake = Enum.TryParse<Handshake>(cfg.Get("handshake", "None"), true, out var hs) ? hs : Handshake.None,
            Encoding = Encoding.Latin1,
            ReadTimeout = SerialPort.InfiniteTimeout,
            WriteTimeout = cfg.GetInt("timeoutSeconds", 15) * 1000
        };
        p.Open();
        return p;
    }

    /// <summary>Reads one message with the chosen framing: astm (E1381), mllp, line (one message per line) or end (a message ends with endChar).</summary>
    public static async Task<string?> ReadAsync(Stream s, ByteReader reader, string framing, char endChar, int max, CancellationToken ct)
    {
        switch (framing)
        {
            case "astm": return await Astm.ReceiveAsync(s, max, ct, reader);
            case "mllp":
            {
                var sb = new StringBuilder();
                int b;
                do { b = await reader.ReadAsync(null, ct); if (b < 0) return null; } while (b != Mllp.StartBlock);
                while ((b = await reader.ReadAsync(null, ct)) >= 0 && b != Mllp.EndBlock) { sb.Append((char)b); if (sb.Length > max) throw new InvalidDataException("Message too large."); }
                if (b < 0) return null;
                return sb.ToString();
            }
            default:
            {
                var end = framing == "line" ? '\n' : endChar;
                var sb = new StringBuilder();
                while (true)
                {
                    var b = await reader.ReadAsync(null, ct);
                    if (b < 0) return sb.Length > 0 ? sb.ToString() : null;
                    if (b == end) { var t = sb.ToString().TrimEnd('\r'); if (t.Length > 0) return t; sb.Clear(); continue; }
                    sb.Append((char)b);
                    if (sb.Length > max) throw new InvalidDataException("Message too large.");
                }
            }
        }
    }

    public static async Task WriteAsync(Stream s, string framing, char endChar, string message, TimeSpan timeout, CancellationToken ct)
    {
        switch (framing)
        {
            case "astm": await Astm.SendAsync(s, message, timeout, ct); break;
            case "mllp": await Mllp.WriteFrameAsync(s, message.Replace("\r\n", "\r").Replace('\n', '\r'), ct); break;
            default:
                await s.WriteAsync(Encoding.Latin1.GetBytes(message + (framing == "line" ? "\r\n" : endChar.ToString())), ct);
                await s.FlushAsync(ct);
                break;
        }
    }

    public static char EndChar(ConnectorConfig cfg)
    {
        var v = cfg.Get("endChar", "\\x03");
        if (v.StartsWith("\\x") && v.Length == 4 && int.TryParse(v[2..], System.Globalization.NumberStyles.HexNumber, null, out var n)) return (char)n;
        return v.Length > 0 ? v[0] : '\x03';
    }
}

/// <summary>Serial port reader: instruments and devices on RS-232 (for example a lab analyser speaking ASTM). Runs on one server only.</summary>
public sealed class SerialSource(ConnectorContext ctx) : ISourceConnector
{
    private CancellationTokenSource? _cts;
    private Task? _loop;

    public Task StartAsync(MessageSink sink, CancellationToken ct)
    {
        var port = Serial.Open(ctx.Config, ctx.Options);
        _cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var token = _cts.Token;
        var framing = ctx.Config.Get("framing", "astm");
        var end = Serial.EndChar(ctx.Config);
        _loop = Task.Run(async () =>
        {
            using (port)
            {
                var s = port.BaseStream;
                var reader = new ByteReader(s);
                token.Register(() => { try { port.Close(); } catch { /* closing */ } });
                while (!token.IsCancellationRequested)
                {
                    try
                    {
                        var msg = await Serial.ReadAsync(s, reader, framing, end, ctx.Options.MaxMessageBytes, token);
                        if (msg is null) break;
                        if (msg.Length == 0) continue;
                        await sink(new InboundMessage(msg, new Dictionary<string, string> { ["source"] = "serial", ["port"] = port.PortName }), token);
                    }
                    catch (OperationCanceledException) { break; }
                    catch (Exception ex) when (!token.IsCancellationRequested)
                    {
                        ctx.Logger.LogWarning(ex, "Serial read failed on {Port}", port.PortName);
                        try { await Task.Delay(1000, token); } catch (OperationCanceledException) { break; }
                    }
                    catch { break; }
                }
            }
        }, token);
        return Task.CompletedTask;
    }

    public async ValueTask DisposeAsync()
    {
        _cts?.Cancel();
        if (_loop is not null) { try { await _loop; } catch { /* stopping */ } }
        _cts?.Dispose();
    }
}

/// <summary>Serial port writer. One message at a time; the port stays open between messages.</summary>
public sealed class SerialDestination(ConnectorContext ctx) : IDestinationConnector
{
    private readonly SemaphoreSlim _lock = new(1, 1);
    private SerialPort? _port;

    public async Task SendAsync(OutboundMessage m, CancellationToken ct)
    {
        await _lock.WaitAsync(ct);
        try
        {
            if (_port is not { IsOpen: true }) { _port?.Dispose(); _port = Serial.Open(ctx.Config, ctx.Options); }
            try { await Serial.WriteAsync(_port.BaseStream, ctx.Config.Get("framing", "astm"), Serial.EndChar(ctx.Config), m.Content, TimeSpan.FromSeconds(ctx.Config.GetInt("timeoutSeconds", 15)), ct); }
            catch { _port.Dispose(); _port = null; throw; }
        }
        finally { _lock.Release(); }
    }

    public ValueTask DisposeAsync() { _port?.Dispose(); return ValueTask.CompletedTask; }
}
