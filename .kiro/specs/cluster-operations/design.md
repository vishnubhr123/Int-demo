# Design: Cluster operations

## Overview

- **Node registry:** a `nodes` table (name, internal URL, started_at, heartbeat_at, draining). Each server heartbeats every 5 s. The lease table already records the holder name, so "who reads channel X" is a join.
- **Forwarding:** `POST /internal/channels/{id}/trigger` on the internal port, authenticated with an HMAC of the body and time using `Cluster__Secret`. Public Run now endpoints call the local engine when it holds the lease, else forward.
- **Drain:** `IHostApplicationLifetime.ApplicationStopping` sets draining, readiness returns 503, `EngineManager` stops claiming, releases leases (`delete from source_leases where node = @me`), waits for in-flight sends up to `Engine__DrainSeconds`, then stops. Lease takeover checks every 2 s for released leases (in addition to the 30 s expiry).
- **Fair share:** the claim query takes up to `batch / active tenants` rows per tenant per round (window function over tenant), still with `FOR UPDATE SKIP LOCKED`; token-bucket limits per tenant in memory, refreshed from `tenant_quotas`.
- **Metrics:** OpenTelemetry .NET SDK with the Prometheus exporter and OTLP exporter; `Meter("NexBridge")` instruments in the engine; `ActivitySource("NexBridge")` spans around intake, script, mapping, delivery.
- **Dashboards:** `infra/grafana/*.json` and `infra/prometheus/alerts.yml`.
- **DR:** `docs/DR.md` and `nexbridge-restore-check` (a command in Engine.Worker).

## Decisions

| # | Question | Recommendation |
|---|---|---|
| D1 | Internal port | Separate Kestrel endpoint (default 8081), not exposed by the ingress. |
| D2 | Package choice | OpenTelemetry.Extensions.Hosting, OpenTelemetry.Exporter.Prometheus.AspNetCore, OpenTelemetry.Exporter.OpenTelemetryProtocol (Apache-2.0). |

## Testing

- Cluster test (`web/e2e/cluster.mjs` extended): three servers, Run now sent to a non-holder; rolling restart under load with exactly-once check; tenant A backlog of 50,000 does not delay tenant B beyond one interval.
- Unit: HMAC check, quota buckets, fair-share query on a seeded database.
- Metrics: scrape `/metrics`, check names and that no unbounded labels exist.
