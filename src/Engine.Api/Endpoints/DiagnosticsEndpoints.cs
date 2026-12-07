using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Connectors;
using Engine.Runtime.Engine;
namespace Engine.Api.Endpoints;

public sealed record TestConnectorRequest(string Type, Dictionary<string, string>? Settings, string? Name, Guid? ChannelId, string? Role);
public sealed record AwsCheckRequest(string? Region, string? Bucket);

public static class DiagnosticsEndpoints
{
    public static void Map(WebApplication app)
    {
        // Can this connector reach its system with the settings on screen? Masked secrets come from the saved channel.
        app.MapPost("/api/connectors/test", async (TestConnectorRequest req, HttpContext http, ChannelRepo channels, ChannelAccessRepo access, EngineOptions options, ConfigRepo configValues, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(req.Type)) return Results.BadRequest(new { error = "Choose a connector type first." });
            var cfg = new ConnectorConfig { Type = req.Type.Trim().ToLowerInvariant(), Settings = new Dictionary<string, string>(req.Settings ?? [], StringComparer.OrdinalIgnoreCase) };
            if (req.ChannelId is { } id)
            {
                var denied = await access.DeniedAsync(http);
                if (!denied.CanEdit(id)) return Results.NotFound();
                var row = await channels.GetAsync(http.TenantId(), id);
                if (row is not null)
                {
                    var incoming = new ChannelConfig();
                    if (req.Role == "source") incoming.Source = cfg;
                    else incoming.Destinations.Add(new DestinationConfig { Name = req.Name ?? "", Type = cfg.Type, Settings = cfg.Settings });
                    SecretMasker.RestoreMasked(incoming, row.ParseConfig());
                }
            }
            if (cfg.Settings.Values.Any(v => v == "********")) return Results.BadRequest(new { error = "Enter the password or key again to test it. Saved secrets can only be tested from a saved channel." });
            cfg = CfgTokens.Apply(cfg, await configValues.MapAsync(http.TenantId(), ct));
            var result = await ConnectionTester.TestAsync(cfg, options, ct, http.TenantId(), req.Role == "source" ? "source" : "destination");
            return Results.Ok(result);
        }).RequireAuthorization(Policies.Editor).RequireRateLimiting("login");

        // Health page: connection checks, delivery performance and throughput
        app.MapGet("/api/health", async (HttpContext http, HealthRepo health, ConnectivityMonitor monitor, ChannelAccessRepo access, EngineManager engine, EngineOptions options, LeaseRepo leases, ChannelRepo channelRepo, int? minutes, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var denied = await access.DeniedAsync(http);
            var window = Math.Clamp(minutes ?? 60, 5, 1440);
            var conns = monitor.For(tid).Where(s => denied.CanView(s.ChannelId)).ToList();
            var dests = (await health.DestinationsAsync(tid, window, ct)).Where(s => denied.CanView(s.ChannelId)).ToList();
            var points = await health.ThroughputAsync(tid, window, ct);
            var withState = dests.Select(x => new
            {
                x.ChannelId, x.ChannelName, x.DestinationName, x.Sent, x.Failed, x.Waiting, x.AvgSeconds, x.P95Seconds, x.OldestWaitingMinutes, x.LastError,
                channelState = engine.StateOf(x.ChannelId).State
            }).ToList();
            var stoppedWaiting = withState.Where(x => x.channelState != "DEPLOYED").Sum(x => x.Waiting);
            return Results.Ok(new
            {
                window, checkEveryMinutes = options.ConnectivityCheckMinutes, engineOnThisNode = options.RunEngine,
                summary = new
                {
                    connectionsOk = conns.Count(c => c.Ok), connectionsDown = conns.Count(c => !c.Ok),
                    sent = dests.Sum(d => d.Sent), failed = dests.Sum(d => d.Failed), waiting = dests.Sum(d => d.Waiting) - stoppedWaiting, waitingOnStoppedChannels = stoppedWaiting,
                    avgSeconds = dests.Where(d => d.AvgSeconds is not null).Select(d => d.AvgSeconds!.Value).DefaultIfEmpty().Average(),
                    perMinute = points.Count == 0 ? 0 : Math.Round(points.Sum(p => p.Received) / (double)window, 1)
                },
                connections = conns, destinations = withState, throughput = points,
                node = engine.Node,
                // which server reads each polling source (files, SFTP, databases); the others stand by
                sources = (await channelRepo.ListAsync(tid, ct)).Where(c => denied.CanView(c.Id)).Join(await leases.OwnersAsync(ct), c => c.Id, o => o.Key, (c, o) => new { channelId = c.Id, channel = c.Name, node = o.Value }).ToList()
            });
        }).RequireAuthorization(Policies.Viewer);

        app.MapPost("/api/health/check-now", async (ConnectivityMonitor monitor, EngineOptions options, CancellationToken ct) =>
        {
            if (!options.RunEngine) return Results.BadRequest(new { error = "This node does not run channels. Connection checks run on the engine nodes." });
            await monitor.CheckAllAsync(ct);
            return Results.Ok(new { done = true });
        }).RequireAuthorization(Policies.Editor).RequireRateLimiting("login");

        // Can this server talk to AWS (credentials, identity, S3, Bedrock)?
        app.MapPost("/api/diagnostics/aws", async (AwsCheckRequest req, CancellationToken ct) =>
            Results.Ok(new { checks = await AwsDiagnostics.RunAsync(req.Region ?? "", req.Bucket, ct) })).RequireAuthorization(Policies.Admin);
    }
}
