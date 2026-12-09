using Engine.Api.Auth;
using Engine.Data;
using Engine.Formats.X12;
using Engine.Formats.X12.Guides;
namespace Engine.Api.Endpoints;
public sealed record GuideValidateRequest(string Content, string? Guide, string? AckKind, Guid? OverlayId = null);
public sealed record OverlayRequest(string Name, string Guide, string? IsaSender, string? IsaReceiver, string? GsSender, string? GsReceiver, string? As2Id, string Content, bool Enabled = true);
public sealed record OverlayCheckRequest(string Guide, string Content);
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
        g.MapGet("/{guide}", (string guide, string? set) =>
            GuideRegistry.Default.Resolve(guide, string.IsNullOrWhiteSpace(set) ? null : set) is { } p
                ? Results.Ok(new { summary = Summary(p, []), codeLists = p.CodeLists.ToDictionary(k => k.Key, k => k.Value.OrderBy(v => v).ToArray()), externalCodeLists = p.ExternalCodeLists, items = p.Items.Select(Tree), rules = p.Rules.Select(r => new { r.Id, r.Path, r.Usage, r.Text }) })
                : Results.NotFound());
        g.MapPost("/validate", async (GuideValidateRequest req, HttpContext http, X12OverlayRepo overlays) =>
        {
            GuideOverlay? chosen = null;
            if (req.OverlayId is { } oid)
            {
                if (await overlays.GetAsync(http.TenantId(), oid) is not { } row) return Results.NotFound(new { error = "Overlay not found." });
                chosen = GuideOverlays.Parse(row.Content, row.Name);
            }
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
                    var pack = guide == "auto" ? GuideRegistry.Default.ForTransaction(t.SetId, t.St.E(3), gr.Gs.E(8)) : GuideRegistry.Default.Resolve(guide, t.SetId);
                    if (pack is null) return null;
                    if (chosen is not null && chosen.Guide == pack.Guide) { used.Add(pack.Id + " with the partner overlay"); return GuideOverlays.Apply(pack, chosen); }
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

        // ---------- partner overlays: a payer's or partner's companion guide on top of a shipped guide ----------
        var o = app.MapGroup("/api/x12/overlays").RequireAuthorization(Policies.Viewer);
        o.MapGet("", async (HttpContext http, X12OverlayRepo repo) => Results.Ok(await repo.ListAsync(http.TenantId())));
        o.MapGet("/{id:guid}", async (Guid id, HttpContext http, X12OverlayRepo repo) =>
            await repo.GetAsync(http.TenantId(), id) is { } row ? Results.Ok(new { overlay = row, versions = await repo.VersionsAsync(http.TenantId(), id) }) : Results.NotFound());
        o.MapPost("/check", (OverlayCheckRequest req) => Results.Ok(Check(req.Guide, req.Content) is { } bad ? new { ok = false, problems = bad } : new { ok = true, problems = new List<string>() }));
        o.MapPost("", (OverlayRequest req, HttpContext http, X12OverlayRepo repo, AuditRepo audit) => Save(Guid.Empty, req, http, repo, audit)).RequireAuthorization(Policies.Admin);
        o.MapPut("/{id:guid}", async (Guid id, OverlayRequest req, HttpContext http, X12OverlayRepo repo, AuditRepo audit) =>
            await repo.GetAsync(http.TenantId(), id) is null ? Results.NotFound() : await Save(id, req, http, repo, audit)).RequireAuthorization(Policies.Admin);
        o.MapDelete("/{id:guid}", async (Guid id, HttpContext http, X12OverlayRepo repo, AuditRepo audit) =>
        {
            if (!await repo.DeleteAsync(http.TenantId(), id)) return Results.NotFound();
            Engine.Runtime.Engine.X12OverlayCache.Invalidate(http.TenantId());
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "x12.overlay.deleted", "x12-overlay", id.ToString(), null, http.Ip());
            return Results.NoContent();
        }).RequireAuthorization(Policies.Admin);
    }

    /// <summary>Null when the overlay parses and only tightens every pack of the guide; otherwise what is wrong.</summary>
    private static List<string>? Check(string guide, string content)
    {
        guide = (guide ?? "").Trim();
        var packs = GuideRegistry.Default.All.Where(p => p.Guide == guide && p.Status == "active").ToList();
        if (packs.Count == 0) return [$"There is no implementation guide {guide}."];
        GuideOverlay overlay;
        try { overlay = GuideOverlays.Parse(content ?? ""); }
        catch (RulePackException ex) { return [$"{ex.JsonPath}: {ex.Reason}"]; }
        if (overlay.Guide != guide) return [$"The overlay names guide {overlay.Guide}, but it is saved for {guide}."];
        var problems = new List<string>();
        var sets = packs.Select(q => q.Set).Distinct().Count();
        foreach (var p in packs.GroupBy(p => p.Set).Select(g => g.OrderByDescending(x => x.Version, Comparer<string>.Create(GuideRegistry.CompareVersions)).First()))
        {
            try { GuideOverlays.Apply(p, overlay); }
            catch (OverlayException ex) { problems.AddRange(ex.Problems.Select(x => sets > 1 ? $"{p.Set}: {x}" : x)); }
        }
        return problems.Count > 0 ? problems.Distinct().ToList() : null;
    }

    private static async Task<IResult> Save(Guid id, OverlayRequest req, HttpContext http, X12OverlayRepo repo, AuditRepo audit)
    {
        if (string.IsNullOrWhiteSpace(req.Name) || req.Name.Length > 100) return Results.BadRequest(new { error = "Name is required (max 100 characters)." });
        if ((req.Content ?? "").Length > 500_000) return Results.BadRequest(new { error = "The overlay is larger than 500 KB." });
        var partner = new OverlayPartner { IsaSender = T(req.IsaSender), IsaReceiver = T(req.IsaReceiver), GsSender = T(req.GsSender), GsReceiver = T(req.GsReceiver), As2Id = T(req.As2Id) };
        if (partner.IsEmpty) return Results.BadRequest(new { error = "Say which partner the overlay is for: ISA sender or receiver, GS sender or receiver, or AS2 id." });
        if (Check(req.Guide ?? "", req.Content ?? "") is { } bad) return Results.BadRequest(new { error = "The overlay cannot be saved: " + string.Join(" ", bad), problems = bad });
        var row = await repo.SaveAsync(http.TenantId(), new X12OverlayRow
        {
            Id = id, Name = req.Name.Trim(), Guide = req.Guide!.Trim(), IsaSender = partner.IsaSender, IsaReceiver = partner.IsaReceiver,
            GsSender = partner.GsSender, GsReceiver = partner.GsReceiver, As2Id = partner.As2Id, Content = req.Content!, Enabled = req.Enabled
        }, http.Email());
        Engine.Runtime.Engine.X12OverlayCache.Invalidate(http.TenantId());
        await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), id == Guid.Empty ? "x12.overlay.created" : "x12.overlay.updated", "x12-overlay", row.Id.ToString(), new { row.Name, row.Guide, row.Version }, http.Ip());
        return id == Guid.Empty ? Results.Created($"/api/x12/overlays/{row.Id}", row) : Results.Ok(row);
    }
    private static string T(string? s) => (s ?? "").Trim();
}
