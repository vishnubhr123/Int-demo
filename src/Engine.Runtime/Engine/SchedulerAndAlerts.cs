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

/// <summary>
/// Runs "check for data now" on channels at cron times, to the second (it looks every second).
/// With several servers each due time is claimed once in the database, and only the server that reads the channel's source claims it,
/// so a run happens exactly once. Every run is recorded (due time, how late, server, result).
/// A schedule with "catch up" runs once at start-up when its last due time (up to 24 hours ago) was missed while no server was up.
/// </summary>
public sealed class SchedulerService(ScheduleRepo schedules, EngineManager engine, ILogger<SchedulerService> log) : BackgroundService
{
    private readonly ConcurrentDictionary<Guid, (string Cron, string Tz, DateTime Next)> _next = new();
    /// <summary>Due times this server could not run (another server reads the source, or the channel is stopped), with when to record them as skipped.</summary>
    private readonly ConcurrentDictionary<(Guid Id, DateTime Due), (ScheduleRow Row, DateTime RecordAt, string Why, string Kind)> _pending = new();
    private static readonly TimeSpan SkipGrace = TimeSpan.FromSeconds(20);

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try { await TickAsync(DateTime.UtcNow, ct); }
            catch (OperationCanceledException) { break; }
            catch (Exception ex) { log.LogError(ex, "Scheduler tick failed"); }
            // wake at the start of the next second
            var ms = 1000 - DateTime.UtcNow.Millisecond;
            try { await Task.Delay(TimeSpan.FromMilliseconds(Math.Clamp(ms, 50, 1000)), ct); } catch (OperationCanceledException) { break; }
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
                var first = st.Cron is null;
                if (cron.Next(nowUtc, tz) is not { } n) continue;
                _next[s.Id] = (s.Cron, s.Timezone, n);
                // catch up: the last due time before now was not run (no server was up)
                if (first && s.CatchUp && MissedDue(cron, tz, s, nowUtc) is { } missed)
                    await RunAsync(s, missed, "missed", nowUtc, ct);
                continue;
            }
            if (nowUtc < st.Next) continue;
            var due = st.Next;
            if (cron.Next(nowUtc, tz) is { } next) _next[s.Id] = (s.Cron, s.Timezone, next);
            await RunAsync(s, due, "scheduled", nowUtc, ct);
        }
        // due times nobody here could run: record them as skipped unless the server that reads the source ran them
        foreach (var (key, p) in _pending.ToArray())
        {
            // the channel became ready (the server was still starting it, or this server took over its source): run now, late
            if (engine.CanTrigger(p.Row.ChannelId))
            {
                _pending.TryRemove(key, out _);
                await StartAsync(p.Row, key.Due, p.Kind, nowUtc, ct);
                continue;
            }
            if (nowUtc < p.RecordAt) continue;
            _pending.TryRemove(key, out _);
            if (await schedules.ClaimRunAsync(p.Row.TenantId, key.Id, key.Due, engine.Node, p.Kind, "Skipped: " + p.Why, (long)(nowUtc - key.Due).TotalMilliseconds, ct))
                log.LogWarning("Schedule {Name} for channel {Channel} skipped: {Why}", p.Row.Name, p.Row.ChannelName, p.Why);
        }
    }

    /// <summary>The last due time before now that was not run, when it is less than 24 hours old.</summary>
    public static DateTime? MissedDue(CronExpression cron, TimeZoneInfo tz, ScheduleRow s, DateTime nowUtc)
    {
        // a schedule that never ran has nothing to catch up (it was created after its last due time)
        if (s.LastDueAt is not { } lastDue) return null;
        var from = lastDue > nowUtc.AddHours(-24) ? lastDue : nowUtc.AddHours(-24);
        DateTime? last = null;
        for (var t = cron.Next(from, tz); t is { } x && x <= nowUtc; t = cron.Next(x, tz)) last = x;
        return last is { } m && (s.LastDueAt is null || m > s.LastDueAt) ? m : null;
    }

    private async Task RunAsync(ScheduleRow s, DateTime due, string kind, DateTime nowUtc, CancellationToken ct)
    {
        if (!engine.CanTrigger(s.ChannelId))
        {
            var why = !engine.IsDeployedHere(s.ChannelId) ? "the channel is not running" : "the channel is paused, or its source does not check for data on request";
            // another server may read this channel's source, or the channel is still starting: wait a little before recording a skip
            _pending[(s.Id, due)] = (s, nowUtc + (kind == "missed" ? TimeSpan.FromMinutes(2) : SkipGrace), why, kind);
            return;
        }
        await StartAsync(s, due, kind, nowUtc, ct);
    }

    private async Task StartAsync(ScheduleRow s, DateTime due, string kind, DateTime nowUtc, CancellationToken ct)
    {
        var late = (long)Math.Max(0, (nowUtc - due).TotalMilliseconds);
        var busy = engine.IsBusy(s.ChannelId);
        var result = (kind == "missed" ? $"Started late: the run due at {due:yyyy-MM-dd HH:mm} UTC was missed while no server was running" : late > 5000 ? $"Started {late / 1000} s late (the channel was not ready at the due time)" : "Started")
            + (busy ? "; the channel was still busy with its previous check, so it checks again right after" : "");
        if (!await schedules.ClaimRunAsync(s.TenantId, s.Id, due, engine.Node, kind, result, late, ct)) return;   // another server ran it
        global::Engine.Runtime.Cluster.NbTelemetry.ScheduleRuns.Add(1, global::Engine.Runtime.Cluster.NbTelemetry.T("result", "started"));
        engine.Trigger(s.ChannelId);
        log.LogInformation("Schedule {Name} fired for channel {Channel} ({Late} ms after the due time)", s.Name, s.ChannelName, late);
    }

    /// <summary>Run now, from the Schedules page.</summary>
    public async Task<string> RunNowAsync(ScheduleRow s, CancellationToken ct)
    {
        if (!engine.CanTrigger(s.ChannelId))
            return engine.IsDeployedHere(s.ChannelId) ? "The channel is paused, its source does not check for data on request, or another server reads it." : "The channel is not running.";
        var now = DateTime.UtcNow;
        var busy = engine.IsBusy(s.ChannelId);
        await schedules.ClaimRunAsync(s.TenantId, s.Id, now, engine.Node, "manual", "Started" + (busy ? "; the channel was still busy, so it checks again right after" : ""), 0, ct);
        engine.Trigger(s.ChannelId);
        return "Started";
    }
}public sealed class AlertOptions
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
    /// <summary>X12 groups without a 997/999 after the window, or rejected by the partner.</summary>
    public const string X12Ack = "x12-ack";
    /// <summary>Certificates (AS2, TLS) that expire within the window (in days).</summary>
    public const string CertExpiring = "cert-expiring";
    /// <summary>Schedule runs that were skipped (channel stopped or paused).</summary>
    public const string ScheduleSkipped = "schedule-skipped";
    /// <summary>Interchanges sent with ISA14 = 1 without a TA1 after the window, or rejected by a TA1.</summary>
    public const string Ta1 = "ta1";
    /// <summary>Business process tracking: a required document is missing at its deadline, or documents of one transaction disagree.</summary>
    public const string ProcessLate = "process-late";
    public const string ProcessMismatch = "process-mismatch";
    /// <summary>Partner portal: a partner misses one of its service level targets.</summary>
    public const string PartnerSlo = "partner-slo";
    /// <summary>Someone used break-glass access (sent at once, not on a schedule).</summary>
    public const string BreakGlass = "break-glass";
    public static readonly string[] All = [Errors, NoMessages, StuckQueue, ChannelDown, ConnectionDown, HeldDocuments, SloBreach, X12Ack, Ta1, ProcessLate, ProcessMismatch, PartnerSlo, CertExpiring, ScheduleSkipped, BreakGlass];
}

/// <summary>Evaluates alert rules and notifies by webhook and email. Each rule has a cool-down so it does not repeat every minute.</summary>
public sealed partial class AlertService(AlertRepo alerts, ChannelRepo channels, EngineManager engine, ConnectivityMonitor connectivity, AlertOptions options, EngineOptions engineOptions, Mailer mailer, ILogger<AlertService> log, FlowRepo? flows = null, global::Engine.Data.Db? db = null, AlertGroupRepo? groups = null, MessageRepo? messages = null, SettingsRepo? settings = null) : BackgroundService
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
            if (r.Kind == AlertKinds.Errors && r.EachError) { fired += await MailEachErrorAsync(r, ct); continue; }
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
            case AlertKinds.X12Ack:
                {
                    if (db is null) return null;
                    await using var c = await db.OpenTenantAsync(r.TenantId, ct);
                    var (overdue, rejected) = await Dapper.SqlMapper.QuerySingleAsync<(long, long)>(c, """
                        select count(*) filter (where ack_status is null and sent_at < now() - make_interval(mins => @w)),
                               count(*) filter (where ack_status in ('R','P') and ack_at > now() - make_interval(mins => @w))
                        from x12_acks where (@ch::uuid is null or channel_id = @ch)
                        """, new { w = r.WindowMinutes, ch = r.ChannelId });
                    if (overdue + rejected < Math.Max(1, r.Threshold)) return null;
                    var parts = new List<string>();
                    if (overdue > 0) parts.Add($"{overdue} X12 group(s) sent on {scope} have no 997/999 after {r.WindowMinutes} minutes");
                    if (rejected > 0) parts.Add($"{rejected} group(s) were rejected or partly accepted by the partner in the last {r.WindowMinutes} minutes");
                    return string.Join("; ", parts) + ". See 997 tracking.";
                }
            case AlertKinds.Ta1:
                {
                    if (db is null) return null;
                    var (overdue, rejected) = await new X12InterchangeRepo(db).ProblemsAsync(r.TenantId, r.ChannelId, r.WindowMinutes, ct);
                    if (overdue + rejected < Math.Max(1, r.Threshold)) return null;
                    var parts = new List<string>();
                    if (overdue > 0) parts.Add($"{overdue} interchange(s) sent on {scope} have no TA1 after {r.WindowMinutes} minutes");
                    if (rejected > 0) parts.Add($"{rejected} interchange(s) were rejected by the partner's TA1 in the last {r.WindowMinutes} minutes");
                    return string.Join("; ", parts) + ". See 997 tracking, TA1 tab.";
                }
            case AlertKinds.ProcessLate or AlertKinds.ProcessMismatch:
                {
                    if (db is null) return null;
                    var kind = r.Kind == AlertKinds.ProcessLate ? "late" : "mismatch";
                    var rows = await new ProcessRepo(db).FlaggedSinceAsync(r.TenantId, kind, r.WindowMinutes, ct);
                    // "Only these" (the rule's filter) narrows by process name and partner, for example "Order to invoice ACME"
                    if (r.ErrorMatch.Length > 0)
                    {
                        try { var rx = new System.Text.RegularExpressions.Regex(r.ErrorMatch, System.Text.RegularExpressions.RegexOptions.IgnoreCase, TimeSpan.FromSeconds(1)); rows = rows.Where(x => rx.IsMatch($"{x.DefinitionName} {x.Partner}")).ToList(); }
                        catch (ArgumentException) { }
                    }
                    if (rows.Count < Math.Max(1, r.Threshold)) return null;
                    var what = kind == "late" ? "a required document is missing at its deadline" : "documents disagree (quantity, price or amount)";
                    // claim keys are not put in alert texts (they can identify a patient)
                    var list = string.Join("; ", rows.Take(10).Select(x => $"{x.DefinitionName} {(x.Kind == "claim" ? "claim" : x.Key)} with {x.Partner}"));
                    return $"{rows.Count} business transaction(s) where {what} in the last {r.WindowMinutes} minutes: {list}{(rows.Count > 10 ? " and more" : "")}. See Transactions.";
                }
            case AlertKinds.PartnerSlo:
                {
                    if (db is null) return null;
                    var repo = new PortalPartnerRepo(db);
                    var days = Math.Max(1, r.WindowMinutes / 1440);
                    var missed = new List<string>();
                    foreach (var p in await repo.ListAsync(r.TenantId, ct))
                    {
                        var slo = System.Text.Json.Nodes.JsonNode.Parse(p.Slo) as System.Text.Json.Nodes.JsonObject;
                        if (slo is null || slo.Count == 0) continue;
                        var ackMinutes = slo["ackMinutes"]?.GetValue<int>();
                        var (ack, err, onTime, n) = await repo.ActualsAsync(r.TenantId, p.Id, ackMinutes ?? 60, days, ct);
                        var why = new List<string>();
                        if (ackMinutes is not null && ack is { } a && a < 95) why.Add($"only {a}% acknowledged within {ackMinutes} min");
                        if (slo["maxErrorPercent"]?.GetValue<double>() is { } maxErr && n > 0 && err > maxErr) why.Add($"{err}% failed (target below {maxErr}%)");
                        if (slo["onTimePercent"]?.GetValue<double>() is { } target && onTime is { } o && o < target) why.Add($"{o}% of transactions on time (target {target}%)");
                        if (why.Count > 0) missed.Add($"{p.Name}: {string.Join(", ", why)}");
                    }
                    return missed.Count >= Math.Max(1, r.Threshold) ? $"Partners missing their service levels over the last {days} day(s): {string.Join("; ", missed)}." : null;
                }
            case AlertKinds.CertExpiring:
                {
                    if (db is null) return null;
                    await using var c = await db.OpenTenantAsync(r.TenantId, ct);
                    // the window is in days for this alert (Threshold is unused)
                    var days = Math.Max(1, r.WindowMinutes);
                    var names = (await Dapper.SqlMapper.QueryAsync<(string Name, DateTime NotAfter)>(c,
                        "select name, not_after from certificates where not_after is not null and not_after < now() + make_interval(days => @days) order by not_after", new { days })).ToList();
                    return names.Count > 0 ? "Certificates that expire within " + days + " days: " + string.Join(", ", names.Select(n => $"{n.Name} ({(n.NotAfter < DateTime.UtcNow ? "expired" : n.NotAfter.ToString("yyyy-MM-dd"))})")) + ". Replace them on the Certificates page and tell the partners." : null;
                }
            case AlertKinds.ScheduleSkipped:
                {
                    if (db is null) return null;
                    await using var c = await db.OpenTenantAsync(r.TenantId, ct);
                    var rows = (await Dapper.SqlMapper.QueryAsync<(string Name, string Result)>(c, """
                        select s.name, x.result from schedule_runs x join schedules s on s.id = x.schedule_id
                        where x.result like 'Skipped%' and x.started_at > now() - make_interval(mins => @w) and (@ch::uuid is null or s.channel_id = @ch)
                        order by x.started_at desc limit 10
                        """, new { w = r.WindowMinutes, ch = r.ChannelId })).ToList();
                    return rows.Count >= Math.Max(1, r.Threshold) ? "Scheduled runs were skipped: " + string.Join("; ", rows.Select(x => $"{x.Name}: {x.Result["Skipped: ".Length..]}")) + "." : null;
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
        global::Engine.Runtime.Cluster.NbTelemetry.AlertsFired.Add(1, global::Engine.Runtime.Cluster.NbTelemetry.T("kind", r.Kind));
        log.LogWarning("Alert {Rule} fired: {Message}", r.Name, message);
    }

    /// <summary>
    /// Break-glass access was granted: every enabled break-glass alert rule fires at once, and the alert group named "Security"
    /// (when there is one) is told even without a rule. Returns where it was delivered.
    /// </summary>
    public async Task<string> BreakGlassAsync(Guid tenantId, string message, CancellationToken ct)
    {
        var rules = (await alerts.ListAsync(tenantId, ct)).Where(r => r.Enabled && r.Kind == AlertKinds.BreakGlass).ToList();
        var security = groups is null ? [] : (await groups.ListAsync(tenantId, ct)).Where(g => g.Name.Equals("Security", StringComparison.OrdinalIgnoreCase)).Select(g => g.Id).ToArray();
        if (rules.Count == 0) rules.Add(new AlertRuleRow { Id = Guid.Empty, TenantId = tenantId, Name = "Break-glass access", Kind = AlertKinds.BreakGlass, Enabled = true, GroupIds = security });
        foreach (var r in rules) await FireAsync(r, message, ct);
        return string.Join(", ", rules.Select(r => r.Name));
    }

    /// <summary>At most this many error e-mails per rule every 30 seconds; the rest follow in the next rounds.</summary>
    public const int ErrorMailsPerRound = 25;
    public const string DefaultErrorSubject = "${serverName} - Error: ${channelName} - ${date}";
    public const string DefaultErrorBody = """
        Error Message - ${messageId}
        ========================
        SERVER:         ${serverName}
        TIME:           ${date} (${timezone})
        CHANNEL:        ${channelName}
        CONNECTOR:      ${connectorName}
        ERROR TYPE:     ${errorType}
        FILE:           ${fileName}
        CORRELATION ID: ${correlationId}
        OPEN:           ${messageLink}

        Error
        ========================
        ${error}
        """;
    /// <summary>
    /// Mirth-style error alert: one e-mail (and webhook post) for every message that failed, and for every delivery
    /// that failed for good, since the last round. Uses the rule's subject and body templates.
    /// </summary>
    public async Task<int> MailEachErrorAsync(AlertRuleRow r, CancellationToken ct)
    {
        var since = r.ErrorWatermark ?? r.CreatedAt;
        var rows = await alerts.ErrorsSinceAsync(r.TenantId, r.ChannelId, since, ErrorMailsPerRound, ct);
        if (rows.Count == 0) return 0;
        // claim first: with several servers (or a manual check during the background round) each error is mailed once
        if (!await alerts.ClaimErrorWatermarkAsync(r.TenantId, r.Id, r.ErrorWatermark, rows[^1].At, ct)) return 0;
        System.Text.RegularExpressions.Regex? match = null;
        if (r.ErrorMatch.Length > 0)
            try { match = new System.Text.RegularExpressions.Regex(r.ErrorMatch, System.Text.RegularExpressions.RegexOptions.IgnoreCase, TimeSpan.FromSeconds(1)); }
            catch (ArgumentException) { log.LogWarning("Alert {Rule}: the error filter is not a valid regular expression", r.Name); }
        var server = settings is null ? new ServerSettings() : await settings.ServerAsync(ct);
        var (hooks, emails, groupNames) = await RecipientsAsync(r.TenantId, r.GroupIds, ct);
        if (!string.IsNullOrWhiteSpace(r.WebhookUrl)) hooks.Insert(0, r.WebhookUrl);
        if (!string.IsNullOrWhiteSpace(r.Emails)) emails.InsertRange(0, Split(r.Emails));
        var sent = 0;
        foreach (var e in rows)
        {
            bool hit;
            try { hit = match is null || match.IsMatch(e.Error); } catch (System.Text.RegularExpressions.RegexMatchTimeoutException) { hit = true; }
            if (!hit) continue;
            var vars = ErrorVariables(r, e, server);
            var subject = Render(r.EmailSubject.Length > 0 ? r.EmailSubject : DefaultErrorSubject, vars);
            var body = Render(r.EmailBody.Length > 0 ? r.EmailBody : DefaultErrorBody, vars);
            var files = r.AttachMessage ? await AttachmentAsync(r.TenantId, e, ct) : [];
            var delivered = new List<string>();
            await NotifyAsync(r, body, hooks, emails, delivered, ct, subject: subject, attachments: files);
            if (groupNames.Count > 0) delivered.Add("groups: " + string.Join(", ", groupNames));
            if (delivered.Count == 0) delivered.Add("shown in the console only");
            await alerts.AddEventAsync(r.TenantId, r.Id, r.Name, subject + "\n" + ErrorReport.Summary(e.Error) + $" (message {e.MessageId})", string.Join("; ", delivered), ct);
            sent++;
        }
        if (sent > 0) { log.LogWarning("Alert {Rule}: {N} error e-mail(s) sent", r.Name, sent); global::Engine.Runtime.Cluster.NbTelemetry.AlertsFired.Add(sent, global::Engine.Runtime.Cluster.NbTelemetry.T("kind", "errors-each")); }
        return sent;
    }
    /// <summary>The ${...} values of an error e-mail. Mirth names (channelName, connectorName, error, errorMessage, date, systemTime, serverId...) plus a few more.</summary>
    public Dictionary<string, string> ErrorVariables(AlertRuleRow r, ErrorEventRow e, ServerSettings server)
    {
        var tz = CronExpression.Zone(r.Timezone);
        var local = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(e.At, DateTimeKind.Utc), tz);
        var src = new Dictionary<string, string>();
        try { src = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, string>>(e.SourceMap) ?? new(); } catch (System.Text.Json.JsonException) { }
        var connector = e.Destination ?? Field(e.Error, "CONNECTOR") ?? "Source";
        var scriptSource = Field(e.Error, "SCRIPT SOURCE");
        var serverName = server.ServerName.Length > 0 ? server.ServerName : server.EnvironmentName.Length > 0 ? "NexBridge " + server.EnvironmentName : "NexBridge";
        var link = server.ConsoleUrl.Length > 0 ? server.ConsoleUrl.TrimEnd('/') + "/messages?channel=" + e.ChannelId + "&message=" + e.MessageId : "";
        var errorType = e.Destination is not null ? $"Destination connector ({Field(e.Error, "CONNECTOR TYPE") ?? "delivery"})"
            : scriptSource is not null ? (connector == "Source" ? $"Source connector ({scriptSource})" : $"Destination connector ({scriptSource})") : "Source connector";
        return new(StringComparer.OrdinalIgnoreCase)
        {
            ["alertName"] = r.Name, ["channelName"] = e.ChannelName, ["channelId"] = e.ChannelId.ToString(), ["connectorName"] = connector,
            ["messageId"] = e.MessageId.ToString(), ["correlationId"] = e.CorrelationId ?? "", ["error"] = e.Error, ["errorMessage"] = ErrorReport.Summary(e.Error),
            ["errorType"] = errorType, ["scriptSource"] = scriptSource ?? "", ["lineNumber"] = Field(e.Error, "LINE NUMBER") ?? "",
            ["date"] = local.ToString("MMM d, yyyy, h:mm:ss tt", System.Globalization.CultureInfo.InvariantCulture), ["timezone"] = r.Timezone,
            ["eventTime"] = local.ToString("yyyy-MM-dd HH:mm:ss", System.Globalization.CultureInfo.InvariantCulture),
            ["systemTime"] = new DateTimeOffset(DateTime.SpecifyKind(e.At, DateTimeKind.Utc)).ToUnixTimeMilliseconds().ToString(System.Globalization.CultureInfo.InvariantCulture),
            ["serverName"] = serverName, ["serverId"] = engine.Node, ["messageLink"] = link,
            ["fileName"] = src.GetValueOrDefault("originalFilename") ?? src.GetValueOrDefault("fileName") ?? src.GetValueOrDefault("filename") ?? ""
        };
    }
    /// <summary>Replaces ${name} and {{name}}. Lines like "FILE:   ${fileName}" are dropped when the value is empty.</summary>
    public static string Render(string template, IReadOnlyDictionary<string, string> vars)
    {
        var lines = template.Replace("\r\n", "\n").Split('\n');
        var sb = new StringBuilder();
        foreach (var line in lines)
        {
            var empty = false;
            var text = TemplateVar().Replace(line, m =>
            {
                var name = m.Groups[1].Success ? m.Groups[1].Value : m.Groups[2].Value;
                if (!vars.TryGetValue(name, out var v)) return m.Value;
                if (v.Length == 0) empty = true;
                return v;
            });
            if (empty && LabelOnly().IsMatch(text)) continue;
            sb.Append(text).Append('\n');
        }
        return sb.ToString().TrimEnd('\n');
    }
    [System.Text.RegularExpressions.GeneratedRegex(@"\$\{(\w+)\}|\{\{(\w+)\}\}")]
    private static partial System.Text.RegularExpressions.Regex TemplateVar();
    [System.Text.RegularExpressions.GeneratedRegex(@"^[\w .()/-]+:\s*$")]
    private static partial System.Text.RegularExpressions.Regex LabelOnly();
    private static string? Field(string report, string name)
    {
        foreach (var line in report.Split('\n'))
            if (line.StartsWith(name + ":", StringComparison.Ordinal)) return line[(name.Length + 1)..].Trim() is { Length: > 0 } v ? v : null;
        return null;
    }
    private async Task<List<(string, byte[])>> AttachmentAsync(Guid tenantId, ErrorEventRow e, CancellationToken ct)
    {
        if (messages is null) return [];
        var (m, content, dests) = await messages.GetAsync(tenantId, e.MessageId, ct);
        if (m is null) return [];
        var text = e.Destination is not null ? dests.FirstOrDefault(d => d.DestinationName == e.Destination)?.Payload : null;
        text ??= content.GetValueOrDefault("raw") ?? content.Values.FirstOrDefault();
        if (string.IsNullOrEmpty(text)) return [];
        var name = Templates.SafeFileName($"message-{e.MessageId.ToString()[..8]}" + (e.Destination is null ? "" : "-" + e.Destination) + ".txt");
        return [(name, Encoding.UTF8.GetBytes(text))];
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

    private async Task NotifyAsync(AlertRuleRow r, string message, List<string> hooks, List<string> emails, List<string> delivered, CancellationToken ct, bool escalation = false, string? subject = null, IReadOnlyList<(string, byte[])>? attachments = null)
    {
        var title = escalation ? $"ESCALATED: {r.Name}" : subject ?? r.Name;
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
            await mailer.SendAsync(to, subject is null || escalation ? $"[NexBridge] {title}" : title, message, attachments ?? [], ct);
            delivered.Add($"email ok ({to.Count})");
        }
        catch (Exception ex) when (ex is not OperationCanceledException) { delivered.Add("email failed: " + ex.Message); }
    }

    public override void Dispose() { _http.Dispose(); base.Dispose(); }
}
