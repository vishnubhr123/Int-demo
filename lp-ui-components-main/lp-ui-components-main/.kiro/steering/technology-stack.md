---
steering-version: 1.0.0
inclusion: always
---

# Technology Stack — Leveraged Platform (LP)

| Concern | Technology | Kiro Steering Rule Enforces |
|---------|-----------|---------------------------|
| Backend framework | .NET 10 / C# | C# language version; nullable reference types; file-scoped namespaces |
| Architecture | Clean Architecture + CQRS | Domain has no outward dependencies; Core references Domain only; Infra references Domain + Core; API host is composition root only; no cross-layer shortcuts |
| Dependency injection | Autofac | All DI registrations in ServiceStartup.cs (three override methods); DbContext + MediatR registered in Program.cs before Init(); no separate Autofac module files |
| Data access | EF Core + PostgreSQL (Npgsql) | Repository pattern over DbContext; IQueryable interface in Domain; explicit loading (Entry().Load()) not .Include(); explicit column mapping in OnModelCreating; MigrationsHistoryTable locked to PascalCase; async DB calls |
| Validation | FluentValidation | Every MediatR Command/Query has a paired AbstractValidator\<T\> wired via ValidationBehaviour pipeline; no ad-hoc if/throw validation in handlers; business rule violations use ValidationException |
| Logging | Serilog → CloudWatch | CloudWatch as default sink (active when AWS_REGION set); falls back to debug sink for local dev; Elasticsearch kept as optional; structured logging only; correct log levels; CustomerId + UserId on all error logs |
| Shared library | LP.Services.Plumbing | Use shared abstractions (ServiceStartupBase, ControllerBaseX, InternalServiceBase, ErrorHandlingMiddleware); Steeltoe/Consul removed; IHttpClientFactory for inter-service calls; no re-implementing functionality already in Plumbing |
| Frontend framework | React 19 + TypeScript + Webpack Module Federation | TSX/TS for all components; lp_common controls consumed via Module Federation; Axios via BaseService hook; type declarations for all lp_common modules; CSS with BEM naming |
| Message bus | Amazon MQ (RabbitMQ engine) | Amazon MQ for deployed environments; local dev uses rabbitmq:3-management Docker container (same AMQP protocol); connection via env vars; appsettings per environment |
| Infrastructure | Docker + Azure Pipelines + Azure ACR (current) / GitHub Actions + ECR (planned) | Multi-stage Dockerfiles with libgssapi-krb5-2; docker-compose with Postgres + RabbitMQ + migrate service + app + UI; db-scripts mounted via docker-entrypoint-initdb.d; no local SDK required; DevAuthMiddleware for local dev |
| Backend testing | xUnit + Moq + FluentAssertions + Testcontainers | LP.Template.Tests scaffolded with every service; unit tests per handler/validator/repo; Postgres integration tests via Testcontainers (real DB, real migrations); FsCheck for property-based tests |
| Frontend testing | Jest + React Testing Library | Jest configured with babel-jest; @testing-library/react for component tests; lp_common mocked in test environment; fast-check available for property-based tests |
| UI/browser testing | BrowserStack (Katalon — future) | BrowserStack capabilities via environment variables; data-testid attributes for selectors; future Katalon MCP integration for spec-driven execution |
| Configuration | AWS SSM Parameter Store + appsettings | SSM for deployed environments; appsettings.json + appsettings.Development.json for local; PostgresDbSettings, ElasticSearch, rabbit-bus sections; env var overrides in docker-compose |
| Auth (local dev) | DevAuthMiddleware | Injects fake UserId/CustomerId/Platform claims in Development mode; bypasses JWT for local endpoints; disabled in QA/UAT/prod |
