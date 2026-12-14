using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;
using System.Text.Json;
using System.Threading.RateLimiting;
using Engine.Api;
using Engine.Api.Auth;
using Engine.Api.Endpoints;
using Engine.Core;
using Engine.Data;
using Engine.Runtime;
using Engine.Runtime.Ai;
using Engine.Runtime.Engine;
using Engine.Runtime.Scripting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);
var cfg = builder.Configuration;

var jwt = cfg.GetSection("Jwt").Get<JwtOptions>() ?? new JwtOptions();
if (jwt.Key.Length < 32)
    throw new InvalidOperationException("Jwt:Key must be set (at least 32 characters). Use an environment variable, never source control.");

// cluster: a second listener for server-to-server calls and /metrics, next to the public addresses
var clusterPort = cfg.GetValue("Cluster:InternalPort", 0);
if (clusterPort > 0)
{
    var publicUrls = cfg["urls"] ?? cfg["ASPNETCORE_URLS"] ?? "http://localhost:5000";
    builder.WebHost.UseUrls($"{publicUrls};http://0.0.0.0:{clusterPort}");
}
// the last server log lines are kept for the Server Log view
var serverLog = new Engine.Runtime.Engine.ServerLog();
builder.Logging.AddProvider(serverLog);
builder.Services.AddSingleton(serverLog);
builder.Services.AddNexBridgeEngine(cfg);
builder.Services.Configure<HostOptions>(o => o.ShutdownTimeout = TimeSpan.FromSeconds(Math.Max(30, builder.Configuration.GetValue("Cluster:DrainSeconds", 30) + 15)));   // room for the graceful drain
var dbOptions = new DbOptions { App = cfg.GetConnectionString("App")!, Owner = cfg.GetConnectionString("Owner")! };
builder.Services.AddSingleton(jwt);
builder.Services.AddSingleton<TokenService>();
builder.Services.AddSingleton<SecretProtector>();
builder.Services.AddSingleton<MfaRepo>();
builder.Services.AddSingleton(cfg.GetSection("Sso").Get<SsoOptions>() ?? new SsoOptions());
builder.Services.AddSingleton<SsoService>();
builder.Services.AddSingleton(cfg.GetSection("Ldap").Get<LdapOptions>() ?? new LdapOptions());
builder.Services.AddSingleton<LdapService>();

builder.Services.ConfigureHttpJsonOptions(o =>
{
    o.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    o.SerializerOptions.PropertyNameCaseInsensitive = true;
});

// inbound mutual TLS: when an HTTPS endpoint asks for client certificates (Kestrel ClientCertificateMode), each channel checks them itself
builder.WebHost.ConfigureKestrel(k => k.ConfigureHttpsDefaults(h => h.ClientCertificateValidation = (_, _, _) => true));
// behind a proxy that ends TLS: the client certificate forwarded in a header (only set this when callers cannot reach the server directly)
if (cfg["Mtls:ForwardedHeader"] is { Length: > 0 } certHeader) builder.Services.AddCertificateForwarding(o => o.CertificateHeader = certHeader);
builder.Services.AddSingleton<ApiTokenRepo>().AddSingleton<ScimRepo>().AddSingleton<PhiPolicy>().AddSingleton<WebAuthnRepo>().AddSingleton(cfg.GetSection("WebAuthn").Get<WebAuthnOptions>() ?? new WebAuthnOptions()).AddSingleton<WebAuthnService>();
builder.Services.AddSingleton<WorkspaceRepo>().AddSingleton<ReleaseRepo>().AddSingleton<Engine.Api.DevEx.WorkspaceService>();
builder.Services.AddSingleton(cfg.GetSection("Releases").Get<Engine.Api.DevEx.ReleaseOptions>() ?? new Engine.Api.DevEx.ReleaseOptions()).AddSingleton<Engine.Api.DevEx.ReleaseTargetClient>();
builder.Services.AddSingleton<GitStateRepo>().AddSingleton(cfg.GetSection("Git").Get<Engine.Api.DevEx.GitOptions>() ?? new Engine.Api.DevEx.GitOptions()).AddSingleton<Engine.Api.DevEx.GitSync>().AddHostedService(sp => sp.GetRequiredService<Engine.Api.DevEx.GitSync>());
// sign-in tokens (JWT) from the console, or scoped API tokens (nbt_...) for scripts and the nbx CLI
builder.Services.AddAuthentication(o => { o.DefaultScheme = "nb"; o.DefaultChallengeScheme = "nb"; })
    .AddPolicyScheme("nb", "nb", o => o.ForwardDefaultSelector = ctx =>
        ctx.Request.Headers.Authorization.ToString().StartsWith("Bearer " + ApiTokens.TokenPrefix, StringComparison.Ordinal) ? ApiTokens.Scheme : JwtBearerDefaults.AuthenticationScheme)
    .AddScheme<Microsoft.AspNetCore.Authentication.AuthenticationSchemeOptions, ApiTokenHandler>(ApiTokens.Scheme, null)
    .AddJwtBearer(o =>
{
    o.MapInboundClaims = false;
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true, ValidIssuer = jwt.Issuer,
        ValidateAudience = true, ValidAudience = jwt.Audience,
        ValidateLifetime = true, ClockSkew = TimeSpan.FromSeconds(30),
        ValidateIssuerSigningKey = true,
        IssuerSigningKeys = new TokenService(jwt).ValidationKeys,
        RoleClaimType = "role", NameClaimType = "email"
    };
    // disabled users and ended sessions (admin, SCIM) are refused within 30 seconds
    o.Events = new JwtBearerEvents { OnTokenValidated = SessionGate.ValidateAsync };
});
builder.Services.AddAuthorization(o =>
{
    o.AddPolicy(Policies.Viewer, p => p.RequireAuthenticatedUser());
    o.AddPolicy(Policies.Editor, p => p.RequireRole(Roles.Editor, Roles.TenantAdmin, Roles.SuperAdmin));
    o.AddPolicy(Policies.Admin, p => p.RequireRole(Roles.TenantAdmin, Roles.SuperAdmin));
    o.AddPolicy(Policies.Super, p => p.RequireRole(Roles.SuperAdmin));
    o.FallbackPolicy = new Microsoft.AspNetCore.Authorization.AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build();
});

builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    var loginLimit = cfg.GetValue("RateLimits:LoginPerMinute", 20);
    var ingestLimit = cfg.GetValue("RateLimits:IngestPerMinute", 1200);
    o.AddPolicy("login", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = loginLimit, Window = TimeSpan.FromMinutes(1) }));
    // partner portal uploads: per partner
    o.AddPolicy("partner-upload", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.User.FindFirst("pid")?.Value ?? ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = cfg.GetValue("RateLimits:PartnerUploadsPerMinute", 30), Window = TimeSpan.FromMinutes(1) }));
    o.AddPolicy("ingest", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.Request.RouteValues["channelId"]?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = ingestLimit, Window = TimeSpan.FromMinutes(1) }));
});

builder.Services.AddHealthChecks();
// metrics (Prometheus on /metrics) and traces (OTLP when OTEL_EXPORTER_OTLP_ENDPOINT is set)
var otel = builder.Services.AddOpenTelemetry()
    .ConfigureResource(r => r.AddService("nexbridge", serviceInstanceId: cfg["Engine:NodeName"] ?? Environment.MachineName))
    .WithMetrics(m => m.AddMeter(Engine.Runtime.Cluster.NbTelemetry.Name).AddAspNetCoreInstrumentation().AddRuntimeInstrumentation().AddPrometheusExporter());
if (!string.IsNullOrWhiteSpace(cfg["OTEL_EXPORTER_OTLP_ENDPOINT"]))
    otel.WithTracing(t => t.AddSource(Engine.Runtime.Cluster.NbTelemetry.Name).AddAspNetCoreInstrumentation().AddOtlpExporter());

var app = builder.Build();

if (cfg.GetValue("Db:AutoMigrate", true))
{
    await Migrator.MigrateAsync(dbOptions);
    await Seeder.RunAsync(app.Services, cfg, app.Environment.IsDevelopment());
    await KbSeeder.SeedAsync(app.Services.GetRequiredService<KbRepo>());
}

// stored secrets are sealed with the data keys before any channel starts (when configured)
await app.Services.GetRequiredService<Engine.Runtime.Security.KeyRing>().InitAsync();
app.Services.GetRequiredService<Engine.Runtime.Security.SecretResealService>().Legacy = app.Services.GetRequiredService<SecretProtector>().Unprotect;
// a request body that does not match (for example an empty id) gets a short 400 answer, not a server error page
app.Use(async (ctx, next) =>
{
    try { await next(); }
    catch (Engine.Runtime.Cluster.QuotaExceededException ex) when (!ctx.Response.HasStarted)
    {
        // over a tenant limit (intake 429, storage 507)
        ctx.Response.StatusCode = ex.Status;
        ctx.Response.Headers.RetryAfter = ex.RetryAfterSeconds.ToString(System.Globalization.CultureInfo.InvariantCulture);
        await ctx.Response.WriteAsJsonAsync(new { error = ex.Message });
    }
    catch (BadHttpRequestException ex) when (!ctx.Response.HasStarted)
    {
        var field = (ex.InnerException as System.Text.Json.JsonException)?.Path?.TrimStart('$', '.');
        ctx.Response.StatusCode = ex.StatusCode;
        await ctx.Response.WriteAsJsonAsync(new
        {
            error = ex.StatusCode == StatusCodes.Status413PayloadTooLarge ? "The request is too large."
                : string.IsNullOrEmpty(field) ? "The request could not be read. Check the values and try again."
                : $"The value for '{field}' is missing or not in the right format."
        });
    }
});
app.UseMiddleware<InternalOnly>();
app.UseDefaultFiles();
app.UseStaticFiles();
if (cfg["Mtls:ForwardedHeader"] is { Length: > 0 }) app.UseCertificateForwarding();
app.UseAuthentication();
app.UseRateLimiter();   // after sign-in, so partner uploads are limited per partner
app.UseMiddleware<PartnerGate>();
app.UseMiddleware<ApiTokenGate>();
app.UseMiddleware<BreakGlassGate>();
app.UseAuthorization();
app.UseMiddleware<PasswordChangeGate>();
// /metrics: on the internal port; with no internal port, for platform admins only
app.UseWhen(ctx => ctx.Request.Path.Equals("/metrics"), branch =>
{
    branch.Use(async (ctx, next) =>
    {
        var cluster = ctx.RequestServices.GetRequiredService<Engine.Runtime.Cluster.ClusterOptions>();
        var allowed = cluster.Enabled ? ctx.Connection.LocalPort == cluster.InternalPort : ctx.User.FindFirst("role")?.Value == Roles.SuperAdmin;
        if (!allowed) { ctx.Response.StatusCode = 404; return; }
        await next();
    });
    branch.UseOpenTelemetryPrometheusScrapingEndpoint();
});

app.MapGet("/health", () => Results.Ok(new { status = "ok" })).AllowAnonymous();
// readiness: a draining server says so, so the load balancer sends it no new work
// and a starting one is not ready until its channels are deployed (found in the soak: requests reached a restarted server before its listeners were back)
app.MapGet("/ready", (Engine.Runtime.Cluster.ClusterState state, EngineManager engine) =>
    state.Draining ? Results.Json(new { status = "draining" }, statusCode: 503)
    : !engine.Started ? Results.Json(new { status = "starting" }, statusCode: 503)
    : Results.Ok(new { status = "ready" })).AllowAnonymous();
app.Lifetime.ApplicationStopping.Register(() => app.Services.GetRequiredService<Engine.Runtime.Cluster.ClusterState>().Draining = true);
ClusterEndpoints.Map(app);
AuthAndAdminEndpoints.Map(app);
EngineEndpoints.Map(app);
MappingEndpoints.Map(app);
MoreEndpoints.Map(app);
BackupEndpoints.Map(app);
PartnerEndpoints.Map(app);
InvoiceRuleEndpoints.Map(app);
ProfileEndpoints.Map(app);
PortalEndpoints.Map(app);
DiagnosticsEndpoints.Map(app);
ConfigEndpoints.Map(app);
OpsEndpoints.Map(app);
ExtrasEndpoints.Map(app);
As2Endpoints.Map(app);
As2Endpoints.MapAcks(app);
X12GuideEndpoints.Map(app);
ProcessEndpoints.Map(app);
PartnerPortalEndpoints.Map(app);
DevExEndpoints.Map(app);
TokenEndpoints.Map(app);
WorkspaceEndpoints.Map(app);
ReleaseEndpoints.Map(app);
GitEndpoints.Map(app);
SecurityEndpoints.Map(app);
ScimEndpoints.Map(app);
LegalHoldEndpoints.Map(app);
BreakGlassEndpoints.Map(app);
WebAuthnEndpoints.Map(app);
ImportEndpoints.Map(app);
RouterEndpoints.Map(app);
CopilotEndpoints.Map(app);
InventoryEndpoints.Map(app);
app.MapFallbackToFile("index.html").AllowAnonymous();

app.Run();

public partial class Program;

