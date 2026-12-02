# Status

## Phase 0 (done)
- .NET 10 solution `NexBridge.slnx`: Engine.Core, Engine.Formats.X12, Engine.Api, Engine.Worker, xUnit test project. Builds and tests pass.
- React + TypeScript admin console (Vite) in `web/admin-console`. Builds.
- Local stack: `docker compose -f infra/local/docker-compose.yml up -d` (PostgreSQL 17, Kafka KRaft, MinIO, SFTP test server).
- CI: `.github/workflows/ci.yml`.
- Samples: `samples/x12` (810 and 850).

## Next: Phase 1 core platform
Tenant-aware Postgres schema with row-level security, auth + RBAC, channel model, Kafka pipeline, message store, basic Admin Console.

## Open items
- Confirm Mirth version (4.6 vs 5.6).
- Provide CSV, HL7, JSON, DICOM and raw samples under /samples.
