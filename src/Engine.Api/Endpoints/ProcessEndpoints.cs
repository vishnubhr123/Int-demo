using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Tracking;
namespace Engine.Api.Endpoints;
public sealed record ProcessDefinitionRequest(string Definition, bool Active = true, string? Sample = null);
/// <summary>Business process tracking: definitions, transactions (search, timeline, line comparison), not-linked documents and on-time share.</summary>
public static class ProcessEndpoints
{
    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/processes").RequireAuthorization(Policies.Viewer);
        g.MapGet("/definitions", async (HttpContext http, ProcessTracker tracker, ProcessRepo repo, CancellationToken ct) =>
        {
            await tracker.DefinitionsAsync(http.TenantId(), ct);   // adds the built-in ones the first time
            return Results.Ok((await repo.DefinitionsAsync(http.TenantId(), ct)).Select(r => new { r.Id, r.Name, r.Kind, r.Version, r.Active, r.UpdatedBy, r.UpdatedAt, definition = JsonNode.Parse(r.Definition) }));
        });
        g.MapPost("/definitions", (ProcessDefinitionRequest req, HttpContext http, ProcessRepo repo, ProcessTracker tracker, AuditRepo audit, CancellationToken ct) => Save(Guid.Empty, req, http, repo, tracker, audit, ct)).RequireAuthorization(Policies.Editor);
        g.MapPut("/definitions/{id:guid}", (Guid id, ProcessDefinitionRequest req, HttpContext http, ProcessRepo repo, ProcessTracker tracker, AuditRepo audit, CancellationToken ct) => Save(id, req, http, repo, tracker, audit, ct)).RequireAuthorization(Policies.Editor);
        g.MapPost("/definitions/check", (ProcessDefinitionRequest req) => Results.Ok(Validate(req.Definition, req.Sample, out _) is { } bad ? new { ok = false, problems = bad } : new { ok = true, problems = new List<string>() }));

        g.MapGet("/instances", async (HttpContext http, ProcessRepo repo, string? status, string? key, string? partner, Guid? definitionId, DateTime? from, DateTime? to, int? limit, int? offset, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var (items, total) = await repo.SearchAsync(tid, new ProcessSearch(status, key, partner, definitionId, from?.ToUniversalTime(), to?.ToUniversalTime(), limit ?? 50, offset ?? 0), ct);
            var viewer = http.Role() == Roles.Viewer;
            return Results.Ok(new { total, counts = await repo.CountsAsync(tid, ct), items = items.Select(i => Instance(i, viewer)) });
        });
        g.MapGet("/instances/{id:guid}", async (Guid id, HttpContext http, ProcessRepo repo, ProcessTracker tracker, ChannelRepo channels, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var inst = await repo.GetInstanceAsync(tid, id, ct);
            if (inst is null) return Results.NotFound();
            var def = (await tracker.DefinitionsAsync(tid, ct)).FirstOrDefault(d => d.Row.Id == inst.DefinitionId).Def ?? new ProcessDefinition();
            var docs = await repo.DocumentsAsync(tid, id, ct);
            var names = (await channels.ListAsync(tid)).ToDictionary(c => c.Id, c => c.Name);
            var viewer = http.Role() == Roles.Viewer;
            var mask = viewer && inst.Kind == "claim";
            // the steps with their deadline and whether the document came
            var steps = def.Steps.Select(s =>
            {
                var mine = docs.Where(d => d.Step == s.Id).ToList();
                var start = s.After is null ? (DateTime?)null : docs.Where(d => d.Step == s.After).Select(d => (DateTime?)d.ReceivedAt).Min();
                return new { s.Id, s.Name, s.DocType, s.Required, s.After, s.DeadlineHours, due = start is { } st && s.DeadlineHours is { } h ? st.AddHours(h) : (DateTime?)null, received = mine.Count, first = mine.Select(d => (DateTime?)d.ReceivedAt).Min() };
            });
            // one row per line (by line number), one column group per step: quantity and price
            var lineSets = docs.Select(d => (d.Step, Lines: JsonSerializer.Deserialize<List<DocLine>>(d.Lines, ProcessDefinition.Json) ?? [])).ToList();
            var lineKeys = lineSets.SelectMany(x => x.Lines.Select(l => l.Line)).Where(l => l.Length > 0).Distinct().Take(2000).ToList();
            var comparison = lineKeys.Select(k => new
            {
                line = k,
                item = lineSets.SelectMany(x => x.Lines).FirstOrDefault(l => l.Line == k && l.Item.Length > 0)?.Item ?? "",
                byStep = def.Steps.ToDictionary(s => s.Id, s =>
                {
                    var ls = lineSets.Where(x => x.Step == s.Id).SelectMany(x => x.Lines).Where(l => l.Line == k).ToList();
                    return ls.Count == 0 ? null : new { quantity = ls.Any(l => l.Quantity is not null) ? ls.Sum(l => l.Quantity ?? 0) : (decimal?)null, price = mask ? null : ls.LastOrDefault(l => l.Price is not null)?.Price, amount = mask ? null : ls.LastOrDefault(l => l.Amount is not null)?.Amount };
                })
            });
            return Results.Ok(new
            {
                instance = Instance(inst, viewer), steps,
                documents = docs.Select(d => new { d.Id, d.Step, d.DocType, d.MessageId, d.DestinationId, d.ChannelId, channel = names.GetValueOrDefault(d.ChannelId, ""), d.Direction, d.Control, d.Sender, d.Receiver, d.ReceivedAt, d.LateMinutes, d.AckStatus }),
                comparison
            });
        });
        g.MapGet("/unlinked", async (HttpContext http, ProcessRepo repo, int? limit, CancellationToken ct) =>
        {
            var viewer = http.Role() == Roles.Viewer;
            return Results.Ok((await repo.UnlinkedAsync(http.TenantId(), limit ?? 200, ct)).Select(u => new { u.Id, u.MessageId, u.ChannelId, u.DocType, reason = viewer ? Engine.Runtime.Engine.ErrorReport.MaskValues(u.Reason) : u.Reason, u.At }));
        });
        g.MapGet("/report", async (HttpContext http, ProcessRepo repo, int? days, CancellationToken ct) =>
        {
            var d = Math.Clamp(days ?? 30, 1, 365);
            return Results.Ok(new { days = d, rows = (await repo.OnTimeAsync(http.TenantId(), d, ct)).Select(r => new { definition = r.Definition, partner = r.Partner, total = r.Total, complete = r.Complete, onTime = r.OnTime, onTimeShare = r.Total == 0 ? 0 : Math.Round(100.0 * r.OnTime / r.Total, 1) }) });
        });
    }

    private static object Instance(ProcessInstanceRow i, bool viewer) => new
    {
        i.Id, i.DefinitionId, definition = i.DefinitionName, i.Kind,
        key = viewer && i.Kind == "claim" ? Mask(i.Key) : i.Key, i.Partner, i.Status, i.OutOfOrder, i.OpenedAt, i.UpdatedAt, i.CompletedAt, i.LateSince,
        flags = viewer && i.Kind == "claim" ? JsonNode.Parse(Engine.Runtime.Engine.ErrorReport.MaskValues(MaskNumbers(i.Flags))) : JsonNode.Parse(i.Flags),
        steps = i.Steps.Split(',', StringSplitOptions.RemoveEmptyEntries)
    };
    private static string Mask(string v) => v.Length <= 4 ? "****" : new string('*', v.Length - 4) + v[^4..];
    private static string MaskNumbers(string json) => System.Text.RegularExpressions.Regex.Replace(json, "\"(expected|actual)\":-?[0-9.]+", "\"$1\":null");

    /// <summary>Problems with a definition (unknown document types, bad paths, steps that refer to missing steps); with a sample, the keys must be found in it.</summary>
    private static List<string>? Validate(string json, string? sample, out ProcessDefinition def)
    {
        var p = new List<string>();
        try { def = ProcessDefinition.Parse(json); }
        catch (JsonException ex) { def = new(); return [$"Not valid JSON: {ex.Message}"]; }
        if (string.IsNullOrWhiteSpace(def.Name) || def.Name.Length > 100) p.Add("The process needs a name (100 characters at most).");
        if (def.Kind is not ("order" or "claim")) p.Add("Kind must be order or claim.");
        if (def.Steps.Count == 0) p.Add("Add at least one step.");
        if (def.Steps.Count(s => s.First) != 1) p.Add("Exactly one step must be the first one (\"first\": true).");
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var s in def.Steps)
        {
            if (string.IsNullOrWhiteSpace(s.Id) || !ids.Add(s.Id)) p.Add($"Step ids must be filled in and different ({s.Id}).");
            if (!BuiltInProcesses.DocTypes.Contains(s.DocType)) p.Add($"Step {s.Id}: document type {s.DocType} is not known. Use one of {string.Join(", ", BuiltInProcesses.DocTypes)}.");
            foreach (var path in s.PartnerKeyPaths.Values.Prepend(s.KeyPath))
                if (!X12DocReader.IsValidPath(path)) p.Add($"Step {s.Id}: '{path}' is not a field path such as BEG03, REF[PO]02 or CLM05-1.");
            if (s.After is not null && !def.Steps.TakeWhile(x => x != s).Any(x => x.Id == s.After)) p.Add($"Step {s.Id}: its deadline counts from {s.After}, which is not an earlier step.");
            if (s.DeadlineHours is < 0 or > 24 * 366) p.Add($"Step {s.Id}: the deadline must be 0 to 8784 hours.");
        }
        foreach (var c in def.Checks)
        {
            if (!ids.Contains(c.From) || !ids.Contains(c.To)) p.Add($"Check {c.Id}: it compares steps that are not in the process ({c.From}, {c.To}).");
            if (c.Field is not ("quantity" or "price" or "amount")) p.Add($"Check {c.Id}: field must be quantity, price or amount.");
            if (c.Rule is not ("equal" or "notMore")) p.Add($"Check {c.Id}: rule must be equal or notMore.");
            if (c.MatchBy is not ("line" or "item")) p.Add($"Check {c.Id}: lines are matched by line or item.");
            if (c.Absolute < 0 || c.Percent < 0) p.Add($"Check {c.Id}: tolerances cannot be negative.");
        }
        if (!string.IsNullOrWhiteSpace(sample) && p.Count == 0)
        {
            try
            {
                var txns = X12DocReader.Read(sample);
                var hit = false;
                foreach (var t in txns)
                    foreach (var s in def.Steps.Where(s => s.DocType == t.DocType))
                    {
                        hit = true;
                        if (X12DocReader.Keys(t, s.KeyPath).Count == 0) p.Add($"Step {s.Id}: {s.KeyPath} is empty or missing in the sample {t.DocType} {t.Control}.");
                    }
                if (!hit) p.Add("The sample has no document of any step of this process.");
            }
            catch (Engine.Formats.X12.X12ParseException ex) { p.Add("The sample is not readable as X12: " + ex.Message); }
        }
        return p.Count > 0 ? p : null;
    }

    private static async Task<IResult> Save(Guid id, ProcessDefinitionRequest req, HttpContext http, ProcessRepo repo, ProcessTracker tracker, AuditRepo audit, CancellationToken ct)
    {
        if (Validate(req.Definition ?? "", req.Sample, out var def) is { } bad) return Results.BadRequest(new { error = "The process cannot be saved: " + string.Join(" ", bad), problems = bad });
        var tid = http.TenantId();
        if (id != Guid.Empty && (await repo.DefinitionsAsync(tid, ct)).All(d => d.Id != id)) return Results.NotFound();
        if (id == Guid.Empty && (await repo.DefinitionsAsync(tid, ct)).Any(d => d.Name.Equals(def.Name, StringComparison.OrdinalIgnoreCase))) return Results.Conflict(new { error = $"A process named {def.Name} exists already." });
        var row = await repo.SaveDefinitionAsync(tid, new ProcessDefinitionRow { Id = id, Name = def.Name.Trim(), Kind = def.Kind, Definition = def.ToJson(), Active = req.Active }, http.Email(), ct);
        tracker.ForgetDefinitions(tid);
        await audit.WriteAsync(tid, http.UserId(), http.Email(), id == Guid.Empty ? "process.created" : "process.updated", "process-definition", row.Id.ToString(), new { row.Name, row.Version }, http.Ip());
        return id == Guid.Empty ? Results.Created($"/api/processes/definitions/{row.Id}", row) : Results.Ok(row);
    }
}
