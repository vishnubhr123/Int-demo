using System.Globalization;
using System.Text;
using Engine.Core;
namespace Engine.Runtime.Connectors;

/// <summary>
/// Document Writer: turns the message into a PDF or RTF file in a folder. Text only (as Mirth's Document Writer for
/// plain templates); lines wrap to the page and long documents continue on new pages. No third-party library.
/// </summary>
public sealed class DocumentDestination(ConnectorContext ctx) : IDestinationConnector
{
    public async Task SendAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = ctx.Config;
        var dir = PathGuard.Resolve(ctx.Options, ctx.TenantId, cfg.Require("directory"));
        Directory.CreateDirectory(dir);
        var format = cfg.Get("documentType", "pdf").ToLowerInvariant();
        var name = Templates.SafeFileName(Templates.Render(cfg.Get("fileName", "{{messageId}}." + format), m, ctx.ChannelName));
        var title = Templates.Render(cfg.Get("title"), m, ctx.ChannelName);
        var body = cfg.Get("template") is { Length: > 0 } tpl ? Templates.Render(tpl.Replace("{{content}}", m.Content), m, ctx.ChannelName) : m.Content;
        var bytes = format == "rtf" ? Rtf.Build(title, body) : Pdf.Build(title, body, cfg.Get("pageSize", "A4"), cfg.GetInt("fontSize", 10));
        var path = Path.Combine(dir, name);
        await File.WriteAllBytesAsync(path + ".tmp", bytes, ct);
        File.Move(path + ".tmp", path, overwrite: true);
    }
    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

/// <summary>Minimal PDF 1.4 writer using the built-in Courier and Helvetica-Bold fonts (nothing to embed or license).</summary>
public static class Pdf
{
    public static byte[] Build(string title, string text, string pageSize = "A4", int fontSize = 10)
    {
        var (w, h) = pageSize.Equals("letter", StringComparison.OrdinalIgnoreCase) ? (612.0, 792.0) : (595.0, 842.0);
        fontSize = Math.Clamp(fontSize, 6, 24);
        const double margin = 50;
        double lineH = fontSize * 1.3;
        // Courier: every character is 0.6 em wide, so wrapping is exact
        var perLine = (int)((w - 2 * margin) / (fontSize * 0.6));
        var lines = new List<string>();
        foreach (var raw in text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n'))
        {
            var s = raw.Replace("\t", "    ");
            if (s.Length == 0) { lines.Add(""); continue; }
            while (s.Length > perLine)
            {
                var cut = s.LastIndexOf(' ', perLine);
                if (cut <= perLine / 3) cut = perLine;
                lines.Add(s[..cut]);
                s = s[cut..].TrimStart();
            }
            lines.Add(s);
        }
        var firstPageTop = h - margin - (title.Length > 0 ? 28 : 0);
        var perFirst = Math.Max(1, (int)((firstPageTop - margin) / lineH));
        var perPage = Math.Max(1, (int)((h - 2 * margin) / lineH));
        var pages = new List<List<string>>();
        var idx = 0;
        do
        {
            var take = pages.Count == 0 ? perFirst : perPage;
            pages.Add(lines.Skip(idx).Take(take).ToList());
            idx += take;
        } while (idx < lines.Count);

        var objs = new List<string>();      // object bodies; object n is objs[n-1]
        objs.Add("<< /Type /Catalog /Pages 2 0 R >>");
        objs.Add("");                        // pages, filled in below
        objs.Add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>");
        objs.Add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
        var kids = new List<int>();
        for (var p = 0; p < pages.Count; p++)
        {
            var sb = new StringBuilder();
            var y = p == 0 ? firstPageTop : h - margin;
            if (p == 0 && title.Length > 0) sb.Append(Inv($"BT /F2 14 Tf {margin} {h - margin - 14} Td ({Esc(title)}) Tj ET\n"));
            sb.Append(Inv($"BT /F1 {fontSize} Tf {lineH} TL {margin} {y - fontSize} Td\n"));
            foreach (var l in pages[p]) sb.Append('(').Append(Esc(l)).Append(") Tj T*\n");
            sb.Append("ET\n");
            sb.Append(Inv($"BT /F1 8 Tf {w - margin - 60} {margin / 2} Td (Page {p + 1} of {pages.Count}) Tj ET\n"));
            var content = sb.ToString();
            objs.Add($"<< /Length {Encoding.Latin1.GetByteCount(content)} >>\nstream\n{content}endstream");
            var contentId = objs.Count;
            objs.Add(Inv($"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {w} {h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {contentId} 0 R >>"));
            kids.Add(objs.Count);
        }
        objs[1] = $"<< /Type /Pages /Kids [{string.Join(" ", kids.Select(k => k + " 0 R"))}] /Count {kids.Count} >>";
        var info = $"<< /Producer (NexBridge) /Title ({Esc(title)}) /CreationDate (D:{DateTime.UtcNow:yyyyMMddHHmmss}Z) >>";
        objs.Add(info);

        var outp = new MemoryStream();
        void W(string s) { var b = Encoding.Latin1.GetBytes(s); outp.Write(b); }
        W("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n");
        var offsets = new List<long>();
        for (var i = 0; i < objs.Count; i++) { offsets.Add(outp.Position); W($"{i + 1} 0 obj\n{objs[i]}\nendobj\n"); }
        var xref = outp.Position;
        W($"xref\n0 {objs.Count + 1}\n0000000000 65535 f \n");
        foreach (var o in offsets) W($"{o:D10} 00000 n \n");
        W($"trailer\n<< /Size {objs.Count + 1} /Root 1 0 R /Info {objs.Count} 0 R >>\nstartxref\n{xref}\n%%EOF\n");
        return outp.ToArray();
    }

    private static string Inv(FormattableString s) => s.ToString(CultureInfo.InvariantCulture);

    /// <summary>PDF string escaping; characters outside Windows-1252 become '?'.</summary>
    private static string Esc(string s)
    {
        var sb = new StringBuilder(s.Length);
        foreach (var ch in s)
        {
            if (ch is '\\' or '(' or ')') sb.Append('\\').Append(ch);
            else if (ch < 32) sb.Append(' ');
            else if (ch > 255) sb.Append('?');
            else sb.Append(ch);
        }
        return sb.ToString();
    }
}

public static class Rtf
{
    public static byte[] Build(string title, string text)
    {
        var sb = new StringBuilder(@"{\rtf1\ansi\deff0{\fonttbl{\f0\fmodern Courier New;}{\f1\fswiss Arial;}}\fs20 ");
        if (title.Length > 0) sb.Append(@"{\f1\b\fs28 ").Append(Esc(title)).Append(@"}\par\par ");
        sb.Append(@"\f0 ");
        foreach (var line in text.Replace("\r\n", "\n").Split('\n')) sb.Append(Esc(line)).Append(@"\par ");
        sb.Append('}');
        return Encoding.ASCII.GetBytes(sb.ToString());
    }
    private static string Esc(string s)
    {
        var sb = new StringBuilder();
        foreach (var ch in s)
        {
            if (ch is '\\' or '{' or '}') sb.Append('\\').Append(ch);
            else if (ch == '\t') sb.Append(@"\tab ");
            else if (ch > 127) sb.Append(@"\u").Append((short)ch).Append('?');
            else sb.Append(ch);
        }
        return sb.ToString();
    }
}
