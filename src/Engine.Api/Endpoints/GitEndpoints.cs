using System.Text.Json;
using Engine.Api.Auth;
using Engine.Api.DevEx;
using Engine.Core;
using Engine.Data;
namespace Engine.Api.Endpoints;

public sealed record GitSettingsRequest(bool Enabled, string? RemoteUrl, string? Branch, string? DeployKey, string? HttpToken);

/// <summary>Git-backed configuration: settings, commit now, history, drift between the running configuration and the repository.</summary>
public static class GitEndpoints
{
    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/git").RequireAuthorization(Policies.Admin);

        g.MapGet("", async (HttpContext http, GitStateRepo repo, SecretProtector protector, CancellationToken ct) =>
        {
            var st = await repo.GetAsync(http.TenantId(), ct);
            var secret = st.Secret.Length > 0 && protector.Unprotect(st.Secret) is { } j ? JsonSerializer.Deserialize<GitSecret>(j) : null;
            return Results.Ok(new
            {
                st.Enabled, st.RemoteUrl, st.Branch, st.LastCommit, st.LastError, st.LastSyncAt, st.LastAuditId,
                deployKey = string.IsNullOrEmpty(secret?.DeployKey) ? "" : SecretMasker.Mask,
                httpToken = string.IsNullOrEmpty(secret?.HttpToken) ? "" : SecretMasker.Mask
            });
        });

        g.MapPut("", async (GitSettingsRequest req, HttpContext http, GitStateRepo repo, SecretProtector protector, GitOptions options, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var url = (req.RemoteUrl ?? "").Trim();
            var branch = string.IsNullOrWhiteSpace(req.Branch) ? "main" : req.Branch.Trim();
            if (GitSync.RemoteProblem(url, options.AllowLocalRemotes) is { } bad) return Results.BadRequest(new { error = bad });
            if (!GitSync.ValidBranch(branch)) return Results.BadRequest(new { error = "The branch name is not valid." });
            var old = await repo.GetAsync(tid, ct);
            var oldSecret = old.Secret.Length > 0 && protector.Unprotect(old.Secret) is { } j ? JsonSerializer.Deserialize<GitSecret>(j) ?? new(null, null) : new GitSecret(null, null);
            // the mask (or nothing) keeps what is stored; an empty value removes it
            string? Keep(string? sent, string? stored) => sent is null || sent == SecretMasker.Mask ? stored : sent.Length == 0 ? null : sent;
            var secret = new GitSecret(Keep(req.DeployKey, oldSecret.DeployKey), Keep(req.HttpToken, oldSecret.HttpToken));
            if (secret.DeployKey is { } k && !k.Contains("PRIVATE KEY")) return Results.BadRequest(new { error = "The deploy key must be a private key (-----BEGIN … PRIVATE KEY-----)." });
            var stored = secret.DeployKey is null && secret.HttpToken is null ? "" : protector.Protect(JsonSerializer.Serialize(secret));
            await repo.SaveSettingsAsync(tid, req.Enabled, url, branch, stored, ct);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), req.Enabled && !old.Enabled ? "git.enabled" : "git.settings", "git", tid.ToString(),
                new { req.Enabled, remote = url, branch, deployKey = secret.DeployKey is not null, httpToken = secret.HttpToken is not null }, http.Ip());
            return Results.Ok(new { saved = true });
        });

        g.MapPost("/sync", async (HttpContext http, GitSync git, CancellationToken ct) =>
        {
            for (var i = 0; ; i++)
            {
                try { return Results.Ok(new { commit = await git.SyncAsync(http.TenantId(), true, ct) }); }
                catch (GitBusyException) when (i < 30) { await Task.Delay(500, ct); }
                catch (GitBusyException ex) { return Results.Conflict(new { error = ex.Message }); }
                catch (GitException ex) { return Results.Json(new { error = ex.Message }, statusCode: 502); }
            }
        });

        g.MapGet("/drift", async (HttpContext http, GitSync git, CancellationToken ct) =>
        {
            for (var i = 0; ; i++)
            {
                try { return Results.Ok(await git.DriftAsync(http.TenantId(), ct)); }
                catch (GitBusyException) when (i < 30) { await Task.Delay(500, ct); }
                catch (GitBusyException ex) { return Results.Conflict(new { error = ex.Message }); }
            }
        });

        g.MapGet("/log", async (HttpContext http, GitSync git, int? n, CancellationToken ct) => Results.Ok(await git.LogAsync(http.TenantId(), n ?? 20, ct)));

        g.MapGet("/files", async (HttpContext http, GitSync git, CancellationToken ct) =>
        {
            try { return Results.Ok(new { files = await git.FilesAsync(http.TenantId(), ct) }); }
            catch (GitBusyException ex) { return Results.Conflict(new { error = ex.Message }); }
            catch (GitException ex) { return Results.Json(new { error = ex.Message }, statusCode: 502); }
        });
    }
}
