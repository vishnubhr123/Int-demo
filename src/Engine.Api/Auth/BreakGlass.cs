using System.Collections.Concurrent;
using Engine.Core;
using Engine.Data;

namespace Engine.Api.Auth;

/// <summary>
/// Requests made with break-glass access: the grant must still be active (checked on every request, cached 10 seconds), and every
/// audit entry written during the request is tagged with it. Ended or expired grants get 401.
/// </summary>
public sealed class BreakGlassGate(RequestDelegate next)
{
    private static readonly ConcurrentDictionary<Guid, (DateTime At, bool Active)> Cache = new();
    public static void Forget(Guid grantId) => Cache.TryRemove(grantId, out _);

    public async Task InvokeAsync(HttpContext ctx, BreakGlassRepo repo)
    {
        AuditContext.BreakGlass = null;
        if (Guid.TryParse(ctx.User.FindFirst("bg")?.Value, out var gid))
        {
            if (!Cache.TryGetValue(gid, out var s) || DateTime.UtcNow - s.At > TimeSpan.FromSeconds(10))
            {
                var g = await repo.GetAsync(ctx.TenantId(), gid, ctx.RequestAborted);
                s = (DateTime.UtcNow, g is { Active: true });
                Cache[gid] = s;
            }
            if (!s.Active)
            {
                ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                await ctx.Response.WriteAsJsonAsync(new { code = "break_glass_ended", error = "Break-glass access has ended. Sign in again." });
                return;
            }
            AuditContext.BreakGlass = gid;
        }
        try { await next(ctx); }
        finally { AuditContext.BreakGlass = null; }
    }
}
