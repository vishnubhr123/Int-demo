using System.Collections.Concurrent;
using Engine.Data;
using Microsoft.Extensions.Hosting;
namespace Engine.Runtime.Portal;
/// <summary>
/// Which trading partner a new message belongs to (partner portal): the uploading partner, the AS2 id, or the X12
/// ISA06/ISA08 and GS02/GS03 ids. A message matches at most one partner; unmatched messages have none and are never
/// shown in the portal. Partners are read every 15 seconds.
/// </summary>
public static class PartnerDirectory
{
    public static PortalPartnerRepo? Repo { get; set; }
    private static (DateTime At, Dictionary<Guid, List<PortalPartnerRow>> ByTenant) _cache = (DateTime.MinValue, new());
    private static readonly SemaphoreSlim Lock = new(1, 1);
    public static void Forget() => _cache = (DateTime.MinValue, _cache.ByTenant);
    private static async Task<List<PortalPartnerRow>> ForTenantAsync(Guid tenantId, CancellationToken ct)
    {
        if (Repo is null) return [];
        if (DateTime.UtcNow - _cache.At > TimeSpan.FromSeconds(15))
        {
            await Lock.WaitAsync(ct);
            try
            {
                if (DateTime.UtcNow - _cache.At > TimeSpan.FromSeconds(15))
                    _cache = (DateTime.UtcNow, (await Repo.AllTenantsAsync(ct)).GroupBy(p => p.TenantId).ToDictionary(g => g.Key, g => g.ToList()));
            }
            finally { Lock.Release(); }
        }
        return _cache.ByTenant.GetValueOrDefault(tenantId) ?? [];
    }
    public static async Task<Guid?> RecognizeAsync(Guid tenantId, IReadOnlyDictionary<string, string> sourceMap, string content, CancellationToken ct)
    {
        var partners = await ForTenantAsync(tenantId, ct);
        if (partners.Count == 0) return null;
        if (sourceMap.TryGetValue("partnerId", out var pid) && Guid.TryParse(pid, out var g) && partners.Any(p => p.Id == g)) return g;
        if (sourceMap.TryGetValue("as2From", out var as2) && as2.Length > 0)
            if (partners.FirstOrDefault(p => p.As2Ids.Contains(as2, StringComparer.OrdinalIgnoreCase)) is { } a) return a.Id;
        var (isa06, isa08, gs02, gs03) = X12Ids(content);
        if (isa06.Length + gs02.Length == 0) return null;
        bool Has(string[] ids, string v) => v.Length > 0 && ids.Contains(v, StringComparer.OrdinalIgnoreCase);
        return partners.FirstOrDefault(p => Has(p.IsaIds, isa06) || Has(p.IsaIds, isa08) || Has(p.GsIds, gs02) || Has(p.GsIds, gs03))?.Id;
    }
    /// <summary>ISA06, ISA08, GS02, GS03 of an X12 file (trimmed), or empty strings.</summary>
    public static (string Isa06, string Isa08, string Gs02, string Gs03) X12Ids(string content)
    {
        var t = content.AsSpan().TrimStart();
        if (t.Length < 106 || !t.StartsWith("ISA")) return ("", "", "", "");
        var sep = t[3];
        var isa = t[..Math.Min(t.Length, 110)].ToString().Split(sep);
        var gsAt = content.IndexOf("GS" + sep, StringComparison.Ordinal);
        string[] gs = gsAt < 0 ? [] : content[gsAt..Math.Min(content.Length, gsAt + 200)].Split(sep);
        static string E(string[] a, int i) => i < a.Length ? a[i].Trim() : "";
        return (E(isa, 6), E(isa, 8), E(gs, 2), E(gs, 3));
    }
}
public sealed class PartnerDirectoryInit(PortalPartnerRepo repo) : IHostedService
{
    public Task StartAsync(CancellationToken ct) { PartnerDirectory.Repo = repo; return Task.CompletedTask; }
    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;
}
