using System.Collections.Concurrent;
using Engine.Data;
using Engine.Mapping;

namespace Engine.Runtime.Engine;

/// <summary>Loads the published version of a mapping. Short cache so a new publish reaches running channels within seconds.</summary>
public sealed class MappingResolver(MappingRepo repo)
{
    private readonly ConcurrentDictionary<(Guid Tenant, Guid Id), (DateTime At, int Rev, MappingDef Def)> _cache = new();
    private static readonly TimeSpan Ttl = TimeSpan.FromSeconds(5);

    public async Task<(MappingDef Def, int Revision)> GetPublishedAsync(Guid tenantId, Guid mappingId, CancellationToken ct)
    {
        if (_cache.TryGetValue((tenantId, mappingId), out var hit) && DateTime.UtcNow - hit.At < Ttl) return (hit.Def, hit.Rev);
        var row = await repo.GetAsync(tenantId, mappingId, ct) ?? throw new InvalidOperationException($"Mapping {mappingId} does not exist.");
        if (row.PublishedDefinition is null) throw new InvalidOperationException($"Mapping \"{row.Name}\" is not published yet.");
        var def = MappingDef.FromJson(row.PublishedDefinition);
        _cache[(tenantId, mappingId)] = (DateTime.UtcNow, row.PublishedRevision ?? 0, def);
        return (def, row.PublishedRevision ?? 0);
    }

    public void Invalidate(Guid tenantId, Guid mappingId) => _cache.TryRemove((tenantId, mappingId), out _);
}
