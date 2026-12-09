using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Data;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
namespace Engine.Runtime.Tracking;

/// <summary>
/// Business process tracking: reads stored X12 documents from the outbox (off the delivery path), links each to its
/// transaction (order or claim) by the match key and partner, compares lines, and flags late, mismatched and rejected
/// documents. A failure here never touches a delivery.
/// </summary>
public sealed class ProcessTracker(ProcessRepo repo, ILogger<ProcessTracker> log) : BackgroundService
{
    private readonly ConcurrentDictionary<Guid, (DateTime At, List<(ProcessDefinitionRow Row, ProcessDefinition Def)> Items)> _defs = new();
    private DateTime _nextDeadlineCheck = DateTime.MinValue;

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            var n = 0;
            try
            {
                n = await RunOnceAsync(ct);
                if (DateTime.UtcNow >= _nextDeadlineCheck) { await CheckDeadlinesAsync(DateTime.UtcNow, ct); _nextDeadlineCheck = DateTime.UtcNow.AddMinutes(1); }
            }
            catch (OperationCanceledException) { break; }
            catch (Exception ex) { log.LogWarning(ex, "Process tracking round failed"); }
            try { await Task.Delay(n > 0 ? 50 : 1000, ct); } catch (OperationCanceledException) { break; }
        }
    }

    public void ForgetDefinitions(Guid tenantId) => _defs.TryRemove(tenantId, out _);

    public async Task<List<(ProcessDefinitionRow Row, ProcessDefinition Def)>> DefinitionsAsync(Guid tenantId, CancellationToken ct)
    {
        if (_defs.TryGetValue(tenantId, out var hit) && DateTime.UtcNow - hit.At < TimeSpan.FromSeconds(15)) return hit.Items;
        await repo.EnsureDefinitionsAsync(tenantId, BuiltInProcesses.All.Select(d => (d.Name, d.Kind, d.ToJson())), ct);
        var list = new List<(ProcessDefinitionRow, ProcessDefinition)>();
        foreach (var r in (await repo.DefinitionsAsync(tenantId, ct)).Where(r => r.Active))
            try { list.Add((r, ProcessDefinition.Parse(r.Definition))); }
            catch (JsonException ex) { log.LogWarning("Process definition {Name} cannot be read: {Error}", r.Name, ex.Message); }
        _defs[tenantId] = (DateTime.UtcNow, list);
        return list;
    }

    /// <summary>Takes a batch from the outbox and links it. Returns the number of outbox rows handled.</summary>
    public async Task<int> RunOnceAsync(CancellationToken ct)
    {
        var batch = await repo.TakeOutboxAsync(500, ct);
        if (batch.Count == 0) return 0;
        // documents are linked in parallel; each transaction touched is worked out once afterwards, so two documents of
        // one order arriving together cannot overwrite each other's result
        var touched = new ConcurrentDictionary<(Guid Tenant, Guid Instance), ProcessDefinition>();
        await Parallel.ForEachAsync(batch, new ParallelOptions { MaxDegreeOfParallelism = 8, CancellationToken = ct }, async (o, token) =>
        {
            try { await LinkAsync(o, touched, token); }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // no key values in the log (they can be claim numbers)
                log.LogWarning("Process tracking could not link message {Id}: {Error}", o.MessageId, ex.GetType().Name);
                try { await repo.AddUnlinkedAsync(o.TenantId, o.MessageId, Guid.Empty, "", "Tracking failed: " + ex.Message, token); } catch (Exception) { /* best effort */ }
            }
        });
        await Parallel.ForEachAsync(touched, new ParallelOptions { MaxDegreeOfParallelism = 8, CancellationToken = ct }, async (kv, token) =>
        {
            try { await RecomputeAsync(kv.Key.Tenant, kv.Key.Instance, kv.Value, token); }
            catch (Exception ex) when (ex is not OperationCanceledException) { log.LogWarning("Process tracking could not update transaction {Id}: {Error}", kv.Key.Instance, ex.GetType().Name); }
        });
        return batch.Count;
    }

    private async Task LinkAsync(ProcessOutboxRow o, ConcurrentDictionary<(Guid, Guid), ProcessDefinition> touched, CancellationToken ct)
    {
        var (content, channelId, at) = await repo.DocumentAsync(o.TenantId, o.MessageId, o.DestinationId, ct);
        if (content is null) return;
        var defs = await DefinitionsAsync(o.TenantId, ct);
        if (defs.Count == 0) return;
        List<DocTxn> txns;
        try { txns = X12DocReader.Read(content); }
        catch (Formats.X12.X12ParseException ex) { await repo.AddUnlinkedAsync(o.TenantId, o.MessageId, channelId, "", "Not readable as X12: " + ex.Message, ct); return; }
        foreach (var t in txns)
            foreach (var (row, def) in defs)
            {
                var step = def.Steps.FirstOrDefault(s => s.DocType == t.DocType);
                if (step is null) continue;
                // the trading pair, the same in both directions: the 850 from the buyer and the 810 back to it belong together
                var partner = Pair(t.Sender, t.Receiver);
                var path = (step.PartnerKeyPaths.TryGetValue(t.Sender, out var pp) && pp.Length > 0) || (step.PartnerKeyPaths.TryGetValue(t.Receiver, out pp) && pp.Length > 0) ? pp! : step.KeyPath;
                var keys = X12DocReader.Keys(t, path);
                if (keys.Count == 0)
                {
                    await repo.AddUnlinkedAsync(o.TenantId, o.MessageId, channelId, t.DocType, $"{def.Name}: no match key {path} in {t.DocType} {t.Control} from {t.Sender} to {t.Receiver}.", ct);
                    continue;
                }
                foreach (var k in keys.Take(5000))
                {
                    var (instId, openedAt, _) = await repo.UpsertInstanceAsync(o.TenantId, row.Id, k.Key, partner, outOfOrder: !step.First, at, ct);
                    int? late = null;
                    if (step.DeadlineHours is { } hours)
                    {
                        var docs = await repo.DocumentsAsync(o.TenantId, instId, ct);
                        var start = step.After is null ? openedAt : docs.Where(d => d.Step == step.After).Select(d => (DateTime?)d.ReceivedAt).Min();
                        if (start is { } st && at > st.AddHours(hours)) late = (int)Math.Round((at - st.AddHours(hours)).TotalMinutes);
                    }
                    if (await repo.AddDocumentAsync(o.TenantId, instId, step.Id, t.DocType, o.MessageId, o.DestinationId, channelId, o.Direction, t.Control, t.Sender, t.Receiver, at, late,
                        JsonSerializer.Serialize(k.Lines, ProcessDefinition.Json), ct))
                        touched[(o.TenantId, instId)] = def;
                }
            }
    }

    /// <summary>Status and flags from the documents: complete, mismatches, late arrivals; late and rejected flags are kept.</summary>
    public async Task RecomputeAsync(Guid tenantId, Guid instanceId, ProcessDefinition def, CancellationToken ct, IEnumerable<JsonObject>? extraFlags = null, DateTime? lateSince = null)
    {
        var inst = await repo.GetInstanceAsync(tenantId, instanceId, ct);
        if (inst is null) return;
        var docs = await repo.DocumentsAsync(tenantId, instanceId, ct);
        var old = JsonNode.Parse(inst.Flags) as JsonArray ?? [];
        var flags = new JsonArray();
        // late (missing at the deadline) and rejected flags stay; the rest is worked out again
        foreach (var f in old.OfType<JsonObject>().Where(f => f["kind"]?.GetValue<string>() is "late" or "rejected")) flags.Add(f.DeepClone());
        foreach (var f in extraFlags ?? []) flags.Add(f);
        string Now() => DateTime.UtcNow.ToString("O");
        string? OldAt(string kind, string key) => old.OfType<JsonObject>().FirstOrDefault(f => f["kind"]?.GetValue<string>() == kind && f["key"]?.GetValue<string>() == key)?["at"]?.GetValue<string>();
        if (inst.OutOfOrder)
            flags.Add(new JsonObject { ["kind"] = "out-of-order", ["key"] = "start", ["text"] = $"Started out of order: the first document seen was not the {def.Steps.FirstOrDefault(s => s.First)?.Id ?? "first step"}.", ["at"] = OldAt("out-of-order", "start") ?? Now() });
        foreach (var d in docs.Where(d => d.LateMinutes is > 0))
            flags.Add(new JsonObject { ["kind"] = "arrived-late", ["key"] = d.Step + ":" + d.MessageId, ["step"] = d.Step, ["minutes"] = d.LateMinutes, ["text"] = $"The {d.Step} arrived {Minutes(d.LateMinutes!.Value)} after its deadline.", ["at"] = OldAt("arrived-late", d.Step + ":" + d.MessageId) ?? Now() });
        var lines = docs.Select(d => (d.Step, JsonSerializer.Deserialize<List<DocLine>>(d.Lines, ProcessDefinition.Json) ?? [])).ToList();
        foreach (var m in VarianceChecker.Check(def, lines))
        {
            var key = $"{m.Check}:{m.Line}";
            flags.Add(new JsonObject
            {
                ["kind"] = "mismatch", ["key"] = key, ["step"] = m.ToStep, ["line"] = m.Line, ["field"] = m.Field,
                ["expected"] = m.Expected, ["actual"] = m.Actual, ["text"] = $"{m.Text} Line {m.Line}: {m.Field} {m.Expected?.ToString() ?? "-"} on the {m.FromStep}, {m.Actual?.ToString() ?? "-"} on the {m.ToStep}.",
                ["at"] = OldAt("mismatch", key) ?? Now()
            });
        }
        var have = docs.Select(d => d.Step).ToHashSet();
        var complete = def.Steps.Where(s => s.Required).All(s => have.Contains(s.Id));
        var kinds = flags.OfType<JsonObject>().Select(f => f["kind"]?.GetValue<string>()).ToHashSet();
        var late = lateSince ?? inst.LateSince;
        var status = kinds.Contains("rejected") ? "rejected" : kinds.Contains("mismatch") ? "mismatch" : complete ? "complete" : kinds.Contains("late") ? "late" : "open";
        await repo.UpdateInstanceAsync(tenantId, instanceId, status, flags.ToJsonString(), complete ? inst.CompletedAt ?? DateTime.UtcNow : null, late, ct);
    }

    public static string Pair(string a, string b) => string.CompareOrdinal(a, b) <= 0 ? $"{a} / {b}" : $"{b} / {a}";
    private static string Minutes(int m) => m >= 1440 ? $"{m / 1440} day(s) {m % 1440 / 60} h" : m >= 60 ? $"{m / 60} h {m % 60} min" : $"{m} min";

    /// <summary>Required steps whose deadline passed without their document, and documents the partner rejected (997/999).</summary>
    public async Task<int> CheckDeadlinesAsync(DateTime now, CancellationToken ct)
    {
        var flagged = 0;
        foreach (var inst in await repo.OpenInstancesAllTenantsAsync(2000, ct))
        {
            var defs = await DefinitionsAsync(inst.TenantId, ct);
            var def = defs.FirstOrDefault(d => d.Row.Id == inst.DefinitionId).Def;
            if (def is null) continue;
            var docs = await repo.DocumentsAsync(inst.TenantId, inst.Id, ct);
            var have = docs.Select(d => d.Step).ToHashSet();
            var old = JsonNode.Parse(inst.Flags) as JsonArray ?? [];
            var add = new List<JsonObject>();
            foreach (var s in def.Steps.Where(s => s.Required && s.DeadlineHours is not null && !have.Contains(s.Id)))
            {
                var start = s.After is null ? inst.OpenedAt : docs.Where(d => d.Step == s.After).Select(d => (DateTime?)d.ReceivedAt).Min();
                if (start is not { } st || now <= st.AddHours(s.DeadlineHours!.Value)) continue;
                if (old.OfType<JsonObject>().Any(f => f["kind"]?.GetValue<string>() == "late" && f["step"]?.GetValue<string>() == s.Id)) continue;
                add.Add(new JsonObject { ["kind"] = "late", ["key"] = "late:" + s.Id, ["step"] = s.Id, ["text"] = $"The {s.Id} ({s.Name}) is missing: it was due {s.DeadlineHours} h after the {s.After ?? "start"}, by {st.AddHours(s.DeadlineHours!.Value):yyyy-MM-dd HH:mm} UTC.", ["at"] = now.ToString("O") });
            }
            if (add.Count == 0) continue;
            await RecomputeAsync(inst.TenantId, inst.Id, def, ct, add, inst.LateSince ?? now);
            flagged += add.Count;
        }
        foreach (var (tenantId, instanceId, step, status, detail) in await repo.RejectedAllTenantsAsync(ct))
        {
            var inst = await repo.GetInstanceAsync(tenantId, instanceId, ct);
            var def = (await DefinitionsAsync(tenantId, ct)).FirstOrDefault(d => d.Row.Id == inst?.DefinitionId).Def;
            if (inst is null || def is null) continue;
            await RecomputeAsync(tenantId, instanceId, def, ct, [new JsonObject { ["kind"] = "rejected", ["key"] = "rejected:" + step, ["step"] = step, ["text"] = $"The partner {(status == "P" ? "partly accepted" : "rejected")} the {step} in its 997/999: {detail}", ["at"] = now.ToString("O") }]);
            flagged++;
        }
        return flagged;
    }
}
