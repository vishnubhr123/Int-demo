---
steering-version: 1.0.0
inclusion: fileMatch
fileMatchPattern: "*.cs"
---

# Coding Standards — Leveraged Platform (LP)

## Architecture: Clean Architecture + CQRS

Every microservice is split into four mandatory layers:

| Project Suffix | Responsibility |
|---------------|----------------|
| `<Name>` (API host) | ASP.NET Core host — DI setup, middleware, Startup |
| `<Name>.Core` | CQRS: Queries, Commands, Handlers, Validators (MediatR) |
| `<Name>.Domain` | Entities, interfaces, domain logic — no framework dependencies |
| `<Name>.Infra` | EF Core DbContexts, repositories, external service adapters |

### Layer Dependency Rules
- `Domain` → no dependencies on other layers
- `Core` → depends on `Domain` only
- `Infra` → depends on `Domain` and `Core`
- `API host` → depends on all layers (composition root only)
- Cross-service calls go through `LP.Services.Plumbing.Service.InternalServiceBase`

## Project & Namespace Naming

```
LP.<ServiceName>                     // API host
LP.<ServiceName>.Core                // CQRS layer
LP.<ServiceName>.Domain              // Domain layer
LP.<ServiceName>.Infra               // Infrastructure layer
LP.<ServiceName>.UI                  // React micro-frontend (if applicable)
```

Namespace mirrors project name exactly:
```csharp
namespace LP.Auth.Core.Queries.Login   // folder-based namespace
```

## CQRS Pattern (MediatR)

Query and its handler are co-located in the same file under `Core/Queries/<Name>/` or `Core/Commands/<Name>/`:

```csharp
namespace LP.Auth.Core.Queries.Login
{
    public class LoginQuery : IRequest<LoginQueryResponse>, ISkipTokenRefresh
    {
        public string? UserName { get; set; }
        public string? Password { get; set; }
    }

    public class LoginQueryResponse
    {
        public bool IsSuccess { get; set; }
        public string? Token { get; set; }
    }

    public class LoginQueryHandler : IRequestHandler<LoginQuery, LoginQueryResponse>
    {
        public async Task<LoginQueryResponse> Handle(
            LoginQuery request, CancellationToken cancellationToken)
        {
            // implementation
        }
    }
}
```

### CQRS Naming Conventions
| Type | Suffix |
|------|--------|
| Read operation | `Query` / `QueryHandler` / `QueryResponse` |
| Write operation | `Command` / `CommandHandler` / `CommandResponse` |
| Validator | `QueryValidator` / `CommandValidator` |


## Shared Platform Library (`LP.Services.Plumbing`)

All services must extend the plumbing library — never reimplement cross-cutting concerns:

| Class | Use for |
|-------|---------|
| `ServiceStartupBase` | Abstract base class for every `Startup.cs` |
| `InternalServiceBase` | Base for all inter-service HTTP calls |
| `ValidationBehaviour` | MediatR pipeline — auto-runs FluentValidation before handler |
| `HostBuilder` | Generic host factory — use instead of `Host.CreateDefaultBuilder` |
| `ControllerBaseX<T>` | Base class for all API controllers |

## Key Libraries

| Library | Purpose |
|---------|---------|
| MediatR | CQRS dispatcher |
| FluentValidation | Input validation (pipeline-integrated) |
| Autofac | DI container |
| Entity Framework Core | ORM for CRUD operations |
| EF Core `FromSqlRaw` | Stored procedure calls (no raw Dapper) |
| Serilog → CloudWatch | Structured logging |
| Swagger / SwaggerGen | API documentation |
| AWS SSM Parameter Store | Service discovery |
| Amazon MQ (RabbitMQ engine) | Async messaging |
| Application Insights | APM / telemetry |

## General C# Conventions

- Async all the way down — every I/O method must be `async Task<T>`
- Nullable reference types enabled — use `?` annotations, never suppress warnings blindly
- No `new()` in handlers — use constructor injection for all dependencies
- Records for DTOs/responses where immutability is appropriate
- Sealed classes for command/query handlers (they should not be subclassed)
- `var` for local variables when type is obvious from right-hand side
- Regions are discouraged — prefer smaller, focused files
- No AutoMapper — use explicit mapping methods
- Use `System.Text.Json` for serialization (not Newtonsoft for new code)

## EF Core / Database

- Use migrations (stored under `.config/`)
- Complex reads use EF Core `FromSqlRaw` + stored procedures for performance (no raw Dapper)
- DbContext lives in `*.Infra` — never referenced from `*.Core` or `*.Domain`
- Repository interfaces declared in `*.Domain`, implemented in `*.Infra`
- Use PostgreSQL `xmin (PostgreSQL system column)` for optimistic concurrency via EF Core's `IsRowVersion()`
- Don't call `Update()` on already-tracked entities — change tracking handles it
- Cache expensive lookups — don't call the same method twice in one flow

## Security & Trust Boundaries

- 500 error responses must NOT leak `ex.Message` or stack traces — return generic message, log server-side
- Display names must be resolved server-side from authoritative DB tables — never trust client-supplied values

## Logging

All logging via Serilog with structured properties, shipped to CloudWatch:
```csharp
_logger.LogInformation("Processing {CommandType} for user {UserId}",
    command.GetType().Name, command.UserId);
```
- Never log sensitive data (passwords, tokens, PII)
- Use log levels correctly: `Debug` for trace, `Information` for business events, `Warning` for recoverable issues, `Error` for exceptions

## Developer Documentation (Mandatory)

Every feature built through AI-DLC must include developer-facing documentation. This is a blocking requirement — code generation is not complete until documentation exists.

### Code-Level Documentation
- All public classes and interfaces must have XML doc comments (`/// <summary>`) explaining purpose and usage
- All public methods must have XML doc comments with `<param>`, `<returns>`, and `<exception>` tags where applicable
- Complex business logic must have inline comments explaining the "why", not the "what"
- Non-obvious design decisions must reference the spec section that drives them

### API Documentation
- Every new API endpoint must have a corresponding entry in a `README.md` or `API.md` within its project folder
- Include: route, method, auth requirements, request/response JSON examples, error responses, and business rules
- Swagger/OpenAPI annotations on controller actions (`[ProducesResponseType]`, `[SwaggerOperation]`) where supported

### Architecture Documentation
- New subsystems must have a `README.md` at the project root explaining: purpose, key interfaces, data flow, dependencies, how to run/test locally
- Database schema changes must include a migration script comment block explaining the change and its business rationale

### Frontend Documentation
- New React components must have a JSDoc comment block explaining purpose, props, and usage
- Complex hooks must document their return values and side effects
- New pages must be listed in the project's route documentation

### When Documentation Is Required
- During Code Generation: documentation is part of the code generation plan, not a follow-up task
- During Code Review: missing documentation is a blocking finding
- After Construction: Build and Test instructions must reference the documentation produced

## Do / Don't

| Do | Don't |
|----|-------|
| Co-locate handler with its query/command | Scatter handler files across the project |
| Extend `ServiceStartupBase` and `ControllerBaseX` | Reimplement cross-cutting concerns |
| Use FluentValidation in the MediatR pipeline | Validate inside handler logic |
| Use `FromSqlRaw` + stored procs for complex reads | Write raw SQL strings inline in handlers |
| Keep `Domain` layer framework-free | Reference EF, MediatR, etc. from `Domain` |
| Use `System.Text.Json` for new code | Add Newtonsoft dependencies |
| Resolve display names server-side from DB | Trust client-supplied display values |
| Include XML doc comments on public APIs | Ship code without documentation |
| Cache expensive lookups | Call the same method twice in one flow |
