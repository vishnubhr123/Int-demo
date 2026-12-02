using System.Text.Json;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Mapping;
using Engine.Runtime.Scripting;
namespace Engine.Api.Endpoints;

public sealed record BackupChannel(string Name, string? Description, ChannelConfig Config);
public sealed record BackupMapping(string Name, string? Description, MappingDef Definition);
public sealed record BackupTemplate(string Name, string? Description, string Code, bool Enabled);
public sealed record BackupFile(int Version, DateTime CreatedAt, List<BackupChannel> Channels, List<BackupMapping> Mappings, List<BackupTemplate> CodeLibrary);
public sealed record ShadowCase(string? Name, string Input, string Expected);
public sealed record ShadowRequest(MappingDef? Definition, Guid? MappingId, List<ShadowCase> Cases);

public static class BackupEndpoints
{
    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/backup").RequireAuthorization(Policies.Admin);

        // Channels, mappings and the code library of the current tenant as one JSON file.
        // Secrets are masked, so they must be typed in again after a restore.
        g.MapGet("", async (HttpContext http, ChannelRepo channels, MappingRepo mappings, CodeTemplateRepo library, AuditRepo audit) =>
        {
            var tid = http.TenantId();
            var file = new BackupFile(1, DateTime.UtcNow,
                (await channels.ListAsync(tid)).Select(c => new BackupChannel(c.Name, c.Description, SecretMasker.MaskCopy(c.ParseConfig()))).ToList(),
                (await mappings.ListAsync(tid)).Select(m => new BackupMapping(m.Name, m.Description, MappingDef.FromJson(m.Definition))).ToList(),
                (await library.ListAsync(tid)).Select(t => new BackupTemplate(t.Name, t.Description, t.Code, t.Enabled)).ToList());
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "backup.exported", "tenant", tid.ToString(), new { file.Channels.Count, Mappings = file.Mappings.Count }, http.Ip());
            return Results.Json(file, MappingDef.Json);
        });

        // Restore adds what is missing (matched by name). Existing items are never overwritten.
        // Mappings come back as drafts and must be published again; channels come back switched off.
        g.MapPost("/restore", async (BackupFile file, HttpContext http, ChannelRepo channels, MappingRepo mappings, CodeTemplateRepo library, AuditRepo audit) =>
        {
            if (file is null || file.Version != 1) return Results.BadRequest(new { error = "This is not a NexBridge backup file (version 1)." });
            var tid = http.TenantId();
            int addedC = 0, addedM = 0, addedT = 0, skipped = 0;
            var haveC = (await channels.ListAsync(tid)).Select(c => c.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var haveM = (await mappings.ListAsync(tid)).Select(m => m.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var haveT = (await library.ListAsync(tid)).Select(t => t.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
            foreach (var c in file.Channels ?? [])
            {
                if (string.IsNullOrWhiteSpace(c.Name) || haveC.Contains(c.Name)) { skipped++; continue; }
                await channels.CreateAsync(tid, c.Name.Trim(), c.Description ?? "", c.Config, http.Email()); addedC++;
            }
            foreach (var m in file.Mappings ?? [])
            {
                if (string.IsNullOrWhiteSpace(m.Name) || haveM.Contains(m.Name) || m.Definition is null) { skipped++; continue; }
                await mappings.CreateAsync(tid, m.Name.Trim(), m.Description ?? "", m.Definition.ToJson(), http.Email()); addedM++;
            }
            foreach (var t in file.CodeLibrary ?? [])
            {
                if (string.IsNullOrWhiteSpace(t.Name) || haveT.Contains(t.Name)) { skipped++; continue; }
                await library.SaveAsync(tid, Guid.Empty, t.Name.Trim(), t.Description ?? "", t.Code, false, http.Email()); addedT++;
            }
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "backup.restored", "tenant", tid.ToString(), new { addedC, addedM, addedT, skipped }, http.Ip());
            return Results.Ok(new { channels = addedC, mappings = addedM, codeTemplates = addedT, skipped });
        });

        // Shadow mode: run recorded inputs through a mapping and compare with the output the old
        // system (for example Mirth) produced for the same input.
        app.MapPost("/api/mappings/shadow-compare", async (ShadowRequest req, HttpContext http, MappingRepo repo, CancellationToken ct) =>
        {
            var def = req.Definition;
            if (def is null && req.MappingId is { } id)
            {
                var row = await repo.GetAsync(http.TenantId(), id);
                if (row is null) return Results.NotFound();
                def = MappingDef.FromJson(row.Definition);
            }
            if (def is null) return Results.BadRequest(new { error = "Send a definition or a mappingId." });
            if (req.Cases is null || req.Cases.Count == 0 || req.Cases.Count > 500) return Results.BadRequest(new { error = "Send 1 to 500 cases." });
            var results = new List<object>();
            int same = 0;
            for (var i = 0; i < req.Cases.Count; i++)
            {
                var c = req.Cases[i];
                var name = string.IsNullOrWhiteSpace(c.Name) ? $"case {i + 1}" : c.Name!;
                try
                {
                    var counter = 0;
                    var r = await Task.Run(() => MappingEngine.Run(def, c.Input ?? "", new MappingRunOptions { NextControl = () => ++counter }), ct);
                    var a = Normalize(r.Output); var e = Normalize(c.Expected);
                    var match = a == e;
                    if (match) same++;
                    results.Add(new { name, match, firstDifference = match ? null : FirstDiff(a, e), actual = match ? null : Cut(r.Output), expected = match ? null : Cut(c.Expected) });
                }
                catch (Exception ex) { results.Add(new { name, match = false, error = ex.Message }); }
            }
            return Results.Ok(new { total = req.Cases.Count, same, different = req.Cases.Count - same, results });
        }).RequireAuthorization(Policies.Viewer);
    }

    private static string Cut(string? s) => (s ?? "").Length > 20_000 ? s![..20_000] : s ?? "";

    // Ignores line-ending and trailing-space differences.
    private static string Normalize(string? s) =>
        string.Join("\n", (s ?? "").Replace("\r\n", "\n").Replace('\r', '\n').Split('\n').Select(l => l.TrimEnd())).Trim();

    private static string FirstDiff(string a, string e)
    {
        var al = a.Split('\n'); var el = e.Split('\n');
        for (var i = 0; i < Math.Max(al.Length, el.Length); i++)
        {
            var x = i < al.Length ? al[i] : "(missing)"; var y = i < el.Length ? el[i] : "(missing)";
            if (x == y) continue;
            var p = 0;
            while (p < x.Length && p < y.Length && x[p] == y[p]) p++;
            return $"line {i + 1}, character {p + 1}: got \"{Around(x, p)}\" but expected \"{Around(y, p)}\"";
        }
        return "";
    }
    private static string Around(string s, int p) { var from = Math.Max(0, p - 20); return s.Substring(from, Math.Min(s.Length - from, 60)); }
}