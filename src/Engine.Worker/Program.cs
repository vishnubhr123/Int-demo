using Engine.Runtime;

// Engine-only node: runs channels, the delivery queue, schedules and alerts without serving the web UI.
// Put the same ConnectionStrings and Engine settings in its configuration. Run it next to an API node that has
// "Engine": { "RunEngine": false }. Sources that must not run twice (file, SFTP, FTP, database, MLLP) belong on exactly one engine node;
// Kafka sources scale out through consumer groups. Channels set to run on the HTTP source are served by the API node only.
// "restore-check [--repair]": checks a restored database (schema level, tenant isolation) and, with --repair, clears
// leases and servers from before the restore and queues deliveries that were being sent. Exit code 0 when all is well.
if (args.Length > 0 && args[0] == "restore-check")
{
    var cb = Host.CreateApplicationBuilder(args.Skip(1).Where(a => a != "--repair").ToArray());
    var db = new Engine.Data.Db(new Engine.Data.DbOptions { App = cb.Configuration.GetConnectionString("App")!, Owner = cb.Configuration.GetConnectionString("Owner")! });
    var results = await Engine.Data.RestoreCheck.RunAsync(db, repair: args.Contains("--repair"));
    foreach (var r in results) Console.WriteLine($"{(r.Ok ? "OK  " : "FAIL")}  {r.Check}: {r.Detail}");
    var ok = results.All(r => r.Ok);
    Console.WriteLine(ok ? "Restore check passed." : "Restore check FAILED: fix the items above before starting servers.");
    await db.DisposeAsync();
    return ok ? 0 : 1;
}
var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddNexBridgeEngine(builder.Configuration);
builder.Services.Configure<HostOptions>(o => o.ShutdownTimeout = TimeSpan.FromSeconds(Math.Max(30, builder.Configuration.GetValue("Cluster:DrainSeconds", 30) + 15)));   // room for the graceful drain
var host = builder.Build();
// stored secrets are sealed with the data keys before any channel starts (when configured)
await host.Services.GetRequiredService<Engine.Runtime.Security.KeyRing>().InitAsync();
host.Run();
return 0;

