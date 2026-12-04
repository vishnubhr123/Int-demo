using System.Collections.Concurrent;
using System.Text;
using System.Text.Json;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Connectors;
using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using MimeKit;

namespace Engine.Runtime.Engine;

/// <summary>Runs "check for data now" on channels at cron times. Skips a run if the node was down (no catch-up).</summary>
public sealed class SchedulerService(ScheduleRepo schedules, EngineManager engine, ILogger<SchedulerService> log) : BackgroundService
{
    private readonly ConcurrentDictionary<Guid, (string Cron, string Tz, DateTime Next)> _next = new();

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try { await TickAsync(DateTime.UtcNow, ct); }
            catch (OperationCanceledException) { break; }
            catch (Exception ex) { log.LogError(ex, "Scheduler tick failed"); }
            try { await Task.Delay(TimeSpan.FromSeconds(15), ct); } catch (OperationCanceledException) { break; }
        }
    }

    public async Task TickAsync(DateTime nowUtc, CancellationToken ct)
    {
        var rows = await schedules.ListEnabledAllTenantsAsync(ct);
        var live = rows.Select(r => r.Id).ToHashSet();
        foreach (var gone in _next.Keys.Where(k => !live.Contains(k)).ToList()) _next.TryRemove(gone, out _);
        foreach (var s in rows)
        {
            CronExpression cron;
            TimeZoneInfo tz;
            try { cron = CronExpression.Parse(s.Cron); tz = CronExpression.Zone(s.Timezone); }
            catch (FormatException) { continue; }
            if (!_next.TryGetValue(s.Id, out var st) || st.Cron != s.Cron || st.Tz != s.Timezone)
            {
                var n = cron.Next(nowUtc, tz);
                if (n is null) continue;
                _next[s.Id] = (s.Cron, s.Timezone, n.Value);
                continue;
            }
            if (nowUtc < st.Next) continue;
            var ok = engine.Trigger(s.ChannelId);
            await schedules.MarkRunAsync(s.TenantId, s.Id, ok ? "Started" : "Skipped: channel is not running or cannot be triggered", ct);
            log.LogInformation("Schedule {Name} fired for channel {Channel}: {Result}", s.Name, s.ChannelName, ok ? "triggered" : "skipped");
            var next = cron.Next(nowUtc, tz);
            if (next is not null) _next[s.Id] = (s.Cron, s.Timezone, next.Value);
        }
    }
}

public sealed class AlertOptions
{
    public string SmtpHost { get; set; } = "";
    public int SmtpPort { get; set; } = 587;
    public string SmtpUser { get; set; } = "";
    public string SmtpPassword { get; set; } = "";
    public string From { get; set; } = "alerts@nexbridge.local";
    public string Security { get; set; } = "auto";
}

public static class AlertKinds
{
    public const string Errors = "errors";
    public const string NoMessages = "no-messages";
    public const string StuckQueue = "stuck-queue";
    public const string ChannelDown = "channel-down";
    public const string ConnectionDown = "connection-down";
    /// <summary>Documents held (vendor profile check) for longer than the window.</summary>
    public const string HeldDocuments = "held-documents";
    /// <summary>A flow of the Integration Portal misses one of its service levels.</summary>
    public const string SloBreach = "slo-breach";
    public static readonly string[] All = [Errors, NoMessages, StuckQueue, ChannelDown, ConnectionDown, HeldDocuments, SloBreach];
}

/// <summary>Evaluates alert rules and notifies by webhook and email. Each rule has a cool-down so it does not repeat every minute.</summary>
public sealed class AlertService(AlertRepo alerts, ChannelRepo channels, EngineManager engine, ConnectivityMonitor connectivity, AlertOptions options, EngineOptions engineOptions, Mailer mailer, ILogger<AlertService> log, FlowRepo? flows = null, global::Engine.Data.Db? db = null, AlertGroupRepo? groups = null) : BackgroundService
{
    private readonly ConcurrentDictionary<Guid, DateTime> _nextCheck = new();
    private readonly HttpClient _http = SafeHttp.Create(engineOptions, 15);

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try { await EvaluateAllAsync(DateTime.UtcNow, ct); await EscalateAsync(ct); }
            catch (OperationCanceledException) { break; }
            catch (Exception ex) { log.LogError(ex, "Alert evaluation failed"); }
            try { await Task.Delay(TimeSpan.FromSeconds(30), ct); } catch (OperationCanceledException) { break; }
        }
    }

    public async Task<int> EvaluateAllAsync(DateTime nowUtc, CancellationToken ct)
    {
        var fired = 0;
        foreach (var r in await alerts.ListEnabledAllTenantsAsync(ct))
        {
            if (r.LastFiredAt is { } last && nowUtc - last < TimeSpan.FromMinutes(r.CooldownMinutes)) continue;
            if (!string.IsNullOrWhiteSpace(r.CheckCron))
            {
                if (!CronExpression.TryParse(r.CheckCron, out var cron, out _)) continue;
                var tz = CronExpression.Zone(r.Timezone);
                if (!_nextCheck.TryGetValue(r.Id, out var due)) { _nextCheck[r.Id] = cron!.Next(nowUtc, tz) ?? DateTime.MaxValue; continue; }
                if (nowUtc < due) continue;
                _nextCheck[r.Id] = cron!.Next(nowUtc, tz) ?? DateTime.MaxValue;
            }
            var message = await CheckAsync(r, ct);
            if (message is null) continue;
            await FireAsync(r, message, ct);
            fired++;
        }
        return fired;
    }

    /// <summary>Returns the alert text when the rule is violated, otherwise null.</summary>
    public async Task<string?> CheckAsync(AlertRuleRow r, CancellationToken ct)
    {
        var scope = r.ChannelId is null ? "any channel" : "channel " + ((await channels.GetAsync(r.TenantId, r.ChannelId.Value, ct))?.Name ?? r.ChannelId.ToString());
        switch (r.Kind)
        {
            case AlertKinds.Errors:
                {
                    var n = await alerts.ErrorCountAsync(r.TenantId, r.ChannelId, r.WindowMinutes, ct);
                    return n >= r.Threshold ? $"{n} message(s) failed in the last {r.WindowMinutes} minutes on {scope} (limit {r.Threshold})." : null;
                }
            case AlertKinds.NoMessages:
                {
                    var n = await alerts.MessageCountAsync(r.TenantId, r.ChannelId, r.WindowMinutes, ct);
                    return n < r.Threshold ? $"Only {n} message(s) arrived in the last {r.WindowMinutes} minutes on {scope}; expected at least {r.Threshold}." : null;
                }
            case AlertKinds.StuckQueue:
                {
                    var n = await alerts.QueuedOlderThanAsync(r.TenantId, r.ChannelId, r.WindowMinutes, ct);
                    return n >= r.Threshold ? $"{n} message(s) have been waiting to be delivered for more than {r.WindowMinutes} minutes on {scope}." : null;
                }
            case AlertKinds.ChannelDown:
                {
                    var rows = (await channels.ListAsync(r.TenantId, ct)).Where(c => c.Enabled && (r.ChannelId is null || c.Id == r.ChannelId)).ToList();
                    var down = rows.Where(c => engine.StateOf(c.Id).State != "DEPLOYED").Select(c => c.Name).ToList();
                    return down.Count > 0 ? $"Channel(s) not running although switched on: {string.Join(", ", down)}." : null;
                }
            case AlertKinds.ConnectionDown:
                {
                    // Threshold = failed checks in a row before alerting (1 = at the first failure)
                    var bad = connectivity.For(r.TenantId).Where(s => !s.Ok && (r.ChannelId is null || s.ChannelId == r.ChannelId) && s.FailuresInARow >= Math.Max(1, r.Threshold)).ToList();
                    return bad.Count > 0 ? "Cannot reach: " + string.Join("; ", bad.Take(10).Select(s => $"{s.Channel} / {s.Connector} ({s.Target}): {s.Message}")) + (bad.Count > 10 ? $" and {bad.Count - 10} more." : "") : null;
                }
            case AlertKinds.HeldDocuments:
                {
                    if (db is null) return null;
                    await using var c = await db.OpenTenantAsync(r.TenantId, ct);
                    var n = await Dapper.SqlMapper.ExecuteScalarAsync<long>(c,
                        "select count(*) from messages m where m.status = 'HELD' and m.received_at < now() - make_interval(mins => @w) and (@ch::uuid is null or m.channel_id = @ch) and not exists (select 1 from messages x where x.original_message_id = m.id)",
                        new { w = r.WindowMinutes, ch = r.ChannelId });
                    return n >= Math.Max(1, r.Threshold) ? $"{n} document(s) held for more than {r.WindowMinutes} minutes on {scope}. See Held documents." : null;
                }
            case AlertKinds.SloBreach:
                {
                    if (flows is null) return null;
                    var breached = new List<string>();
                    foreach (var f in (await flows.ListAsync(r.TenantId, ct)).Where(f => r.ChannelId is null || f.ProdChannelId == r.ChannelId || f.TestChannelId == r.ChannelId))
                        if (await FlowSlo.MeasureAsync(flows, f, ct) is { Breached: true } rep)
                            breached.Add($"{f.Name}: " + string.Join("; ", rep.Objectives.Where(o => o.State == "breached").Select(o => $"{o.Name} {o.Actual} (target {o.Target})")));
                    return breached.Count > 0 ? "Service level missed. " + string.Join(" | ", breached) : null;
                }
            default: return null;
        }
    }

    public async Task FireAsync(AlertRuleRow r, string message, CancellationToken ct)
    {
        var delivered = new List<string>();
        var (hooks, emails, groupNames) = await RecipientsAsync(r.TenantId, r.GroupIds, ct);
        if (!string.IsNullOrWhiteSpace(r.WebhookUrl)) hooks.Insert(0, r.WebhookUrl);
        if (!string.IsNullOrWhiteSpace(r.Emails)) emails.InsertRange(0, Split(r.Emails));
        await NotifyAsync(r, message, hooks, emails, delivered, ct);
        if (groupNames.Count > 0) delivered.Add("groups: " + string.Join(", ", groupNames));
        if (delivered.Count == 0) delivered.Add("shown in the console only");
        await alerts.AddEventAsync(r.TenantId, r.Id, r.Name, message, string.Join("; ", delivered), ct);
        await alerts.MarkFiredAsync(r.TenantId, r.Id, ct);
        log.LogWarning("Alert {Rule} fired: {Message}", r.Name, message);
    }

    /// <summary>Escalation: alerts nobody acknowledged in time go to the rule's escalation groups, once.</summary>
    public async Task<int> EscalateAsync(CancellationToken ct)
    {
        var n = 0;
        foreach (var (e, r) in await alerts.DueEscalationsAsync(ct))
        {
            var delivered = new List<string>();
            var (hooks, emails, names) = await RecipientsAsync(r.TenantId, r.EscalateGroupIds, ct);
            var text = $"Not acknowledged after {r.EscalateMinutes} minutes (first raised {e.At:yyyy-MM-dd HH:mm} UTC). {e.Message}";
            await NotifyAsync(r, text, hooks, emails, delivered, ct, escalation: true);
            if (names.Count > 0) delivered.Insert(0, "to " + string.Join(", ", names));
            await alerts.MarkEscalatedAsync(r.TenantId, e.Id, delivered.Count == 0 ? "no recipients" : string.Join(", ", delivered), ct);
            log.LogWarning("Alert {Rule} escalated", r.Name);
            n++;
        }
        return n;
    }

    private static readonly char[] Separators = [',', ';'];
    private static IEnumerable<string> Split(string s) => s.Split(Separators, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private async Task<(List<string> Hooks, List<string> Emails, List<string> Names)> RecipientsAsync(Guid tenantId, Guid[] groupIds, CancellationToken ct)
    {
        var hooks = new List<string>(); var emails = new List<string>(); var names = new List<string>();
        if (groupIds.Length == 0 || groups is null) return (hooks, emails, names);
        foreach (var g in (await groups.ListAsync(tenantId, ct)).Where(g => groupIds.Contains(g.Id)))
        {
            names.Add(g.Name);
            if (g.WebhookUrl.Length > 0) hooks.Add(g.WebhookUrl);
            emails.AddRange(Split(g.Emails));
        }
        return (hooks, emails, names);
    }

    private async Task NotifyAsync(AlertRuleRow r, string message, List<string> hooks, List<string> emails, List<string> delivered, CancellationToken ct, bool escalation = false)
    {
        var title = escalation ? $"ESCALATED: {r.Name}" : r.Name;
        foreach (var hook in hooks.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            var label = NotificationFormat.IsTeams(hook) ? "Teams" : "webhook";
            try
            {
                var body = NotificationFormat.Build(hook, title, r.Kind, message, DateTime.UtcNow);
                using var resp = await _http.PostAsync(hook, new StringContent(body, Encoding.UTF8, "application/json"), ct);
                delivered.Add(resp.IsSuccessStatusCode ? $"{label} ok" : $"{label} failed ({(int)resp.StatusCode})");
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { delivered.Add($"{label} failed: " + ex.Message); }
        }
        var to = emails.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        if (to.Count == 0) return;
        if (!await mailer.ConfiguredAsync(ct)) { delivered.Add("email skipped: no mail server set up (Settings page)"); return; }
        try
        {
            await mailer.SendAsync(to, $"[NexBridge] {title}", message, ct);
            delivered.Add($"email ok ({to.Count})");
        }
        catch (Exception ex) when (ex is not OperationCanceledException) { delivered.Add("email failed: " + ex.Message); }
    }

    public override void Dispose() { _http.Dispose(); base.Dispose(); }
}
