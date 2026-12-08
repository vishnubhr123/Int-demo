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

// the last server log lines are kept for the Server Log view
var serverLog = new Engine.Runtime.Engine.ServerLog();
builder.Logging.AddProvider(serverLog);
builder.Services.AddSingleton(serverLog);
builder.Services.AddNexBridgeEngine(cfg);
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

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.MapInboundClaims = false;
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true, ValidIssuer = jwt.Issuer,
        ValidateAudience = true, ValidAudience = jwt.Audience,
        ValidateLifetime = true, ClockSkew = TimeSpan.FromSeconds(30),
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new TokenService(jwt).SigningKey,
        RoleClaimType = "role", NameClaimType = "email"
    };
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
    o.AddPolicy("ingest", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.Request.RouteValues["channelId"]?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = ingestLimit, Window = TimeSpan.FromMinutes(1) }));
});

builder.Services.AddHealthChecks();

var app = builder.Build();

if (cfg.GetValue("Db:AutoMigrate", true))
{
    await Migrator.MigrateAsync(dbOptions);
    await Seeder.RunAsync(app.Services, cfg, app.Environment.IsDevelopment());
    await KbSeeder.SeedAsync(app.Services.GetRequiredService<KbRepo>());
}

// a request body that does not match (for example an empty id) gets a short 400 answer, not a server error page
app.Use(async (ctx, next) =>
{
    try { await next(); }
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
app.UseRateLimiter();
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();
app.UseMiddleware<PasswordChangeGate>();

app.MapGet("/health", () => Results.Ok(new { status = "ok" })).AllowAnonymous();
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
app.MapFallbackToFile("index.html").AllowAnonymous();

app.Run();

public partial class Program;
