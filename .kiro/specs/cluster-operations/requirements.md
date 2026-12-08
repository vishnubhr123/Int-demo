# Requirements: Cluster operations

## Introduction

NexBridge runs on several servers sharing PostgreSQL: deliveries are claimed with SKIP LOCKED, polling sources hold leases, and schedules claim each run once. Gaps: "Run now" works only on the server that holds the source lease, a server that stops does not drain its work in an orderly way, one tenant can use all delivery capacity, and there are no standard metrics or dashboards. This feature closes those gaps and documents disaster recovery.

Comparable products: Rhapsody (high availability, monitoring), IBM Sterling (adapter clustering, perimeter services), Mirth Connect commercial clustering.

## Requirements

### Requirement 1: Run now from any server

1. WHEN "Run now" or a schedule's Run now reaches a server that does not hold the channel's source lease, THE System SHALL forward the request to the lease holder and SHALL return its result.
2. THE System SHALL authenticate server-to-server calls with a shared secret from configuration, never with user tokens, and SHALL accept them only on the internal port.
3. IF the lease holder does not answer within 5 seconds, THEN THE System SHALL return a clear error naming the server.

### Requirement 2: Rolling deploy and graceful drain

1. WHEN a server receives SIGTERM, THE System SHALL report not-ready, stop taking new deliveries and new source reads, release its source leases, finish in-flight deliveries within the drain timeout (default 30 s), and then exit.
2. THE System SHALL let another server take over released leases within 10 seconds (instead of the 40-second expiry).
3. THE System SHALL not lose or duplicate a delivery during a rolling restart of three servers under load, proved by a cluster test.

### Requirement 3: Per-tenant quotas and fair share

1. THE System SHALL let a platform admin set per-tenant limits: messages received per minute, deliveries per minute and stored bytes.
2. WHEN a tenant exceeds its intake limit, THE System SHALL answer HTTP 429 to HTTP sources and SHALL slow polling sources, and SHALL record the event.
3. THE dispatcher SHALL claim deliveries fairly across tenants with due work, so a tenant with a large backlog cannot delay another tenant's deliveries by more than one batch interval.

### Requirement 4: Metrics, traces and dashboards

1. THE System SHALL expose Prometheus metrics on `/metrics` on the internal port: messages received, filtered, errored and sent per channel and tenant, delivery latency histogram, queue depth and oldest age, lease ownership, schedule runs, alert firings, HTTP request metrics and .NET runtime metrics.
2. THE System SHALL emit OpenTelemetry traces (OTLP) for message intake, transformation and delivery, linked by message id, when an OTLP endpoint is configured.
3. THE System SHALL keep metric label cardinality bounded (no message ids or file names as labels).
4. THE repository SHALL include Grafana dashboards (JSON) for overview, per tenant, per channel and cluster health, and Prometheus alert rules.

### Requirement 5: Disaster recovery

1. THE repository SHALL include a DR guide: backup scope (PostgreSQL, blob store, configuration and secrets), Aurora point-in-time restore steps, restore order, RPO/RTO targets and a restore test procedure.
2. THE System SHALL provide a restore check that, after a restore, verifies migrations, RLS policies, leases cleared and channel states.

### Requirement 6: Safety

1. WHILE this feature is built, THE System SHALL keep SKIP LOCKED delivery, source leases, tenant isolation, existing tests, browser checks, layout audit, 375/375 dry run and real-channel harness unchanged and passing.
