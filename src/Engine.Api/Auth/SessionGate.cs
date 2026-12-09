using System.Collections.Concurrent;
using Dapper;
using Engine.Data;
using Microsoft.AspNetCore.Authentication.JwtBearer;

namespace Engine.Api.Auth;

/// <summary>
/// Ends sign-in sessions: a token is refused when its user is disabled (by an administrator or by SCIM) or when it was issued before the
/// user's sessions were ended. The user's state is cached for 30 seconds, so a change reaches every server within that time.
/// </summary>
public static class SessionGate
{
    private sealed class State { public bool Enabled { get; set; } public DateTime? After { get; set; } }
    public static readonly TimeSpan CacheFor = TimeSpan.FromSeconds(30);
    private static readonly ConcurrentDictionary<Guid, (DateTime At, bool Enabled, DateTime? After)> Cache = new();

    /// <summary>Forgets the cached state, so this server notices a change at once.</summary>
    public static void Forget(Guid userId) => Cache.TryRemove(userId, out _);

    public static async Task ValidateAsync(TokenValidatedContext ctx)
    {
        if (!Guid.TryParse(ctx.Principal?.FindFirst("uid")?.Value, out var uid)) { ctx.Fail("Not a sign-in token."); return; }
        if (!Cache.TryGetValue(uid, out var s) || DateTime.UtcNow - s.At > CacheFor)
        {
            await using var c = await ctx.HttpContext.RequestServices.GetRequiredService<Db>().OpenSystemAsync(ctx.HttpContext.RequestAborted);
            var row = await c.QuerySingleOrDefaultAsync<State>("select enabled, sessions_valid_after as after from users where id=@uid", new { uid });
            s = (DateTime.UtcNow, row?.Enabled ?? false, row?.After);
            Cache[uid] = s;
        }
        if (!s.Enabled) { ctx.Fail("This account is disabled."); return; }
        if (s.After is { } after && ctx.SecurityToken.ValidFrom < after) ctx.Fail("This session has ended. Please sign in again.");
    }
}
