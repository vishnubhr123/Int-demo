using Engine.Runtime;

// Engine-only node: runs channels, the delivery queue, schedules and alerts without serving the web UI.
// Put the same ConnectionStrings and Engine settings in its configuration. Run it next to an API node that has
// "Engine": { "RunEngine": false }. Sources that must not run twice (file, SFTP, FTP, database, MLLP) belong on exactly one engine node;
// Kafka sources scale out through consumer groups. Channels set to run on the HTTP source are served by the API node only.
var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddNexBridgeEngine(builder.Configuration);
builder.Build().Run();

