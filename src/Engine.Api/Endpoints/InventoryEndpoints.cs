using Engine.Api.Auth;
using Engine.Data;
using Engine.Runtime.Migration;
namespace Engine.Api.Endpoints;

/// <summary>Interface inventory: Mirth inventory workbooks imported per server (node), searchable, with the migration status of each interface.</summary>
public static class InventoryEndpoints
{
    public const long MaxBytes = 30L * 1024 * 1024;

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/inventory").RequireAuthorization(Policies.Viewer);

        g.MapPost("/import", async (HttpRequest req, HttpContext http, InventoryRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            if (!req.HasFormContentType) return Results.BadRequest(new { error = "Send the workbooks as a form upload." });
            if (req.ContentLength > MaxBytes) return Results.BadRequest(new { error = "The files are larger than 30 MB together." });
            var form = await req.ReadFormAsync(ct);
            if (form.Files.Count == 0) return Results.BadRequest(new { error = "Choose one or more inventory workbooks (.xlsx)." });
            var tid = http.TenantId();
            var results = new List<object>();
            foreach (var f in form.Files)
            {
                InventoryParse parsed;
                // a damaged or foreign file can fail in many ways inside the spreadsheet reader; each is reported for that file only
                try
                {
                    await using var s = f.OpenReadStream();
                    using var ms = new MemoryStream();
                    await s.CopyToAsync(ms, ct);
                    ms.Position = 0;
                    parsed = InventoryImporter.Parse(ms, f.FileName);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    results.Add(new { file = f.FileName, error = "This file could not be read as an inventory workbook: " + ex.Message });
                    continue;
                }
                var rows = parsed.Items.Select(Inventory.ToRow).ToList();
                await repo.ReplaceNodeAsync(tid, parsed.Node, rows, http.Email(), ct);
                await audit.WriteAsync(tid, http.UserId(), http.Email(), "inventory.imported", "inventory", parsed.Node,
                    new { file = f.FileName, interfaces = rows.Count, secretsMasked = parsed.SecretsMasked }, http.Ip(), ct);
                results.Add(new { file = f.FileName, node = parsed.Node, interfaces = rows.Count, notes = parsed.Notes });
            }
            return Results.Ok(new { files = results });
        }).RequireAuthorization(Policies.Editor).DisableAntiforgery();

        g.MapGet("", async (string? q, string? partner, string? kind, string? direction, string? node, HttpContext http, InventoryRepo repo, ChannelRepo channels, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var rows = await repo.ListAsync(tid, ct);
            var names = (await channels.ListAsync(tid, ct)).Select(c => c.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var found = Inventory.Search(rows, q, partner, kind, direction, node);
            return Results.Ok(new
            {
                summary = Summary(Inventory.Summarize(rows, names)),
                total = found.Count,
                items = found.Take(1000).Select(r => new
                {
                    r.Node, r.Name, type = r.Kind, r.Direction, r.Role, r.Partner, r.Documents, r.Purpose,
                    migrated = Inventory.IsMigrated(r, names), disabled = Inventory.IsDisabled(r), hardCodedSecret = Inventory.HasHardCodedSecret(r)
                })
            });
        });

        g.MapGet("/item", async (string name, string? node, HttpContext http, InventoryRepo repo, ChannelRepo channels, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var rows = (await repo.FindAsync(tid, name, ct)).Where(r => string.IsNullOrEmpty(node) || r.Node == node).ToList();
            if (rows.Count == 0) return Results.NotFound();
            var names = (await channels.ListAsync(tid, ct)).Select(c => c.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
            return Results.Text(Inventory.Describe(rows[0], Inventory.IsMigrated(rows[0], names)).ToJsonString(), "application/json");
        });

        g.MapDelete("", async (string? node, HttpContext http, InventoryRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var n = await repo.DeleteNodeAsync(tid, string.IsNullOrWhiteSpace(node) ? null : node, ct);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "inventory.deleted", "inventory", node ?? "(all)", new { removed = n }, http.Ip(), ct);
            return Results.Ok(new { removed = n });
        }).RequireAuthorization(Policies.Admin);
    }

    internal static object Summary(InventorySummary s) => new
    {
        s.Interfaces, s.Partners, s.Migrated, s.Disabled, s.HardCodedSecrets, s.ByNode, s.ByKind, s.ByDirection,
        topPartners = s.TopPartners.Select(p => new { partner = p.Partner, count = p.Count })
    };
}
