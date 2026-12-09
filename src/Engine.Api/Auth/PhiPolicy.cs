using System.Collections.Concurrent;
using Dapper;
using Engine.Data;

namespace Engine.Api.Auth;

/// <summary>
/// The View PHI permission. When the tenant switches PHI masking on, users without the permission see healthcare message content,
/// map values and issue values masked. Off by default. The permission is cached for 30 seconds.
/// </summary>
public sealed class PhiPolicy(SettingsRepo settings, Db db)
{
    private readonly ConcurrentDictionary<Guid, (DateTime At, bool Can)> _users = new();
    public void Forget(Guid userId) => _users.TryRemove(userId, out _);

    public async Task<bool> MustMaskAsync(HttpContext http, CancellationToken ct = default)
    {
        if (!(await settings.TenantAsync(http.TenantId(), ct)).MaskPhi) return false;
        if (http.IsSuper()) return false;
        return !await CanViewAsync(http.UserId(), ct);
    }

    public async Task<bool> CanViewAsync(Guid userId, CancellationToken ct = default)
    {
        if (_users.TryGetValue(userId, out var hit) && DateTime.UtcNow - hit.At < TimeSpan.FromSeconds(30)) return hit.Can;
        await using var c = await db.OpenSystemAsync(ct);
        var can = await c.ExecuteScalarAsync<bool?>("select can_view_phi from users where id=@userId", new { userId }) ?? false;
        _users[userId] = (DateTime.UtcNow, can);
        return can;
    }

    public async Task SetAsync(Guid tenantId, Guid userId, bool allowed, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update users set can_view_phi=@allowed where id=@userId", new { userId, allowed });
        Forget(userId);
    }
}
