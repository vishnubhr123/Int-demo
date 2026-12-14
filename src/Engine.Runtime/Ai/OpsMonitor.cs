using System.Text.RegularExpressions;
using Engine.Data;
using Engine.Runtime.Engine;

namespace Engine.Runtime.Ai;

/// <summary>An action the user can take with one click. It calls an ordinary API with the user's own permissions.</summary>
public sealed record SuggestedAction(string Title, string Method, string Url, object? Body = null, string Kind = "action", bool DeployAfter = false);

public sealed class Finding
{
    /// <summary>critical, warning or info.</summary>
    public string Severity { get; set; } = "info";
    public string Title { get; set; } = "";
    public string Detail { get; set; } = "";
    public string? Channel { get; set; }
    public Guid? ChannelId { get; set; }
    public List<string> Hints { get; set; } = [];
    public List<SuggestedAction> Actions { get; set; } = [];
}

public sealed class ErrorGroup
{
    public string Channel { get; set; } = "";
    public Guid ChannelId { get; set; }
    public string Error { get; set; } = "";
    public int Count { get; set; }
    public DateTime Last { get; set; }
    public Guid ExampleMessageId { get; set; }
    public List<Guid> MessageIds { get; set; } = [];
    public List<string> Hints { get; set; } = [];
}

public sealed class MonitorReport
{
    public DateTime CheckedAt { get; set; } = DateTime.UtcNow;
    /// <summary>good, warning or critical: the worst finding.</summary>
    public string Status { get; set; } = "good";
    public string Summary { get; set; } = "";
    public int Channels { get; set; }
    public int Running { get; set; }
    public long Received24h { get; set; }
    public long Errors24h { get; set; }
    public List<Finding> Findings { get; set; } = [];
}

/// <summary>
/// Watches the tenant's channels without AI: channels that stopped or failed, new errors and error spikes, unusual drops in volume,
/// destinations that keep failing and deliveries that wait too long. Each finding says what it means and offers the usual fix.
/// </summary>
public sealed class OpsMonitor(ChannelRepo channels, MonitorRepo monitor, EngineManager engine)
{
    private static readonly Regex Volatile = new(@"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+", RegexOptions.Compiled | RegexOptions.IgnoreCase);

    /// <summary>Same error with other numbers or ids counts as the same problem.</summary>
    /// <summary>The first line of an error report, for summaries.</summary>
    public static string FirstLine(string? error) => (error ?? "").Split('\n', 2)[0].Trim();

    public static string Normalize(string error) => Volatile.Replace(error.Length > 400 ? error[..400] : error, "#").Trim();

    public async Task<List<ErrorGroup>> ErrorGroupsAsync(Guid tenantId, Guid? channelId, int hours, CancellationToken ct = default)
    {
        var names = (await channels.ListAsync(tenantId, ct)).ToDictionary(c => c.Id, c => c.Name);
        var rows = await monitor.ErrorsAsync(tenantId, channelId, hours, 500, ct);
        return rows.GroupBy(r => (r.ChannelId, Key: Normalize(FirstLine(r.Error))))
            .Select(g => new ErrorGroup
            {
                ChannelId = g.Key.ChannelId, Channel = names.GetValueOrDefault(g.Key.ChannelId, "(deleted channel)"), Error = g.First().Error,
                Count = g.Count(), Last = g.Max(x => x.ReceivedAt), ExampleMessageId = g.First().Id, MessageIds = g.Select(x => x.Id).Take(100).ToList(),
                Hints = AiAssistant.ErrorHints(g.First().Error).ToList()
            })
            .OrderByDescending(g => g.Count).ThenByDescending(g => g.Last).Take(20).ToList();
    }

    public async Task<MonitorReport> CheckAsync(Guid tenantId, CancellationToken ct = default)
    {
        var list = await channels.ListAsync(tenantId, ct);
        var traffic = (await monitor.TrafficAsync(tenantId, ct)).ToDictionary(t => t.ChannelId);
        var trouble = await monitor.DestinationTroubleAsync(tenantId, ct);
        var groups = await ErrorGroupsAsync(tenantId, null, 1, ct);
        var report = new MonitorReport { Channels = list.Count };
        foreach (var c in list)
        {
            var st = engine.StateOf(c.Id);
            if (st.State == "DEPLOYED") report.Running++;
            var t = traffic.GetValueOrDefault(c.Id) ?? new ChannelTraffic { ChannelId = c.Id };
            report.Received24h += t.Received24h; report.Errors24h += t.Errors24h;
            var deploy = new SuggestedAction($"Start {c.Name}", "POST", $"/api/channels/{c.Id}/deploy");

            if (st.State == "FAILED")
                report.Findings.Add(new Finding { Severity = "critical", Title = $"{c.Name} failed to start", Detail = st.Error ?? "", Channel = c.Name, ChannelId = c.Id,
                    Hints = AiAssistant.ErrorHints(st.Error ?? "").ToList(), Actions = [deploy] });
            else if (c.Enabled && st.State != "DEPLOYED")
                report.Findings.Add(new Finding { Severity = "warning", Title = $"{c.Name} is switched on but not running", Detail = "It may still be starting, or run on another server.", Channel = c.Name, ChannelId = c.Id, Actions = [deploy] });

            // errors in the last hour, and a spike against the day's usual rate
            if (t.Errors1h > 0)
            {
                var hourlyBefore = Math.Max(0, t.Errors24h - t.Errors1h) / 23.0;
                var spike = t.Errors1h >= 5 && t.Errors1h > 3 * Math.Max(1, hourlyBefore);
                var share = t.Received1h > 0 ? (double)t.Errors1h / t.Received1h : 1;
                var mine = groups.Where(g => g.ChannelId == c.Id).ToList();
                report.Findings.Add(new Finding
                {
                    Severity = spike || (share >= 0.2 && t.Errors1h >= 5) ? "critical" : "warning",
                    Title = spike ? $"Error spike on {c.Name}: {t.Errors1h} in the last hour (usually {hourlyBefore:0.#} an hour)" : $"{c.Name}: {t.Errors1h} of {t.Received1h} messages failed in the last hour",
                    Detail = mine.Count > 0 ? $"Most common: {Trim(FirstLine(mine[0].Error), 220)} ({mine[0].Count}x)" : "", Channel = c.Name, ChannelId = c.Id,
                    Hints = mine.FirstOrDefault()?.Hints ?? [],
                    Actions = mine.Count > 0 && st.State == "DEPLOYED" ? [new SuggestedAction($"Reprocess {mine.Sum(g => g.MessageIds.Count)} failed message(s) of the last hour", "POST", "/api/messages/bulk-reprocess",
                        new { ids = mine.SelectMany(g => g.MessageIds).Distinct().Take(100) })] : []
                });
            }

            // far fewer messages than usual: a partner stopped sending, or a source cannot read
            var dailyAvg = t.ReceivedPrior7d / 7.0;
            if (dailyAvg >= 20 && t.Received24h < dailyAvg * 0.3 && st.State == "DEPLOYED")
                report.Findings.Add(new Finding { Severity = "warning", Title = $"{c.Name} received far fewer messages than usual",
                    Detail = $"{t.Received24h} in the last 24 hours against about {dailyAvg:0} a day in the week before. Last message: {(t.LastReceivedAt is { } l ? l.ToString("u") : "none")}.",
                    Channel = c.Name, ChannelId = c.Id, Hints = ["Check that the partner is still sending and that the source can connect (Health page, Test connection)."] });
        }
        var names = list.ToDictionary(c => c.Id, c => c.Name);
        foreach (var d in trouble)
        {
            var ch = names.GetValueOrDefault(d.ChannelId, "(deleted channel)");
            var waiting = d.Status is "QUEUED" or "WAITING" or "SENDING";
            report.Findings.Add(new Finding
            {
                Severity = d.Status == "ERROR" ? "critical" : "warning",
                Title = waiting ? $"{d.Count} delivery(ies) of {ch} → {d.DestinationName} have waited since {d.Oldest:HH:mm} UTC" :
                    d.Status == "RETRY" ? $"{ch} → {d.DestinationName} is retrying {d.Count} delivery(ies)" : $"{ch} → {d.DestinationName}: {d.Count} delivery(ies) gave up",
                Detail = d.LastError is null ? "" : "Last error: " + Trim(FirstLine(d.LastError), 220), Channel = ch, ChannelId = d.ChannelId,
                Hints = AiAssistant.ErrorHints(d.LastError ?? "").ToList()
            });
        }
        var rank = new Dictionary<string, int> { ["critical"] = 0, ["warning"] = 1, ["info"] = 2 };
        report.Findings = report.Findings.OrderBy(f => rank[f.Severity]).ThenBy(f => f.Channel).ToList();
        report.Status = report.Findings.Any(f => f.Severity == "critical") ? "critical" : report.Findings.Any(f => f.Severity == "warning") ? "warning" : "good";
        var crit = report.Findings.Count(f => f.Severity == "critical");
        var warn = report.Findings.Count(f => f.Severity == "warning");
        report.Summary = report.Findings.Count == 0
            ? $"All good: {report.Running} of {report.Channels} channels running, {report.Received24h} messages in the last 24 hours, {report.Errors24h} errors."
            : $"{(crit > 0 ? $"{crit} problem(s) need attention" : "")}{(crit > 0 && warn > 0 ? " and " : "")}{(warn > 0 ? $"{warn} warning(s)" : "")}. {report.Running} of {report.Channels} channels running, {report.Received24h} messages and {report.Errors24h} errors in the last 24 hours.";
        return report;
    }

    private static string Trim(string s, int n) => s.Length <= n ? s : s[..n] + "…";
}
