# NexBridge

Features and technology: see [docs/NEXBRIDGE_GUIDE.md](docs/NEXBRIDGE_GUIDE.md).

Multi-tenant integration engine and mapping tool, built to replace Mirth Connect 4.6+ (licensed). See `docs/MIRTH_PARITY.md` for what is covered and what is not. See `PLAN.md` for the plan and `docs/STATUS.md` for what is built and what is not.

## What it does
- **Channels**: receive data (file, SFTP, FTP/FTPS, HTTP, MLLP/HL7, Kafka, PostgreSQL, REST API polling, Amazon S3, DICOM), filter and transform it (JavaScript, or C# for platform admins), deliver it (file, SFTP, FTP/FTPS, HTTP, MLLP, Kafka, PostgreSQL, email, S3, DICOM, another channel) with automatic retries.
- **X12 EDI**: parses and validates any X12 file, builds 997/999/TA1 acknowledgments, includes schemas for 810, 820, 824, 834, 835, 850, 855, 856, 860, 997, 999. Other sets (837, 270/271 and so on) are read, converted and acknowledged in generic mode; add a schema in `src/Engine.Formats.X12/Schemas/sets.txt` for full validation.
- **Mapping Studio**: no-code mapping between X12, CSV, JSON, XML and HL7 v2 with a two-pane drag-and-drop mapper, lookup tables, tests, review and publish.
- **Scheduler and alerts**, **AI assistant** (optional), **Mirth channel importer**, audit log, tenants, roles.

## Run locally
1. `docker compose -f infra/local/docker-compose.yml up -d`  (PostgreSQL, Kafka, SFTP test server)
2. `cd web/admin-console && npm install && npm run build`  (builds the UI into src/Engine.Api/wwwroot)
3. `cd src/Engine.Api && dotnet run --launch-profile http`  then open http://localhost:5229

Development sign-ins (each must change the password at first login):
- Platform admin: `super@nexbridge.local` / `ChangeMe!12345`
- Demo tenant "Acme": `admin@acme.local`, `editor@acme.local`, `viewer@acme.local` / `ChangeMe!12345`

## Test
- `dotnet test NexBridge.slnx` (needs the docker stack running; integration tests create a throw-away database). 
- Browser test of the Mapping Studio: start the API, then `cd web/e2e && npm install && node run.mjs` (uses Microsoft Edge or Chrome).

## Configuration (environment variables or appsettings)
| Setting | Meaning |
|---|---|
| `Jwt__Key` | Signing key, 32+ characters. Required. |
| `ConnectionStrings__App` / `__Owner` | Runtime user (non-superuser, so row-level security applies) and migration user. |
| `Seed__AdminEmail` / `Seed__AdminPassword` | Creates the first platform admin. |
| `Engine__RunEngine` | `false` on API-only nodes. |
| `Engine__ConnectivityCheckMinutes` | How often connectors are tested (default 5, 0 = off). |
| `Engine__DispatcherParallelism`, `Engine__DispatcherBatchSize` | Deliveries in parallel (16) and per batch (200). |
| `Engine__ArchiveBeforePrune` | Archive messages before pruning (default on). |
| `Engine__ArchiveBucket`, `Engine__ArchiveRegion` | Archive to S3 instead of `DataRoot`. |
| `Sso__*` (`TenantSlug`, `AllowedDomains__0`, `GroupRoles__<group>`, issuer, client id/secret) | OIDC single sign-on. Single node only. |
| `Engine__AllowAbsolutePaths`, `AllowPrivateNetworkTargets`, `AllowCSharpScripts` | Keep `false` in production. |
| `Ai__Provider` | `none` (default), `bedrock` or `openai` (any OpenAI-compatible endpoint, including local models). |
| `Ai__SendRealData` | `false` (default): samples are masked before they reach an AI service. |
| `Alerts__SmtpHost` and related | Mail server for alert emails. |

## Deploy
`Dockerfile` builds the `api` and `worker` images. `infra/k8s/nexbridge.yaml` is a starting point for EKS (API deployment, single worker, ingress). Aurora PostgreSQL, ECR, ACM and Secrets Manager are not created by it yet.
