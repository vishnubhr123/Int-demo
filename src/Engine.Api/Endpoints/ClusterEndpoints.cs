using System.Text.Json;
using Engine.Api.Auth;
using Engine.Data;
using Engine.Runtime.Cluster;
using Engine.Runtime.Engine;
namespace Engine.Api.Endpoints;

/// <summary>
/// /internal/* is only for other servers: it must arrive on the internal port and carry a valid HMAC signature
/// (Cluster:Secret). User tokens do not count there. With no internal port, /internal/* does not exist.
/// </summary>
public sealed class InternalOnly(RequestDelegate next, ClusterOptions options, ILogger<InternalOnly> log)
{
    public async Task InvokeAsync(HttpContext ctx)
    {
        var path = ctx.Request.Path.Value ?? "";
        var internalPath = path.StartsWith("/internal/", StringComparison.OrdinalIgnoreCase);
        if (!internalPath) { await next(ctx); return; }
        if (!options.Enabled || ctx.Connection.LocalPort != options.InternalPort) { ctx.Response.StatusCode = 404; return; }
        ctx.Request.EnableBuffering();
        using var ms = new MemoryStream();
        await ctx.Request.Body.CopyToAsync(ms);
        ctx.Request.Body.Position = 0;
        var why = ClusterAuth.Verify(options.Secret, ctx.Request.Method, path, ctx.Request.Headers[ClusterAuth.TimeHeader], ctx.Request.Headers[ClusterAuth.SignatureHeader], ms.ToArray(), DateTimeOffset.UtcNow);
        if (why is not null)
        {
            log.LogWarning("Refused server-to-server call to {Path} from {Ip}: {Why}", path, ctx.Connection.RemoteIpAddress, why);
            ctx.Response.StatusCode = 401;
            await ctx.Response.WriteAsJsonAsync(new { error = "Refused: " + why });
            return;
        }
        ctx.Items["cluster-node"] = ctx.Request.Headers[ClusterAuth.NodeHeader].ToString();
        await next(ctx);
    }
}

public sealed record TriggerAnswer(bool Started, string Message);
public sealed record QuotaRequest(int? IntakePerMinute, int? DeliveriesPerMinute, long? StoredBytes);

public static class ClusterEndpoints
{
    public static readonly TimeSpan ForwardTimeout = TimeSpan.FromSeconds(5);
    public static void Map(WebApplication app)
    {
        // ---- called by other servers (signed) ----
        app.MapPost("/internal/channels/{id:guid}/trigger", (Guid id, EngineManager engine) =>
            engine.CanTrigger(id) && engine.Trigger(id) ? Results.Ok(new TriggerAnswer(true, $"Started on {engine.Node}.")) : Results.Conflict(new TriggerAnswer(false, $"{engine.Node} does not read this channel's source now.")))
            .AllowAnonymous();
        app.MapPost("/internal/schedules/{id:guid}/run-now", async (Guid id, HttpContext http, ScheduleRepo repo, SchedulerService scheduler, CancellationToken ct) =>
        {
            var tenant = http.Request.Query["tenant"].ToString();
            if (!Guid.TryParse(tenant, out var tid)) return Results.BadRequest(new TriggerAnswer(false, "tenant missing"));
            var s = (await repo.ListAsync(tid)).FirstOrDefault(x => x.Id == id);
            if (s is null) return Results.NotFound(new TriggerAnswer(false, "Schedule not found."));
            var result = await scheduler.RunNowAsync(s, ct);
            return result == "Started" ? Results.Ok(new TriggerAnswer(true, result)) : Results.Conflict(new TriggerAnswer(false, result));
        }).AllowAnonymous();
        // a rolling restart tool can ask a server to stop gracefully (the same as SIGTERM)
        app.MapPost("/internal/drain", (IHostApplicationLifetime life, ClusterState state) => { state.Draining = true; _ = Task.Run(async () => { await Task.Delay(200); life.StopApplication(); }); return Results.Accepted(); }).AllowAnonymous();

        // ---- for platform admins ----
        app.MapGet("/api/tenants/{id:guid}/quota", async (Guid id, QuotaRepo repo, CancellationToken ct) => Results.Ok(await repo.GetAsync(id, ct))).RequireAuthorization(Policies.Super);
        app.MapPut("/api/tenants/{id:guid}/quota", async (Guid id, QuotaRequest req, HttpContext http, QuotaRepo repo, TenantRepo tenants, AuditRepo audit, Engine.Runtime.Cluster.QuotaService quotas, CancellationToken ct) =>
        {
            if (req.IntakePerMinute is < 0 or > 10_000_000 || req.DeliveriesPerMinute is < 0 or > 10_000_000 || req.StoredBytes is < 0) return Results.BadRequest(new { error = "Limits must be positive numbers (empty = no limit)." });
            if ((await tenants.ListAsync()).All(t => t.Id != id)) return Results.NotFound();
            await repo.SaveAsync(new TenantQuotaRow { TenantId = id, IntakePerMinute = req.IntakePerMinute is > 0 ? req.IntakePerMinute : null, DeliveriesPerMinute = req.DeliveriesPerMinute is > 0 ? req.DeliveriesPerMinute : null, StoredBytes = req.StoredBytes is > 0 ? req.StoredBytes : null }, ct);
            await quotas.RefreshAsync(ct, storageNow: true);   // this server at once, the others within 30 s
            await audit.WriteAsync(id, http.UserId(), http.Email(), "tenant.quota", "tenant", id.ToString(), req, http.Ip());
            return Results.Ok(await repo.GetAsync(id, ct));
        }).RequireAuthorization(Policies.Super);
        app.MapGet("/api/cluster/nodes", async (NodeRepo nodes, LeaseRepo leases, ChannelRepo channels, CancellationToken ct) =>
        {
            var owners = await leases.OwnersAsync(ct);
            var names = (await channels.ListEnabledAllTenantsAsync(ct)).ToDictionary(c => c.Id, c => c.Name);
            return Results.Ok((await nodes.ListAsync(ct)).Select(n => new
            {
                n.Name, n.InternalUrl, n.StartedAt, n.HeartbeatAt, n.Draining,
                alive = n.HeartbeatAt > DateTime.UtcNow.AddSeconds(-20),
                sources = owners.Where(o => o.Value == n.Name).Select(o => names.GetValueOrDefault(o.Key, o.Key.ToString())).OrderBy(x => x).ToList()
            }));
        }).RequireAuthorization(Policies.Super);
    }

    /// <summary>
    /// Run now from any server: here when this server reads the source; otherwise forwarded to the one that does.
    /// Null result = nobody reads the source (the caller gives its usual "not running" answer).
    /// </summary>
    public static async Task<(bool Started, string Message)?> ForwardAsync(string path, Guid channelId, EngineManager engine, NodeRepo nodes, ClusterOptions options, CancellationToken ct)
    {
        if (!options.Enabled) return null;
        var holder = await nodes.LeaseHolderAsync(channelId, ct);
        if (holder is not { } h || h.Node == engine.Node) return null;
        if (h.InternalUrl.Length == 0) return (false, $"Server {h.Node} reads this channel, but it has no internal address to forward Run now to.");
        var answer = await new ClusterClient(options, engine.Node).PostAsync(h.InternalUrl, path, "{}", ForwardTimeout, ct);
        if (!answer.Reached) return (false, $"Server {h.Node} (the one that reads this channel) did not answer within {ForwardTimeout.TotalSeconds:0} seconds.");
        try
        {
            var a = JsonSerializer.Deserialize<TriggerAnswer>(answer.Body, new JsonSerializerOptions(JsonSerializerDefaults.Web));
            return a is null ? (false, $"Server {h.Node} answered {answer.Status}.") : (a.Started, a.Message);
        }
        catch (JsonException) { return (false, $"Server {h.Node} answered {answer.Status}."); }
    }
}
