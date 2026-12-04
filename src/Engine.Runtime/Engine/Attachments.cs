using System.Text;
using System.Text.RegularExpressions;
using Engine.Core;

namespace Engine.Runtime.Engine;

public sealed record ExtractedAttachment(Guid Id, string MimeType, string Content);

/// <summary>
/// Mirth attachment handler. Takes large parts out of a message (so the message itself stays small and readable) and
/// leaves ${ATTACH:id} in their place. <see cref="Reattach"/> puts them back before a destination sends.
/// </summary>
public static class AttachmentHandler
{
    public const string TokenPrefix = "${ATTACH:";
    private static readonly Regex Token = new(@"\$\{ATTACH:([0-9a-fA-F]{32})\}", RegexOptions.Compiled);

    public static string TokenFor(Guid id) => TokenPrefix + id.ToString("N") + "}";

    public static (string Message, List<ExtractedAttachment> Attachments) Extract(AttachmentOptions? o, string message)
    {
        var list = new List<ExtractedAttachment>();
        if (o is null || o.Mode is "" or "none") return (message, list);
        var min = Math.Max(0, o.MinLength);
        var mime = string.IsNullOrWhiteSpace(o.MimeType) ? "application/octet-stream" : o.MimeType.Trim();
        string Keep(string value, string type)
        {
            var a = new ExtractedAttachment(Guid.NewGuid(), type, value);
            list.Add(a);
            return TokenFor(a.Id);
        }
        switch (o.Mode)
        {
            case "entire":
                return message.Length < min ? (message, list) : (Keep(message, mime), list);
            case "regex":
            {
                var rx = new Regex(o.Pattern, RegexOptions.Singleline, TimeSpan.FromSeconds(5));
                var result = rx.Replace(message, m =>
                {
                    var g = m.Groups.Count > 1 && m.Groups[1].Success ? m.Groups[1] : m.Groups[0];
                    if (g.Length < min) return m.Value;
                    return m.Value[..(g.Index - m.Index)] + Keep(g.Value, mime) + m.Value[(g.Index - m.Index + g.Length)..];
                });
                return (result, list);
            }
            case "hl7":
                return (Hl7(message, min, mime, Keep), list);
            default:
                return (message, list);
        }
    }

    /// <summary>OBX segments with value type ED (encapsulated data) or RP: the data component of OBX-5 is taken out.</summary>
    private static string Hl7(string message, int min, string fallbackMime, Func<string, string, string> keep)
    {
        var norm = message.Replace("\r\n", "\r").Replace('\n', '\r');
        if (!norm.StartsWith("MSH") || norm.Length < 8) return message;
        var fs = norm[3];
        var cs = norm[4];
        var segs = norm.Split('\r');
        var changed = false;
        for (var i = 0; i < segs.Length; i++)
        {
            if (!segs[i].StartsWith("OBX" + fs)) continue;
            var f = segs[i].Split(fs);
            if (f.Length <= 5 || f[2] is not ("ED" or "RP")) continue;
            var comps = f[5].Split(cs);
            // ED = source ^ type ^ subtype ^ encoding ^ data; the data is the last component
            var last = comps.Length - 1;
            if (comps[last].Length < min || comps[last].Length == 0) continue;
            var mime = comps.Length >= 3 && comps[1].Length > 0 ? $"{comps[1]}/{comps[2]}".ToLowerInvariant() : fallbackMime;
            if (mime == "application/pdf" || mime.StartsWith("image/") || mime.StartsWith("text/") || mime.StartsWith("application/")) { } else mime = fallbackMime;
            comps[last] = keep(comps[last], mime);
            f[5] = string.Join(cs, comps);
            segs[i] = string.Join(fs, f);
            changed = true;
        }
        return changed ? string.Join("\r", segs) : message;
    }

    public static bool HasTokens(string text) => text.Contains(TokenPrefix, StringComparison.Ordinal);

    public static IEnumerable<Guid> TokensIn(string text) => Token.Matches(text).Select(m => Guid.ParseExact(m.Groups[1].Value, "N")).Distinct();

    /// <summary>Puts the attachments back. Unknown tokens stay as they are.</summary>
    public static string Reattach(string text, IReadOnlyDictionary<Guid, string> content)
        => !HasTokens(text) ? text : Token.Replace(text, m => content.TryGetValue(Guid.ParseExact(m.Groups[1].Value, "N"), out var v) ? v : m.Value);

    /// <summary>Bytes to download: Base64 content is decoded, anything else is sent as UTF-8 text.</summary>
    public static byte[] Bytes(string content)
    {
        var t = Regex.Replace(content, @"\s+", "");
        if (t.Length >= 4 && t.Length % 4 == 0 && Regex.IsMatch(t, "^[A-Za-z0-9+/]+={0,2}$"))
        {
            try { return Convert.FromBase64String(t); } catch (FormatException) { }
        }
        return Encoding.UTF8.GetBytes(content);
    }
}
