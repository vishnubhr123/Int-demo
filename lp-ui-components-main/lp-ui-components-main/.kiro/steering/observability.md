---
steering-version: 1.0.0
inclusion: auto
description: Observability patterns for structured logging, metrics, and CloudWatch integration
---

# Observability — Leveraged Platform

Services in the Leveraged platform are .NET 10 / Clean Architecture / CQRS hosts with Serilog emitting to CloudWatch Logs, a React 19 Module Federation shell on the front, Amazon MQ (RabbitMQ engine) for events, and EF Core + PostgreSQL for persistence. This steering file pins down how correlation IDs, structured logs, metrics, dashboards, and alerts are handled so every service behaves the same way in ops.

## Correlation ID Propagation

Correlation IDs flow through every request, log line, metric dimension, and downstream call. They are introduced by `LP.Services.Plumbing` middleware and surfaced everywhere Serilog writes.

| Hop | What happens |
|-----|--------------|
| Incoming HTTP request | `CorrelationIdMiddleware` (from `LP.Services.Plumbing`) reads `X-Correlation-Id`. If absent or malformed, generates a new `Guid.NewGuid().ToString("N")`. |
| ASP.NET Core request pipeline | The value is pushed into `Activity.Current.Baggage` and `LogContext.PushProperty("CorrelationId", value)` so every Serilog enricher sees it. |
| MediatR handlers | Inherit the value from `LogContext`; never reconstruct. The `LoggingBehavior<TRequest, TResponse>` pipeline logs entry/exit with `CorrelationId`, `UserId`, `CustomerId`. |
| Outbound HTTP (`InternalServiceBase`) | Adds `X-Correlation-Id` header automatically via `CorrelationIdHandler : DelegatingHandler`. Raw `HttpClient` is not permitted. |
| Amazon MQ publishes | Published via `IMessagePublisher`; correlation ID written to the AMQP `correlation_id` property and to the message envelope `metadata.correlationId`. |
| Amazon MQ consumers | `MessageHandlerBase` reads the envelope and restores `LogContext` before dispatching. |
| React front-end | `BaseService` Axios hook generates `X-Correlation-Id` per user action if none is active and echoes it into the returned `response.headers` so Kiro dashboards can jump browser → API. |
| Log sink | Every CloudWatch log event carries `CorrelationId` as a top-level field (not inside `Properties`) for CloudWatch Logs Insights filtering. |

Header name is `X-Correlation-Id`. Format is 32 hex characters (no dashes). Do not truncate; never log a correlation ID at `Information` without its context properties.

## Structured Log Field Conventions

All services log via Serilog. `Console` + `CloudWatch` sinks are active when `AWS_REGION` is set; local dev falls back to the `Debug` sink. JSON formatter is `Serilog.Formatting.Compact.CompactJsonFormatter`. Every log event SHALL carry the fields below.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `@t` | ISO-8601 timestamp | yes | Emitted by `CompactJsonFormatter`; always UTC. |
| `@l` | string | yes | One of `Verbose`, `Debug`, `Information`, `Warning`, `Error`, `Fatal`. |
| `@m` / `@mt` | string | yes | Rendered message + message template. |
| `service` | string | yes | Service name, lower-kebab, e.g. `lp-auth`, `lp-budgets`. Enriched in `ServiceStartupBase`. |
| `env` | string | yes | One of `dev`, `qa`, `uat`, `prod`. From `ASPNETCORE_ENVIRONMENT`. |
| `version` | string | yes | Assembly informational version; enriched at startup. |
| `CorrelationId` | string (32 hex) | yes | See above. |
| `UserId` | long | on auth'd requests | Never log on anonymous endpoints. |
| `CustomerId` | long | on auth'd requests | Required on every error log (enforced by `ErrorHandlingMiddleware_SeriLog`). |
| `RequestPath` | string | on HTTP | Populated by request logging middleware. |
| `LatencyMs` | int | on HTTP + MediatR | Emitted at request exit and at handler exit. |
| `StatusCode` | int | on HTTP | HTTP response status. |
| `Exception` | string | on error | Full exception chain; stack traces never leak to the response body outside dev. |

Do not log request bodies, JWTs, passwords, or PII. `UserId` and `CustomerId` are allowed because downstream dashboards rely on them.

## Metric Naming

Metrics are emitted via OpenTelemetry `Meter` instances configured in `ServiceStartupBase` and exported to CloudWatch via the OTel Collector running as an ECS sidecar. Names follow `lp.<bounded_context>.<subject>.<measure>` in snake_case; use periods as the separator.

| Metric | Unit | Aggregation | Dimensions |
|--------|------|-------------|------------|
| `lp.http.server.duration` | ms | histogram | `service`, `route`, `method`, `status_code` |
| `lp.http.server.requests` | count | counter | `service`, `route`, `method`, `status_code` |
| `lp.mediator.handler.duration` | ms | histogram | `service`, `handler`, `outcome` |
| `lp.db.command.duration` | ms | histogram | `service`, `command` (sproc / query tag), `outcome` |
| `lp.rabbit.publish.count` | count | counter | `service`, `exchange`, `routing_key`, `outcome` |
| `lp.rabbit.consume.duration` | ms | histogram | `service`, `queue`, `outcome` |
| `lp.cache.hit.ratio` | ratio 0..1 | gauge | `service`, `cache` |
| `lp.auth.token.issued` | count | counter | `service`, `grant_type` |

Histograms use the default OTel bucket set unless the service opts into a custom `View`. Every metric carries `service`, `env`, and `version` as resource attributes; do not repeat them as dimensions.

## Dashboards

Every service ships with three CloudWatch dashboards, defined as code in the `lp.infra` repo under `dashboards/<service>/`. The template is checked in and a new service clones it on first deploy.

| Dashboard | Widgets |
|-----------|---------|
| `<service>-overview` | RPS, p50 / p95 / p99 latency from `lp.http.server.duration`, error rate (5xx / total), in-flight requests, top 10 routes by latency. |
| `<service>-dependencies` | EF Core command p95 by sproc name, PostgreSQL connection pool saturation (from `Npgsql` meter), RabbitMQ publish / consume rates split by exchange, downstream HTTP call p95 by target service from `CorrelationIdHandler`. |
| `<service>-business` | Per-service business KPIs (e.g. logins/min for `lp-auth`, budget submissions/min for `lp-budgets`); each bounded context contributes its own widget definitions. |

Every widget exposes a `CorrelationId` link to CloudWatch Logs Insights that runs `fields @t, @m, service, LatencyMs, StatusCode | filter CorrelationId = "<id>"`. Dashboards are grouped into a `leveraged-prod` CloudWatch dashboard folder.

## Alerting Thresholds

Alerts are CloudWatch Alarms routed through SNS → PagerDuty (prod) and Slack `#lp-alerts` (non-prod). Thresholds below are the starting values; a service MAY tighten but not loosen them without sign-off from the platform tech lead.

| Alert | Metric & condition | Window | Severity |
|-------|--------------------|--------|----------|
| High p95 latency | `lp.http.server.duration` p95 > 500 ms | 5 min | warn |
| Severe p95 latency | `lp.http.server.duration` p95 > 1500 ms | 5 min | page |
| Error rate | 5xx rate > 1% of requests | 5 min | warn |
| Error rate (severe) | 5xx rate > 5% of requests | 3 min | page |
| Validation flood | 4xx rate > 10% for 10 min | 10 min | warn |
| DB saturation | Npgsql pool in-use > 80% of max | 5 min | warn |
| Rabbit consumer lag | `lp.rabbit.consume.duration` p95 > 30 s or queue depth > 1000 | 5 min | page |
| Service down | `lp.http.server.requests` == 0 when prior hour average > 1 rpm | 5 min | page |
| Unhandled exception spike | `@l = Error` count > 50 in 5 min from a single `service` | 5 min | page |

Pages require a `CorrelationId` query link in the alert body so the on-call can pivot straight to CloudWatch Logs Insights. Alert definitions live next to the dashboard definitions in `lp.infra/dashboards/<service>/alarms/`.
