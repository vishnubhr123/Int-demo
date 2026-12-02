using System.Text.Json;
using System.Threading.RateLimiting;
using Engine.Api;
using Engine.Api.Auth;
using Engine.Api.Endpoints;
using Engine.Core;
using Engine.Data;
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

var dbOptions = new DbOptions
{
    App = cfg.GetConnectionString("App") ?? throw new InvalidOperationException("ConnectionStrings:App is missing."),
    Owner = cfg.GetConnectionString("Owner") ?? throw new InvalidOperationException("ConnectionStrings:Owner is missing.")
};
var engineOptions = cfg.GetSection("Engine").Get<EngineOptions>() ?? new EngineOptions();

builder.Services.AddSingleton(jwt);
builder.Services.AddSingleton(dbOptions);
builder.Services.AddSingleton(engineOptions);
builder.Services.AddSingleton<Db>();
builder.Services.AddSingleton<TenantRepo>();
builder.Services.AddSingleton<UserRepo>();
builder.Services.AddSingleton<ChannelRepo>();
builder.Services.AddSingleton<MessageRepo>();
builder.Services.AddSingleton<AuditRepo>();
builder.Services.AddSingleton<ScriptRunner>();
builder.Services.AddSingleton<TokenService>();
builder.Services.AddSingleton<EngineManager>();
builder.Services.AddSingleton<IChannelRouter>(sp => sp.GetRequiredService<EngineManager>());
builder.Services.AddHostedService(sp => sp.GetRequiredService<EngineManager>());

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
}

app.UseRateLimiter();
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();
app.UseMiddleware<PasswordChangeGate>();

app.MapGet("/health", () => Results.Ok(new { status = "ok" })).AllowAnonymous();
AuthAndAdminEndpoints.Map(app);
EngineEndpoints.Map(app);
app.MapFallbackToFile("index.html").AllowAnonymous();

app.Run();

public partial class Program;
