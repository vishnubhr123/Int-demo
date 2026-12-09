using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Mapping;
namespace Engine.Api.Endpoints;

/// <summary>Developer experience: mapping version diff (more endpoints are added in the export, release and Git parts).</summary>
public static partial class DevExEndpoints
{
    public sealed record RuleChange(string Path, string Kind, object? Before, object? After);

    /// <summary>Every rule of a mapping by where it writes (group path + target), so two versions can be compared rule by rule.</summary>
    private static Dictionary<string, MapRule> Flatten(MappingDef d)
    {
        var res = new Dictionary<string, MapRule>(StringComparer.Ordinal);
        void Walk(IEnumerable<MapRule> rules, IEnumerable<RepeatGroup> groups, string prefix)
        {
            foreach (var r in rules) res[(prefix.Length > 0 ? prefix + " > " : "") + r.Target] = r;
            foreach (var g in groups) Walk(g.Rules, g.Groups, (prefix.Length > 0 ? prefix + " > " : "") + $"for each {g.SourcePath}{(g.TargetPath.Length > 0 ? " → " + g.TargetPath : "")}");
        }
        Walk(d.Rules, d.Groups, "");
        return res;
    }
    private static object Show(MapRule r) => new { sources = r.Sources, constant = r.Constant, steps = r.Steps.Select(s => s.Op + (s.Args.Count > 0 ? "(" + string.Join(", ", s.Args.OrderBy(a => a.Key).Select(a => $"{a.Key}={a.Value}")) + ")" : "")), when = r.When is null ? null : JsonSerializer.Serialize(r.When), r.Default };

    public static List<RuleChange> CompareMappings(MappingDef before, MappingDef after)
    {
        var a = Flatten(before); var b = Flatten(after);
        var res = new List<RuleChange>();
        foreach (var (k, r) in b.OrderBy(x => x.Key, StringComparer.Ordinal))
            if (!a.TryGetValue(k, out var old)) res.Add(new(k, "added", null, Show(r)));
            else if (JsonSerializer.Serialize(Show(old)) != JsonSerializer.Serialize(Show(r))) res.Add(new(k, "changed", Show(old), Show(r)));
        foreach (var (k, r) in a.OrderBy(x => x.Key, StringComparer.Ordinal)) if (!b.ContainsKey(k)) res.Add(new(k, "removed", Show(r), null));
        return res;
    }

    public static void Map(WebApplication app)
    {
        app.MapGet("/api/mappings/{id:guid}/diff", async (Guid id, int? from, int? to, HttpContext http, MappingRepo repo, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var row = await repo.GetAsync(tid, id, ct);
            if (row is null) return Results.NotFound();
            var versions = await repo.VersionsAsync(tid, id);
            string? Def(int? rev) => rev is null || rev == row.Revision ? row.Definition : versions.FirstOrDefault(v => v.Revision == rev)?.Definition;
            var toRev = to ?? row.Revision;
            var fromRev = from ?? versions.Where(v => v.Revision < toRev).Select(v => (int?)v.Revision).Max() ?? toRev;
            if (Def(fromRev) is not { } fromJson || Def(toRev) is not { } toJson) return Results.NotFound(new { error = "Version not found." });
            var a = MappingDef.FromJson(fromJson); var b = MappingDef.FromJson(toJson);
            a.SourceSample = b.SourceSample = a.TargetSample = b.TargetSample = null;   // samples are data, not logic
            var lines = LineDiff.Compute(StableJson.Write(a.ToJson()), StableJson.Write(b.ToJson()));
            // the saved tests, run against both versions
            var ta = await MappingEndpoints.RunTestsAsync(repo, tid, row, a, ct);
            var tb = await MappingEndpoints.RunTestsAsync(repo, tid, row, b, ct);
            return Results.Ok(new
            {
                from = fromRev, to = toRev,
                rules = CompareMappings(a, b),
                lines = lines.Select(l => new { kind = l.Kind.ToString(), text = l.Text }),
                changedLines = lines.Count(l => l.Kind != ' '),
                tests = tb.Select(x => new { x.Name, to = x.Passed, from = ta.FirstOrDefault(y => y.Id == x.Id)?.Passed, error = x.Error })
            });
        }).RequireAuthorization(Policies.Viewer);
    }
}
