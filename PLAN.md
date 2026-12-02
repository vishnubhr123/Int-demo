# Integration Engine (working name: "NexBridge") – Product & Build Plan

Status: DRAFT for approval. No code is written until this document is approved.

Goal: a full replacement for the licensed Mirth Connect (NextGen) that runs on AWS, supports two-way data flow, and has a second, no-code product area where support staff (non-experts) can build and maintain mappings.

---

## 1. Product Overview

Two products on one platform.

| Part | Users | Purpose |
|---|---|---|
| **A. Engine + Admin Console** | Integration engineers, DevOps | Channels, connectors, scripting, monitoring, deployment (Mirth parity and beyond) |
| **B. Mapping Studio** | Support / business analysts (non-experts) | Visual, guided mapping and transformation of any file/message type, with AI help and a safe test-and-publish flow |

Shared: Scheduler, Connection Hub, Message Store, Audit, RBAC, AI Assistant (RAG).

---

## 2. Mirth Feature Parity Checklist (open source + licensed tier)

Verify against the exact Mirth version you run today. Items marked (L) are licensed/commercial in Mirth.

### 2.1 Core engine
- Channels with source connector, destination connectors, filters, transformers, response handling
- Channel groups, tags, dependencies, deploy/undeploy/pause/halt, start/stop per connector
- Message lifecycle statuses: Received, Filtered, Transformed, Sent, Queued, Error, Pending
- Destination queues with retry, back-off, thread count, rotate, ordering guarantees
- Source queueing, respond-before / respond-after processing
- Reprocess, resend, message export/import, remove, bulk operations
- Message browser with search on metadata, content, custom metadata columns
- Attachments (large payloads, S3-backed)
- Code template libraries, global scripts (deploy, undeploy, preprocessor, postprocessor)
- Global / channel / connector / response maps
- Data pruner and archiver (policy-based)
- Alerts (error, channel state, custom) with email, Slack/Teams, SNS, webhook
- Settings, server configuration backup/restore, channel import/export
- Event/audit log, dashboards, statistics
- Users, roles, permissions (L: advanced RBAC, LDAP/SSO)
- Clustering and high availability (L)
- Channel history / versioning with diff and rollback (L)
- Extensions/plugin model

### 2.2 Connectors (source and destination)
| Category | Connectors |
|---|---|
| Healthcare | MLLP/TCP (HL7 v2), DICOM, FHIR (REST client + server), HL7 v3/CDA, IHE (XDS) basics |
| Files | SFTP, FTP/FTPS, local/network share, S3, Azure Blob (optional), SMB |
| Databases | SQL Server, PostgreSQL, MySQL, Oracle, DynamoDB (poll + write, stored procs) |
| Web | HTTP/HTTPS listener and sender, REST, SOAP/WSDL, GraphQL, WebSocket, Webhooks |
| Messaging | Kafka, Amazon SQS, SNS, EventBridge, Kinesis, RabbitMQ, JMS/ActiveMQ bridge |
| Email | SMTP out, IMAP/POP3 in |
| Scripting | JavaScript Reader/Writer, C# Reader/Writer |
| Other | AS2 (EDI), Document/PDF writer, Channel Reader/Writer (channel-to-channel via Kafka), gRPC |

### 2.3 Data formats
- HL7 v2.x (all versions), HL7 v3/CDA, FHIR R4/R5, DICOM
- X12 EDI: 810, 820, 834, 835, 837 (P/I/D), 850, 855, 856, 270/271, 276/277, 278, 997, 999, TA1
- EDIFACT, NCPDP, TRADACOMS (phase 3)
- CSV, fixed-width, delimited (custom), JSON, XML, YAML, Excel (xls/xlsx), PDF text extraction, Parquet, Avro
- Binary / zipped / encrypted (PGP) payloads

### 2.4 Mirth-compatible scripting
- JavaScript runtime with the Mirth API surface (`msg`, `tmp`, `channelMap`, `globalMap`, `$c`, `$g`, `logger`, `router`, `Packages` shim where practical) so existing channel scripts run with minimal edits.
- **Migration tool**: import Mirth channel XML / code template XML and convert to native format, with a report of anything not auto-converted.

---

## 3. Part B – Mapping Studio (for non-expert support staff)

### 3.1 Principles
- No code needed for 90% of mappings. Code is optional ("advanced" tab).
- Every action is previewed with real sample data before publishing.
- Safe by design: draft, test, review, publish, rollback. Support users cannot break production.

### 3.2 Two-place mapping screen
Left: source schema/sample. Right: target schema/sample. Center: lines drawn between fields.
1. Upload sample file or pick from a live message in the Message Store.
2. Studio auto-detects format and builds the tree (HL7 segments, X12 loops, JSON paths, CSV columns, XML nodes).
3. Drag a source field to a target field to map. Click a line to add rules.
4. Live preview panel shows output for the selected sample record.
5. Validation panel shows required fields missing, type/length errors, code-set errors.
6. Submit for review, approve, publish to a version, deploy to a channel.

### 3.3 No-code transformation blocks
Direct copy, constant, concatenate, split, substring, trim/case, pad, replace/regex builder, date/time reformat (with timezone), number format, lookup table (code-set / cross-reference), if/else conditions, default value, repeat/loop over segments or loops, merge/split records, group/aggregate, dedupe, sort, filter records, sequence/counter, UUID, hash/mask (PHI masking), call API for enrichment, DB lookup.

### 3.4 Supported conversions (matrix, any-to-any via canonical model)
- X12 810 ⇄ JSON / XML / CSV / DB
- X12 837 ⇄ JSON / CSV / DB; 835 → JSON/CSV; 834 ⇄ CSV
- X12 997/999 generation and parsing (auto-acknowledgment from validation result)
- JSON ⇄ HL7 v2 ⇄ FHIR ⇄ CDA
- CSV / Excel / fixed-width ⇄ HL7, X12, JSON, XML
- XML ⇄ JSON, any ⇄ DB rows
- Heavy files: streaming parser for multi-GB files, record-by-record, with chunked output

### 3.5 Support-friendly features
- Plain-language names and tooltips, glossary for HL7/X12 fields (e.g. "PID-5 = Patient Name")
- Templates gallery: "Lab results to JSON", "Claims 837 to CSV", etc. Clone and edit.
- Smart suggestions: auto-match fields by name, type, sample values
- "Explain this mapping" in plain English; "Why did this record fail?" with highlighted field
- Side-by-side diff between mapping versions
- Test-case library per mapping with pass/fail runs before publish
- Role: Support Editor (can draft/test), Reviewer (approve), Publisher (deploy)

### 3.6 Canonical mapping format
Mappings are stored as versioned JSON/YAML (declarative), compiled by the engine into an execution plan. The visual UI, AI assistant, and API all edit the same document. Escape hatch: a C# or JS function node.

---

## 4. Scheduler and Data Sources

Every channel/job can be triggered by: cron, interval, calendar (business days/holidays), file arrival, event (Kafka/SQS), webhook/API call, manual, or dependency (job B after job A).

Inputs: SFTP, FTP/FTPS, S3, network share, DB query/CDC, REST/SOAP API polling, Kafka, SQS, email attachments, HTTP push.

Features: time zones, retries with back-off, missed-run catch-up policy, concurrency limits, blackout windows, SLA alerts ("file not received by 6 AM"), run history, pause/resume, per-tenant quotas.

Implementation: Quartz.NET or Hangfire (persisted in PostgreSQL) with leader election; AWS EventBridge Scheduler optional for serverless triggers.

---

## 5. Two-Way (Bidirectional) Flow

- Any connector can be source and destination.
- Request/response patterns: HL7 ACK/NACK, X12 997/999, HTTP sync response, DB write-back.
- Correlation ID across inbound and outbound legs, so a reply is tied to its original message.
- Reliable delivery: at-least-once with idempotency keys; exactly-once semantics for Kafka paths using transactional producer + outbox pattern.
- Channel-to-channel routing through Kafka topics.

---

## 6. Architecture

```
            ┌───────────────────────────────────────────┐
            │  Web UI (React + TypeScript)              │
            │  Admin Console | Mapping Studio | Monitor │
            └───────────────▲───────────────────────────┘
                            │ REST + SignalR (live status)
            ┌───────────────┴───────────────────────────┐
            │  API Gateway / Control Plane (ASP.NET Core)│
            │  Auth, RBAC, Channels, Mappings, Versions  │
            └───────┬───────────────────────┬───────────┘
                    │                       │
        ┌───────────▼─────────┐   ┌─────────▼──────────┐
        │ Scheduler Service   │   │ AI Service (RAG)   │
        └───────────┬─────────┘   └─────────┬──────────┘
                    │ commands (Kafka)      │
   ┌────────────────▼───────────────────────▼─────────────┐
   │              Kafka (Amazon MSK)                       │
   │  inbound.* | transform.* | outbound.* | dlq.* | audit │
   └───────▲───────────────▲────────────────▲─────────────┘
           │               │                │
  ┌────────┴──────┐ ┌──────┴───────┐ ┌──────┴────────┐
  │ Connector     │ │ Transform    │ │ Connector     │
  │ Workers (in)  │ │ Workers      │ │ Workers (out) │
  └───────────────┘ └──────────────┘ └───────────────┘
           │               │                │
   PostgreSQL (config, metadata)   S3 (payloads, archives)   OpenSearch (message search)
```

Design choices:
- **Stateless workers** scale horizontally (ECS Fargate or EKS). Kafka gives buffering, ordering per key, replay, and back-pressure, which replaces Mirth's single-JVM queues.
- **Control plane vs data plane** separation: UI/API outage does not stop message flow.
- **Large payloads** stored in S3; Kafka carries a reference (claim-check pattern).
- **Multi-tenant ready** from day one (tenant id on every record, per-tenant keys).

---

## 7. Technology Stack

| Layer | Choice | Why |
|---|---|---|
| Runtime | **.NET 10 (LTS) / C# 14** (fallback .NET 8 LTS if a library blocks) | Latest LTS, performance, AOT options |
| API | ASP.NET Core minimal APIs, gRPC for internal calls, SignalR for live UI | Native, fast |
| Workers | .NET Generic Host `BackgroundService`, TPL Dataflow / `System.Threading.Channels` | Back-pressure aware pipelines |
| Messaging | **Apache Kafka via Amazon MSK** (Confluent.Kafka client), Schema Registry (AWS Glue) | Durable, replayable |
| Database | **PostgreSQL (Amazon Aurora)** primary; SQL Server supported for config and as connector. EF Core + Dapper | Cost and JSONB; SQL Server if you require it (see open questions) |
| Search | Amazon OpenSearch (message browser, full-text over content) | Fast search on millions of messages |
| Object store | Amazon S3 (payloads, attachments, archive, Glacier tiering) | Cheap, durable |
| Cache/locks | Amazon ElastiCache (Redis) | Leader election, rate limits, sessions |
| Scripting | **Jint** or **ClearScript (V8)** for JS (Mirth-compatible API shim); **Roslyn scripting** for C#; sandboxed, with timeouts and memory limits | Both languages supported |
| HL7 v2 | NHapi plus custom lenient parser; MLLP via custom Kestrel/TCP listener | Real-world HL7 is messy |
| FHIR | Firely .NET SDK | Standard |
| X12 / EDI | Schema-driven parser/generator (own engine, with X12 implementation guides as data); evaluate Edifabric or indice libraries for speed | Needs 997/999 validation |
| CSV/Excel | Sep, CsvHelper, ClosedXML/EPPlus alternative, Parquet.Net | Streaming |
| Transform | JSONata-style / Liquid / XSLT 3 (Saxon) plus native C# mapping plan | Multiple styles, one engine |
| Frontend | **React + TypeScript + Vite**, TanStack Query, Tailwind + shadcn/ui, **React Flow** (mapping canvas), Monaco editor (code) | Best-in-class for visual mapping UI |
| Auth | Amazon Cognito or any OIDC (Okta, Azure AD), SAML, LDAP; MFA | SSO |
| Secrets/crypto | AWS Secrets Manager, KMS, envelope encryption for PHI | HIPAA |
| Observability | OpenTelemetry → CloudWatch / Grafana / X-Ray; Serilog structured logs | Traceability |
| IaC / CI | Terraform or AWS CDK (C#), GitHub Actions, Docker, Helm | Reproducible |
| Testing | xUnit, Testcontainers (Kafka, Postgres), Playwright (UI), k6 (load) | Quality |

---

## 8. AWS Deployment

- **Compute**: ECS Fargate (start) → EKS (if needed); Auto Scaling driven by Kafka consumer lag.
- **Network**: VPC, private subnets, NLB for MLLP/TCP listeners, ALB for HTTPS, VPN/Direct Connect/PrivateLink for partner links, AWS Transfer Family as managed SFTP/FTPS front door into S3.
- **Data**: Aurora PostgreSQL (Multi-AZ), MSK, OpenSearch, S3 with Object Lock for compliance archives.
- **Security**: IAM least privilege, KMS CMKs, Secrets Manager, WAF, GuardDuty, CloudTrail, Security Hub.
- **Compliance**: HIPAA-eligible services only, BAA with AWS, PHI encryption at rest and in transit, audit trail for every view/change of message content.
- **DR**: Multi-AZ by default, cross-region backups, documented RPO/RTO.
- **Serverless extras**: Lambda for small custom connectors, Step Functions for long workflows, EventBridge Scheduler.

---

## 9. AI / RAG Assistant

Use Amazon Bedrock (Claude or other models) with a knowledge base (OpenSearch/pgvector).

Knowledge sources: HL7 v2 spec, X12 implementation guides, FHIR specs, partner companion guides, your existing mappings and channels, past error cases, internal docs.

Capabilities, in order of rollout:
1. **Explain**: describe a mapping/channel in plain English; explain an error.
2. **Suggest mapping**: upload source + target samples → proposed field map with confidence scores. User confirms each.
3. **Generate transform code**: C# / JS snippets for complex rules, tested automatically against sample data before being offered.
4. **Generate test data and test cases.**
5. **Troubleshoot**: analyse failed messages and propose fixes.
6. **Migration helper**: convert Mirth channels/scripts.

Guardrails: AI output is always a draft that goes through review; PHI is masked or kept within the AWS account (Bedrock, no training on data); every AI action is audited; prompts and outputs logged without PHI.

---

## 10. Security and Compliance
- RBAC with fine-grained permissions (per channel, per mapping, per environment)
- SSO, MFA, session policies, API keys/tokens with scopes
- Full audit log (who viewed, edited, deployed, reprocessed)
- Field-level encryption and PHI masking in logs and UI
- Content retention policies per channel; legal hold
- Secret never stored in channel config (references to Secrets Manager)
- Sandboxed scripting (no file/network access unless allowed)
- OWASP ASVS checks, dependency scanning, SBOM

---

## 11. Performance and Scale Targets (to be validated by load tests)
- 5,000+ HL7 msgs/sec per cluster on baseline sizing, scaling linearly by adding workers
- Files up to 10 GB streamed with constant memory
- Message search results < 2 s over 100M messages (OpenSearch)
- Zero message loss on worker crash (Kafka offsets committed after durable handoff)

---

## 12. Repository Layout (proposed)

```
/src
  /Engine.Core            domain model, pipeline, message model
  /Engine.Connectors.*    one project per connector family
  /Engine.Formats.*       HL7, X12, FHIR, CSV, JSON, XML
  /Engine.Scripting       JS + C# sandbox, Mirth API shim
  /Engine.Mapping         mapping plan compiler/executor
  /Engine.Scheduler
  /Engine.Api             control plane
  /Engine.Worker          data plane host
  /Engine.Ai              RAG services
  /Engine.Migration       Mirth importer
/web
  /admin-console
  /mapping-studio
/infra                    Terraform/CDK
/tests
/docs
```

---

## 13. Roadmap (solo developer + Kiro)

Assumptions: one developer, Kiro writes most code, the developer reviews, tests and runs deployments. Estimates are for working part-time to full-time on this alone; they are rough. Each phase ends with something runnable and tested, so work can stop at any phase boundary with a usable product.

### Solo-build rules
- **Modular monolith first.** One .NET solution, one API host, one worker host. Split into services only if load requires it.
- **Everything X12 is data, not code.** One schema-driven X12 engine reads implementation-guide definitions (JSON). Adding a transaction set means adding a schema file, not writing a new parser. This is what makes "all X12" feasible for one person.
- **Start with cheap AWS parts**: ECS Fargate, Aurora Serverless v2 PostgreSQL, MSK Serverless (or a single-broker Kafka in dev), S3, Secrets Manager, Cognito. Add OpenSearch only when Postgres full-text search is too slow.
- **Kiro workflow per feature**: spec (requirements, design, tasks) then code then tests. Tests are required before a phase closes.
- Docker Compose for local dev (Postgres, Kafka, MinIO, SFTP test server).

| Phase | Est. duration | Deliverables |
|---|---|---|
| **0. Setup** | 1 wk | Repo, solution skeleton, Docker Compose, CI, conventions, steering docs for Kiro |
| **1. Core platform** | 6-8 wks | Tenant-aware Postgres schema (RLS), auth (Cognito/OIDC) + RBAC, channel model, Kafka pipeline, message store (Postgres + S3), basic Admin Console (channels, dashboard, message browser) |
| **2. Connectors + scripting** | 8-10 wks | SFTP, FTP/FTPS, S3, HTTP/REST, DB, Kafka, SQS, SMTP, MLLP; JS (Jint) and C# (Roslyn) transformers, filters, queues/retry/DLQ, reprocess, Mirth API shim |
| **3. X12 engine (all sets)** | 8-10 wks | Schema-driven parser/generator/validator (envelopes ISA/GS/ST, loops, segments, qualifiers, syntax and implementation-guide validation). Auto 997/999 and TA1. See 3a for the transaction-set list |
| **4. Mapping Studio v1** | 8-10 wks | Visual mapper (React Flow), trees for X12, CSV, Excel, JSON, XML, HL7, no-code blocks, preview, test cases, versioning, review and publish |
| **5. Scheduler + ops** | 4-5 wks | Cron/interval/file-arrival/event triggers, SLA alerts ("850 not received by 6 AM"), alerting, dashboards, pruner/archiver |
| **6. AI assistant** | 5-6 wks | RAG over X12 guides and your mappings, mapping suggestions, code generation, error explanation |
| **7. HL7 v2, FHIR, Mirth parity** | 8-10 wks | HL7 v2 parser, FHIR connector, Mirth 4.6 XML importer, channel history, SSO/LDAP, clustering/HA, remaining connectors |
| **8. Hardening + go-live** | 4-6 wks | Load tests, security review, HIPAA checklist, shadow run versus Mirth, cut-over |

Approximate total: 13-17 months solo. **Usable MVP = phases 0-4** (about 7-9 months): receive and send X12 over SFTP/AS2/HTTP, map visually, acknowledge, monitor. Pipelines are validated against your real trading-partner files first.

### 3a. X12 transaction sets in scope (all in phase 3, schema files)
Procurement and invoicing core:
- 810 Invoice, 850 Purchase Order, 855 PO Acknowledgment, 856 Advance Ship Notice, 860 PO Change, 865 PO Change Ack, 820 Payment/Remittance, 824 Application Advice, 830 Planning Schedule, 832 Price/Sales Catalog, 843 Request for Quotation Response, 845 Price Authorization, 846 Inventory Inquiry/Advice, 852 Product Activity, 861 Receiving Advice, 867 Product Transfer, 875/876 Grocery PO, 880 Grocery Invoice, 940/943/944/945 Warehouse, 997/999 Acknowledgments, TA1
Healthcare and benefits (included, not deferred):
- 834 Benefit Enrollment, 835 Claim Payment, 837 P/I/D Claims, 270/271 Eligibility, 276/277 Claim Status, 278 Authorization, 275 Attachments, 820 (premium payment)
Any further set: add a schema file and mapping templates.

Also supported in the same engine: EDIFACT (ORDERS, INVOIC, DESADV, CONTRL) as a later schema pack.

---
## 14. Cut-over Strategy
1. Run new engine in **shadow mode** next to Mirth (same inputs, compare outputs automatically).
2. Migrate channel by channel, lowest risk first.
3. Keep Mirth as fallback for N weeks per channel, then retire.

---

## 15a. Decisions Recorded

| # | Decision | Source |
|---|---|---|
| 1 | Replace **Mirth Connect, licensed edition**. Version stated as 4.6 earlier and 5.6 later; confirm with `Settings > Server version`. Importer targets the channel/code-template XML of that version. | User (to confirm) |
| 2 | Domain: **logistics / supply chain for healthcare facilities**. Data formats: X12 EDI, HL7, CSV, JSON, DICOM, raw. Original note: a **healthcare organisation, but the integration work is procurement and invoicing** (810, 850, 856 and related). All X12 sets, including 834 and the other healthcare sets, are built together in phase 3. HL7 v2/FHIR move to phase 7. | User (corrected) |
| 3 | Primary database: **PostgreSQL (Aurora)**. | User |
| 4 | **Multi-tenant** from day one: tenant id on every row, row-level security in PostgreSQL, per-tenant KMS keys, per-tenant Kafka topic prefixes and quotas, tenant-scoped RBAC. | User |
| 5 | UI: **React + TypeScript**. | User |
| 6 | Hosting: **EKS (Kubernetes)**. **Local first** (Docker Compose, later local Kubernetes via kind); AWS hosting after project approval. | User |
| 7 | AI (assumed): sees only masked or synthetic data by default. Bedrock inside your AWS account; per-tenant opt-in for real PHI. | Assumed, change if wrong |
| 9 | Team: **one developer with Kiro**. Plan uses a modular monolith and a schema-driven X12 engine. | User |
| 8 | Full custom .NET build. | User |

Multi-tenant impact on the plan:
- Isolation model: shared cluster with logical isolation (row-level security, tenant-keyed topics, per-tenant S3 prefixes and KMS keys). Option for dedicated stacks for large tenants.
- Noisy-neighbour control: per-tenant rate limits, worker pool quotas, Kafka consumer quotas.
- Each tenant has its own connections, secrets, code-set libraries, mappings, users, branding and retention rules.
- Super-admin plane for platform operators; tenant-admin plane for customers.
- Usage metering per tenant (messages, storage, AI calls) for billing.

Healthcare impact: PHI appears mainly in 834, 835, 837 and 270/271. HIPAA controls (audit, encryption, masking, BAA with AWS) are built in phase 1 and apply to every set. HL7 v2 and FHIR are later (phase 7) because current work is procurement.

---

## 15. Open Questions (answered items marked)

Still open: more samples (CSV, HL7, JSON, DICOM, raw) have not reached the workspace; only the X12 810/850 text was pasted. Drop files in /samples. Team size is answered: solo with Kiro.
Answered: Mirth 4.6, healthcare, PostgreSQL, multi-tenant, React.

1. Which Mirth version/edition do you use today, and roughly how many channels and messages per day?
2. Is healthcare (HIPAA/PHI) the main domain, or also retail/logistics EDI? (Affects priority of X12 vs HL7.)
3. Database: PostgreSQL (recommended on AWS) or SQL Server as the primary store?
4. Hosting: ECS Fargate (simpler) or EKS (more control)?
5. Do you want multi-tenant SaaS (many customers) or single-company internal use?
6. UI stack: OK with React + TypeScript, or do you prefer Blazor (all C#)? (React is recommended for the visual mapper.)
7. Which X12 / EDI document types and trading partners are first priority?
8. Is open-source use of existing engines acceptable as building blocks (for example, evaluating the Open Integration Engine fork of Mirth or Apache Camel for patterns)? The plan above is a full custom build in .NET.
9. Team size and target date for the MVP?
10. Is AI allowed to see PHI (Bedrock inside your AWS account), or only masked/synthetic data?

---

## 16. Approval
- [x] Scope (Sections 1-5) approved
- [x] Architecture and stack (Sections 6-8) approved
- [x] AI approach (Section 9) approved
- [x] Roadmap (Section 13) approved
- [x] Remaining open questions (Section 15) answered

After approval, first coding step: Phase 1 solution skeleton, CI, IaC, and the channel/message data model.


Approved by product owner. Phase 0 completed; see docs/STATUS.md.


Build status: see docs/STATUS.md. All phases have working code; the limits are listed there.
