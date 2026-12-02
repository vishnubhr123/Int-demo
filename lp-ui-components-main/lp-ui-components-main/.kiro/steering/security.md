---
steering-version: 1.0.0
inclusion: fileMatch
fileMatchPattern: "*.cs"
---

# Security — Leveraged Platform (LP)

## Authentication Schemes

Each service uses exactly one, declared via `PolicyName` in `ServiceStartup`:

| Scheme | Handler | Use case |
|--------|---------|----------|
| `JWTAccessPolicyName` | `JwtAuthenticationHandler` | Standard user-facing services |
| `TokenAccessPolicyName` | `TokenAccessHandler` | Token-based (non-JWT) access |
| `AdminAccessPolicyName` | `AdminAccessHandler` | Admin-only internal services |
| `APITokenAccessPolicyName` | `APITokenAuthenticationHandler` | Machine-to-machine integrations |

## Authorization Attributes

Use these from `LP.Services.Plumbing.Authorization` — never plain `[Authorize]`:

### `[AuthorizePage]` — Standard page-level access
```csharp
[AuthorizePage(pageName: "Orders", type: ActionType.AllowView, actionName: "list", appType: 1)]
[AuthorizePage()]  // default — enforces JWT auth
```

`ActionType`: `AllowAdd = 1`, `AllowEdit = 2`, `AllowRemove = 3`, `AllowView = 4`

### `[TryAuthorize]` — Soft auth (doesn't block on failure)
### `[AuthorizeAPIToken]` — Machine-to-machine endpoints
### `[AllowAnonymous]` — Override class-level auth for public endpoints

## JWT Token Structure

Claims: `RightsName`, `CategoriesName` (int[]), `FacilitiesName` (int[]), `TimeName` (DateTime.Ticks), `RTokenName`

JWT secret from `IAppConfiguration.JWTSecret` (AWS SSM Parameter Store — never hardcoded). Validation: `ClockSkew = TimeSpan.Zero`.

## Token Refresh

Tokens older than 60 minutes auto-refreshed by `RefreshTokenBehaviour` (MediatR post-processor). New token in `x-refresh-token` header.

Opt out with `ISkipTokenRefresh` marker interface on login/auth queries.

## Claims Handler (`IClaimsHandler`)

Each service registers its own via `ServiceStartupBase<T, TClaimsHandler>`. Most use `PRO_ClaimsHandler`.

## Working Context (`IWorkingContext`)

Request-scoped user identity — inject in handlers:
```csharp
var userId = _context.Identity?.UserId;
var customerId = _context.Identity?.CustomerId;
```

## Security Rules for Code Generation

| Rule | Reason |
|------|--------|
| Always `[AuthorizePage()]` at controller class level | Secure by default |
| Only `[AllowAnonymous]` on explicitly public endpoints | Never leave auth as opt-in |
| Never hardcode JWT secrets | Use `IAppConfiguration.JWTSecret` |
| Never log Authorization headers, passwords, or tokens | PII protection |
| Use `ISkipTokenRefresh` on login/auth queries | Prevents circular refresh |
| Use `IWorkingContext` for current-user data | Don't re-query DB for authenticated user |
| Use `[AuthorizeAPIToken]` for system-to-system | Separates user auth from machine auth |
