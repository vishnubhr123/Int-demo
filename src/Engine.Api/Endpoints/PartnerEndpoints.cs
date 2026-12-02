using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Api.Auth;
using Engine.Data;
using Engine.Mapping;
using Npgsql;
namespace Engine.Api.Endpoints;

public sealed class PartnerField
{
    /// <summary>Business name shared by every partner, for example "SKU" or "Quantity".</summary>
    public string Key { get; set; } = "";
    public string? Label { get; set; }
    /// <summary>Where this partner keeps it, in the path form the Mapping Studio shows.</summary>
    public string Path { get; set; } = "";
}
public sealed record PartnerRequest(string Name, string Format, FormatOptions? Options, string? IdentifyPath, string? IdentifyValue, List<PartnerField>? Fields, string? Sample);
public sealed record DetectRequest(string Text);
public sealed record BuildRequest(Guid FromId, Guid ToId);
public sealed record ConvertRequest(string Text, Guid ToId, Guid? FromId);

public static class PartnerEndpoints
{
    private static readonly JsonSerializerOptions J = MappingDef.Json;

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/partners").RequireAuthorization(Policies.Viewer);

        g.MapGet("", async (HttpContext http, PartnerRepo repo) => Results.Ok((await repo.ListAsync(http.TenantId())).Select(ToDto)));
        g.MapGet("/{id:guid}", async (Guid id, HttpContext http, PartnerRepo repo) =>
            await repo.GetAsync(http.TenantId(), id) is { } p ? Results.Ok(ToDto(p)) : Results.NotFound());

        g.MapPost("", (PartnerRequest req, HttpContext http, PartnerRepo repo, AuditRepo audit) => Save(Guid.Empty, req, http, repo, audit)).RequireAuthorization(Policies.Editor);
        g.MapPut("/{id:guid}", (Guid id, PartnerRequest req, HttpContext http, PartnerRepo repo, AuditRepo audit) => Save(id, req, http, repo, audit)).RequireAuthorization(Policies.Editor);
        g.MapDelete("/{id:guid}", async (Guid id, HttpContext http, PartnerRepo repo, AuditRepo audit) =>
        {
            if (!await repo.DeleteAsync(http.TenantId(), id)) return Results.NotFound();
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "partner.deleted", "partner", id.ToString(), new { }, http.Ip());
            return Results.NoContent();
        }).RequireAuthorization(Policies.Editor);

        // Which partner sent this file, and what does each business field hold in it?
        g.MapPost("/detect", async (DetectRequest req, HttpContext http, PartnerRepo repo) =>
        {
            if (string.IsNullOrWhiteSpace(req.Text)) return Results.BadRequest(new { error = "Paste or upload a file first." });
            return Results.Ok(new { matches = Detect(await repo.ListAsync(http.TenantId()), req.Text).Select(m => new { id = m.P.Id, name = m.P.Name, format = m.P.Format, values = m.Values }) });
        });

        // Build a draft mapping that connects every business field both partners have defined.
        g.MapPost("/build-mapping", async (BuildRequest req, HttpContext http, PartnerRepo repo) =>
        {
            var from = await repo.GetAsync(http.TenantId(), req.FromId); var to = await repo.GetAsync(http.TenantId(), req.ToId);
            if (from is null || to is null) return Results.NotFound();
            var b = Build(from, to);
            return Results.Ok(new { name = $"{from.Name} to {to.Name}", description = $"{from.Name} ({from.Format.ToUpperInvariant()}) to {to.Name} ({to.Format.ToUpperInvariant()})", definition = b.Def, linked = b.Linked, notInSender = b.NotInSender, notInReceiver = b.NotInReceiver });
        }).RequireAuthorization(Policies.Editor);

        // Pick up a file: recognise who sent it, convert it for the chosen receiver. Nothing is stored.
        g.MapPost("/convert", async (ConvertRequest req, HttpContext http, PartnerRepo repo, CancellationToken ct) =>
        {
            var all = await repo.ListAsync(http.TenantId());
            var to = all.FirstOrDefault(p => p.Id == req.ToId);
            if (to is null) return Results.NotFound();
            var from = req.FromId is { } fid ? all.FirstOrDefault(p => p.Id == fid) : Detect(all, req.Text ?? "").Select(m => m.P).FirstOrDefault(p => p.Id != to.Id);
            if (from is null) return Results.BadRequest(new { error = "This file does not match any partner. Add the partner, or choose who sent it." });
            var b = Build(from, to);
            if (b.Linked.Count == 0) return Results.BadRequest(new { error = $"{from.Name} and {to.Name} have no business field in common yet." });
            try
            {
                var counter = 0;
                var r = await Task.Run(() => MappingEngine.Run(b.Def, req.Text ?? "", new MappingRunOptions { NextControl = () => ++counter }), ct);
                return Results.Ok(new { from = from.Name, to = to.Name, output = r.Output, linked = b.Linked.Count, warnings = r.Warnings });
            }
            catch (Exception ex) { return Results.BadRequest(new { error = ex.Message }); }
        }).RequireAuthorization(Policies.Editor);
    }

    private static async Task<IResult> Save(Guid id, PartnerRequest req, HttpContext http, PartnerRepo repo, AuditRepo audit)
    {
        if (string.IsNullOrWhiteSpace(req.Name) || req.Name.Trim().Length > 100) return Results.BadRequest(new { error = "Partner name is required (max 100 characters)." });
        if (!FormatIO.Supported.Contains((req.Format ?? "").ToLowerInvariant())) return Results.BadRequest(new { error = "Choose a file format." });
        var fields = (req.Fields ?? []).Where(f => !string.IsNullOrWhiteSpace(f.Key) && !string.IsNullOrWhiteSpace(f.Path)).ToList();
        if (fields.GroupBy(f => f.Key.Trim(), StringComparer.OrdinalIgnoreCase).Any(x => x.Count() > 1)) return Results.BadRequest(new { error = "Each business field can appear only once per partner." });
        if ((req.Sample?.Length ?? 0) > 2_000_000) return Results.BadRequest(new { error = "Sample is too large (2 MB max)." });
        var tid = http.TenantId();
        var row = new PartnerRow
        {
            Name = req.Name.Trim(), Format = req.Format!.ToLowerInvariant(), Options = JsonSerializer.Serialize(req.Options ?? new FormatOptions(), J),
            IdentifyPath = req.IdentifyPath?.Trim() ?? "", IdentifyValue = req.IdentifyValue?.Trim() ?? "",
            Fields = JsonSerializer.Serialize(fields.Select(f => new PartnerField { Key = f.Key.Trim(), Label = f.Label, Path = f.Path.Trim() }), J), Sample = req.Sample ?? ""
        };
        try
        {
            var saved = await repo.SaveAsync(tid, id, row, http.Email());
            await audit.WriteAsync(tid, http.UserId(), http.Email(), id == Guid.Empty ? "partner.created" : "partner.updated", "partner", saved.Id.ToString(), new { saved.Name }, http.Ip());
            return id == Guid.Empty ? Results.Created($"/api/partners/{saved.Id}", ToDto(saved)) : Results.Ok(ToDto(saved));
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation) { return Results.Conflict(new { error = "A partner with this name already exists." }); }
    }

    private static object ToDto(PartnerRow p) => new
    {
        p.Id, p.Name, p.Format, options = JsonSerializer.Deserialize<FormatOptions>(p.Options, J) ?? new FormatOptions(), p.IdentifyPath, p.IdentifyValue,
        fields = JsonSerializer.Deserialize<List<PartnerField>>(p.Fields, J) ?? [], p.Sample, p.UpdatedBy, p.UpdatedAt
    };
    private static List<PartnerField> FieldsOf(PartnerRow p) => JsonSerializer.Deserialize<List<PartnerField>>(p.Fields, J) ?? [];

    private static List<(PartnerRow P, Dictionary<string, string?> Values)> Detect(List<PartnerRow> all, string text)
    {
        var found = new List<(PartnerRow, Dictionary<string, string?>)>();
        foreach (var p in all.Where(p => p.IdentifyPath != "" && p.IdentifyValue != ""))
        {
            try
            {
                var opts = JsonSerializer.Deserialize<FormatOptions>(p.Options, J) ?? new FormatOptions();
                var docs = FormatIO.Parse(p.Format, text, opts);
                if (docs.Count == 0) continue;
                var ctx = Ctx.ForRoot(docs[0]);
                if (!string.Equals(PathEval.FirstScalar(ctx, p.IdentifyPath.Replace("[]", ""))?.Trim(), p.IdentifyValue.Trim(), StringComparison.OrdinalIgnoreCase)) continue;
                found.Add((p, FieldsOf(p).ToDictionary(f => f.Key, f => PathEval.FirstScalar(ctx, f.Path.Replace("[]", ""))?.Trim(), StringComparer.OrdinalIgnoreCase)));
            }
            catch { /* not this partner's format */ }
        }
        return found;
    }

    private sealed record Built(MappingDef Def, List<object> Linked, List<string> NotInSender, List<string> NotInReceiver);

    private static Built Build(PartnerRow from, PartnerRow to)
    {
        var def = new MappingDef
        {
            SourceFormat = from.Format, TargetFormat = to.Format,
            Source = JsonSerializer.Deserialize<FormatOptions>(from.Options, J) ?? new FormatOptions(),
            Target = JsonSerializer.Deserialize<FormatOptions>(to.Options, J) ?? new FormatOptions(),
            SourceSample = from.Sample == "" ? null : from.Sample, TargetSample = to.Sample == "" ? null : to.Sample
        };
        var f = FieldsOf(from); var t = FieldsOf(to);
        var pairs = new List<(string, string, List<Step>?)>(); var linked = new List<object>();
        foreach (var s in f)
        {
            var d = t.FirstOrDefault(x => string.Equals(x.Key, s.Key, StringComparison.OrdinalIgnoreCase));
            if (d is null) continue;
            var tp = to.Format is "x12" or "edifact" && d.Path.StartsWith("body.") ? d.Path[5..] : d.Path;   // X12 writers take paths below "body"
            pairs.Add((s.Path, tp, null));
            linked.Add(new { key = s.Key, source = s.Path, target = d.Path });
        }
        def = MappingOps.AddMany(def, pairs);
        return new Built(def, linked,
            t.Where(x => !f.Any(y => string.Equals(y.Key, x.Key, StringComparison.OrdinalIgnoreCase))).Select(x => x.Key).ToList(),
            f.Where(x => !t.Any(y => string.Equals(y.Key, x.Key, StringComparison.OrdinalIgnoreCase))).Select(x => x.Key).ToList());
    }
}
