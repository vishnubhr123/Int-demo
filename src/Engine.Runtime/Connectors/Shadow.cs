using System.Text;
using Engine.Core;
using Microsoft.Extensions.Logging;

namespace Engine.Runtime.Connectors;

/// <summary>
/// Shadow mode (Engine:ShadowMode=true): every destination except channel-to-channel routing is replaced by this capture
/// destination, so a server that receives a copy of production traffic never sends anything out. What it would have sent is
/// written to the tenant folder under _shadow/{channel}/{destination}/, named after the source file (or the message id),
/// for tools/shadow/compare.mjs to compare with what the old system sent.
/// </summary>
public sealed class CaptureDestination(ConnectorContext ctx, string originalType) : IDestinationConnector
{
    public static string SafeName(string s)
    {
        var b = new StringBuilder();
        foreach (var ch in s) b.Append(char.IsLetterOrDigit(ch) || ch is '-' or '_' or '.' ? ch : '_');
        var r = b.ToString().Trim('.');
        return r.Length == 0 ? "_" : r.Length > 120 ? r[..120] : r;
    }

    public async Task SendAsync(OutboundMessage m, CancellationToken ct)
    {
        var name = m.SourceMap.TryGetValue("filename", out var f) && f.Length > 0 ? SafeName(Path.GetFileName(f)) : m.MessageId.ToString("N");
        var dir = PathGuard.Resolve(ctx.Options, ctx.TenantId, Path.Combine("_shadow", SafeName(ctx.ChannelName), SafeName(m.DestinationName)));
        Directory.CreateDirectory(dir);
        var path = Path.Combine(dir, name);
        if (File.Exists(path)) path = Path.Combine(dir, $"{Path.GetFileNameWithoutExtension(name)}.{m.MessageId:N}{Path.GetExtension(name)}");
        await File.WriteAllTextAsync(path, m.Content, ct);
        ctx.Logger.LogDebug("Shadow mode: {Type} destination {Destination} of {Channel} captured to {Path}", originalType, m.DestinationName, ctx.ChannelName, path);
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}
