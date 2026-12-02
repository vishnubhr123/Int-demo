---
steering-version: 1.0.0
inclusion: fileMatch
fileMatchPattern: "*.cs"
---

# Dependency Injection — Leveraged Platform (LP)

## DI Container: Autofac (not built-in .NET DI)

Never generate `services.AddTransient/Scoped/Singleton` for app types — use Autofac helpers from `ServiceStartupBase`:

```csharp
// ✅ Correct
this.AddTransient<IMyRepo, MyRepo>();
this.AddScoped<IMyService, MyService>();

// ❌ Wrong
services.AddTransient<IMyRepo, MyRepo>();
```

## Where Registration Lives

All DI wiring in `ServiceStartup.cs` — no separate Autofac module files.

## The Three Override Methods

### `DomainConfigRegistrations` — Repos & DbContext (called first)
```csharp
protected override void DomainConfigRegistrations(IConfiguration config, IWebHostEnvironment env)
{
    this.// NOTE: DbContext is registered in Program.cs before Init(). See template for pattern.
    this.AddScoped<IUserRepo, UserRepo>();
}
```

### `DomainInfraRegistration` — Domain Services (called second)
```csharp
protected override void DomainInfraRegistration(ServiceProvider serviceProvider, IWebHostEnvironment env)
{
    this.AddScoped<IJwtService, JwtService>();
}
```

### `RegisterMediatR` — Handlers & Validators (called last)
```csharp
protected override void RegisterMediatR()
{
    this.RegisterRequestHandler<
        LoginQuery, LoginQueryResponse,
        LoginQuery.LoginQueryHandler, LoginQueryValidator>();
}
```

`RegisterRequestHandler<>` automatically registers handler, validator, `ValidationBehaviour`, and `RefreshTokenBehaviour`.

## Lifetime Scope Reference

| Method | Lifetime | Use for |
|--------|----------|---------|
| `this.AddTransient<>()` | InstancePerDependency | Stateless handlers, interceptors |
| `this.AddScoped<>()` | InstancePerLifetimeScope | Repos, DbContexts, domain services |
| `this.AddSingleton<>()` | SingleInstance | Caches, auth providers, message bus consumer |

Default is Scoped for anything touching DB or request state.


## Framework-Level Registrations (Handled by `ServiceStartupBase`)

Never re-register these:

| Registration | Lifetime |
|-------------|----------|
| `IHttpContextAccessor` | Singleton |
| `IAuthorizationPolicyProvider` | Singleton |
| `IAuthorizationHandler` (PageAccess, APIToken) | Singleton |
| `IClaimsHandler` | Transient |
| `IAppConfiguration` | Transient |
| `IJwtHandler` | Transient |
| `IDomainEventService` | Transient |
| `IWorkingContext` | Scoped |
| `IMessageBusService_Multi` | Scoped |
| `IMessageBusConsumer_Multi` | Singleton |
| MediatR handlers (assembly scan) | Transient |
| `HttpClient` | Per-dependency via `IHttpClientFactory` |

## Authentication Scheme Selection

Set via `PolicyName` property in `ServiceStartup`:

```csharp
// OcAuthenticationSchemes is the actual class name in LP.Services.Plumbing (legacy Oc prefix).
protected override string PolicyName => OcAuthenticationSchemes.JWTAccessPolicyName;
```

| Constant | Use case |
|----------|----------|
| `JWTAccessPolicyName` | Standard user-facing services |
| `TokenAccessPolicyName` | Token-based (non-JWT) access |
| `AdminAccessPolicyName` | Admin-only internal services |
| `APITokenAccessPolicyName` | Machine-to-machine integrations |

## Message Bus (Optional)

```csharp
protected override bool UseServiceBus => true;
protected override string ServiceBusName => "rabbit"; // Amazon MQ uses RabbitMQ engine (AMQP protocol)
```

## Do / Don't

| Do | Don't |
|----|-------|
| Use `AddTransient/AddScoped/AddSingleton` helpers in `ServiceStartup` | Use `services.Add*` extension methods for app types |
| Put all registrations in the three override methods | Create separate Autofac Module classes |
| Register DbContext in Program.cs with `AddDbContext<T>` | Manually call `builder.RegisterType<DbContext>` |
| Use `RegisterRequestHandler<>` for every MediatR handler | Register handlers individually without validators |
