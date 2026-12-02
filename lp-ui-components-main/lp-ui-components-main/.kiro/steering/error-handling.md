---
steering-version: 1.0.0
inclusion: fileMatch
fileMatchPattern: "*.cs"
---

# Error Handling — Leveraged Platform (LP)

## Core Principle

No `try/catch` blocks in handlers or controllers. All exception handling is centralized in `ErrorHandlingMiddleware` (from `LP.Services.Plumbing`). Controllers and handlers throw; the middleware catches and formats the response.

## The Three Response Shapes

### 1. Success (200 OK)
```json
{
  "serviceCallSucceeded": true,
  "response": { /* your data here */ }
}
```

### 2. Validation Error (400 Bad Request)
```json
{
  "validationErrors": [
    { "propertyName": "UserName", "errorMessage": "UserName is required." },
    { "propertyName": "Password", "errorMessage": "Password must be at least 8 characters." }
  ]
}
```

### 3. Server Error (500 Internal Server Error)
Production:
```json
{ "message": "There was an error while processig the request." }
```
Dev-local only (full details):
```json
{
  "message": "Object reference not set...",
  "stTrace": "   at LP.Auth...",
  "innerException": { "message": "...", "stTrace": "..." },
  "validations": []
}
```

Never expose stack traces or inner exception details in QA/UAT/Prod.

## Middleware Architecture

Two concrete middleware classes — selection is automatic based on `UseSerilog`:

| Class | Logger | Use when |
|-------|--------|----------|
| `ErrorHandlingMiddleware_SeriLog` | `Serilog.ILogger` | `UseSerilog = true` (default) |
| `ErrorHandlingMiddleware_MS` | `ILogger<T>` | `UseSerilog = false` |

## Custom Exception: `ValidationException`

For business-rule failures inside a handler (not caught by FluentValidation):

```csharp
if (user == null)
    throw new LP.Services.Plumbing.Exceptions.ValidationException(
        "User not found",
        new[] { new ValidationFailure("UserId", "No user exists with this ID") }
    );
```

This produces a 400 with `validationErrors` — not a 500. Never throw `System.Exception` for business errors.


## FluentValidation Pipeline (Automatic 400s)

Input validation is handled automatically by `ValidationBehaviour<TRequest, TResponse>` in the MediatR pipeline. When a validator fails, the handler is never called and a 400 is returned.

You do not need to call `validator.Validate()` manually — it runs as part of the pipeline.

## Castle.DynamicProxy Interceptor

A `Castle.DynamicProxy` `Interceptor` wraps all service calls with structured timing logs at `Trace` level. Configured automatically via `ServiceStartupBase` — no action needed in new services.

## Error Logging Convention

All exceptions are logged by the middleware with user context:
```csharp
this._logger
    .ForContext("CustomerId", idnty.Item1)
    .ForContext("UserId", idnty.Item2)
    .Error(exp, "{Message}", message);
```

Every error in CloudWatch carries `CustomerId` and `UserId` — use these for CloudWatch Logs Insights filtering.

## What to Generate vs What to Avoid

| Scenario | Generate this | Never generate this |
|----------|--------------|---------------------|
| Input field missing | FluentValidation rule in validator | `if (field == null) return BadRequest(...)` |
| Business rule violation | `throw new ValidationException(...)` | `return new { error = "..." }` |
| Unrecoverable exception | Let it propagate (middleware catches) | `try { } catch (Exception) { return 500; }` |
| Auth failure | `[AuthorizePage()]` attribute | Manual `if (!User.IsAuthenticated)` checks |
| Controller error response | Nothing — never return error from controller | `return StatusCode(500, ...)` |

## Pipeline Order

```
ErrorHandlingMiddleware       ← catches all unhandled exceptions
↓ UseForwardedHeaders
↓ UseAzureAppConfiguration    ← legacy method name; config source is AWS SSM Parameter Store
↓ UseRouting
↓ UseAuthentication
↓ UseAuthorization
↓ MapControllers
```
