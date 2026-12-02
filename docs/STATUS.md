# Status

## Phase 0: done. Phase 1 and 2: done (see below for known gaps)

### Phase 1 (core platform)
- PostgreSQL schema with row-level security per tenant; runtime uses a non-superuser role; audit log is append-only.
- Login (PBKDF2, lockout after 5 failures, forced password change, JWT), roles Viewer/Editor/TenantAdmin/SuperAdmin, tenants, users, audit log.
- Channel model with versions, deploy/undeploy, message store (raw, transformed, per-destination status), search, reprocess, resend, dashboard, retention pruning.
- React console: login, dashboard, channels (no-code connector forms, script tester), messages, users, tenants, audit.

### Phase 2 (connectors and scripting)
- Sources: file, SFTP, FTP/FTPS, HTTP (/ingest/{channelId}), MLLP, Kafka, PostgreSQL.
- Destinations: file, SFTP, FTP/FTPS, HTTP, MLLP, Kafka, PostgreSQL, another channel.
- JavaScript (Jint, sandboxed, time/memory limits, Mirth-style msg/channelMap/globalMap/sourceMap/logger) and C# (Roslyn, platform admins only).
- Durable destination queue in PostgreSQL with exponential back-off, DLQ-style ERROR state, resend.
- Tests: 35+ unit and integration tests, including real SFTP and Kafka round trips and tenant isolation checks.

### Known gaps (planned)
- DICOM, SMTP, SQL Server connectors, S3 payload offload (payloads are in PostgreSQL for now).
- Kafka is used as a connector, not yet as the internal bus. The engine runs inside the API host; Engine.Worker is a placeholder for splitting later.
- Mirth-style code template libraries, alerts, SSO/LDAP, clustering.
- Next: Phase 3 X12 engine (810, 850, 856, 997, ...), then Mapping Studio.
