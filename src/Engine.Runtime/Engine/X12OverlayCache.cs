using System.Collections.Concurrent;
using Engine.Data;
using Engine.Formats.X12.Guides;
namespace Engine.Runtime.Engine;
/// <summary>
/// The tenant's partner overlays, read from the database at most every 15 seconds (saving one clears the cache on this
/// server), parsed and compiled once per overlay version and pack.
/// </summary>
public static class X12OverlayCache
{
    public static X12OverlayRepo? Repo { get; set; }
    public sealed record Entry(X12OverlayRow Row, GuideOverlay? Overlay, OverlayPartner Partner, string? Error);
    private static readonly ConcurrentDictionary<Guid, (DateTime At, List<Entry> Items)> ByTenant = new();
    private static readonly ConcurrentDictionary<string, (CompiledGuide? Guide, string? Error)> Compiled = new(StringComparer.Ordinal);
    public static void Invalidate(Guid tenantId) => ByTenant.TryRemove(tenantId, out _);
    public static async Task<List<Entry>> ForTenantAsync(Guid tenantId, CancellationToken ct)
    {
        if (Repo is null) return [];
        if (ByTenant.TryGetValue(tenantId, out var hit) && DateTime.UtcNow - hit.At < TimeSpan.FromSeconds(15)) return hit.Items;
        var list = new List<Entry>();
        foreach (var r in (await Repo.ListAsync(tenantId, ct)).Where(r => r.Enabled))
        {
            var partner = new OverlayPartner { IsaSender = r.IsaSender, IsaReceiver = r.IsaReceiver, GsSender = r.GsSender, GsReceiver = r.GsReceiver, As2Id = r.As2Id };
            try { list.Add(new Entry(r, GuideOverlays.Parse(r.Content, r.Name), partner, null)); }
            catch (RulePackException ex) { list.Add(new Entry(r, null, partner, ex.Message)); }
        }
        ByTenant[tenantId] = (DateTime.UtcNow, list);
        return list;
    }
    /// <summary>The pack with the overlay applied; null with a reason when the overlay no longer fits the pack.</summary>
    public static (CompiledGuide? Guide, string? Error) Compile(RulePack pack, Entry e)
    {
        if (e.Overlay is null) return (null, e.Error);
        return Compiled.GetOrAdd($"{e.Row.Id}:{e.Row.Version}:{pack.Set}:{pack.Id}", _ =>
        {
            try { return (GuideOverlays.Apply(pack, e.Overlay), null); }
            catch (OverlayException ex) { return (null, ex.Message); }
        });
    }
}
/// <summary>Gives the cache its repository when the server starts.</summary>
public sealed class X12OverlayInit(X12OverlayRepo repo) : Microsoft.Extensions.Hosting.IHostedService
{
    public Task StartAsync(CancellationToken ct) { X12OverlayCache.Repo = repo; return Task.CompletedTask; }
    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;
}
