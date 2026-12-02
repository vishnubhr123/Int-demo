---
steering-version: 1.0.0
inclusion: fileMatch
fileMatchPattern: "*.cs"
---

# API Patterns — Leveraged Platform (LP)

## Controller Base

Every controller must extend `ControllerBaseX<TController>` from `LP.Services.Plumbing`:

```csharp
[Route("/api/v1/[controller]")]
[AuthorizePage()]
public class AuthController : ControllerBaseX<AuthController>
{
    // No constructor needed — Mediator is inherited from ControllerBaseX
}
```

`ControllerBaseX<T>` provides:
- `Mediator` property (ISender) — injected automatically
- Standardized error handling middleware hooks
- Logging context for the controller type

## Route Convention

All routes follow the pattern: `/api/v1/[controller]`

- Versioning: always prefix with `/api/v1/`
- `[controller]` resolves to the class name minus "Controller"
- Action routes: lowercase kebab-case (`login`, `validate`, `get-by-id`)

```csharp
// ✅ Correct
[Route("/api/v1/[controller]")]
[HttpPost("login")]
[HttpGet("validate")]
[HttpGet("{id:int}")]

// ❌ Incorrect
[Route("api/AuthController")]
[HttpGet("GetById")]
```

## Controller Rules — Zero Business Logic

Controllers are pure dispatchers. All logic lives in MediatR handlers.

```csharp
[HttpPost("login")]
[AllowAnonymous]
public async Task<LoginQueryResponse> Login([FromQuery] LoginQuery command)
{
    return await Mediator.Send(command);   // ← only line of code in any action
}
```

Acceptable in a controller action:
- `Mediator.Send(...)` dispatch
- `[Authorize]` / `[AllowAnonymous]` / `[AuthorizePage()]` attributes
- `[FromBody]` / `[FromQuery]` / `[FromRoute]` parameter binding

Not acceptable:
- `if` / `switch` logic
- Direct repository or service calls
- Manual validation
- Exception handling (use MediatR pipeline + global middleware)

## Authentication & Authorization

| Pattern | Usage |
|---------|-------|
| `[AuthorizePage()]` on controller class | Default — all endpoints require auth |
| `[AllowAnonymous]` on action | Override for public endpoints (login, health) |
| JWT Bearer | `Authorization: Bearer <token>` header |
| Token refresh | Returned via `x-refresh-token` response header — handled by `BaseService` |
| `ISkipTokenRefresh` on query | Mark queries that should not trigger token refresh |


## API Response Envelope

All responses use a uniform envelope — the backend serializes to this shape automatically via `ControllerBaseX`:

```json
// Success
{
  "serviceCallSucceeded": true,
  "response": { /* actual data */ }
}

// Validation error
{
  "serviceCallSucceeded": false,
  "validationErrors": [
    { "field": "UserName", "message": "UserName is required" }
  ]
}

// General error
{
  "serviceCallSucceeded": false,
  "error": { "code": "AUTH_001", "message": "Invalid credentials" }
}
```

- Never return raw data without wrapping in the envelope
- Never use HTTP 4xx/5xx status codes for business validation failures — always use `validationErrors`
- HTTP 500 is reserved for unhandled exceptions only

## Validation Pipeline

Validation is automatic via `ValidationBehaviour` in the MediatR pipeline:

```csharp
public class LoginQueryValidator : AbstractValidator<LoginQuery>
{
    public LoginQueryValidator()
    {
        RuleFor(x => x.UserName).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Password).NotEmpty().MinimumLength(8);
    }
}
```

- Validator class must be named `<QueryName>Validator` or `<CommandName>Validator`
- If validation fails, the handler is never invoked — pipeline short-circuits and returns `validationErrors`
- Register validators via Autofac assembly scanning (no manual registration needed)

## Inter-Service Communication

Services call each other via `InternalServiceBase` — never raw `HttpClient`:

```csharp
public class AuthServiceClient : InternalServiceBase
{
    public AuthServiceClient(IServiceProvider sp) : base(sp) { }

    public Task<ValidateQueryResponse> ValidateTokenAsync(string token) =>
        GetAsync<ValidateQueryResponse>($"/api/v1/auth/validate", token);
}
```

Service discovery uses AWS SSM Parameter Store — service URLs resolved via environment variables in ECS.

## Async Messaging (Events)

For cross-service events, publish via Amazon MQ (RabbitMQ engine):

- Commands = synchronous (HTTP via `InternalServiceBase`)
- Events = asynchronous (message bus)
- Event classes live in the publishing service's `Domain` layer
- Consumers register handlers in their `Core` layer

## Health & Observability

- Every service exposes `/health` (liveness) and `/health/ready` (readiness) endpoints
- Application Insights telemetry is configured in `ServiceStartupBase` — no additional setup needed
- All request/response logging is handled centrally via Serilog middleware

## Swagger / API Documentation

All controllers and actions are automatically included in Swagger via `SwaggerGen`. Annotate actions where the auto-inferred response type is ambiguous:

```csharp
[HttpPost("login")]
[ProducesResponseType(typeof(LoginQueryResponse), 200)]
[ProducesResponseType(typeof(ValidationErrorResponse), 400)]
public async Task<IActionResult> Login([FromQuery] LoginQuery command) { ... }
```

## Do / Don't

| Do | Don't |
|----|-------|
| Extend `ControllerBaseX<T>` | Use plain `ControllerBase` |
| Use `/api/v1/[controller]` routing | Use custom ad-hoc route strings |
| Dispatch only via `Mediator.Send()` | Put any logic in controller actions |
| Use `[AuthorizePage()]` as default + `[AllowAnonymous]` as exception | Leave endpoints unauthenticated by default |
| Return the uniform envelope shape | Return raw objects or inconsistent shapes |
| Validate in FluentValidation validators | Validate inside handler or controller |
| Use `InternalServiceBase` for service calls | Use raw `HttpClient` |
