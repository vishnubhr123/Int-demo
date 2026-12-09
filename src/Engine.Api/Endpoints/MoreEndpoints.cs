using System.Text.Json;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Ai;
using Engine.Runtime.Engine;
using Engine.Runtime.Migration;
using Engine.Runtime.Scripting;
using Npgsql;

namespace Engine.Api.Endpoints;

public sealed record ScheduleRequest(string Name, Guid? ChannelId, string Cron, string? Timezone, bool Enabled, bool CatchUp = false);
public sealed record AlertRequest(string Name, string Kind, Guid? ChannelId, int Threshold, int WindowMinutes, int CooldownMinutes, string? CheckCron, string? Timezone, string? WebhookUrl, string? Emails, bool Enabled, Guid[]? GroupIds = null, int? EscalateMinutes = null, Guid[]? EscalateGroupIds = null,
    bool EachError = false, string? EmailSubject = null, string? EmailBody = null, string? ErrorMatch = null, bool AttachMessage = false);
public sealed record AlertGroupRequest(string Name, string? Description, string? Emails, string? WebhookUrl);
public sealed record DebugRequest(string? Message, Guid? MessageId, Dictionary<string, string>? SourceMap);
public sealed record AckRequest(string? Note);
public sealed record ImportRequest(string Xml, bool Create);
public sealed record BatchFile(string? Name, string? Xml);
public sealed record BatchImportRequest(List<BatchFile>? Files, bool Create);
public sealed record ExplainErrorRequest(Guid MessageId);
public sealed record GenerateScriptRequest(string Description, string Format, string Sample);
public sealed record AskRequest(string Question);
public sealed record KbRequest(string Title, string Content);

public static class MoreEndpoints
{
    public static void Map(WebApplication app)
    {
        // ---------- run now ----------
        app.MapPost("/api/channels/{id:guid}/run-now", async (Guid id, HttpContext http, ChannelRepo repo, EngineManager engine, AuditRepo audit, ChannelAccessRepo access, NodeRepo nodes, Engine.Runtime.Cluster.ClusterOptions cluster, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            if (!(await access.DeniedAsync(http)).CanEdit(id)) return Results.NotFound();
            if (await repo.GetAsync(tid, id) is null) return Results.NotFound();
            // another server reads this channel's source: ask it
            if (!engine.CanTrigger(id) && await ClusterEndpoints.ForwardAsync($"/internal/channels/{id}/trigger", id, engine, nodes, cluster, ct) is { } fwd)
            {
                await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.run_now", "channel", id.ToString(), new { forwarded = fwd.Message }, http.Ip());
                return fwd.Started ? Results.Accepted(value: new { result = fwd.Message }) : Results.Conflict(new { error = fwd.Message });
            }
            if (!engine.Trigger(id)) return Results.Conflict(new { error = "The channel is not running, or its source does not check for data on request (only file, SFTP, FTP, database, API and S3 sources do)." });
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.run_now", "channel", id.ToString(), null, http.Ip());
            return Results.Accepted();
        }).RequireAuthorization(Policies.Editor);

        // ---------- channel debugger: every step is recorded, nothing is delivered ----------
        app.MapPost("/api/channels/{id:guid}/debug", async (Guid id, DebugRequest req, HttpContext http, ChannelRepo repo, MessageRepo messages, EngineManager engine, ChannelAccessRepo access, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            if (!(await access.DeniedAsync(http)).CanEdit(id)) return Results.NotFound();
            var row = await repo.GetAsync(tid, id);
            if (row is null) return Results.NotFound();
            string text; IReadOnlyDictionary<string, string>? map = req.SourceMap;
            if (req.MessageId is { } mid)
            {
                var (m, content, _) = await messages.GetAsync(tid, mid);
                if (m is null || m.ChannelId != id) return Results.NotFound();
                text = content.GetValueOrDefault("raw") ?? "";
                map ??= System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, string>>(m.SourceMap) ?? new();
            }
            else text = req.Message ?? "";
            if (string.IsNullOrWhiteSpace(text)) return Results.BadRequest(new { error = "Paste a message or choose a stored message." });
            if (text.Length > 5_000_000) return Results.BadRequest(new { error = "The message is too large for the debugger (5 MB)." });
            return Results.Ok(await engine.DebugAsync(row, text, map, new DryRunDestinationStub(), ct));
        }).RequireAuthorization(Policies.Editor);

        // ---------- schedules ----------
        var sg = app.MapGroup("/api/schedules").RequireAuthorization(Policies.Viewer);
        sg.MapGet("", async (HttpContext http, ScheduleRepo repo) =>
        {
            var list = await repo.ListAsync(http.TenantId());
            var now = DateTime.UtcNow;
            foreach (var s in list.Where(s => s.Enabled))
                if (CronExpression.TryParse(s.Cron, out var cron, out _)) { try { s.NextRunAt = cron!.Next(now, CronExpression.Zone(s.Timezone)); } catch (FormatException) { } }
            return Results.Ok(list);
        });
        sg.MapGet("/{id:guid}/runs", async (Guid id, int? limit, HttpContext http, ScheduleRepo repo) =>
            (await repo.ListAsync(http.TenantId())).Any(s => s.Id == id) ? Results.Ok(await repo.RunsAsync(http.TenantId(), id, limit ?? 100)) : Results.NotFound());
        sg.MapPost("/{id:guid}/run", async (Guid id, HttpContext http, ScheduleRepo repo, SchedulerService scheduler, AuditRepo audit, EngineManager engine, NodeRepo nodes, Engine.Runtime.Cluster.ClusterOptions cluster, CancellationToken ct) =>
        {
            var s = (await repo.ListAsync(http.TenantId())).FirstOrDefault(x => x.Id == id);
            if (s is null) return Results.NotFound();
            // the schedule runs on the server that reads the channel's source
            var result = !engine.CanTrigger(s.ChannelId) && await ClusterEndpoints.ForwardAsync($"/internal/schedules/{id}/run-now?tenant={http.TenantId()}", s.ChannelId, engine, nodes, cluster, ct) is { } fwd
                ? (fwd.Started ? "Started" : fwd.Message)
                : await scheduler.RunNowAsync(s, ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "schedule.run_now", "schedule", id.ToString(), new { result }, http.Ip());
            return result == "Started" ? Results.Accepted(value: new { result }) : Results.Conflict(new { error = result });
        }).RequireAuthorization(Policies.Editor);
        sg.MapPost("", async (ScheduleRequest req, HttpContext http, ScheduleRepo repo, ChannelRepo channels, AuditRepo audit) =>
        {
            var tid = http.TenantId();
            if (Validate(req) is { } bad) return bad;
            if (req.ChannelId is not { } chId) return Results.BadRequest(new { error = "Choose the channel this schedule runs." });
            if (await channels.GetAsync(tid, chId) is null) return Results.BadRequest(new { error = "Channel not found." });
            var row = await repo.SaveAsync(tid, new ScheduleRow { Name = req.Name.Trim(), ChannelId = req.ChannelId!.Value, Cron = req.Cron.Trim(), Timezone = req.Timezone ?? "UTC", Enabled = req.Enabled, CatchUp = req.CatchUp });
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "schedule.created", "schedule", row.Id.ToString(), new { row.Name, row.Cron }, http.Ip());
            return Results.Created($"/api/schedules/{row.Id}", row);
        }).RequireAuthorization(Policies.Editor);
        sg.MapPut("/{id:guid}", async (Guid id, ScheduleRequest req, HttpContext http, ScheduleRepo repo, AuditRepo audit) =>
        {
            var tid = http.TenantId();
            if (Validate(req) is { } bad) return bad;
            if (req.ChannelId is null) return Results.BadRequest(new { error = "Choose the channel this schedule runs." });
            if ((await repo.ListAsync(tid)).All(s => s.Id != id)) return Results.NotFound();
            var row = await repo.SaveAsync(tid, new ScheduleRow { Id = id, Name = req.Name.Trim(), ChannelId = req.ChannelId!.Value, Cron = req.Cron.Trim(), Timezone = req.Timezone ?? "UTC", Enabled = req.Enabled, CatchUp = req.CatchUp });
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "schedule.updated", "schedule", id.ToString(), new { row.Cron, row.Enabled }, http.Ip());
            return Results.Ok(row);
        }).RequireAuthorization(Policies.Editor);
        sg.MapDelete("/{id:guid}", async (Guid id, HttpContext http, ScheduleRepo repo) =>
            await repo.DeleteAsync(http.TenantId(), id) ? Results.NoContent() : Results.NotFound()).RequireAuthorization(Policies.Editor);
        sg.MapPost("/preview", (ScheduleRequest req) =>
        {
            if (!CronExpression.TryParse(req.Cron ?? "", out var cron, out var err)) return Results.BadRequest(new { error = err });
            try
            {
                var tz = CronExpression.Zone(req.Timezone);
                var times = new List<DateTime>();
                var t = DateTime.UtcNow;
                for (var i = 0; i < 5; i++) { var n = cron!.Next(t, tz); if (n is null) break; times.Add(n.Value); t = n.Value; }
                return Results.Ok(new { next = times.Select(x => new { utc = x, local = TimeZoneInfo.ConvertTimeFromUtc(x, tz).ToString("yyyy-MM-dd HH:mm (dddd)") }) });
            }
            catch (FormatException ex) { return Results.BadRequest(new { error = ex.Message }); }
        });

        // ---------- alerts ----------
        var ag = app.MapGroup("/api/alerts").RequireAuthorization(Policies.Viewer);
        ag.MapGet("", async (HttpContext http, AlertRepo repo) => Results.Ok(await repo.ListAsync(http.TenantId())));
        ag.MapGet("/events", async (HttpContext http, AlertRepo repo, int? limit) => Results.Ok(await repo.EventsAsync(http.TenantId(), limit ?? 100)));
        ag.MapGet("/kinds", () => Results.Ok(new[]
        {
            new { kind = AlertKinds.Errors, label = "Messages are failing", help = "Fires when at least N messages failed in the last X minutes." },
            new { kind = AlertKinds.NoMessages, label = "Expected data did not arrive", help = "Fires when fewer than N messages arrived in the last X minutes. Add a schedule such as '0 6 * * 1-5' to check once a day at a set time." },
            new { kind = AlertKinds.StuckQueue, label = "Deliveries are stuck", help = "Fires when N or more messages have waited longer than X minutes to be delivered." },
            new { kind = AlertKinds.ChannelDown, label = "A channel is not running", help = "Fires when a channel that is switched on is not actually running." },
            new { kind = AlertKinds.ConnectionDown, label = "A system cannot be reached", help = "Fires when the regular connection check cannot reach a source or destination (SFTP, HTTP, database, MLLP and others) N times in a row." },
            new { kind = AlertKinds.HeldDocuments, label = "Documents are held too long", help = "Fires when N or more documents have been held (vendor profile check) for longer than X minutes. See Held documents." },
            new { kind = AlertKinds.SloBreach, label = "A flow misses its service level", help = "Fires when a flow of the Integration Portal misses one of its service levels (on-time delivery, failed messages, held documents resolved in time)." },
            new { kind = AlertKinds.X12Ack, label = "A 997 or 999 is overdue or rejects a group", help = "Fires when X12 groups sent have no 997/999 after the window (minutes), or the partner rejected them. Limit = number of groups." },
            new { kind = AlertKinds.Ta1, label = "A TA1 is overdue or rejects an interchange", help = "Fires when interchanges sent with ISA14 = 1 have no TA1 after the window (minutes), or the partner's TA1 rejected them. Limit = number of interchanges." },
            new { kind = AlertKinds.ProcessLate, label = "A business document is late", help = "Fires when an order or claim misses a required document at its deadline (for example no 856 within 72 hours of the 850). Optional filter: process name and partner, as a regular expression." },
            new { kind = AlertKinds.ProcessMismatch, label = "Business documents disagree", help = "Fires when documents of one order or claim disagree (for example the 810 invoices more than the 856 shipped). Optional filter: process name and partner, as a regular expression." },
            new { kind = AlertKinds.PartnerSlo, label = "A partner misses its service level", help = "Fires when a portal partner misses a target set on the partner (acknowledged in time, error rate, transactions on time). The window is counted in days of 1440 minutes." },
            new { kind = AlertKinds.CertExpiring, label = "A certificate expires soon", help = "Fires when a certificate on the Certificates page (AS2, TLS) expires within the window, counted in DAYS here." },
            new { kind = AlertKinds.ScheduleSkipped, label = "A scheduled run was skipped", help = "Fires when a schedule could not run its channel (stopped or paused) within the window (minutes)." },
        }));
        ag.MapPost("", async (AlertRequest req, HttpContext http, AlertRepo repo, AuditRepo audit) =>
        {
            if (ValidateAlert(req) is { } bad) return bad;
            var row = await repo.SaveAsync(http.TenantId(), ToRow(req, Guid.Empty));
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "alert.created", "alert", row.Id.ToString(), new { row.Name, row.Kind }, http.Ip());
            return Results.Created($"/api/alerts/{row.Id}", row);
        }).RequireAuthorization(Policies.Admin);
        ag.MapPut("/{id:guid}", async (Guid id, AlertRequest req, HttpContext http, AlertRepo repo, AuditRepo audit) =>
        {
            if (ValidateAlert(req) is { } bad) return bad;
            if ((await repo.ListAsync(http.TenantId())).All(a => a.Id != id)) return Results.NotFound();
            var row = await repo.SaveAsync(http.TenantId(), ToRow(req, id));
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "alert.updated", "alert", id.ToString(), null, http.Ip());
            return Results.Ok(row);
        }).RequireAuthorization(Policies.Admin);
        ag.MapDelete("/{id:guid}", async (Guid id, HttpContext http, AlertRepo repo) =>
            await repo.DeleteAsync(http.TenantId(), id) ? Results.NoContent() : Results.NotFound()).RequireAuthorization(Policies.Admin);
        ag.MapPost("/events/{id:long}/ack", async (long id, AckRequest req, HttpContext http, AlertRepo repo, AuditRepo audit) =>
        {
            var note = (req.Note ?? "").Trim();
            if (note.Length > 500) note = note[..500];
            if (!await repo.AcknowledgeAsync(http.TenantId(), id, http.Email(), note)) return Results.Conflict(new { error = "This alert was already acknowledged, or it does not exist." });
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "alert.acknowledged", "alert-event", id.ToString(), new { note }, http.Ip());
            return Results.Ok(new { acknowledged = true });
        }).RequireAuthorization(Policies.Editor);

        // alert groups (Mirth: recipients shared by many alerts)
        var gg = app.MapGroup("/api/alert-groups").RequireAuthorization(Policies.Viewer);
        gg.MapGet("", async (HttpContext http, AlertGroupRepo repo) => Results.Ok(await repo.ListAsync(http.TenantId())));
        gg.MapPost("", (AlertGroupRequest req, HttpContext http, AlertGroupRepo repo, AuditRepo audit) => SaveGroup(Guid.Empty, req, http, repo, audit)).RequireAuthorization(Policies.Admin);
        gg.MapPut("/{id:guid}", (Guid id, AlertGroupRequest req, HttpContext http, AlertGroupRepo repo, AuditRepo audit) => SaveGroup(id, req, http, repo, audit)).RequireAuthorization(Policies.Admin);
        gg.MapDelete("/{id:guid}", async (Guid id, HttpContext http, AlertGroupRepo repo, AuditRepo audit) =>
        {
            var used = await repo.UsedByAsync(http.TenantId(), id);
            if (!await repo.DeleteAsync(http.TenantId(), id)) return Results.NotFound();
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "alert_group.deleted", "alert-group", id.ToString(), new { removedFrom = used }, http.Ip());
            return Results.Ok(new { removedFrom = used });
        }).RequireAuthorization(Policies.Admin);

        // what an error e-mail looks like, built from the latest real error in scope (or an example when there is none)
        ag.MapPost("/error-preview", async (AlertRequest req, HttpContext http, AlertRepo repo, AlertService svc, SettingsRepo settings, CancellationToken ct) =>
        {
            var rule = ToRow(req with { Name = string.IsNullOrWhiteSpace(req.Name) ? "Error alert" : req.Name, Kind = AlertKinds.Errors, EachError = true }, Guid.Empty);
            var latest = (await repo.ErrorsSinceAsync(http.TenantId(), req.ChannelId, DateTime.UtcNow.AddDays(-30), 500, ct)).LastOrDefault();
            var example = latest is null;
            latest ??= new ErrorEventRow
            {
                MessageId = Guid.Empty, ChannelId = req.ChannelId ?? Guid.Empty, ChannelName = "Inbound_856_Sender", At = DateTime.UtcNow, Destination = null,
                Error = "JavaScript error: Server returned HTTP response code: 401 for URL: https://partner.example.com/api/purchase-orders/1234/shipment (line 6)\n\nCHANNEL:        Inbound_856_Sender\nCONNECTOR:      Send xml\nSCRIPT SOURCE:  JavaScript Writer\nSOURCE CODE:\n1:    var conn = url.openConnection();\n5:    outWriter.close();\n6: >> var inputStream = conn.getInputStream();\nLINE NUMBER:    6\nDETAILS:        Server returned HTTP response code: 401 for URL: https://partner.example.com/api/purchase-orders/1234/shipment\n    at Send xml JavaScript Writer:6 (apiRequestFn)\n\nWHAT TO CHECK:  " + (ErrorReport.Hint("HTTP 401") ?? "")
            };
            var vars = svc.ErrorVariables(rule, latest, await settings.ServerAsync(ct));
            return Results.Ok(new
            {
                subject = AlertService.Render(rule.EmailSubject.Length > 0 ? rule.EmailSubject : AlertService.DefaultErrorSubject, vars),
                body = AlertService.Render(rule.EmailBody.Length > 0 ? rule.EmailBody : AlertService.DefaultErrorBody, vars),
                basedOn = example ? "an example error (no errors in the last 30 days)" : $"the latest error: message {latest.MessageId} on {latest.ChannelName}",
                defaultSubject = AlertService.DefaultErrorSubject, defaultBody = AlertService.DefaultErrorBody,
                variables = vars.Keys.OrderBy(k => k).ToArray()
            });
        });
        ag.MapPost("/{id:guid}/test", async (Guid id, HttpContext http, AlertRepo repo, AlertService svc, CancellationToken ct) =>
        {
            var rule = (await repo.ListAsync(http.TenantId())).FirstOrDefault(a => a.Id == id);
            if (rule is null) return Results.NotFound();
            if (rule.EachError)
            {
                var waiting = await repo.ErrorsSinceAsync(http.TenantId(), rule.ChannelId, rule.ErrorWatermark ?? rule.CreatedAt, AlertService.ErrorMailsPerRound, ct);
                return Results.Ok(new { wouldFire = waiting.Count > 0, message = waiting.Count > 0 ? $"{waiting.Count}{(waiting.Count == AlertService.ErrorMailsPerRound ? " or more" : "")} error(s) will be e-mailed within 30 seconds, one e-mail each." : "No new errors since the last e-mail. Each new error is e-mailed within 30 seconds." });
            }
            var msg = await svc.CheckAsync(rule, ct);
            return Results.Ok(new { wouldFire = msg is not null, message = msg ?? "Everything is within the limits right now." });
        }).RequireAuthorization(Policies.Editor);

        // ---------- Mirth import ----------
        app.MapPost("/api/import/mirth", async (ImportRequest req, HttpContext http, ChannelRepo channels, AuditRepo audit) =>
        {
            if (string.IsNullOrWhiteSpace(req.Xml)) return Results.BadRequest(new { error = "Upload a Mirth channel export (.xml)." });
            if (req.Xml.Length > 20_000_000) return Results.BadRequest(new { error = "File is too large." });
            List<MirthImportResult> results;
            try { results = MirthImporter.Import(req.Xml); }
            catch (FormatException ex) { return Results.BadRequest(new { error = ex.Message }); }
            var tid = http.TenantId();
            var created = new List<object>();
            if (req.Create)
            {
                var existing = (await channels.ListAsync(tid)).Select(c => c.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
                foreach (var r in results)
                {
                    var name = r.Name.Length == 0 ? "Imported channel" : r.Name;
                    var n = name; var i = 2;
                    while (existing.Contains(n)) n = $"{name} (imported {i++})";
                    existing.Add(n);
                    // a channel with no destinations cannot be saved; keep it out and say so
                    if (r.Config.Destinations.Count == 0) { created.Add(new { name = n, created = false, reason = "No destination could be converted." }); continue; }
                    var row = await channels.CreateAsync(tid, n, r.Description, r.Config, http.Email());
                    await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.imported", "channel", row.Id.ToString(), new { from = "mirth", r.MirthId }, http.Ip());
                    created.Add(new { name = n, created = true, id = row.Id });
                }
            }
            return Results.Ok(new
            {
                channels = results.Select(r => new { r.Name, r.Description, r.MirthId, r.Complete, r.Warnings, r.Unsupported, r.ConfigKeys, config = SecretMasker.MaskCopy(r.Config) }),
                created
            });
        }).RequireAuthorization(Policies.Editor);

        // ---------- Mirth alerts: error e-mails with their subject, template and recipients ----------
        app.MapPost("/api/import/mirth-alerts", async (ImportRequest req, HttpContext http, AlertRepo alerts, ChannelRepo channels, Engine.Data.Db db, AuditRepo audit) =>
        {
            if (string.IsNullOrWhiteSpace(req.Xml)) return Results.BadRequest(new { error = "Upload a Mirth alert export or server backup (.xml)." });
            if (req.Xml.Length > 20_000_000) return Results.BadRequest(new { error = "File is too large." });
            List<MirthAlert> parsed;
            try { parsed = MirthAlertImporter.Parse(req.Xml); }
            catch (FormatException ex) { return Results.BadRequest(new { error = ex.Message }); }
            var tid = http.TenantId();
            // Mirth channel id -> NexBridge channel, from the channels imported earlier
            var byMirth = new Dictionary<string, (Guid Id, string Name)>(StringComparer.OrdinalIgnoreCase);
            await using (var c = await db.OpenTenantAsync(tid))
            {
                var rows = await Dapper.SqlMapper.QueryAsync<(string MirthId, string EntityId)>(c,
                    "select coalesce(detail->>'MirthId', detail->>'mirthId', '') as mirth_id, entity_id from audit_log where action = 'channel.imported' order by at");
                var live = (await channels.ListAsync(tid)).ToDictionary(x => x.Id);
                foreach (var (mid, eid) in rows)
                    if (mid.Length > 0 && Guid.TryParse(eid, out var g) && live.TryGetValue(g, out var ch)) byMirth[mid] = (ch.Id, ch.Name);
            }
            var result = new List<object>();
            foreach (var a in parsed)
            {
                var warnings = new List<string>(a.Warnings);
                var targets = new List<(Guid? Id, string Name)>();
                if (a.ChannelIds.Count == 0) targets.Add((null, "every channel"));
                foreach (var id in a.ChannelIds)
                    if (byMirth.TryGetValue(id, out var ch)) targets.Add((ch.Id, ch.Name));
                    else warnings.Add($"Mirth channel {id} has not been imported yet; import it first, then import the alert again.");
                var enabled = a.Enabled && targets.Count > 0;
                if (targets.Count == 0) { targets.Add((null, "every channel")); warnings.Add("None of its channels is here yet, so the alert is saved switched off for every channel."); }
                var created = new List<object>();
                if (req.Create)
                    foreach (var (chId, chName) in targets)
                    {
                        var name = (targets.Count > 1 ? $"{a.Name} - {chName}" : a.Name) is { Length: > 0 } n ? (n.Length > 100 ? n[..100] : n) : "Mirth alert";
                        var row = await alerts.SaveAsync(tid, new AlertRuleRow
                        {
                            Name = name, Kind = AlertKinds.Errors, ChannelId = chId, Threshold = 1, WindowMinutes = 60, CooldownMinutes = 60, Timezone = "UTC",
                            Emails = a.Emails.Count > 0 ? string.Join(", ", a.Emails) : null, Enabled = enabled, EachError = true,
                            EmailSubject = a.Subject.Length > 500 ? a.Subject[..500] : a.Subject, EmailBody = a.Template.Length > 20_000 ? a.Template[..20_000] : a.Template, ErrorMatch = a.Regex
                        });
                        await audit.WriteAsync(tid, http.UserId(), http.Email(), "alert.imported", "alert", row.Id.ToString(), new { from = "mirth", a.Name }, http.Ip());
                        created.Add(new { id = row.Id, name, channel = chName, enabled });
                    }
                result.Add(new { a.Name, a.Enabled, a.Emails, a.Subject, a.Template, a.Regex, channels = targets.Select(t => t.Name), warnings, created });
            }
            return Results.Ok(new { alerts = result });
        }).RequireAuthorization(Policies.Admin);
        // ---------- several Mirth exports at once ----------
        app.MapPost("/api/import/mirth-batch", async (BatchImportRequest req, HttpContext http, ChannelRepo channels, AuditRepo audit) =>
        {
            if (req.Files is null || req.Files.Count == 0) return Results.BadRequest(new { error = "Upload one or more Mirth channel exports (.xml)." });
            if (req.Files.Count > 200 || req.Files.Sum(f => f.Xml?.Length ?? 0) > 60_000_000) return Results.BadRequest(new { error = "Too many or too large files. Import in smaller groups." });
            var parsed = MirthImporter.ImportMany(req.Files.Select(f => (f.Name ?? "file", f.Xml ?? "")));
            var tid = http.TenantId();
            var existing = req.Create ? (await channels.ListAsync(tid)).Select(c => c.Name).ToHashSet(StringComparer.OrdinalIgnoreCase) : [];
            var files = new List<object>();
            foreach (var (file, results, error) in parsed)
            {
                var created = new List<object>();
                if (req.Create)
                    foreach (var r in results)
                    {
                        var name = r.Name.Length == 0 ? "Imported channel" : r.Name;
                        var n = name; var i = 2;
                        while (existing.Contains(n)) n = $"{name} (imported {i++})";
                        if (r.Config.Destinations.Count == 0) { created.Add(new { name = n, created = false, reason = "No destination could be converted." }); continue; }
                        existing.Add(n);
                        var row = await channels.CreateAsync(tid, n, r.Description, r.Config, http.Email());
                        await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.imported", "channel", row.Id.ToString(), new { from = "mirth", r.MirthId }, http.Ip());
                        created.Add(new { name = n, created = true, id = row.Id });
                    }
                files.Add(new
                {
                    file, error,
                    channels = results.Select(r => new { r.Name, r.Description, r.MirthId, r.Complete, r.Warnings, r.Unsupported, r.ConfigKeys, config = new { source = new { type = r.Config.Source.Type }, destinations = r.Config.Destinations.Select(d => new { d.Name, d.Type }) } }),
                    created
                });
            }
            return Results.Ok(new { files });
        }).RequireAuthorization(Policies.Editor);

        // ---------- Mirth code templates ----------
        app.MapPost("/api/import/mirth-code-templates", async (ImportRequest req, HttpContext http, CodeTemplateRepo repo, TemplateLibrary cache, ScriptRunner runner, AuditRepo audit) =>
        {
            if (string.IsNullOrWhiteSpace(req.Xml) || req.Xml.Length > 20_000_000) return Results.BadRequest(new { error = "Upload a Mirth code template export (.xml)." });
            List<ImportedTemplate> items;
            try { items = MirthCodeTemplates.Import(req.Xml, runner); }
            catch (FormatException ex) { return Results.BadRequest(new { error = ex.Message }); }
            var tid = http.TenantId();
            var created = 0;
            if (req.Create)
            {
                var existing = (await repo.ListAsync(tid)).Select(x => x.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
                foreach (var t in items)
                {
                    var n = t.Name; var i = 2;
                    while (existing.Contains(n)) n = $"{t.Name} (imported {i++})";
                    existing.Add(n);
                    await repo.SaveAsync(tid, Guid.Empty, n, t.Description, t.Code, t.Enabled, http.Email());
                    created++;
                }
                cache.Invalidate(tid);
                await audit.WriteAsync(tid, http.UserId(), http.Email(), "library.imported", "code-template", "", new { created, from = "mirth" }, http.Ip());
            }
            return Results.Ok(new { templates = items.Select(t => new { t.Name, t.Description, t.Enabled, t.Warnings, lines = t.Code.Split('\n').Length }), created });
        }).RequireAuthorization(Policies.Editor);

        // ---------- AI ----------
        var ai = app.MapGroup("/api/ai").RequireAuthorization(Policies.Viewer);
        ai.MapGet("/status", (AiAssistant a, AiOptions o) => Results.Ok(new { available = a.Available, provider = a.ProviderName, masksData = !o.SendRealData }));
        ai.MapPost("/explain-error", async (ExplainErrorRequest req, HttpContext http, MessageRepo repo, AiAssistant a, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var (m, content, dests) = await repo.GetAsync(tid, req.MessageId, ct);
            if (m is null) return Results.NotFound();
            var err = m.Error ?? dests.FirstOrDefault(d => d.LastError is not null)?.LastError;
            if (err is null) return Results.Ok(new { text = "This message has no error." });
            var text = await a.ExplainErrorAsync(tid, err, content.GetValueOrDefault("validation"), null, null, ct);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "ai.explain_error", "message", req.MessageId.ToString(), null, http.Ip());
            return Results.Ok(new { text });
        }).RequireAuthorization(Policies.Editor);
        ai.MapPost("/generate-script", async (GenerateScriptRequest req, HttpContext http, AiAssistant a, AuditRepo audit, CancellationToken ct) =>
        {
            if (!a.Available) return Results.Json(new { error = "No AI provider is configured on this server." }, statusCode: 503);
            if (string.IsNullOrWhiteSpace(req.Description) || req.Description.Length > 2000) return Results.BadRequest(new { error = "Describe what the script should do (max 2000 characters)." });
            if ((req.Sample?.Length ?? 0) > 200_000) return Results.BadRequest(new { error = "Sample is too large." });
            var draft = await a.GenerateScriptAsync(req.Description, req.Format ?? "text", req.Sample ?? "", ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "ai.generate_script", "script", "", new { draft.Ran }, http.Ip());
            return Results.Ok(draft);
        }).RequireAuthorization(Policies.Editor);
        ai.MapPost("/ask", async (AskRequest req, HttpContext http, AiAssistant a, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Question) || req.Question.Length > 1000) return Results.BadRequest(new { error = "Ask a question (max 1000 characters)." });
            var r = await a.AskAsync(http.TenantId(), req.Question, ct);
            return Results.Ok(new { r.Text, r.UsedAi, sources = r.Sources.Select(s => new { title = s.Title, snippet = s.Snippet }) });
        });

        var kb = app.MapGroup("/api/kb").RequireAuthorization(Policies.Viewer);
        kb.MapGet("", async (HttpContext http, KbRepo repo) => Results.Ok((await repo.ListAsync(http.TenantId())).Select(d => new { d.Id, d.Title, d.Source, mine = d.TenantId is not null, preview = d.Content })));
        kb.MapPost("", async (KbRequest req, HttpContext http, KbRepo repo, AuditRepo audit) =>
        {
            if (string.IsNullOrWhiteSpace(req.Title) || string.IsNullOrWhiteSpace(req.Content)) return Results.BadRequest(new { error = "Title and text are required." });
            if (req.Content.Length > 200_000) return Results.BadRequest(new { error = "Document is too large (200 KB max). Split it." });
            var id = await repo.AddAsync(http.TenantId(), req.Title.Trim(), "upload", req.Content);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "kb.added", "kb", id.ToString(), new { req.Title }, http.Ip());
            return Results.Created($"/api/kb/{id}", new { id });
        }).RequireAuthorization(Policies.Admin);
        kb.MapDelete("/{id:guid}", async (Guid id, HttpContext http, KbRepo repo) =>
            await repo.DeleteAsync(http.TenantId(), id) ? Results.NoContent() : Results.NotFound()).RequireAuthorization(Policies.Admin);
    }

    private static IResult? Validate(ScheduleRequest r)
    {
        if (string.IsNullOrWhiteSpace(r.Name) || r.Name.Length > 100) return Results.BadRequest(new { error = "Name is required (max 100 characters)." });
        if (!CronExpression.TryParse(r.Cron ?? "", out _, out var err)) return Results.BadRequest(new { error = err });
        try { CronExpression.Zone(r.Timezone); } catch (FormatException ex) { return Results.BadRequest(new { error = ex.Message }); }
        return null;
    }

    private static IResult? ValidateAlert(AlertRequest r)
    {
        if (string.IsNullOrWhiteSpace(r.Name) || r.Name.Length > 100) return Results.BadRequest(new { error = "Name is required (max 100 characters)." });
        if (!AlertKinds.All.Contains(r.Kind)) return Results.BadRequest(new { error = "Unknown alert type." });
        if (r.Threshold < 0 || r.Threshold > 1_000_000 || r.WindowMinutes is < 1 or > 10080 || r.CooldownMinutes is < 1 or > 10080) return Results.BadRequest(new { error = "Check the limits: window and cool-down must be 1 to 10080 minutes." });
        if (!string.IsNullOrWhiteSpace(r.CheckCron) && !CronExpression.TryParse(r.CheckCron, out _, out var err)) return Results.BadRequest(new { error = err });
        try { CronExpression.Zone(r.Timezone); } catch (FormatException ex) { return Results.BadRequest(new { error = ex.Message }); }
        if (!string.IsNullOrWhiteSpace(r.WebhookUrl) && (!Uri.TryCreate(r.WebhookUrl, UriKind.Absolute, out var u) || (u.Scheme != "https" && u.Scheme != "http"))) return Results.BadRequest(new { error = "The webhook must be an http(s) address." });
        if (r.EscalateMinutes is < 1 or > 10080) return Results.BadRequest(new { error = "Escalate after 1 to 10080 minutes, or leave it empty." });
        if (r.EscalateMinutes is not null && (r.EscalateGroupIds ?? []).Length == 0) return Results.BadRequest(new { error = "Choose the group to escalate to." });
        if ((r.EmailSubject ?? "").Length > 500 || (r.EmailBody ?? "").Length > 20_000) return Results.BadRequest(new { error = "The e-mail subject may have 500 characters and the body 20,000." });
        if (!string.IsNullOrWhiteSpace(r.ErrorMatch))
        {
            if (r.ErrorMatch.Length > 500) return Results.BadRequest(new { error = "The error filter may have 500 characters." });
            try { _ = new System.Text.RegularExpressions.Regex(r.ErrorMatch, System.Text.RegularExpressions.RegexOptions.None, TimeSpan.FromSeconds(1)); }
            catch (ArgumentException ex) { return Results.BadRequest(new { error = "The error filter is not a valid regular expression: " + ex.Message }); }
        }
        return null;
    }

    private static readonly char[] EmailSeparators = [',', ';', '\n', '\r'];

    private static async Task<IResult> SaveGroup(Guid id, AlertGroupRequest req, HttpContext http, AlertGroupRepo repo, AuditRepo audit)
    {
        if (string.IsNullOrWhiteSpace(req.Name) || req.Name.Length > 100) return Results.BadRequest(new { error = "Name is required (max 100 characters)." });
        var list = (req.Emails ?? "").Split(EmailSeparators, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (list.Any(e => !System.Net.Mail.MailAddress.TryCreate(e, out _))) return Results.BadRequest(new { error = "One of the e-mail addresses is not valid." });
        var hook = (req.WebhookUrl ?? "").Trim();
        if (hook.Length > 0 && (!Uri.TryCreate(hook, UriKind.Absolute, out var u) || (u.Scheme != "https" && u.Scheme != "http"))) return Results.BadRequest(new { error = "The webhook must be an http(s) address." });
        if (list.Length == 0 && hook.Length == 0) return Results.BadRequest(new { error = "Add at least one e-mail address or a Teams/webhook address." });
        var tid = http.TenantId();
        if (id != Guid.Empty && (await repo.ListAsync(tid)).All(g => g.Id != id)) return Results.NotFound();
        try
        {
            var row = await repo.SaveAsync(tid, new AlertGroupRow { Id = id, Name = req.Name.Trim(), Description = req.Description?.Trim() ?? "", Emails = string.Join(", ", list), WebhookUrl = hook });
            await audit.WriteAsync(tid, http.UserId(), http.Email(), id == Guid.Empty ? "alert_group.created" : "alert_group.updated", "alert-group", row.Id.ToString(), new { row.Name }, http.Ip());
            return id == Guid.Empty ? Results.Created($"/api/alert-groups/{row.Id}", row) : Results.Ok(row);
        }
        catch (Npgsql.PostgresException ex) when (ex.SqlState == Npgsql.PostgresErrorCodes.UniqueViolation) { return Results.Conflict(new { error = "A group with this name already exists." }); }
    }

    private static AlertRuleRow ToRow(AlertRequest r, Guid id) => new()
    {
        Id = id, Name = r.Name.Trim(), Kind = r.Kind, ChannelId = r.ChannelId, Threshold = r.Threshold, WindowMinutes = r.WindowMinutes, CooldownMinutes = r.CooldownMinutes,
        CheckCron = string.IsNullOrWhiteSpace(r.CheckCron) ? null : r.CheckCron.Trim(), Timezone = r.Timezone ?? "UTC",
        WebhookUrl = string.IsNullOrWhiteSpace(r.WebhookUrl) ? null : r.WebhookUrl.Trim(), Emails = string.IsNullOrWhiteSpace(r.Emails) ? null : r.Emails.Trim(), Enabled = r.Enabled,
        GroupIds = (r.GroupIds ?? []).Distinct().ToArray(), EscalateMinutes = r.EscalateMinutes, EscalateGroupIds = (r.EscalateGroupIds ?? []).Distinct().ToArray(),
        EachError = r.EachError && r.Kind == AlertKinds.Errors, EmailSubject = (r.EmailSubject ?? "").Trim(), EmailBody = (r.EmailBody ?? "").TrimEnd(), ErrorMatch = (r.ErrorMatch ?? "").Trim(), AttachMessage = r.AttachMessage
    };
}
