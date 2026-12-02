using System.Collections.Concurrent;
using System.Text;
using Engine.Data;

namespace Engine.Runtime.Engine;

/// <summary>The tenant's shared JavaScript functions (the "code library"), made available to every JavaScript step. Cached for a few seconds.</summary>
public sealed class TemplateLibrary(CodeTemplateRepo repo)
{
    private readonly ConcurrentDictionary<Guid, (DateTime At, string Code)> _cache = new();
    private static readonly TimeSpan Ttl = TimeSpan.FromSeconds(5);

    public async Task<string> GetAsync(Guid tenantId, CancellationToken ct)
    {
        if (_cache.TryGetValue(tenantId, out var hit) && DateTime.UtcNow - hit.At < Ttl) return hit.Code;
        var sb = new StringBuilder();
        foreach (var t in (await repo.ListAsync(tenantId, ct)).Where(t => t.Enabled))
            sb.Append("// ---- library: ").Append(t.Name).Append(" ----\n").Append(t.Code).Append('\n');
        var code = sb.ToString();
        _cache[tenantId] = (DateTime.UtcNow, code);
        return code;
    }

    public void Invalidate(Guid tenantId) => _cache.TryRemove(tenantId, out _);
}