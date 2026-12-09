using Engine.Api.Auth;
using Engine.Data;
namespace Engine.Api.Endpoints;

public sealed record LegalHoldRequest(string Name, string Reason, Guid? ChannelId, Guid? PartnerId, DateTime? From, DateTime? To, string? Search, string? Status);
public sealed record ReleaseHoldRequest(string Reason);

/// <summary>Legal holds: placed and released by administrators with a reason; held messages are kept whatever the retention settings say.</summary>
public static class LegalHoldEndpoints
{
    public const int MaxSearchMessages = 100_000;

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/legal-holds").RequireAuthorization(Policies.Admin);

        g.MapGet("", async (HttpContext http, LegalHoldRepo repo, CancellationToken ct) => Results.Ok(await repo.ListAsync(http.TenantId(), ct)));

        g.MapPost("", async (LegalHoldRequest req, HttpContext http, LegalHoldRepo repo, MessageRepo messages, AuditRepo audit, CancellationToken ct) =>
        {
            var name = (req.Name ?? "").Trim();
            var reason = (req.Reason ?? "").Trim();
            if (name.Length is 0 or > 200) return Results.BadRequest(new { error = "Give the hold a name (at most 200 characters)." });
            if (reason.Length is < 3 or > 2000) return Results.BadRequest(new { error = "Give the reason for the hold (for example the case or request number)." });
            if (req.From is { } f && req.To is { } t && t <= f) return Results.BadRequest(new { error = "The end of the period must be after its start." });
            var search = string.IsNullOrWhiteSpace(req.Search) && string.IsNullOrWhiteSpace(req.Status) ? null : $"{req.Search} {req.Status}".Trim();
            if (search is null && req.ChannelId is null && req.PartnerId is null && req.From is null && req.To is null)
                return Results.BadRequest(new { error = "Choose a channel, a partner, a period or a search; a hold on everything is not allowed." });
            var tid = http.TenantId();
            List<Guid>? ids = null;
            if (search is not null)
            {
                // a search hold keeps the messages the search finds now
                ids = [];
                for (var offset = 0; ; offset += 200)
                {
                    var (items, _) = await messages.SearchAsync(tid, new MessageQuery { ChannelId = req.ChannelId, Status = req.Status, Text = req.Search, From = req.From, To = req.To, Limit = 200, Offset = offset });
                    ids.AddRange(items.Select(i => i.Id));
                    if (items.Count < 200) break;
                    if (ids.Count >= MaxSearchMessages) return Results.BadRequest(new { error = $"The search finds more than {MaxSearchMessages} messages. Narrow it, or hold by channel and period." });
                }
            }
            var row = await repo.CreateAsync(tid, new LegalHoldRow { Name = name, Reason = reason, ChannelId = req.ChannelId, PartnerId = req.PartnerId, FromAt = req.From, ToAt = req.To, Query = search }, ids, http.Email(), ct);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "legal_hold.placed", "legal_hold", row.Id.ToString(), new { name, reason, req.ChannelId, req.PartnerId, req.From, req.To, search, messages = ids?.Count }, http.Ip());
            return Results.Created($"/api/legal-holds/{row.Id}", row);
        });

        g.MapPost("/{id:guid}/release", async (Guid id, ReleaseHoldRequest req, HttpContext http, LegalHoldRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            var reason = (req.Reason ?? "").Trim();
            if (reason.Length < 3) return Results.BadRequest(new { error = "Give the reason the hold ends." });
            if (!await repo.ReleaseAsync(http.TenantId(), id, http.Email(), reason, ct)) return Results.NotFound(new { error = "No active hold with this id." });
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "legal_hold.released", "legal_hold", id.ToString(), new { reason }, http.Ip());
            return Results.Ok(new { released = true });
        });
    }
}
