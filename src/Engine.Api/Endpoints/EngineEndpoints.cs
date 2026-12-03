using System.Text;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Connectors;
using Engine.Runtime.Engine;
using Engine.Runtime.Scripting;
using Npgsql;

namespace Engine.Api.Endpoints;

public sealed record SaveChannelRequest(string Name, string? Description, ChannelConfig Config);
public sealed record GenerateRequest(string? Kind, int? Count, string? Template, int? Seed);
public sealed record ImportChannelRequest(string? Format, int? Version, string? Name, string? Description, ChannelConfig? Config);
public sealed record BulkIds(List<Guid>? Ids);
public sealed record AccessRequest(List<AccessEntry>? Entries);
public sealed record CodeTemplateRequest(string Name, string? Description, string Code, bool Enabled);
public sealed record TestScriptRequest(string Language, string Kind, string Code, string Input, Dictionary<string, string>? SourceMap);

public static class EngineEndpoints
{
    public static void Map(WebApplication app)
    {
        app.MapGet("/api/connectors", () => Results.Ok(ConnectorCatalog.All)).RequireAuthorization(Policies.Viewer);

        var cg = app.MapGroup("/api/channels").RequireAuthorization(Policies.Viewer);

        cg.MapGet("", async (HttpContext http, ChannelRepo repo, EngineManager engine, ChannelAccessRepo access) =>
        {
            var d = await access.DeniedAsync(http);
            return Results.Ok((await repo.ListAsync(http.TenantId())).Where(r => d.CanView(r.Id)).Select(r => ToDto(r, engine, includeConfig: false)));
        });

        cg.MapGet("/{id:guid}", async (Guid id, HttpContext http, ChannelRepo repo, EngineManager engine, ChannelAccessRepo access) =>
            (await access.DeniedAsync(http)).CanView(id) && await repo.GetAsync(http.TenantId(), id) is { } r ? Results.Ok(ToDto(r, engine, true)) : Results.NotFound());

        cg.MapGet("/{id:guid}/access", async (Guid id, HttpContext http, ChannelAccessRepo access) =>
        {
            var entries = await access.ListAsync(http.TenantId(), id);
            return Results.Ok(new { restricted = entries.Count > 0, entries });
        }).RequireAuthorization(Policies.Admin);

        cg.MapPut("/{id:guid}/access", async (Guid id, AccessRequest req, HttpContext http, ChannelRepo repo, ChannelAccessRepo access, UserRepo users, AuditRepo audit) =>
        {
            var tid = http.TenantId();
            if (await repo.GetAsync(tid, id) is null) return Results.NotFound();
            var known = (await users.ListAsync(tid)).Select(u => u.Id).ToHashSet();
            var entries = (req.Entries ?? []).Where(e => known.Contains(e.UserId)).ToList();
            await access.SetAsync(tid, id, entries);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.access_changed", "channel", id.ToString(), new { people = entries.Count }, http.Ip());
            return Results.Ok(new { restricted = entries.Count > 0, count = entries.Count });
        }).RequireAuthorization(Policies.Admin);

        cg.MapPost("", async (SaveChannelRequest req, HttpContext http, ChannelRepo repo, EngineManager engine, AuditRepo audit) =>
        {
            if (Validate(req, http, null) is { } bad) return bad;
            var tid = http.TenantId();
            try
            {
                var row = await repo.CreateAsync(tid, req.Name.Trim(), req.Description ?? "", req.Config, http.Email());
                await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.created", "channel", row.Id.ToString(), new { row.Name }, http.Ip());
                return Results.Created($"/api/channels/{row.Id}", ToDto(row, engine, true));
            }
            catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
            {
                return Results.Conflict(new { error = "A channel with this name already exists." });
            }
        }).RequireAuthorization(Policies.Editor);

        cg.MapPut("/{id:guid}", async (Guid id, SaveChannelRequest req, HttpContext http, ChannelRepo repo, EngineManager engine, AuditRepo audit, ChannelAccessRepo access) =>
        {
            var tid = http.TenantId();
            if (await Guard(http, access, id) is { } denied) return denied;
            var existing = await repo.GetAsync(tid, id);
            if (existing is null) return Results.NotFound();
            SecretMasker.RestoreMasked(req.Config, existing.ParseConfig());
            if (Validate(req, http, existing.ParseConfig()) is { } bad) return bad;
            ChannelRow? row;
            try { row = await repo.UpdateAsync(tid, id, req.Name.Trim(), req.Description ?? "", req.Config, http.Email()); }
            catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
            {
                return Results.Conflict(new { error = "A channel with this name already exists." });
            }
            if (row is null) return Results.NotFound();
            string? deployError = null;
            if (row.Enabled)
            {
                try { await engine.DeployAsync(row); } catch (Exception ex) { deployError = ex.Message; }
            }
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.updated", "channel", id.ToString(), new { row.Name, row.Revision }, http.Ip());
            return Results.Ok(new { channel = ToDto(row, engine, true), deployError });
        }).RequireAuthorization(Policies.Editor);

        cg.MapDelete("/{id:guid}", async (Guid id, HttpContext http, ChannelRepo repo, EngineManager engine, AuditRepo audit, ChannelAccessRepo access) =>
        {
            var tid = http.TenantId();
            if (await Guard(http, access, id) is { } denied) return denied;
            await engine.UndeployAsync(id);
            if (!await repo.DeleteAsync(tid, id)) return Results.NotFound();
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.deleted", "channel", id.ToString(), null, http.Ip());
            return Results.NoContent();
        }).RequireAuthorization(Policies.Admin);

        cg.MapPost("/{id:guid}/deploy", async (Guid id, HttpContext http, ChannelRepo repo, EngineManager engine, AuditRepo audit, ChannelAccessRepo access) =>
        {
            var tid = http.TenantId();
            if (await Guard(http, access, id) is { } denied) return denied;
            var row = await repo.GetAsync(tid, id);
            if (row is null) return Results.NotFound();
            // Mirth channel dependencies: the channels this one needs are started first
            var all = await repo.ListAsync(tid);
            var needed = new Dictionary<Guid, ChannelRow>();
            void Collect(ChannelRow r) { foreach (var dep in r.ParseConfig().DependsOn) if (all.FirstOrDefault(c => c.Name.Equals(dep.Trim(), StringComparison.OrdinalIgnoreCase)) is { } d && needed.TryAdd(d.Id, d)) Collect(d); }
            Collect(row);
            var (order, problems) = Engine.Runtime.Engine.ChannelDependencies.Sort(needed.Values.Append(row).DistinctBy(c => c.Id).ToList());
            if (problems.Count > 0) return Results.Json(new { error = "Cannot start: " + string.Join(" ", problems) }, statusCode: 422);
            var startedFirst = new List<string>();
            foreach (var dep in order.Where(c => c.Id != id && engine.StateOf(c.Id).State != "DEPLOYED"))
            {
                await repo.SetEnabledAsync(tid, dep.Id, true);
                try { await engine.DeployAsync(dep); startedFirst.Add(dep.Name); }
                catch (Exception ex)
                {
                    await repo.SetEnabledAsync(tid, dep.Id, false);
                    return Results.Json(new { error = $"Cannot start: the channel it depends on, {dep.Name}, failed to start: {ex.Message}" }, statusCode: 422);
                }
            }
            await repo.SetEnabledAsync(tid, id, true);   // first, so the background reconciler never sees a running channel marked off
            try { await engine.DeployAsync(row); }
            catch (Exception ex)
            {
                await repo.SetEnabledAsync(tid, id, false);
                return Results.Json(new { error = "Deploy failed: " + ex.Message }, statusCode: 422);
            }
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.deployed", "channel", id.ToString(), startedFirst.Count > 0 ? new { startedFirst } : null, http.Ip());
            var st = engine.StateOf(id);
            return Results.Ok(new { st.State, st.Error, st.DeployedAt, st.Received, st.Errors, startedFirst });
        }).RequireAuthorization(Policies.Editor);

        // Message generator: send made-up test messages through a running channel (after its source)
        cg.MapPost("/{id:guid}/generate", async (Guid id, GenerateRequest req, HttpContext http, EngineManager engine, AuditRepo audit, ChannelAccessRepo access, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            if (await Guard(http, access, id) is { } denied) return denied;
            var rt = engine.Get(id);
            if (rt is null || rt.TenantId != tid) return Results.Conflict(new { error = "Start the channel first; generated messages go through it like real ones." });
            var count = Math.Clamp(req.Count ?? 1, 1, 100);
            List<string> msgs;
            try { msgs = Engine.Runtime.Engine.MessageGenerator.Generate(req.Kind ?? "hl7-adt", count, req.Template, req.Seed ?? Random.Shared.Next()); }
            catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
            var results = new List<object>();
            for (var i = 0; i < msgs.Count; i++)
            {
                var r = await rt.ReceiveAsync(new InboundMessage(msgs[i], new Dictionary<string, string> { ["source"] = "generator", ["generated"] = (i + 1).ToString(), ["kind"] = req.Kind ?? "" }), ct);
                results.Add(new { r.MessageId, r.Status, r.Error });
            }
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.test_messages", "channel", id.ToString(), new { req.Kind, count }, http.Ip());
            return Results.Ok(new { count, results, sample = msgs[0].Length > 4000 ? msgs[0][..4000] : msgs[0] });
        }).RequireAuthorization(Policies.Editor).RequireRateLimiting("login");

        // Mirth channel history: put an earlier revision back (it becomes a new revision; the running channel restarts with it)
        cg.MapPost("/{id:guid}/revert/{revision:int}", async (Guid id, int revision, HttpContext http, ChannelRepo repo, AuditRepo audit, ChannelAccessRepo access) =>
        {
            var tid = http.TenantId();
            if (await Guard(http, access, id) is { } denied) return denied;
            var row = await repo.GetAsync(tid, id);
            if (row is null) return Results.NotFound();
            var v = (await repo.VersionsAsync(tid, id)).FirstOrDefault(x => x.Revision == revision);
            if (v is null) return Results.NotFound(new { error = $"Revision {revision} was not found." });
            var cfg = ChannelConfig.FromJson(v.Config);
            if (cfg.AllScripts().Any(s => s.Enabled && IsCSharp(s.Language) && !string.IsNullOrWhiteSpace(s.Code)) && !http.IsSuper()) return Results.Json(new { error = CSharpNotAllowed }, statusCode: 403);
            var saved = await repo.UpdateAsync(tid, id, row.Name, row.Description, cfg, http.Email());
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.reverted", "channel", id.ToString(), new { toRevision = revision, newRevision = saved?.Revision }, http.Ip());
            return Results.Ok(new { revision = saved?.Revision });
        }).RequireAuthorization(Policies.Editor);

        // Mirth channel export / import: one channel as a file (passwords are not exported)
        cg.MapGet("/{id:guid}/export", async (Guid id, HttpContext http, ChannelRepo repo, ChannelAccessRepo access, AuditRepo audit) =>
        {
            var tid = http.TenantId();
            if (!(await access.DeniedAsync(http)).CanView(id)) return Results.NotFound();
            var row = await repo.GetAsync(tid, id);
            if (row is null) return Results.NotFound();
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.exported", "channel", id.ToString(), null, http.Ip());
            var file = new { format = "nexbridge-channel", version = 1, exportedAt = DateTime.UtcNow, name = row.Name, description = row.Description, revision = row.Revision, config = SecretMasker.MaskCopy(row.ParseConfig()) };
            return Results.File(System.Text.Encoding.UTF8.GetBytes(System.Text.Json.JsonSerializer.Serialize(file, new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web) { WriteIndented = true })),
                "application/json", $"{string.Concat(row.Name.Select(ch => char.IsLetterOrDigit(ch) || ch is '-' or '_' ? ch : '_'))}.channel.json");
        });
        cg.MapPost("/import", async (ImportChannelRequest req, HttpContext http, ChannelRepo repo, AuditRepo audit) =>
        {
            if (req.Format != "nexbridge-channel" || req.Config is null) return Results.BadRequest(new { error = "This is not a NexBridge channel file. For Mirth channels use Import from Mirth." });
            var tid = http.TenantId();
            var existing = (await repo.ListAsync(tid)).Select(c => c.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var name = (req.Name ?? "Imported channel").Trim();
            if (name.Length > 90) name = name[..90];
            for (var n = 2; existing.Contains(name); n++) name = $"{req.Name} ({n})";
            // masked passwords cannot be imported; they must be entered again
            var masked = req.Config.Source.Settings.Values.Concat(req.Config.Destinations.SelectMany(d => d.Settings.Values)).Count(v => v == "********");
            foreach (var s in new[] { req.Config.Source }.Concat(req.Config.Destinations)) foreach (var k in s.Settings.Where(kv => kv.Value == "********").Select(kv => kv.Key).ToList()) s.Settings[k] = "";
            if (Validate(new SaveChannelRequest(name, req.Description, req.Config), http, null) is { } bad) return bad;
            var row = await repo.CreateAsync(tid, name, req.Description ?? "", req.Config, http.Email());
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.imported", "channel", row.Id.ToString(), new { name, passwordsToEnter = masked }, http.Ip());
            return Results.Created($"/api/channels/{row.Id}", new { row.Id, name, passwordsToEnter = masked });
        }).RequireAuthorization(Policies.Editor);

        cg.MapPost("/{id:guid}/undeploy", async (Guid id, HttpContext http, ChannelRepo repo, EngineManager engine, AuditRepo audit, ChannelAccessRepo access) =>
        {
            var tid = http.TenantId();
            if (await Guard(http, access, id) is { } denied) return denied;
            if (await repo.GetAsync(tid, id) is null) return Results.NotFound();
            await engine.UndeployAsync(id);
            await repo.SetEnabledAsync(tid, id, false);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "channel.undeployed", "channel", id.ToString(), null, http.Ip());
            return Results.Ok(engine.StateOf(id));
        }).RequireAuthorization(Policies.Editor);

        cg.MapGet("/{id:guid}/versions", async (Guid id, HttpContext http, ChannelRepo repo, ChannelAccessRepo access) =>
            !(await access.DeniedAsync(http)).CanView(id) ? Results.NotFound() : Results.Ok((await repo.VersionsAsync(http.TenantId(), id)).Select(v =>
                new { v.Revision, v.ChangedBy, v.ChangedAt, config = SecretMasker.MaskCopy(ChannelConfig.FromJson(v.Config)) })));

        // ---- messages ----
        var mg = app.MapGroup("/api/messages").RequireAuthorization(Policies.Viewer);

        mg.MapGet("", async (HttpContext http, MessageRepo repo, ChannelAccessRepo access, Guid? channelId, string? status, string? q, DateTime? from, DateTime? to, int? limit, int? offset, string? sort, bool? desc, string? metaKey, string? metaValue) =>
        {
            var (items, total) = await repo.SearchAsync(http.TenantId(), new MessageQuery
            {
                ChannelId = channelId, Status = status, Text = q, From = from?.ToUniversalTime(), To = to?.ToUniversalTime(),
                Limit = limit ?? 50, Offset = offset ?? 0, Sort = sort, Desc = desc ?? true, ExcludeChannels = (await access.DeniedAsync(http)).View, MetaKey = metaKey, MetaValue = metaValue
            });
            return Results.Ok(new { total, items });
        });

        mg.MapGet("/counts", async (HttpContext http, MessageRepo repo, ChannelAccessRepo access, Guid? channelId) =>
        {
            var c = await repo.StatusCountsAsync(http.TenantId(), channelId, (await access.DeniedAsync(http)).View);
            return Results.Ok(new { all = c.Values.Sum(), byStatus = c });
        });

        mg.MapPost("/bulk-reprocess", async (BulkIds req, HttpContext http, MessageRepo repo, EngineManager engine, AuditRepo audit, ChannelAccessRepo access, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var denied = await access.DeniedAsync(http);
            var ids = (req.Ids ?? []).Distinct().Take(100).ToList();
            if (ids.Count == 0) return Results.BadRequest(new { error = "Select at least one message." });
            var done = 0; var skipped = new List<string>();
            foreach (var id in ids)
            {
                var (m, content, _) = await repo.GetAsync(tid, id, ct);
                if (m is null || !denied.CanEdit(m.ChannelId)) { skipped.Add($"{id.ToString()[..8]}: not found"); continue; }
                var rt = engine.Get(m.ChannelId);
                if (rt is null) { skipped.Add($"{id.ToString()[..8]}: channel {m.ChannelName} is not running"); continue; }
                var src = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, string>>(m.SourceMap) ?? new();
                await rt.ReceiveAsync(new InboundMessage(content.GetValueOrDefault("raw") ?? "", src, m.CorrelationId), id, ct);
                done++;
            }
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "message.bulk_reprocessed", "message", "", new { done, skipped = skipped.Count }, http.Ip());
            return Results.Ok(new { done, skipped });
        }).RequireAuthorization(Policies.Editor);

        mg.MapGet("/{id:guid}", async (Guid id, HttpContext http, MessageRepo repo, AuditRepo audit, ChannelAccessRepo access) =>
        {
            var tid = http.TenantId();
            var (m, content, dests) = await repo.GetAsync(tid, id);
            if (m is null || !(await access.DeniedAsync(http)).CanView(m.ChannelId)) return Results.NotFound();
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "message.viewed", "message", id.ToString(), null, http.Ip());
            return Results.Ok(new
            {
                message = m,
                raw = content.GetValueOrDefault("raw"),
                transformed = content.GetValueOrDefault("transformed"),
                ack = content.GetValueOrDefault("ack"),
                validation = content.GetValueOrDefault("validation"),
                destinations = dests
            });
        });

        // binary content (DICOM, images, PDF kept as Base64): what it is, DICOM tags and a picture of the image
        mg.MapGet("/{id:guid}/view", async (Guid id, string? part, HttpContext http, MessageRepo repo, ChannelAccessRepo access) =>
        {
            var tid = http.TenantId();
            var (m, content, _) = await repo.GetAsync(tid, id);
            if (m is null || !(await access.DeniedAsync(http)).CanView(m.ChannelId)) return Results.NotFound();
            var key = part is "transformed" or "ack" ? part : "raw";
            var view = Engine.Runtime.Connectors.AttachmentViewer.Inspect(content.GetValueOrDefault(key));
            return view is null ? Results.Ok(new { kind = "text" }) : Results.Ok(view);
        });

        mg.MapPost("/{id:guid}/reprocess", async (Guid id, HttpContext http, MessageRepo repo, EngineManager engine, AuditRepo audit, ChannelAccessRepo access, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var (m, content, _) = await repo.GetAsync(tid, id);
            if (m is null || !(await access.DeniedAsync(http)).CanEdit(m.ChannelId)) return Results.NotFound();
            var rt = engine.Get(m.ChannelId);
            if (rt is null) return Results.Conflict(new { error = "Channel is not deployed." });
            var src = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, string>>(m.SourceMap) ?? new();
            var res = await rt.ReceiveAsync(new InboundMessage(content.GetValueOrDefault("raw") ?? "", src, m.CorrelationId), id, ct);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "message.reprocessed", "message", id.ToString(), new { newMessageId = res.MessageId }, http.Ip());
            return Results.Ok(res);
        }).RequireAuthorization(Policies.Editor);

        mg.MapPost("/{id:guid}/destinations/{destId:guid}/resend", async (Guid id, Guid destId, HttpContext http, MessageRepo repo, AuditRepo audit, ChannelAccessRepo access) =>
        {
            var tid = http.TenantId();
            var (mm, _, _) = await repo.GetAsync(tid, id);
            if (mm is null || !(await access.DeniedAsync(http)).CanEdit(mm.ChannelId)) return Results.NotFound();
            if (!await repo.RequeueDestinationAsync(tid, id, destId)) return Results.NotFound();
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "message.resent", "message", id.ToString(), new { destId }, http.Ip());
            return Results.Accepted();
        }).RequireAuthorization(Policies.Editor);

        // ---- dashboard ----
        app.MapGet("/api/dashboard", async (HttpContext http, ChannelRepo channels, MessageRepo messages, EngineManager engine, ChannelAccessRepo access, int? hours) =>
        {
            var tid = http.TenantId();
            var denied = await access.DeniedAsync(http);
            var since = DateTime.UtcNow.AddHours(-Math.Clamp(hours ?? 24, 1, 720));
            var counts = await messages.CountsAsync(tid, since);
            var rows = (await channels.ListAsync(tid)).Where(r => denied.CanView(r.Id)).ToList();
            var list = rows.Select(r =>
            {
                long Of(string s) => counts.GetValueOrDefault((r.Id, s));
                var st = engine.StateOf(r.Id);
                return new
                {
                    id = r.Id, name = r.Name, enabled = r.Enabled, state = st.State, error = st.Error,
                    received = counts.Where(c => c.Key.ChannelId == r.Id).Sum(c => c.Value),
                    sent = Of("SENT"), queued = Of("QUEUED"), filtered = Of("FILTERED"), errors = Of("ERROR")
                };
            }).ToList();
            return Results.Ok(new
            {
                since,
                totals = new
                {
                    channels = list.Count,
                    deployed = list.Count(c => c.state == "DEPLOYED"),
                    received = list.Sum(c => c.received), sent = list.Sum(c => c.sent),
                    queued = list.Sum(c => c.queued), errors = list.Sum(c => c.errors)
                },
                channels = list
            });
        }).RequireAuthorization(Policies.Viewer);

        // ---- script tester ----
        app.MapPost("/api/scripts/test", async (TestScriptRequest req, HttpContext http, ScriptRunner runner, TemplateLibrary library, CancellationToken ct) =>
        {
            if (IsCSharp(req.Language) && !http.IsSuper())
                return Results.Json(new { error = CSharpNotAllowed }, statusCode: 403);
            if ((req.Input?.Length ?? 0) > 1_000_000) return Results.BadRequest(new { error = "Input too large for the tester (1 MB)." });
            var ctx = new ScriptContext { Msg = req.Input ?? "", Library = await library.GetAsync(http.TenantId(), ct) };
            foreach (var kv in req.SourceMap ?? new()) ctx.SourceMap[kv.Key] = kv.Value;
            var script = new ScriptConfig { Language = req.Language, Code = req.Code };
            try
            {
                if (req.Kind == "filter")
                {
                    var pass = await runner.FilterAsync(script, ctx, ct);
                    return Results.Ok(new { ok = true, passed = pass, output = (string?)null, logs = ctx.Logs, channelMap = ctx.ChannelMap });
                }
                var output = await runner.TransformAsync(script, ctx, ct);
                return Results.Ok(new { ok = true, passed = true, output, logs = ctx.Logs, channelMap = ctx.ChannelMap });
            }
            catch (ScriptException ex)
            {
                return Results.Ok(new { ok = false, error = ex.Message, logs = ctx.Logs });
            }
        }).RequireAuthorization(Policies.Editor);

        // ---- code library: shared JavaScript functions ----
        var lib = app.MapGroup("/api/code-library").RequireAuthorization(Policies.Viewer);
        lib.MapGet("", async (HttpContext http, CodeTemplateRepo repo) => Results.Ok(await repo.ListAsync(http.TenantId())));
        lib.MapPost("", (CodeTemplateRequest req, HttpContext http, CodeTemplateRepo repo, ScriptRunner runner, TemplateLibrary cache, AuditRepo audit) => SaveTemplate(Guid.Empty, req, http, repo, runner, cache, audit)).RequireAuthorization(Policies.Editor);
        lib.MapPut("/{id:guid}", (Guid id, CodeTemplateRequest req, HttpContext http, CodeTemplateRepo repo, ScriptRunner runner, TemplateLibrary cache, AuditRepo audit) => SaveTemplate(id, req, http, repo, runner, cache, audit)).RequireAuthorization(Policies.Editor);
        lib.MapDelete("/{id:guid}", async (Guid id, HttpContext http, CodeTemplateRepo repo, TemplateLibrary cache, AuditRepo audit) =>
        {
            var tid = http.TenantId();
            if (!await repo.DeleteAsync(tid, id)) return Results.NotFound();
            cache.Invalidate(tid);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "library.deleted", "code-template", id.ToString(), null, http.Ip());
            return Results.NoContent();
        }).RequireAuthorization(Policies.Admin);

        // ---- HTTP ingest (API-key authenticated, no login) ----
        app.MapPost("/ingest/{channelId:guid}", async (Guid channelId, HttpRequest req, EngineManager engine, EngineOptions opts, CancellationToken ct) =>
        {
            var rt = engine.Get(channelId);
            if (rt?.Source is not HttpSource src) return Results.NotFound();
            if (!src.CheckKey(req.Headers["X-Api-Key"].FirstOrDefault())) return Results.Json(new { error = "Invalid API key." }, statusCode: 401);
            if (req.ContentLength > opts.MaxMessageBytes) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
            // the web server's 30 MB default would stop large files before this check
            if (req.HttpContext.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } limit) limit.MaxRequestBodySize = opts.MaxMessageBytes;
            using var ms = new MemoryStream();
            await req.Body.CopyToAsync(ms, ct);
            if (ms.Length > opts.MaxMessageBytes) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
            var map = new Dictionary<string, string>
            {
                ["source"] = "http", ["contentType"] = req.ContentType ?? "", ["remoteAddress"] = req.HttpContext.Connection.RemoteIpAddress?.ToString() ?? ""
            };
            var res = await src.ReceiveAsync(new InboundMessage(Encoding.UTF8.GetString(ms.ToArray()), map, req.Headers["X-Correlation-Id"].FirstOrDefault()), ct);
            return res.Failed
                ? Results.Json(new { messageId = res.MessageId, status = res.Status, error = res.Error }, statusCode: 422)
                : Results.Json(new { messageId = res.MessageId, status = res.Status }, statusCode: 202);
        }).AllowAnonymous().RequireRateLimiting("ingest");

        // FHIR Listener: a small FHIR R4 REST endpoint per channel. POST /fhir/{channel}/{type} creates, PUT .../{type}/{id} updates,
        // POST /fhir/{channel} takes a Bundle, GET /fhir/{channel}/metadata returns the CapabilityStatement. Errors are OperationOutcome.
        static IResult Outcome(int status, string severity, string code, string text) => Results.Json(new
        {
            resourceType = "OperationOutcome",
            issue = new[] { new { severity, code, diagnostics = text } }
        }, contentType: "application/fhir+json", statusCode: status);
        app.MapMethods("/fhir/{channelId:guid}/{**path}", ["GET", "POST", "PUT"], async (Guid channelId, string? path, HttpRequest req, EngineManager engine, EngineOptions opts, CancellationToken ct) =>
        {
            var rt = engine.Get(channelId);
            if (rt?.Source is not HttpSource src || rt.Config.Source.Type != "fhir") return Outcome(404, "error", "not-found", "No FHIR listener at this address.");
            var parts = (path ?? "").Split('/', StringSplitOptions.RemoveEmptyEntries);
            var types = rt.Config.Source.Get("resourceTypes").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            if (HttpMethods.IsGet(req.Method) && parts is ["metadata"])
                return Results.Json(new
                {
                    resourceType = "CapabilityStatement", status = "active", date = DateTime.UtcNow.ToString("yyyy-MM-dd"), kind = "instance", fhirVersion = "4.0.1",
                    format = new[] { "application/fhir+json" },
                    rest = new[] { new { mode = "server", resource = (types.Length > 0 ? types : ["Patient", "Encounter", "Observation", "Bundle"]).Select(t => new { type = t, interaction = new[] { new { code = "create" }, new { code = "update" } } }) } }
                }, contentType: "application/fhir+json");
            if (!src.CheckKey(req.Headers["X-Api-Key"].FirstOrDefault() ?? (req.Headers.Authorization.FirstOrDefault() is { } a && a.StartsWith("Bearer ") ? a[7..] : null)))
                return Outcome(401, "error", "security", "Send the API key in X-Api-Key or as a Bearer token.");
            if (HttpMethods.IsGet(req.Method)) return Outcome(405, "error", "not-supported", "This listener accepts create (POST) and update (PUT).");
            if (req.ContentLength > opts.MaxMessageBytes) return Outcome(413, "error", "too-costly", "The request is too large.");
            using var sr = new StreamReader(req.Body, Encoding.UTF8);
            var body = await sr.ReadToEndAsync(ct);
            System.Text.Json.Nodes.JsonNode? res;
            try { res = System.Text.Json.Nodes.JsonNode.Parse(body); } catch (System.Text.Json.JsonException ex) { return Outcome(400, "error", "invalid", "The body is not JSON: " + ex.Message); }
            var rtype = res?["resourceType"]?.ToString() ?? "";
            var urlType = parts.ElementAtOrDefault(0) ?? "Bundle";
            if (rtype.Length == 0) return Outcome(400, "error", "required", "The resource has no resourceType.");
            if (!rtype.Equals(urlType, StringComparison.Ordinal)) return Outcome(400, "error", "invalid", $"The address is for {urlType} but the body is a {rtype}.");
            if (types.Length > 0 && !types.Contains(rtype)) return Outcome(422, "error", "not-supported", $"This listener does not accept {rtype}.");
            var id = parts.ElementAtOrDefault(1);
            if (HttpMethods.IsPut(req.Method) && string.IsNullOrEmpty(id)) return Outcome(400, "error", "required", "Update needs the resource id in the address.");
            if (id is not null && res?["id"]?.ToString() is { Length: > 0 } bodyId && bodyId != id) return Outcome(400, "error", "invalid", "The id in the address and in the body differ.");
            var map = new Dictionary<string, string>
            {
                ["source"] = "fhir", ["resourceType"] = rtype, ["interaction"] = HttpMethods.IsPut(req.Method) ? "update" : "create",
                ["resourceId"] = id ?? res?["id"]?.ToString() ?? "", ["remoteAddress"] = req.HttpContext.Connection.RemoteIpAddress?.ToString() ?? ""
            };
            var r = await src.ReceiveAsync(new InboundMessage(body, map, req.Headers["X-Correlation-Id"].FirstOrDefault()), ct);
            if (r.Failed) return Outcome(422, "error", "processing", r.Error ?? "The message could not be processed.");
            var newId = id ?? r.MessageId.ToString("N");
            var headers = req.HttpContext.Response.Headers;
            headers.Location = $"{req.Scheme}://{req.Host}/fhir/{channelId}/{rtype}/{newId}/_history/1";
            headers.ETag = "W/\"1\"";
            if (res is System.Text.Json.Nodes.JsonObject o) { o["id"] = newId; o["meta"] = new System.Text.Json.Nodes.JsonObject { ["versionId"] = "1", ["lastUpdated"] = DateTime.UtcNow.ToString("o") }; }
            return Results.Json(res, contentType: "application/fhir+json", statusCode: HttpMethods.IsPut(req.Method) ? 200 : 201);
        }).AllowAnonymous().RequireRateLimiting("ingest");

        // Web Service Listener (SOAP): POST a SOAP envelope, GET ?wsdl for the service description
        app.MapMethods("/ws/{channelId:guid}", ["GET", "POST"], async (Guid channelId, HttpRequest req, EngineManager engine, EngineOptions opts, CancellationToken ct) =>
        {
            var rt = engine.Get(channelId);
            if (rt?.Source is not HttpSource src || rt.Config.Source.Type != "soap") return Results.NotFound();
            var url = $"{req.Scheme}://{req.Host}/ws/{channelId}";
            if (HttpMethods.IsGet(req.Method))
                return req.Query.ContainsKey("wsdl") ? Results.Text(Soap.Wsdl(url, rt.Config.Source.Get("operation", "acceptMessage")), "text/xml") : Results.NotFound();
            // SOAP clients often cannot add custom headers, so Basic authentication with the API key as the password also works
            var key = req.Headers["X-Api-Key"].FirstOrDefault();
            if (key is null && req.Headers.Authorization.FirstOrDefault() is { } auth && auth.StartsWith("Basic ", StringComparison.OrdinalIgnoreCase))
            {
                try { var raw = Encoding.UTF8.GetString(Convert.FromBase64String(auth[6..])); key = raw[(raw.IndexOf(':') + 1)..]; } catch (FormatException) { }
            }
            if (!src.CheckKey(key)) return Results.Text(Soap.Fault("Client", "Invalid API key."), "text/xml", statusCode: 401);
            if (req.ContentLength > opts.MaxMessageBytes) return Results.Text(Soap.Fault("Client", "The request is too large."), "text/xml", statusCode: 413);
            using var sr = new StreamReader(req.Body, Encoding.UTF8);
            var text = await sr.ReadToEndAsync(ct);
            string body;
            try { body = rt.Config.Source.GetBool("passEnvelope", false) ? text : Soap.BodyOf(text); }
            catch (System.Xml.XmlException ex) { return Results.Text(Soap.Fault("Client", "The request is not a SOAP envelope: " + ex.Message), "text/xml", statusCode: 400); }
            var map = new Dictionary<string, string> { ["source"] = "soap", ["soapAction"] = req.Headers["SOAPAction"].FirstOrDefault()?.Trim('"') ?? "", ["remoteAddress"] = req.HttpContext.Connection.RemoteIpAddress?.ToString() ?? "" };
            var res = await src.ReceiveAsync(new InboundMessage(body, map), ct);
            return res.Failed
                ? Results.Text(Soap.Fault("Server", res.Error ?? "The message could not be processed."), "text/xml", statusCode: 500)
                : Results.Text(Soap.Response(res.MessageId, res.Status), "text/xml");
        }).AllowAnonymous().RequireRateLimiting("ingest");
    }

    private static async Task<IResult> SaveTemplate(Guid id, CodeTemplateRequest req, HttpContext http, CodeTemplateRepo repo, ScriptRunner runner, TemplateLibrary cache, AuditRepo audit)
    {
        if (string.IsNullOrWhiteSpace(req.Name) || req.Name.Length > 100) return Results.BadRequest(new { error = "Name is required (max 100 characters)." });
        if (string.IsNullOrWhiteSpace(req.Code) || req.Code.Length > 200_000) return Results.BadRequest(new { error = "Code is required (max 200 KB)." });
        if (runner.CheckLibrary(req.Code) is { } problem) return Results.BadRequest(new { error = "The code has an error: " + problem });
        var tid = http.TenantId();
        try
        {
            var row = await repo.SaveAsync(tid, id, req.Name.Trim(), req.Description ?? "", req.Code, req.Enabled, http.Email());
            cache.Invalidate(tid);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), id == Guid.Empty ? "library.created" : "library.updated", "code-template", row.Id.ToString(), new { row.Name }, http.Ip());
            return Results.Ok(row);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation) { return Results.Conflict(new { error = "A library entry with this name already exists." }); }
    }

    /// <summary>404 when the user may not see the channel, 403 when they may see it but not change it.</summary>
    private static async Task<IResult?> Guard(HttpContext http, ChannelAccessRepo access, Guid channelId)
    {
        var d = await access.DeniedAsync(http);
        if (!d.CanView(channelId)) return Results.NotFound();
        if (!d.CanEdit(channelId)) return Results.Json(new { error = "You can view this channel but not change it. Ask an administrator for edit access." }, statusCode: 403);
        return null;
    }

    private const string CSharpNotAllowed = "C# scripts run inside the server process, so only platform administrators can create or test them. Use JavaScript, which is sandboxed.";
    private static bool IsCSharp(string lang) => lang.ToLowerInvariant() is "csharp" or "c#" or "cs";

    private static IResult? Validate(SaveChannelRequest req, HttpContext http, ChannelConfig? existing)
    {
        if (string.IsNullOrWhiteSpace(req.Name) || req.Name.Trim().Length > 100) return Results.BadRequest(new { error = "Channel name is required (max 100 characters)." });
        if (req.Config is null) return Results.BadRequest(new { error = "Config is required." });
        var errors = req.Config.Validate();
        foreach (var s in req.Config.AllScripts())
            if (s.Code.Length > 200_000) errors.Add("A script is larger than 200 KB.");
        if (req.Config.InvoiceRule is { Enabled: true } ir && ir.Rule != "auto" && !string.IsNullOrWhiteSpace(ir.Rule) && !NbOncare.InvoiceRules.TryParse(ir.Rule, out _))
            errors.Add($"There is no invoice rule called '{ir.Rule}'.");
        if (errors.Count > 0) return Results.BadRequest(new { error = string.Join(" ", errors), errors });
        var usesCs = req.Config.AllScripts().Any(s => s.Enabled && IsCSharp(s.Language) && !string.IsNullOrWhiteSpace(s.Code));
        if (usesCs && !http.IsSuper())
        {
            var oldCs = existing?.AllScripts().Where(s => IsCSharp(s.Language)).Select(s => s.Code).ToHashSet() ?? new();
            var newCs = req.Config.AllScripts().Where(s => IsCSharp(s.Language)).Select(s => s.Code);
            if (newCs.Any(c => !oldCs.Contains(c))) return Results.Json(new { error = CSharpNotAllowed }, statusCode: 403);
        }
        return null;
    }

    private static object ToDto(ChannelRow r, EngineManager engine, bool includeConfig) => new
    {
        id = r.Id, name = r.Name, description = r.Description, enabled = r.Enabled, revision = r.Revision,
        createdAt = r.CreatedAt, updatedAt = r.UpdatedAt, state = engine.StateOf(r.Id),
        sourceType = r.ParseConfig().Source.Type,
        destinationCount = r.ParseConfig().Destinations.Count, group = r.GroupName, tags = r.Tags, paused = r.Paused,
        config = includeConfig ? SecretMasker.MaskCopy(r.ParseConfig()) : null
    };
}
