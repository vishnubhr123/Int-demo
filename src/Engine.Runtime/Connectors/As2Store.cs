using Engine.Data;
namespace Engine.Runtime.Connectors;
/// <summary>Makes the receipt store available to AS2 destinations when the server starts.</summary>
public sealed class As2StoreInit(IAs2ReceiptStore store) : Microsoft.Extensions.Hosting.IHostedService
{
    public Task StartAsync(CancellationToken ct) { As2Receipts.Store = store; return Task.CompletedTask; }
    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;
}
/// <summary>The database store for AS2 receipts.</summary>
public sealed class As2ReceiptStore(As2ReceiptRepo repo) : IAs2ReceiptStore
{
    public Task SaveAsync(As2ReceiptRecord r, CancellationToken ct) => repo.SaveAsync(new As2ReceiptRow
    {
        TenantId = r.TenantId, ChannelId = r.ChannelId, Direction = r.Direction, MessageId = r.MessageId, As2MessageId = r.As2MessageId,
        Partner = r.Partner, Mic = r.Mic, MicAlg = r.MicAlg, Status = r.Status, Detail = r.Detail, Mdn = r.Mdn
    }, ct);

    public async Task<As2ReceiptRecord?> FindOutgoingAsync(Guid tenantId, string as2MessageId, CancellationToken ct)
    {
        var r = await repo.FindAsync(tenantId, "out", as2MessageId, ct);
        return r is null ? null : new As2ReceiptRecord(r.TenantId, r.ChannelId, r.Direction, r.MessageId, r.As2MessageId, r.Partner, r.Mic, r.MicAlg, r.Status, r.Detail, r.Mdn);
    }
}
