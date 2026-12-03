using System.Text.RegularExpressions;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Engine;
namespace Engine.Api.Endpoints;

public sealed record ConfigRequest(string Key, string? Value, bool Secret, string? Description);

/// <summary>Configuration page: values that differ per environment (hosts, folders, passwords), used as {{cfg.KEY}} and configurationMap.</summary>
public static class ConfigEndpoints
{
    private static readonly Regex KeyRx = new(@"^[A-Za-z0-9_.\-]{1,100}$", RegexOptions.Compiled);

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/config").RequireAuthorization(Policies.Viewer);
        g.MapGet("", async (HttpContext http, ConfigRepo repo) =>
            Results.Ok((await repo.ListAsync(http.TenantId())).Select(v => new { v.Key, value = v.Secret ? SecretMasker.Mask : v.Value, v.Secret, v.Description, v.UpdatedBy, v.UpdatedAt })));

        g.MapPut("", async (ConfigRequest req, HttpContext http, ConfigRepo repo, AuditRepo audit) =>
        {
            if (req.Key is null || !KeyRx.IsMatch(req.Key)) return Results.BadRequest(new { error = "Use 1 to 100 letters, digits, dots, dashes or underscores for the name, for example SFTP.host." });
            if ((req.Value?.Length ?? 0) > 20_000) return Results.BadRequest(new { error = "The value is too long." });
            var tid = http.TenantId();
            var value = req.Value ?? "";
            if (value == SecretMasker.Mask)
            {
                var old = (await repo.ListAsync(tid)).FirstOrDefault(v => v.Key.Equals(req.Key, StringComparison.OrdinalIgnoreCase));
                if (old is null) return Results.BadRequest(new { error = "Enter the value." });
                value = old.Value;
            }
            await repo.SetAsync(tid, new ConfigValue { Key = req.Key, Value = value, Secret = req.Secret, Description = req.Description ?? "" }, http.Email());
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "config.set", "config", req.Key, new { req.Secret }, http.Ip());
            return Results.Ok(new { saved = true });
        }).RequireAuthorization(Policies.Admin);

        g.MapDelete("/{key}", async (string key, HttpContext http, ConfigRepo repo, AuditRepo audit) =>
        {
            if (!await repo.DeleteAsync(http.TenantId(), key)) return Results.NotFound();
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "config.deleted", "config", key, new { }, http.Ip());
            return Results.NoContent();
        }).RequireAuthorization(Policies.Admin);

        // connector settings read {{cfg.KEY}} when a channel starts, so running channels are restarted to pick up changes
        g.MapPost("/apply", async (HttpContext http, EngineManager engine, EngineOptions options) =>
        {
            if (!options.RunEngine) return Results.Ok(new { restarted = 0, note = "Channels run on the engine nodes; they pick up new values when they restart." });
            return Results.Ok(new { restarted = await engine.RestartTenantAsync(http.TenantId()) });
        }).RequireAuthorization(Policies.Admin);
    }
}
