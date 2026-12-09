using System.IO.Compression;
using System.Text;
using Engine.Api.Auth;
using Engine.Api.DevEx;
using Engine.Data;
namespace Engine.Api.Endpoints;

public sealed record WorkspaceFilesRequest(Dictionary<string, string>? Files, string? PlanHash, string? Source);

/// <summary>Configuration as a folder of JSON files: export, preview an import (dry run), apply it all-or-nothing, roll back.</summary>
public static class WorkspaceEndpoints
{
    public const long MaxBytes = 50L * 1024 * 1024;

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/workspace").RequireAuthorization(Policies.Editor);

        g.MapGet("/export", async (HttpContext http, WorkspaceService ws, AuditRepo audit, CancellationToken ct) =>
        {
            var files = await ws.ExportAsync(http.TenantId(), ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "workspace.exported", "tenant", http.TenantId().ToString(), new { files = files.Count }, http.Ip());
            return Results.Ok(new { format = "nexbridge-workspace", version = 1, files });
        });

        // the same files as a zip, for the browser
        g.MapGet("/export.zip", async (HttpContext http, WorkspaceService ws, AuditRepo audit, CancellationToken ct) =>
        {
            var files = await ws.ExportAsync(http.TenantId(), ct);
            using var ms = new MemoryStream();
            using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, true))
                foreach (var (path, content) in files)
                {
                    var e = zip.CreateEntry(path, CompressionLevel.Optimal);
                    e.LastWriteTime = new DateTimeOffset(2000, 1, 1, 0, 0, 0, TimeSpan.Zero);   // same files, same zip
                    await using var w = e.Open();
                    await w.WriteAsync(Encoding.UTF8.GetBytes(content), ct);
                }
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "workspace.exported", "tenant", http.TenantId().ToString(), new { files = files.Count, zip = true }, http.Ip());
            return Results.File(ms.ToArray(), "application/zip", "nexbridge-workspace.zip");
        });

        g.MapPost("/plan", async (WorkspaceFilesRequest req, HttpContext http, WorkspaceService ws, CancellationToken ct) =>
        {
            if (Check(req) is { } bad) return bad;
            return Results.Ok(await ws.PlanAsync(http.TenantId(), req.Files!, http.IsSuper(), ct));
        });

        // a zip (as exported) to files, so the browser can upload the folder it downloaded
        g.MapPost("/unzip", async (HttpRequest req, CancellationToken ct) =>
        {
            if (req.ContentLength > MaxBytes) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
            using var ms = new MemoryStream();
            await req.Body.CopyToAsync(ms, ct);
            try
            {
                using var zip = new ZipArchive(ms, ZipArchiveMode.Read);
                var files = new SortedDictionary<string, string>(StringComparer.Ordinal);
                long total = 0;
                foreach (var e in zip.Entries.Where(e => e.FullName.EndsWith(".json", StringComparison.OrdinalIgnoreCase)))
                {
                    total += e.Length;
                    if (total > MaxBytes || files.Count >= 5000) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
                    using var r = new StreamReader(e.Open(), Encoding.UTF8);
                    files[e.FullName.Replace('\\', '/')] = await r.ReadToEndAsync(ct);
                }
                return Results.Ok(new { files });
            }
            catch (InvalidDataException) { return Results.BadRequest(new { error = "This is not a zip file." }); }
        });

        g.MapPost("/apply", async (WorkspaceFilesRequest req, HttpContext http, WorkspaceService ws, AuditRepo audit, CancellationToken ct) =>
        {
            if (Check(req) is { } bad) return bad;
            var source = string.IsNullOrWhiteSpace(req.Source) ? "import" : req.Source.Trim()[..Math.Min(req.Source.Trim().Length, 200)];
            try
            {
                var (plan, res) = await ws.ApplyAsync(http.TenantId(), req.Files!, req.PlanHash, source, http.Email(), http.IsSuper(), ct);
                await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "workspace.applied", "workspace", res.ApplyId?.ToString() ?? "", new { source, res.Applied, changes = plan.Items.Where(i => i.Action != "same").Select(i => $"{i.Action} {i.Kind} {i.Name}") }, http.Ip());
                return Results.Ok(new { applyId = res.ApplyId, applied = res.Applied, deployErrors = res.DeployErrors, plan });
            }
            catch (WsRefusedException ex) { return Results.Json(new { error = ex.Message, plan = ex.Plan }, statusCode: ex.Status); }
        }).RequireAuthorization(Policies.Admin);

        g.MapGet("/applies", async (HttpContext http, WorkspaceRepo repo, CancellationToken ct) =>
            Results.Ok((await repo.AppliesAsync(http.TenantId(), 50, ct)).Select(a => new { a.Id, a.Source, a.AppliedBy, a.AppliedAt, items = System.Text.Json.JsonDocument.Parse(a.Items).RootElement, a.RolledBackAt, a.RolledBackBy })));

        g.MapPost("/applies/{id:guid}/rollback", async (Guid id, HttpContext http, WorkspaceService ws, AuditRepo audit, CancellationToken ct) =>
        {
            var (done, errors) = await ws.RollbackAsync(http.TenantId(), id, http.Email(), ct);
            if (!done) return Results.NotFound(new { error = "Nothing to roll back (unknown, or rolled back already)." });
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "workspace.rolled_back", "workspace", id.ToString(), null, http.Ip());
            return Results.Ok(new { rolledBack = true, deployErrors = errors });
        }).RequireAuthorization(Policies.Admin);
    }

    private static IResult? Check(WorkspaceFilesRequest req)
    {
        if (req.Files is null || req.Files.Count == 0) return Results.BadRequest(new { error = "Send the files (path → content)." });
        if (req.Files.Count > 5000) return Results.BadRequest(new { error = "At most 5000 files." });
        if (req.Files.Sum(f => (long)(f.Value?.Length ?? 0)) > MaxBytes) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
        return null;
    }
}
