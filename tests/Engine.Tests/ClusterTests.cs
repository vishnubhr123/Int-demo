using System.Net;
using System.Net.Sockets;
using System.Text;
using Engine.Api.Endpoints;
using Engine.Data;
using Engine.Runtime.Cluster;
using Engine.Runtime.Engine;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace Engine.Tests;

public class ClusterAuthTests
{
    private const string Secret = "a-test-secret-that-is-long-enough-123456";
    [Fact]
    public void Signatures_are_checked_for_secret_time_and_body()
    {
        var now = DateTimeOffset.UtcNow;
        var body = Encoding.UTF8.GetBytes("{}");
        var sig = ClusterAuth.Sign(Secret, "POST", "/internal/drain", now.ToUnixTimeSeconds(), body);
        Assert.Null(ClusterAuth.Verify(Secret, "POST", "/internal/drain", now.ToUnixTimeSeconds().ToString(), sig, body, now));
        Assert.Equal("wrong signature", ClusterAuth.Verify(Secret + "x", "POST", "/internal/drain", now.ToUnixTimeSeconds().ToString(), sig, body, now));
        Assert.Equal("wrong signature", ClusterAuth.Verify(Secret, "POST", "/internal/drain", now.ToUnixTimeSeconds().ToString(), sig, Encoding.UTF8.GetBytes("{ }"), now));
        Assert.Equal("wrong signature", ClusterAuth.Verify(Secret, "POST", "/internal/channels/x/trigger", now.ToUnixTimeSeconds().ToString(), sig, body, now));
        Assert.StartsWith("the request is too old", ClusterAuth.Verify(Secret, "POST", "/internal/drain", now.ToUnixTimeSeconds().ToString(), sig, body, now.AddSeconds(90)));
        Assert.Equal("server-to-server calls are not set up", ClusterAuth.Verify("short", "POST", "/x", "1", "s", body, now));
        Assert.Throws<InvalidOperationException>(() => new ClusterOptions { InternalPort = 8081, Secret = "short" }.Validate());
    }

    private static async Task<int> Call(ClusterOptions o, int localPort, string path, Action<HttpRequest>? sign = null)
    {
        var reached = false;
        var mw = new InternalOnly(_ => { reached = true; return Task.CompletedTask; }, o, NullLogger<InternalOnly>.Instance);
        var ctx = new DefaultHttpContext();
        ctx.Connection.LocalPort = localPort;
        ctx.Request.Method = "POST"; ctx.Request.Path = path;
        ctx.Request.Body = new MemoryStream(Encoding.UTF8.GetBytes("{}"));
        ctx.Response.Body = new MemoryStream();
        sign?.Invoke(ctx.Request);
        await mw.InvokeAsync(ctx);
        return reached ? 200 : ctx.Response.StatusCode;
    }

    [Fact]
    public async Task Internal_calls_need_the_internal_port_and_a_signature()
    {
        var on = new ClusterOptions { InternalPort = 8081, Secret = Secret };
        void Sign(HttpRequest r)
        {
            var t = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            r.Headers[ClusterAuth.TimeHeader] = t.ToString();
            r.Headers[ClusterAuth.SignatureHeader] = ClusterAuth.Sign(Secret, "POST", "/internal/drain", t, Encoding.UTF8.GetBytes("{}"));
        }
        Assert.Equal(200, await Call(on, 8081, "/internal/drain", Sign));
        Assert.Equal(404, await Call(on, 5229, "/internal/drain", Sign));        // the public port does not serve it
        Assert.Equal(401, await Call(on, 8081, "/internal/drain"));               // no signature (a user token does not count)
        Assert.Equal(404, await Call(new ClusterOptions(), 8081, "/internal/drain", Sign));   // one server: no internal endpoints
        Assert.Equal(200, await Call(on, 5229, "/api/channels"));                 // other paths are untouched
    }
}

public partial class ApiIntegrationTests
{
    /// <summary>An HTTP server that answers every request with the given JSON after a delay (or never).</summary>
    private static (int Port, CancellationTokenSource Stop) Stub(string json, TimeSpan delay)
    {
        var l = new TcpListener(IPAddress.Loopback, 0); l.Start();
        var stop = new CancellationTokenSource();
        _ = Task.Run(async () =>
        {
            while (!stop.IsCancellationRequested)
            {
                TcpClient c; try { c = await l.AcceptTcpClientAsync(stop.Token); } catch { break; }
                _ = Task.Run(async () =>
                {
                    using var _ = c; var s = c.GetStream(); var buf = new byte[8192]; await s.ReadAsync(buf);
                    try { await Task.Delay(delay, stop.Token); } catch { return; }
                    var b = Encoding.UTF8.GetBytes(json);
                    await s.WriteAsync(Encoding.ASCII.GetBytes($"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {b.Length}\r\nConnection: close\r\n\r\n"));
                    await s.WriteAsync(b);
                });
            }
            l.Stop();
        });
        return (((IPEndPoint)l.LocalEndpoint).Port, stop);
    }

    [Fact]
    public async Task Run_now_is_forwarded_to_the_server_that_reads_the_source_with_a_5_second_limit()
    {
        var db = f.Services.GetRequiredService<Db>();
        var nodes = f.Services.GetRequiredService<NodeRepo>();
        var engine = f.Services.GetRequiredService<EngineManager>();
        var on = new ClusterOptions { InternalPort = 8081, Secret = "a-test-secret-that-is-long-enough-123456" };
        var t = await NewTenantAsync();
        var ch = await CreateAndDeploy(t, new { name = UniqueName("fwd"), config = new { source = new { type = "channel", settings = new Dictionary<string, string>() }, destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "fwd" } } } } });
        async Task Holder(string node, int port)
        {
            await nodes.HeartbeatAsync(node, $"http://127.0.0.1:{port}", false);
            await using var c = await db.OpenSystemAsync();
            await Dapper.SqlMapper.ExecuteAsync(c, "insert into source_leases(channel_id, node, expires_at) values (@ch, @node, now() + interval '1 minute') on conflict (channel_id) do update set node = excluded.node, expires_at = excluded.expires_at", new { ch, node });
        }
        var (port, stop) = Stub("""{"started":true,"message":"Started on other-node."}""", TimeSpan.Zero);
        try
        {
            await Holder("other-node", port);
            var r = await ClusterEndpoints.ForwardAsync($"/internal/channels/{ch}/trigger", ch, engine, nodes, on, default);
            Assert.Equal((true, "Started on other-node."), r);
        }
        finally { stop.Cancel(); }
        var (slow, stop2) = Stub("{}", TimeSpan.FromSeconds(30));
        try
        {
            await Holder("slow-node", slow);
            var sw = System.Diagnostics.Stopwatch.StartNew();
            var r = await ClusterEndpoints.ForwardAsync($"/internal/channels/{ch}/trigger", ch, engine, nodes, on, default);
            Assert.False(r!.Value.Started);
            Assert.Equal("Server slow-node (the one that reads this channel) did not answer within 5 seconds.", r.Value.Message);
            Assert.InRange(sw.Elapsed.TotalSeconds, 4.5, 8);
        }
        finally { stop2.Cancel(); }
        // one server (no internal port): nothing is forwarded, the local answer is used
        Assert.Null(await ClusterEndpoints.ForwardAsync($"/internal/channels/{ch}/trigger", ch, engine, nodes, new ClusterOptions(), default));
        // the node list for platform admins shows this server's heartbeat
        var super = await SuperAsync();
        await Eventually(async () => (await Body(await super.GetAsync("/api/cluster/nodes"))).EnumerateArray().Any(n => n.GetProperty("name").GetString() == engine.Node) ? "ok" : null);
        Assert.Equal(HttpStatusCode.Forbidden, (await t.Http.GetAsync("/api/cluster/nodes")).StatusCode);
        await using (var c = await db.OpenSystemAsync()) await Dapper.SqlMapper.ExecuteAsync(c, "delete from source_leases where channel_id = @ch; delete from nodes where name in ('other-node','slow-node')", new { ch });
    }

    [Fact]
    public async Task A_released_source_lease_is_taken_over_within_10_seconds()
    {
        var db = f.Services.GetRequiredService<Db>();
        var engine = f.Services.GetRequiredService<EngineManager>();
        var t = await NewTenantAsync();
        var ch = await CreateAndDeploy(t, new
        {
            name = UniqueName("lease"),
            config = new
            {
                source = new { type = "file", settings = new Dictionary<string, string> { ["directory"] = "lease-in", ["pattern"] = "*.txt", ["pollSeconds"] = "5" } },
                destinations = new[] { new { name = "o", type = "file", settings = new Dictionary<string, string> { ["directory"] = "lease-out" } } }
            }
        });
        async Task<string?> Owner() { await using var c = await db.OpenSystemAsync(); return await Dapper.SqlMapper.ExecuteScalarAsync<string?>(c, "select node from source_leases where channel_id = @ch and expires_at > now()", new { ch }); }
        await Eventually(async () => await Owner() == engine.Node ? "ok" : null);
        // another server takes the lease; this one stops reading at its next renewal
        await using (var c = await db.OpenSystemAsync()) await Dapper.SqlMapper.ExecuteAsync(c, "update source_leases set node = 'ghost', expires_at = now() + interval '5 minutes' where channel_id = @ch", new { ch });
        await Eventually(async () => { await Task.CompletedTask; return engine.Get(ch)?.SourceRunning == false ? "ok" : null; });
        // the other server drains and releases it: taken over long before the 30 s expiry
        await using (var c = await db.OpenSystemAsync()) await Dapper.SqlMapper.ExecuteAsync(c, "delete from source_leases where channel_id = @ch", new { ch });
        var sw = System.Diagnostics.Stopwatch.StartNew();
        while (await Owner() != engine.Node && sw.Elapsed < TimeSpan.FromSeconds(15)) await Task.Delay(200);
        Assert.Equal(engine.Node, await Owner());
        Assert.True(sw.Elapsed < TimeSpan.FromSeconds(10), $"took {sw.Elapsed.TotalSeconds:F1} s");
        Assert.True(engine.Get(ch)!.SourceRunning);
    }
}
