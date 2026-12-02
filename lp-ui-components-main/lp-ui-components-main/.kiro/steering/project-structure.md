---
steering-version: 1.0.0
inclusion: always
---

# Project Structure & New Service Scaffolding — Leveraged Platform (LP)

---

## Overview

When generating or scaffolding a new microservice, always produce exactly **four .NET projects** plus an optional UI project, following the naming and responsibility rules below. Never collapse layers or merge responsibilities.

---

## Repository Layout

```
Leveraged-Platform/
├── .config/
│   └── dotnet-tools.json          ← EF Core migration tool config (dotnet-ef 10.0.1)
├── Build/
│   └── <service>-<env>.yml        ← One pipeline YAML per service per environment
├── LP.<ServiceName>/          ← API host (entry point)
├── LP.<ServiceName>.Core/     ← CQRS — queries, commands, handlers, validators
├── LP.<ServiceName>.Domain/   ← Entities, interfaces (no framework deps)
├── LP.<ServiceName>.Infra/    ← EF Core, repositories, external adapters
├── LP.<ServiceName>.UI/       ← React micro-frontend (if applicable)
└── LP.Services.Plumbing/      ← Shared platform library (never modify)
```

---

## Step-by-Step: Scaffolding a New Service

### Step 1 — Create the four .NET projects

```
dotnet new webapi   -n LP.<ServiceName>
dotnet new classlib -n LP.<ServiceName>.Core
dotnet new classlib -n LP.<ServiceName>.Domain
dotnet new classlib -n LP.<ServiceName>.Infra
```

### Step 2 — Set project references

```
LP.<ServiceName>       → references Core, Domain, Infra, Services.Plumbing
LP.<ServiceName>.Core  → references Domain
LP.<ServiceName>.Infra → references Domain, Core
LP.<ServiceName>.Domain → no project references
```

### Step 3 — NuGet packages per layer

| Project | Required Packages |
|---------|------------------|
| API host | `Autofac.Extensions.DependencyInjection`, `MediatR.Extensions.Autofac.DependencyInjection`, `Swashbuckle.AspNetCore`, `Amazon.Extensions.Configuration.SystemsManager` |
| Core | `MediatR`, `FluentValidation` |
| Domain | *(none — keep framework-free)* |
| Infra | `Npgsql.EntityFrameworkCore.PostgreSQL`, `Microsoft.EntityFrameworkCore.Tools` |

### Step 4 — Create `ServiceStartup.cs` in the API host

```csharp
namespace LP.<ServiceName>
{
    public class ServiceStartup : ServiceStartupBase<ServiceStartup, PRO_ClaimsHandler>
    {
        public ServiceStartup(WebApplicationBuilder builder) : base(builder) { }

        // Required overrides
        protected override bool UseSwagger => true;
        public override string Version => "v1";
        public override string Title => "LP.<ServiceName>";
        protected override bool UseServiceBus => false;
        protected override bool UseAzureInsights => false;
        protected override bool UseSerilog => true;

        // Register repositories and DbContext
        protected override void DomainConfigRegistrations(IConfiguration config, IWebHostEnvironment env)
        {
            this.AddScoped<I<Name>Repo, <Name>Repo>();
            // NOTE: <Name>DBContext is registered in Program.cs before Init().
        }

        // Register domain services
        protected override void DomainInfraRegistration(ServiceProvider serviceProvider, IWebHostEnvironment env)
        {
            // e.g. this.AddScoped<ISomeService, SomeService>();
        }

        // Register every MediatR handler + validator pair
        protected override void RegisterMediatR()
        {
            this.RegisterRequestHandler<
                Get<Entity>Query,
                Get<Entity>QueryResponse,
                Get<Entity>Query.Get<Entity>QueryHandler,
                Get<Entity>QueryValidator>();

            // Repeat for each query/command
        }

        protected override void Health(StringBuilder builder, IWebHostEnvironment env,
            IAppConfiguration config, HttpContext context, IMediator mediator)
        {
            var rsp = mediator.Send(new HealthQuery());
            rsp.Wait();
            builder.Append(rsp.Result.Response);
        }
    }
}
```

### Step 5 — `Program.cs` (minimal)

```csharp
var builder = WebApplication.CreateBuilder(args);
var startup = new LP.<ServiceName>.ServiceStartup(builder);
startup.Init();
var app = builder.Build();
startup.Configure(app);
app.Run();
```

### Step 6 — Domain layer skeleton

```
LP.<ServiceName>.Domain/
  Entities/
    <Entity>.cs             ← Plain C# class, no framework attributes
  Interfaces/
    I<Name>Repo.cs          ← Repository interface
    I<Name>DBContext.cs     ← DbContext interface
```

### Step 7 — Core layer skeleton

```
LP.<ServiceName>.Core/
  Queries/
    Health/
      HealthQuery.cs        ← Query + Handler + Response co-located
      HealthQueryValidator.cs
    Get<Entity>/
      Get<Entity>Query.cs   ← Query + Handler + Response co-located
      Get<Entity>QueryValidator.cs
  Commands/
    Create<Entity>/
      Create<Entity>Command.cs
      Create<Entity>CommandValidator.cs
```

### Step 8 — Infra layer skeleton

```
LP.<ServiceName>.Infra/
  <Name>DBContext.cs        ← EF Core DbContext + IModelCreating mappings
  <Name>Repo.cs             ← Repository implementation
```

### Step 9 — Controller skeleton

```csharp
[Route("/api/v1/[controller]")]
[AuthorizePage()]
public class <Name>Controller : ControllerBaseX<<Name>Controller>
{
    [HttpGet]
    public async Task<Get<Entity>QueryResponse> Get([FromQuery] Get<Entity>Query query)
        => await Mediator.Send(query);

    [HttpPost]
    public async Task<Create<Entity>CommandResponse> Create([FromBody] Create<Entity>Command command)
        => await Mediator.Send(command);
}
```

### Step 10 — Add pipeline files

Create two files in `Build/`:
- `<service>-core.yml` — CI build (NuGet restore → build → publish → artifact)
- `<service>-prod.yml` — Docker deploy (extends `pipeline-template.yml`)

---

## Folder Naming Reference

| What | Convention | Example |
|------|-----------|---------|
| Service name | PascalCase | `LP.Orders` |
| Namespace | Mirrors project name | `LP.Orders.Core.Queries.GetOrder` |
| Query folder | Feature name | `Core/Queries/GetOrder/` |
| Command folder | Feature name | `Core/Commands/CreateOrder/` |
| Repository | `<Name>Repo` | `OrderRepo` |
| DbContext | `<Name>DBContext` | `OrderDBContext` |
| Controller | `<Name>Controller` | `OrdersController` |

---

## Health Endpoint (Required on Every Service)

Every service must implement a `HealthQuery` in `Core/Queries/Health/`:

```csharp
public class HealthQuery : IRequest<HealthQueryResponse>
{
    public class HealthQueryHandler : IRequestHandler<HealthQuery, HealthQueryResponse>
    {
        public Task<HealthQueryResponse> Handle(HealthQuery request, CancellationToken ct)
            => Task.FromResult(new HealthQueryResponse { Response = "Healthy" });
    }
}
public class HealthQueryResponse { public string Response { get; set; } }
public class HealthQueryValidator : AbstractValidator<HealthQuery> { }
```

And expose it via a public endpoint on the controller:
```csharp
[HttpGet("health")]
[AllowAnonymous]
public async Task<HealthQueryResponse> Health() => await Mediator.Send(new HealthQuery());
```
