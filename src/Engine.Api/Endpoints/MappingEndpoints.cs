using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Formats.X12;
using Engine.Mapping;
using Engine.Runtime.Ai;
using Engine.Runtime.Engine;
using Npgsql;

namespace Engine.Api.Endpoints;

public sealed record SaveMappingRequest(string Name, string? Description, MappingDef Definition, string? Note);
public sealed record RunMappingRequest(MappingDef Definition, string Input);
public sealed record InspectRequest(string Format, string? Text, FormatOptions? Options, string? SetId);
public sealed record SuggestRequest(MappingDef Definition, string? SourceText, string? TargetText, string? TargetSetId);
public sealed record TestCaseRequest(string Name, string Input, string? Expected);
public sealed record RejectRequest(string? Note);
public sealed record X12CheckRequest(string Text, string? AckKind);
public sealed record OpsRequest(MappingDef Definition, string? Id, LinkView? Link, List<PairDto>? Pairs);
public sealed record PairDto(string Source, string Target, List<Step>? Steps);

public static class MappingEndpoints
{
    private static int Count(List<Engine.Formats.Edifact.EdiItem> items, bool groups) => items.Sum(i => (i.IsGroup == groups ? 1 : 0) + Count(i.Items, groups));
    private const int MaxInput = 8 * 1024 * 1024;

    public static void Map(WebApplication app)
    {
        app.MapGet("/api/mapping/catalog", () => Results.Ok(new
        {
            formats = FormatIO.Supported,
            steps = Steps.Catalog.Select(s => new { s.Op, s.Label, s.Help, s.Args }),
            x12Sets = X12Schemas.Default.Sets.Values.OrderBy(s => s.Code).Select(s => new { s.Code, s.Name, s.FunctionalId, s.Version }),
            conditions = new[] { "equals", "notEquals", "contains", "startsWith", "endsWith", "exists", "empty", "notEmpty", "gt", "lt", "matches" }
        })).RequireAuthorization(Policies.Viewer);

        app.MapGet("/api/mapping/templates", () => Results.Ok(BuiltInTemplates.All.Select(x => new
        {
            x.Template.Key, x.Template.Name, x.Template.Description, sourceFormat = x.Template.Definition.SourceFormat, targetFormat = x.Template.Definition.TargetFormat
        }))).RequireAuthorization(Policies.Viewer);
        app.MapGet("/api/mapping/templates/{key}", (string key) =>
        {
            var hit = BuiltInTemplates.All.FirstOrDefault(x => x.Template.Key == key);
            if (hit.Template is null) return Results.NotFound();
            var def = MappingDef.FromJson(hit.Template.Definition.ToJson());
            def.SourceSample = hit.Sample;
            return Results.Ok(new { hit.Template.Name, hit.Template.Description, definition = def });
        }).RequireAuthorization(Policies.Viewer);

        var g = app.MapGroup("/api/mappings").RequireAuthorization(Policies.Viewer);

        g.MapGet("", async (HttpContext http, MappingRepo repo) =>
            Results.Ok((await repo.ListAsync(http.TenantId())).Select(r => ToDto(r, false))));

        g.MapGet("/{id:guid}", async (Guid id, HttpContext http, MappingRepo repo) =>
            await repo.GetAsync(http.TenantId(), id) is { } r ? Results.Ok(ToDto(r, true)) : Results.NotFound());

        g.MapPost("", async (SaveMappingRequest req, HttpContext http, MappingRepo repo, AuditRepo audit) =>
        {
            if (Check(req) is { } bad) return bad;
            var tid = http.TenantId();
            try
            {
                var row = await repo.CreateAsync(tid, req.Name.Trim(), req.Description ?? "", req.Definition.ToJson(), http.Email());
                await audit.WriteAsync(tid, http.UserId(), http.Email(), "mapping.created", "mapping", row.Id.ToString(), new { row.Name }, http.Ip());
                return Results.Created($"/api/mappings/{row.Id}", ToDto(row, true));
            }
            catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
            {
                return Results.Conflict(new { error = "A mapping with this name already exists." });
            }
        }).RequireAuthorization(Policies.Editor);

        g.MapPut("/{id:guid}", async (Guid id, SaveMappingRequest req, HttpContext http, MappingRepo repo, MappingResolver resolver, AuditRepo audit) =>
        {
            if (Check(req) is { } bad) return bad;
            var tid = http.TenantId();
            try
            {
                var row = await repo.UpdateAsync(tid, id, req.Name.Trim(), req.Description ?? "", req.Definition.ToJson(), http.Email(), req.Note ?? "");
                if (row is null) return Results.NotFound();
                resolver.Invalidate(tid, id);
                await audit.WriteAsync(tid, http.UserId(), http.Email(), "mapping.saved", "mapping", id.ToString(), new { row.Revision }, http.Ip());
                return Results.Ok(ToDto(row, true));
            }
            catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
            {
                return Results.Conflict(new { error = "A mapping with this name already exists." });
            }
        }).RequireAuthorization(Policies.Editor);

        g.MapDelete("/{id:guid}", async (Guid id, HttpContext http, MappingRepo repo, ChannelRepo channels, AuditRepo audit) =>
        {
            var tid = http.TenantId();
            var using_ = (await channels.ListAsync(tid)).Where(c => c.Config.Contains(id.ToString(), StringComparison.OrdinalIgnoreCase)).Select(c => c.Name).ToList();
            if (using_.Count > 0) return Results.Conflict(new { error = $"This mapping is used by channel(s): {string.Join(", ", using_)}. Remove it from them first." });
            if (!await repo.DeleteAsync(tid, id)) return Results.NotFound();
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "mapping.deleted", "mapping", id.ToString(), null, http.Ip());
            return Results.NoContent();
        }).RequireAuthorization(Policies.Admin);

        g.MapGet("/{id:guid}/versions", async (Guid id, HttpContext http, MappingRepo repo) =>
            Results.Ok((await repo.VersionsAsync(http.TenantId(), id)).Select(v =>
                new { v.Revision, v.ChangedBy, v.Note, v.ChangedAt, definition = MappingDef.FromJson(v.Definition) })));

        // ---- review workflow ----
        g.MapPost("/{id:guid}/submit", async (Guid id, HttpContext http, MappingRepo repo, AuditRepo audit) =>
        {
            var tid = http.TenantId();
            var row = await repo.GetAsync(tid, id);
            if (row is null) return Results.NotFound();
            var errors = MappingDef.FromJson(row.Definition).Validate();
            if (errors.Count > 0) return Results.UnprocessableEntity(new { error = "Fix these problems first: " + string.Join(" ", errors) });
            await repo.SetStatusAsync(tid, id, "IN_REVIEW", null, http.Email());
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "mapping.submitted", "mapping", id.ToString(), new { row.Revision }, http.Ip());
            return Results.Ok(ToDto((await repo.GetAsync(tid, id))!, true));
        }).RequireAuthorization(Policies.Editor);

        g.MapPost("/{id:guid}/reject", async (Guid id, RejectRequest req, HttpContext http, MappingRepo repo, AuditRepo audit) =>
        {
            var tid = http.TenantId();
            if (await repo.GetAsync(tid, id) is null) return Results.NotFound();
            await repo.SetStatusAsync(tid, id, "DRAFT", string.IsNullOrWhiteSpace(req.Note) ? "Returned for changes." : req.Note.Trim(), http.Email());
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "mapping.rejected", "mapping", id.ToString(), new { req.Note }, http.Ip());
            return Results.Ok(ToDto((await repo.GetAsync(tid, id))!, true));
        }).RequireAuthorization(Policies.Admin);

        g.MapPost("/{id:guid}/publish", async (Guid id, HttpContext http, MappingRepo repo, MappingResolver resolver, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var row = await repo.GetAsync(tid, id);
            if (row is null) return Results.NotFound();
            var def = MappingDef.FromJson(row.Definition);
            var errors = def.Validate();
            if (errors.Count > 0) return Results.UnprocessableEntity(new { error = "Fix these problems first: " + string.Join(" ", errors) });
            var results = await RunTestsAsync(repo, tid, row, def, ct);
            var failed = results.Where(r => !r.Passed).ToList();
            if (failed.Count > 0)
                return Results.UnprocessableEntity(new { error = $"{failed.Count} saved test(s) fail, so this version cannot be published: {string.Join(", ", failed.Select(f => f.Name))}.", tests = results });
            var published = await repo.PublishAsync(tid, id, http.Email());
            resolver.Invalidate(tid, id);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "mapping.published", "mapping", id.ToString(), new { published!.Revision, tests = results.Count }, http.Ip());
            return Results.Ok(ToDto(published, true));
        }).RequireAuthorization(Policies.Admin);

        // ---- tests ----
        g.MapGet("/{id:guid}/tests", async (Guid id, HttpContext http, MappingRepo repo) =>
            Results.Ok((await repo.TestsAsync(http.TenantId(), id)).Select(t => new { t.Id, t.Name, t.Input, t.Expected, t.CreatedAt })));

        g.MapPost("/{id:guid}/tests", async (Guid id, TestCaseRequest req, HttpContext http, MappingRepo repo) =>
        {
            var tid = http.TenantId();
            if (await repo.GetAsync(tid, id) is null) return Results.NotFound();
            if (string.IsNullOrWhiteSpace(req.Name) || string.IsNullOrEmpty(req.Input)) return Results.BadRequest(new { error = "A test needs a name and sample input." });
            if (req.Input.Length > MaxInput) return Results.BadRequest(new { error = "Sample is too large (8 MB max)." });
            var t = await repo.AddTestAsync(tid, id, req.Name.Trim(), req.Input, string.IsNullOrWhiteSpace(req.Expected) ? null : req.Expected);
            return Results.Created($"/api/mappings/{id}/tests/{t.Id}", new { t.Id, t.Name, t.Expected });
        }).RequireAuthorization(Policies.Editor);

        g.MapDelete("/{id:guid}/tests/{testId:guid}", async (Guid id, Guid testId, HttpContext http, MappingRepo repo) =>
            await repo.DeleteTestAsync(http.TenantId(), id, testId) ? Results.NoContent() : Results.NotFound()).RequireAuthorization(Policies.Editor);

        g.MapPost("/{id:guid}/tests/run", async (Guid id, HttpContext http, MappingRepo repo, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var row = await repo.GetAsync(tid, id);
            if (row is null) return Results.NotFound();
            return Results.Ok(await RunTestsAsync(repo, tid, row, MappingDef.FromJson(row.Definition), ct));
        }).RequireAuthorization(Policies.Editor);

        // ---- authoring helpers (nothing is saved) ----
        g.MapPost("/run", async (RunMappingRequest req, CancellationToken ct) =>
        {
            if ((req.Input?.Length ?? 0) > MaxInput) return Results.BadRequest(new { error = "Sample is too large for the preview (8 MB max)." });
            if (req.Definition is null) return Results.BadRequest(new { error = "Definition is required." });
            try
            {
                using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                cts.CancelAfter(TimeSpan.FromSeconds(30));
                var counter = 0;
                var r = await Task.Run(() => MappingEngine.Run(req.Definition, req.Input ?? "", new MappingRunOptions { NextControl = () => ++counter }), cts.Token);
                return Results.Ok(new
                {
                    ok = true, output = r.Output.Length > 2_000_000 ? r.Output[..2_000_000] : r.Output, truncated = r.Output.Length > 2_000_000,
                    inputDocuments = r.InputDocuments, warnings = r.Warnings
                });
            }
            catch (Exception ex) when (ex is FormatException2 or X12ParseException or ArgumentException)
            {
                return Results.Ok(new { ok = false, error = ex.Message });
            }
        }).RequireAuthorization(Policies.Editor);

        g.MapPost("/inspect", (InspectRequest req) =>
        {
            try
            {
                var format = req.Format.ToLowerInvariant();
                if (string.IsNullOrWhiteSpace(req.Text))
                {
                    if (format == "x12" && !string.IsNullOrWhiteSpace(req.SetId))
                        return Results.Ok(new { tree = Inspect.X12Skeleton(req.SetId), documents = 0, fromSchema = true });
                    return Results.BadRequest(new { error = "Paste or upload a sample first." });
                }
                if (req.Text.Length > MaxInput) return Results.BadRequest(new { error = "Sample is too large (8 MB max)." });
                var opts = req.Options ?? new FormatOptions();
                var docs = FormatIO.Parse(format, req.Text, opts);
                var first = docs[0];
                return Results.Ok(new { tree = Inspect.TreeFromDocument(first, format), documents = docs.Count, sample = first, fromSchema = false });
            }
            catch (Exception ex) when (ex is FormatException2 or X12ParseException)
            {
                return Results.BadRequest(new { error = ex.Message });
            }
        }).RequireAuthorization(Policies.Editor);

        g.MapPost("/suggest", async (SuggestRequest req, HttpContext http, AiAssistant ai, AuditRepo audit, CancellationToken ct) =>
        {
            try
            {
                var def = req.Definition ?? new MappingDef();
                if (string.IsNullOrWhiteSpace(req.SourceText)) return Results.BadRequest(new { error = "Add a source sample first." });
                var srcDocs = FormatIO.Parse(def.SourceFormat, req.SourceText, def.Source);
                var source = Inspect.TreeFromDocument(srcDocs[0], def.SourceFormat);
                FieldNode target;
                if (!string.IsNullOrWhiteSpace(req.TargetText)) target = Inspect.TreeFromDocument(FormatIO.Parse(def.TargetFormat, req.TargetText, def.Target)[0], def.TargetFormat);
                else if (def.TargetFormat == "x12" && !string.IsNullOrWhiteSpace(req.TargetSetId ?? def.Target.SetId)) target = Inspect.X12Skeleton(req.TargetSetId ?? def.Target.SetId);
                else return Results.BadRequest(new { error = "Add a target sample, or choose an X12 transaction set." });
                var r = await ai.SuggestMappingAsync(def, source, target, req.SourceText, ct);
                await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "ai.suggest_mapping", "mapping", "", new { r.UsedAi, count = r.Suggestions.Count }, http.Ip());
                return Results.Ok(r);
            }
            catch (Exception ex) when (ex is FormatException2 or X12ParseException)
            {
                return Results.BadRequest(new { error = ex.Message });
            }
        }).RequireAuthorization(Policies.Editor);

        g.MapPost("/explain", async (SaveMappingRequest req, AiAssistant ai, CancellationToken ct) =>
            Results.Ok(new { lines = Inspect.Explain(req.Definition), summary = await ai.ExplainMappingAsync(req.Definition, ct) })).RequireAuthorization(Policies.Viewer);

        // ---- visual mapper operations: the UI works on lines between fields, the server turns them into rules and repeat groups ----
        g.MapPost("/ops/links", (OpsRequest req) => Results.Ok(new { links = MappingOps.Links(req.Definition) })).RequireAuthorization(Policies.Viewer);
        g.MapPost("/ops/add", (OpsRequest req) => Ops(req, () => req.Link is null ? throw new ArgumentException("Nothing to add.") : MappingOps.Add(req.Definition, req.Link))).RequireAuthorization(Policies.Editor);
        g.MapPost("/ops/add-many", (OpsRequest req) => Ops(req, () => MappingOps.AddMany(req.Definition, (req.Pairs ?? []).Select(p => (p.Source, p.Target, p.Steps))))).RequireAuthorization(Policies.Editor);
        g.MapPost("/ops/update", (OpsRequest req) => Ops(req, () => MappingOps.Update(req.Definition, req.Id ?? "", req.Link ?? throw new ArgumentException("Nothing to update.")))).RequireAuthorization(Policies.Editor);
        g.MapPost("/ops/remove", (OpsRequest req) => Ops(req, () => MappingOps.Remove(req.Definition, req.Id ?? ""))).RequireAuthorization(Policies.Editor);

        // ---- EDIFACT checker ----
        app.MapPost("/api/edifact/check", (X12CheckRequest req) =>
        {
            if (string.IsNullOrWhiteSpace(req.Text)) return Results.BadRequest(new { error = "Paste an EDIFACT file." });
            if (req.Text.Length > MaxInput) return Results.BadRequest(new { error = "File is too large for the checker (8 MB max)." });
            try
            {
                var ics = Engine.Formats.Edifact.EdifactParser.Parse(req.Text);
                var reg = Engine.Formats.Edifact.EdiGuideRegistry.Default;
                // envelope checks, then the message guide (ORDERS, ORDRSP, INVOIC, DESADV in D.96A / D.01B) when there is one
                var all = ics.Select(ic => (ic, issues: Engine.Formats.Edifact.EdifactParser.Validate(ic),
                    guide: ic.Messages.ToDictionary(m => m.Reference, m => reg.For(m) is { } g ? (g, Engine.Formats.Edifact.EdiGuideValidator.Validate(m, g, ic.Delimiters)) : ((Engine.Formats.Edifact.EdiGuide?)null, new List<Engine.Formats.Edifact.EdiIssue>())))).ToList();
                var n = 0;
                return Results.Ok(new
                {
                    interchanges = ics.Count, valid = all.All(a => a.issues.Count == 0 && a.guide.Values.All(x => x.Item2.Count == 0)),
                    messages = all.SelectMany(a => a.ic.Messages.Select(m => new
                    {
                        reference = m.Reference, type = m.Type, segments = m.Body.Count + 2, guide = a.guide[m.Reference].Item1?.Id,
                        issues = a.guide[m.Reference].Item2.Take(500).Select(i => new { i.SegmentPosition, i.SegmentId, i.Element, i.Component, i.Code, i.Message, i.GroupPath })
                    })),
                    plain = all.SelectMany(a => a.issues.Concat(a.guide.Values.SelectMany(x => x.Item2.Take(200).Select(i => $"message {i.MessageRef}, segment #{i.SegmentPosition} {i.SegmentId}: {i.Message}")))),
                    ack = req.AckKind == "CONTRL" ? string.Join("\n", all.Select(a => Engine.Formats.Edifact.EdiGuideValidator.BuildContrl(a.ic, a.issues, a.guide.ToDictionary(k => k.Key, k => k.Value.Item2), (++n).ToString()))) : null
                });
            }
            catch (Engine.Formats.Edifact.EdifactException ex) { return Results.Ok(new { valid = false, interchanges = 0, plain = new[] { ex.Message }, error = ex.Message }); }
        }).RequireAuthorization(Policies.Viewer);

        app.MapGet("/api/edifact/guides", () => Results.Ok(Engine.Formats.Edifact.EdiGuideRegistry.Default.All.Select(g => new
        {
            g.Message, g.Title, g.Version, versions = g.Versions.OrderBy(v => v), g.Source, g.Covered, g.NotCovered, id = g.Id,
            groups = Count(g.Items, true), segments = Count(g.Items, false)
        }))).RequireAuthorization(Policies.Viewer);
        // ---- X12 checker for support staff ----
        app.MapPost("/api/x12/check", (X12CheckRequest req) =>
        {
            if (string.IsNullOrWhiteSpace(req.Text)) return Results.BadRequest(new { error = "Paste an X12 file." });
            if (req.Text.Length > MaxInput) return Results.BadRequest(new { error = "File is too large for the checker (8 MB max)." });
            try
            {
                var ics = X12Parser.Parse(req.Text);
                var schemas = X12Schemas.Default;
                var v = X12Validator.Validate(ics, schemas);
                var n = 0;
                string? ack = null;
                if (req.AckKind is "997" or "999")
                    ack = string.Join("\n", ics.Select(ic => X12Ack.Build(ic, X12Validator.Validate(ic, schemas), schemas, () => ++n, new AckOptions { Kind = req.AckKind, NewLineAfterSegment = true })));
                return Results.Ok(new
                {
                    interchanges = ics.Count,
                    transactions = ics.SelectMany(i => i.Groups.SelectMany(gr => gr.Transactions.Select(t => new { t.SetId, control = t.ControlNumber, known = schemas.Set(t.SetId) is not null, segments = t.Body.Count + 2 }))),
                    valid = !v.HasErrors,
                    issues = v.Issues.Select(i => new { i.IsError, i.SetId, i.TransactionControl, i.SegmentId, i.SegmentPosition, i.Message }),
                    plain = X12Ack.Describe(v),
                    ack
                });
            }
            catch (X12ParseException ex) { return Results.Ok(new { valid = false, interchanges = 0, issues = Array.Empty<object>(), plain = new[] { ex.Message }, error = ex.Message }); }
        }).RequireAuthorization(Policies.Viewer);
    }

    private static IResult Ops(OpsRequest req, Func<MappingDef> action)
    {
        if (req.Definition is null) return Results.BadRequest(new { error = "Definition is required." });
        try
        {
            var d = action();
            return Results.Ok(new { definition = d, links = MappingOps.Links(d), problems = d.Validate() });
        }
        catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
    }

    private static IResult? Check(SaveMappingRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.Name) || req.Name.Trim().Length > 100) return Results.BadRequest(new { error = "Mapping name is required (max 100 characters)." });
        if (req.Definition is null) return Results.BadRequest(new { error = "Definition is required." });
        if (JsonSerializer.Serialize(req.Definition, MappingDef.Json).Length > 2_000_000) return Results.BadRequest(new { error = "Mapping is too large." });
        return null;
    }

    public sealed record TestOutcome(Guid Id, string Name, bool Passed, string? Error, string? Actual, string? Expected);

    internal static async Task<List<TestOutcome>> RunTestsAsync(MappingRepo repo, Guid tid, MappingRow row, MappingDef def, CancellationToken ct)
    {
        var outcomes = new List<TestOutcome>();
        foreach (var t in await repo.TestsAsync(tid, row.Id, ct))
        {
            try
            {
                var counter = 0;
                var r = await Task.Run(() => MappingEngine.Run(def, t.Input, new MappingRunOptions { NextControl = () => ++counter }), ct);
                var pass = t.Expected is null || OutputCompare.Equal(t.Expected, r.Output);
                outcomes.Add(new TestOutcome(t.Id, t.Name, pass, pass ? null : "Output differs from the expected result.", r.Output.Length > 50_000 ? r.Output[..50_000] : r.Output, t.Expected));
            }
            catch (Exception ex) when (ex is FormatException2 or X12ParseException or ArgumentException)
            {
                outcomes.Add(new TestOutcome(t.Id, t.Name, false, ex.Message, null, t.Expected));
            }
        }
        return outcomes;
    }

    private static object ToDto(MappingRow r, bool withDefinition) => new
    {
        id = r.Id, name = r.Name, description = r.Description, status = r.Status, revision = r.Revision,
        publishedRevision = r.PublishedRevision, hasUnpublishedChanges = r.PublishedRevision != r.Revision,
        reviewNote = r.ReviewNote, updatedBy = r.UpdatedBy, createdBy = r.CreatedBy, updatedAt = r.UpdatedAt,
        sourceFormat = TryFormats(r.Definition).Source, targetFormat = TryFormats(r.Definition).Target,
        definition = withDefinition ? MappingDef.FromJson(r.Definition) : null
    };

    private static (string Source, string Target) TryFormats(string json)
    {
        try { var d = MappingDef.FromJson(json); return (d.SourceFormat, d.TargetFormat); } catch { return ("", ""); }
    }
}
