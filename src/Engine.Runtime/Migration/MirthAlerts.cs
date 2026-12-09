using System.Text.RegularExpressions;
using System.Xml.Linq;
namespace Engine.Runtime.Migration;
/// <summary>A Mirth alert, converted: who gets the e-mail, for which channels, with which subject and template.</summary>
public sealed class MirthAlert
{
    public string Name { get; set; } = "";
    public bool Enabled { get; set; }
    /// <summary>Mirth channel ids the alert watches. Empty = every channel.</summary>
    public List<string> ChannelIds { get; set; } = [];
    public List<string> Emails { get; set; } = [];
    public string Subject { get; set; } = "";
    public string Template { get; set; } = "";
    /// <summary>Mirth trigger regex: only errors whose text matches.</summary>
    public string Regex { get; set; } = "";
    public List<string> Warnings { get; set; } = [];
}
/// <summary>
/// Reads Mirth alerts (alert export, list of alerts, or a full server backup) and turns them into per-error
/// e-mail alerts. Mirth Velocity variables ($channelName, $!{error}) become ${channelName}.
/// </summary>
public static partial class MirthAlertImporter
{
    private static readonly HashSet<string> Known = new(StringComparer.OrdinalIgnoreCase)
    {
        "alertName", "channelName", "channelId", "connectorName", "messageId", "error", "errorMessage", "errorType", "date", "systemTime", "serverId", "eventTime"
    };
    public static List<MirthAlert> Parse(string xml)
    {
        XDocument doc;
        try { doc = XDocument.Parse(xml); }
        catch (System.Xml.XmlException ex) { throw new FormatException("The file is not valid XML: " + ex.Message, ex); }
        var list = new List<MirthAlert>();
        foreach (var a in doc.Descendants("alertModel"))
        {
            var r = new MirthAlert { Name = T(a, "name"), Enabled = T(a, "enabled") == "true" };
            var trigger = a.Element("trigger");
            var cls = trigger?.Attribute("class")?.Value ?? "";
            if (cls.Length > 0 && !cls.Contains("defaultTrigger", StringComparison.OrdinalIgnoreCase))
                r.Warnings.Add($"The trigger '{cls}' is not an error trigger; it was converted to an error e-mail alert. Check it.");
            var channels = trigger?.Element("alertChannels");
            var allNew = T(channels, "newChannelSource") == "true" || T(channels, "newChannelDestination") == "true";
            var enabled = channels?.Element("enabledChannels")?.Elements("string").Select(e => e.Value.Trim()).Where(v => v.Length > 0).ToList() ?? [];
            var disabled = channels?.Element("disabledChannels")?.Elements("string").Select(e => e.Value.Trim()).Where(v => v.Length > 0).ToList() ?? [];
            if (!allNew) r.ChannelIds = enabled;
            else if (disabled.Count > 0) r.Warnings.Add($"In Mirth this alert skipped {disabled.Count} channel(s); here it watches every channel. Narrow it with the error filter if needed.");
            if (channels?.Element("partialChannels")?.HasElements == true) r.Warnings.Add("Mirth watched only some connectors of some channels; here the whole channel is watched.");
            var types = trigger?.Element("errorEventTypes")?.Elements().Select(e => e.Value.Trim()).Where(v => v.Length > 0).ToList() ?? [];
            if (types.Count > 0 && !types.Contains("ANY", StringComparer.OrdinalIgnoreCase))
                r.Warnings.Add("Mirth sent only these error types: " + string.Join(", ", types) + ". Here every error type is sent; use the error filter to narrow it.");
            r.Regex = T(trigger, "regex");
            foreach (var g in a.Descendants("alertActionGroup"))
            {
                foreach (var act in g.Descendants("alertAction"))
                {
                    var protocol = T(act, "protocol");
                    var to = T(act, "recipient");
                    if (protocol.Equals("Email", StringComparison.OrdinalIgnoreCase)) r.Emails.AddRange(to.Split([',', ';'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));
                    else if (protocol.Equals("User", StringComparison.OrdinalIgnoreCase)) r.Warnings.Add($"Mirth also told the Mirth user {to}. Add that person's e-mail address.");
                    else if (protocol.Length > 0) r.Warnings.Add($"The action '{protocol}' ({to}) has no equivalent; add a webhook or an alert group instead.");
                }
                if (r.Subject.Length == 0) r.Subject = Velocity(T(g, "subject"));
                if (r.Template.Length == 0) r.Template = Velocity(T(g, "template"));
            }
            r.Emails = r.Emails.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            if (r.Emails.Count == 0) r.Warnings.Add("No e-mail recipient: add one, or an alert group.");
            list.Add(r);
        }
        if (list.Count == 0) throw new FormatException("No Mirth alerts (alertModel) in this file. In Mirth use Alerts, Export Alert, or a server backup.");
        return list;
    }
    /// <summary>$channelName, $!channelName, ${channelName} and $!{channelName} become ${channelName} for the names NexBridge knows.</summary>
    public static string Velocity(string text) => VelocityVar().Replace(text, m =>
    {
        var name = m.Groups[1].Success ? m.Groups[1].Value : m.Groups[2].Value;
        return Known.Contains(name) ? "${" + name + "}" : m.Value;
    });
    [GeneratedRegex(@"\$!?\{(\w+)\}|\$!?(\w+)")]
    private static partial Regex VelocityVar();
    private static string T(XElement? e, string name) => e?.Element(name)?.Value.Trim() ?? "";
}
