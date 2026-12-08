using Engine.Api.Auth;
using Engine.Data;
using Engine.Formats.X12;
using Engine.Formats.X12.Guides;
namespace Engine.Api.Endpoints;
public sealed record GuideValidateRequest(string Content, string? Guide, string? AckKind);
/// <summary>Implementation guides: list, detail, and checking a file against one (with the 997/999 it would answer).</summary>
public static class X12GuideEndpoints
{
    private static object Summary(RulePack p, IEnumerable<string> channels) => new
    {
        p.Guide, p.Version, p.Set, p.FunctionalId, p.Title, p.Status, p.Source, p.Covered, p.NotCovered, id = p.Id,
        loops = Count(p.Items, true), segments = Count(p.Items, false), rules = p.Rules.Count, channels
    };
    private static int Count(List<PackItem> items, bool loops) => items.Sum(i => (i.IsLoop == loops ? 1 : 0) + Count(i.Items, loops));
    private static object Tree(PackItem i) => new
    {
        key = i.Key, name = i.Name, kind = i.IsLoop ? "loop" : "segment", usage = i.Usage, i.Min, max = i.Max == int.MaxValue ? "unbounded" : i.Max.ToString(),
        variant = i.Variant?.ToDictionary(k => k.Key, k => k.Value.OrderBy(v => v).ToArray()),
        elements = i.Elements.Select(e => new { e.Pos, e.Sub, e.Ref, e.Name, e.Usage, codes = e.Codes?.OrderBy(c => c).Take(50), e.CodeList, e.Check, pattern = e.Pattern?.ToString() }),
        syntax = i.Syntax, hl = i.Hl is null ? null : new { i.Hl.Level, parents = i.Hl.Parents }, items = i.Items.Select(Tree)
    };

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/x12/guides").RequireAuthorization(Policies.Viewer);
        g.MapGet("", async (HttpContext http, ChannelRepo channels) =>
        {
            var list = await channels.ListAsync(http.TenantId());
            var uses = list.Select(c => (c.Name, Guide: c.ParseConfig().X12?.Guide ?? "")).Where(x => x.Guide.Length > 0).ToList();
            return Results.Ok(GuideRegistry.Default.All.OrderBy(p => p.Set).ThenBy(p => p.Guide).ThenByDescending(p => p.Version, Comparer<string>.Create(GuideRegistry.CompareVersions))
                .Select(p => Summary(p, uses.Where(u => u.Guide == "auto" || u.Guide == p.Guide || u.Guide == p.Id).Select(u => u.Name + (u.Guide == "auto" ? " (automatic)" : "")))));
        });
        g.MapGet("/{guide}", (string guide) =>
            GuideRegistry.Default.Resolve(guide) is { } p
                ? Results.Ok(new { summary = Summary(p, []), codeLists = p.CodeLists.ToDictionary(k => k.Key, k => k.Value.OrderBy(v => v).ToArray()), externalCodeLists = p.ExternalCodeLists, items = p.Items.Select(Tree), rules = p.Rules.Select(r => new { r.Id, r.Path, r.Usage, r.Text }) })
                : Results.NotFound());
        g.MapPost("/validate", (GuideValidateRequest req) =>
        {
            if (string.IsNullOrWhiteSpace(req.Content)) return Results.BadRequest(new { error = "Paste or upload an X12 file." });
            if (req.Content.Length > 20_000_000) return Results.BadRequest(new { error = "The file is larger than 20 MB." });
            List<X12Interchange> ics;
            try { ics = X12Parser.Parse(req.Content); }
            catch (X12ParseException ex) { return Results.Ok(new { ok = false, parseError = ex.Message }); }
            var guide = string.IsNullOrWhiteSpace(req.Guide) ? "auto" : req.Guide.Trim();
            var used = new SortedSet<string>(StringComparer.Ordinal);
            var issues = new List<X12Issue>();
            var acks = new List<string>();
            var n = 1;
            foreach (var ic in ics)
            {
                var v = X12Validator.Validate(ic, X12Schemas.Default);
                IgValidator.Validate(ic, v, (gr, t) =>
                {
                    var pack = guide == "auto" ? GuideRegistry.Default.ForTransaction(t.SetId, t.St.E(3), gr.Gs.E(8)) : GuideRegistry.Default.Resolve(guide) is { } p && p.Set == t.SetId ? p : null;
                    if (pack is null) return null;
                    used.Add(pack.Id);
                    return new CompiledGuide(pack);
                });
                issues.AddRange(v.Issues);
                var kind = req.AckKind is "997" or "999" ? req.AckKind : ic.Groups.Any(x => x.Gs.E(8).StartsWith("005010X", StringComparison.Ordinal)) ? "999" : "997";
                acks.Add(X12Ack.Build(ic, v, X12Schemas.Default, () => n++, new AckOptions { Kind = kind, NewLineAfterSegment = true }));
            }
            return Results.Ok(new
            {
                ok = !issues.Any(i => i.IsError), guides = used,
                transactions = ics.Sum(i => i.Groups.Sum(gr => gr.Transactions.Count)),
                issues = issues.Take(2000).Select(i => new
                {
                    level = i.Level.ToString(), error = i.IsError, i.Code, i.ImplementationCode, i.SetId, i.TransactionControl, i.SegmentId, i.SegmentPosition, i.ElementPosition,
                    i.ComponentPosition, i.ElementRef, i.LoopId, i.LoopPath, i.RuleId, i.Pack, i.Source, i.Message, value = i.BadValue
                }),
                ack = string.Join("\n", acks)
            });
        }).RequireRateLimiting("ingest");
    }
}
