# NexBridge: product overview

NexBridge is an integration engine and no-code mapping platform for healthcare and healthcare logistics. It receives data from trading partners, hospitals and internal systems, validates it, converts it and delivers it, with every message traceable from arrival to acknowledgment. One installation serves many organisations (tenants), each fully isolated from the others.

It handles purchase orders, invoices, ship notices, claims, eligibility and patient data in X12, HL7, FHIR, EDIFACT, XML, JSON, CSV, Excel and DICOM, over SFTP, AS2, HTTP, SOAP, MLLP, databases, message queues, e-mail and cloud storage.

---

## 1. At a glance

| Area | What NexBridge provides |
|---|---|
| Integration engine | Channels with sources, filters, transformers, mappings and destinations; more than 20 connector types; retries, queues and full message history |
| No-code mapping | Mapping Studio: drag-and-drop field mapping, about 55 transformation steps, saved test cases, review and publish workflow, version comparison |
| EDI and healthcare | X12 schemas and implementation guides (837P/I/D, 270/271, 276/277, 846 and others), partner overlays, 997/999/TA1 tracking, AS2, EDIFACT guides, HL7 v2, FHIR, DICOM query/retrieve |
| Operations | Dashboard, message browser, step-by-step channel debugger, monitoring, alerts by Teams, Slack, webhook or e-mail, detailed error e-mails, scheduler, business transaction tracking |
| Trading partners | Partner profiles, a self-service partner portal, onboarding checklist and service levels |
| Change management | Configuration as files, releases with approval and rollback, Git integration, command line, scoped API tokens |
| Security and compliance | Tenant isolation in the database, SSO, LDAP, passkeys, SCIM provisioning, encrypted secrets with key rotation, mutual TLS, PHI masking, legal hold, break-glass access, audit log |
| Scale | Several identical servers on one database, exactly-once delivery, failover, tenant limits, metrics and dashboards |

---

## 2. Core concepts

| Term | Meaning |
|---|---|
| Tenant | One organisation. Its channels, messages, users and settings are invisible to other tenants; this is enforced by the database itself. |
| Channel | One flow: a **source** that receives data, optional steps that check and change it, and one or more **destinations** that deliver it. |
| Message | One item a channel received (a file, an HL7 message, an API call). Every message and every delivery attempt is stored, searchable and can be resent. |
| Mapping | A no-code conversion from one format to another, built in the Mapping Studio, tested, reviewed and published. |
| Partner | A vendor, customer or payer, with its identifiers and the rules that locate each business field in its documents. |
| Release | A frozen set of channels, mappings and settings that is promoted from one environment to another. |

---

## 3. Integration engine

### 3.1 Connectors

| Sources (receive) | Destinations (deliver) |
|---|---|
| Folder (local or shared) | Folder |
| SFTP, FTP, FTPS | SFTP, FTP, FTPS |
| HTTP / REST listener | HTTP / REST call |
| SOAP web service listener (with WSDL) | SOAP web service call |
| FHIR listener (create, read, search, history) | FHIR server |
| MLLP / TCP listener with HL7 acknowledgments | MLLP / TCP sender |
| AS2 listener | AS2 sender |
| Database query (PostgreSQL, SQL Server, Oracle, MySQL/MariaDB) | Database statement |
| REST API polling | Script |
| Amazon S3 | Amazon S3 |
| Kafka, JMS (ActiveMQ, Artemis, Amazon MQ) | Kafka, JMS |
| E-mail (IMAP) | E-mail (SMTP) with attachments |
| DICOM listener (C-STORE), DICOM query/retrieve (C-FIND, C-GET, C-MOVE) | DICOM sender, DICOM query (C-FIND) |
| ASTM, serial port | ASTM, serial port |
| Channel reader, script | Another channel, document writer (PDF, RTF) |

Every connector has a **Test connection** button that explains failures in plain language ("the server refused the password", "nothing is listening on that port").

### 3.2 Channel processing

- Preprocessor, filter, transformer and mapping per channel; each destination can have its own filter, mapping and transformer.
- **Rule Builder**: filters without code. Each rule tests a field (for example X12 `ST.01`, HL7 `PID.5.1`, `order/line[1]/sku` or a map value) with comparisons such as equals, contains, matches a pattern, greater than, exists or is empty, combined with and/or.
- **File content templates** on file, SFTP, FTP and S3 destinations: the file written can be built from channel map values. The message view shows exactly what was written.
- Deploy, undeploy and postprocessor scripts, plus tenant-wide global scripts.
- Retries with back-off and a configurable number of attempts; "respond from" a destination, with response transformers.
- Attachments extracted from large messages; data pruning per channel (messages, content, archive before removal).
- Groups and tags to organise many channels, per-channel access lists, and a revision history of every save.

### 3.3 Formats

| Format | Support |
|---|---|
| X12 EDI | Read and write; schemas for 214, 278, 810, 820, 824, 834, 835, 850, 855, 856, 860, 940, 945, 997, 999; implementation guides (section 5); other transaction sets in generic mode; delimiters read from the ISA |
| HL7 v2 | Read, write, MLLP framing, acknowledgments; `Hl7.parse()` helper in scripts |
| HL7 v3 / CDA, FHIR | CDA format; FHIR listener and destination; templates such as HL7 ADT to FHIR Patient |
| EDIFACT | Read and write; ORDERS, ORDRSP, INVOIC and DESADV guides (D.96A, D.01B); CONTRL acknowledgments |
| NCPDP D.0 | Read and write |
| XML, JSON, CSV, fixed-width | Read and write; field layout editor for fixed-width files |
| Excel | Read |
| DICOM | Store, send, query and retrieve; viewer with tags and a picture of the first frame |

### 3.4 Scripting

- **JavaScript**, sandboxed with time, memory and recursion limits and no access to the server.
- Message objects for X12, HL7, XML, JSON and CSV, with XML-literal syntax and helpers for maps, routing, dates, database connections, files, HTTP and logging.
- **Code library**: shared functions available to every script of a tenant.
- **C#** for platform administrators only.

---

## 4. Mapping Studio

- Two panels show the source and target fields, read from sample files; fields are connected by drawing lines.
- **Suggestions** connect fields with matching names; the optional AI assistant proposes more.
- **Steps** on a connection: case, trim, dates and date arithmetic, numbers and number formats, code lookups, constants, defaults, conditions, sums, value lists, length and required checks, HL7/X12 escaping, Base64.
- **Repeating groups** (one line item becomes one segment) and lookup tables.
- **Live preview** on the sample, and saved **test cases** that must pass before publishing.
- **Workflow**: draft, review, published, with versions. Channels only use published versions.
- **Version comparison**: any two versions side by side, rule by rule, with the saved tests run against both.
- **Gallery** of ready-made mappings and a "start from two partners" option that pre-connects fields both partners define.

---

## 5. EDI and healthcare standards

### 5.1 X12 implementation guides

- Guides for **837P** (005010X222A1), **837I** (005010X223A2), **837D** (005010X224A2), **270/271** (005010X279A1), **276/277** (005010X212) and **846** (004010): loops by qualifier, HL hierarchy, usage, code lists, syntax and situational rules, NPI check digits.
- Errors are returned in the **999** with IK3 (loop), IK4 (element and implementation code) and CTX segments.
- **Partner overlays**: a payer's or partner's companion guide applied on top of a guide for that partner. An overlay can tighten a guide (required segments, fewer codes, patterns, lengths) but never loosen it. Every change is versioned with a diff.
- The **EDI guides** page shows each guide's loop tree and rules, and checks a pasted file with the acknowledgment it would produce.
- Guides are built from public CMS and payer material. Licensed code lists (CPT/HCPCS, CDT) and very large ones (ICD-10) are checked when installed and otherwise reported as not checked.

### 5.2 Acknowledgments and AS2

- **997 / 999 tracking**: every X12 group sent is recorded and matched with the partner's acknowledgment on any channel; overdue, waiting, rejected and accepted groups, with the segment errors of a rejection.
- **TA1**: interchanges that ask for one get a TA1; files with a broken envelope are held and rejected with the note code; outgoing interchanges wait for the partner's TA1.
- **AS2** (RFC 4130): signing (SHA-1 to SHA-512), encryption (AES, 3DES), compression, synchronous and asynchronous receipts with MIC verification, duplicate detection and reasons in the receipt. The **AS2 receipts** page lists every exchange.

### 5.3 Business transaction tracking

- The **Transactions** page follows each order (850 → 855 → 856 → 810) and each claim (837 → 277CA → 835) across all channels.
- Documents are linked by their business number and trading pair; one file with many invoices produces one link per invoice.
- Each transaction shows its steps with due times, a timeline, and a line table of ordered, acknowledged, shipped and invoiced quantities and prices.
- Flags for **late**, **arrived late**, **mismatch** (with tolerances, partial shipments added up), **rejected** and **out of order**; an on-time share per process and partner; alerts for late and mismatching documents.
- Processes are editable and checked against a sample file. Tracking runs in the background and never slows a delivery.

### 5.4 Imaging

- DICOM storage (C-STORE) in and out, and **query/retrieve**: a source that asks a PACS with C-FIND on a schedule and retrieves each new study once (attributes, images by C-GET, or a C-MOVE to an AE title), and a C-FIND destination that answers with JSON.

---

## 6. Operations

### 6.1 Dashboard and messages

- **Dashboard**: status per channel, connection state, received, filtered, queued, sent and errored counts (current or lifetime), and actions to send, pause, resume, start, stop and redeploy.
- **Message browser**: each message with its source row and one row per destination; raw, transformed, response, maps and errors for the source; sent content, response, maps and errors per destination. Formatted views for X12, EDIFACT, HL7, XML and JSON, search highlighting, copy and download.
- Search by channel, status, date, text and custom metadata; reprocess or resend one message or many; export messages and import them into another channel.
- **Send message**: paste a message or choose files, add source values, send up to 100 times.
- **Channel debugger**: run a stored or pasted message through a channel step by step, with the message and maps after each step, without delivering anything.

### 6.2 Monitoring and alerts

- Connections tested every 5 minutes; delivery times (average and 95th percentile), backlog and oldest waiting message per destination; messages per minute; which server reads each source.
- **Alerts** by Microsoft Teams, Slack, other webhooks or e-mail, with cool-down, alert groups and escalation. Triggers include failing messages, missing data, stuck queues, stopped channels, unreachable systems, overdue or rejected 997/999 and TA1, expiring certificates, skipped schedules, late or mismatching business documents and missed partner service levels.
- **Error e-mails**: optionally one e-mail per failed message or failed delivery, with channel, connector, error type, file name, a link to the message, the failing script lines with line numbers, the target and attempt, and a hint for common causes. Subject and body are templates; secrets are masked; a regular expression can limit which errors are mailed; the message can be attached.

### 6.3 Scheduling

- Every polling source checks for data on its own: every few seconds or at set times in a chosen time zone, optionally only on certain days or within an hours window.
- The **Schedules** page starts channels at set times: on time to the second, exactly once across several servers, with next run, run now, run history, skipped runs recorded with the reason, and catch-up after downtime.

### 6.4 Configuration and data

- Per-tenant configuration values (hosts, folders, credentials) that differ between test and production, used as `{{cfg.NAME}}` in settings and in scripts; secret values are masked and encrypted.
- Tenant backup and restore; retention with archiving to compressed files or S3; large message bodies stored outside the database.

---

## 7. Trading partners

- **Partner profiles**: format, how the partner's files are recognised (for example `ISA06 = BUYER`) and where each business field sits. "Try a file" shows who sent a file and what each field holds.
- **Vendor profiles** and invoice rules for accounts payable, with approval and test-to-production promotion.
- **Partner portal**: trading partners sign in with mandatory two-step verification and see only their own data. They send files (with size, type and rate limits), see their files with the 997/999, TA1 and AS2 receipts, follow their onboarding checklist and see their service levels. Moving a partner to production requires approval by a second person.

---

## 8. Change management

- **Environments** page: the whole configuration (channels, mappings, code library, alert rules, configuration key names) as a folder of JSON files with stable ordering and no secrets. An import shows every difference first and applies all items or none; every import can be rolled back.
- **Releases**: a chosen set of items promoted to another installation or tenant. The target's differences are shown, missing configuration keys block the promotion, a second person approves, and the release is applied all at once and can be rolled back in one action. Secret values never travel.
- **Git**: every saved change is committed with its author and a description, and pushed to a remote repository (HTTPS token or SSH deploy key); drift shows where the running configuration and the repository differ.
- **Command line** (`nbx`): list, export, import, deploy, undeploy, send, tail messages and manage releases, for scripts and CI pipelines (see `NBX.md`).
- **API tokens**: scoped (for example `channels:read`, `channels:deploy`, `send`), with an expiry of at most one year and optional IP ranges. Only a hash is stored and the token is shown once.

---

## 9. Security and compliance

**Identity and access**

- Roles (Viewer, Editor, Tenant admin, Platform admin) and per-channel access lists.
- Strong passwords, account lockout, forced change of temporary passwords, idle sign-out, login notice with consent.
- Single sign-on with OpenID Connect and LDAP / Active Directory, with groups mapped to roles.
- Two-step sign-in with authenticator apps or **passkeys and security keys** (WebAuthn), optionally passwordless; a company setting can require phishing-resistant keys only.
- **SCIM 2.0** provisioning of users and groups from the identity provider; deactivation ends the user's sessions.
- **Break-glass access**: designated users obtain emergency administrator rights for at most four hours with a reason; the security group is alerted at once and every action is tagged in the audit log.

**Data protection**

- **Tenant isolation** with PostgreSQL row-level security through a database role that cannot bypass it.
- **Encryption of stored secrets** (connector passwords and keys, secret configuration values, private keys, MFA secrets) with data keys wrapped by a master key file or AWS KMS; keys rotate without downtime. Token signing keys rotate with key ids.
- **PHI masking**: users without the View PHI permission see healthcare content masked with its structure kept (for example `NM1*IL*1******MI*`), in the console, the API and exports. Every unmasked view is audited.
- **Legal hold** by channel, partner, period or search: held messages are kept whatever the retention settings say.
- Secrets are never sent to the browser in clear text; SFTP host keys can be pinned.

**Network and audit**

- **Mutual TLS** on HTTP, SOAP, FHIR, AS2 and MLLP listeners, with trusted certificate authorities and optional certificate pinning; client certificates and CA trust on outgoing connections; a central certificate store with expiry alerts.
- Outbound calls cannot reach private or cloud-metadata addresses unless allowed, checked again at connect time.
- Rate limits on sign-in, incoming messages and partner uploads.
- Append-only **audit log** of who did what and when.
- Automated security scanning in CI (static analysis, dependency, secret and container image scanning), a security policy and a third-party licence list.

---

## 10. Scale, reliability and deployment

- **Several identical servers** share one PostgreSQL database. Deliveries are claimed with `FOR UPDATE SKIP LOCKED`, so each is sent once; each polling source is read by one server at a time and taken over in about 2 seconds when that server stops; listeners run on every server.
- **Graceful drain** on restart, readiness checks for load balancers, and "Run now" from any server.
- **No duplicates after a crash**: a file read twice is recognised by its fingerprint.
- **Tenant limits** on intake, deliveries and storage, with fair sharing of delivery capacity.
- **Large messages**: bodies over 512 KB are stored compressed outside the database; the largest accepted message is configurable.
- **Observability**: Prometheus metrics, OpenTelemetry traces, Grafana dashboards and alert rules.
- **Disaster recovery**: guide and an automated restore check (see `DR.md`).
- **Deployment**: container images for the full server and an engine-only worker; Kubernetes manifests; Terraform for AWS (EKS, Aurora PostgreSQL, EFS, S3, KMS, Secrets Manager, IAM roles for service accounts).

**Measured performance** (one laptop, PostgreSQL in Docker):

| Test | Result |
|---|---|
| Small X12 files, one server | 3,000 files in 17 s (about 10,700 per minute) |
| One file with 5,000 invoices | split into 5,000 messages in 62 s |
| Large single files | 10, 50 and 100 MB in 5.5, 7.0 and 7.5 s |
| HTTP in, file out | about 250 messages per second |
| Two servers, reading server killed mid-run | 2,000 files, each processed once |
| Three servers, rolling restart under load | 600 files, each delivered once |
| Soak with failures (two servers, 10 minutes) | 11,940 messages through a partner outage, a server crash and a database pause: none lost, none duplicated; 95 % delivered within 0.5 s outside the failure windows |

Details are in `SCALING.md`.

---

## 11. Migration and compatibility

- **Channel import**: channel exports from Mirth Connect are converted, including connectors, filters, transformer steps, templates, data types, deploy and postprocessor scripts and code template libraries. Configuration values the channels read are listed for entry on the Configuration page; anything that cannot run is imported switched off with its original code kept.
- **Alert import**: error alerts with their recipients, templates and filters.
- **Script compatibility**: imported JavaScript runs as written, including its maps, helper objects and the common Java classes it uses.
- **Shadow mode**: a server can run next to an existing system on copies of the traffic, capturing what it would send without sending it; a comparison report shows file-by-file differences.
- In a dry run on 375 production channel exports, all 375 load and run once their configuration values are entered.

---

## 12. Technology

### 12.1 Architecture

```
Browser (React + AG Grid)
        │  HTTPS, JSON, signed tokens
        ▼
NexBridge server (ASP.NET Core, .NET 10)          ← one or many identical servers
  • Web console and REST API
  • HTTP, SOAP, FHIR, AS2, MLLP and DICOM listeners
  • Channel engine: sources, scripts, mappings, X12/HL7/EDIFACT, dispatcher
  • Scheduler, alerts, connection monitor, business tracking
        │
        ├── PostgreSQL  (configuration, messages, queue, audit; row-level security per tenant)
        ├── Shared folder or S3 (files, large message bodies, archive)
        └── Partner systems (SFTP, AS2, HTTP, databases, queues, MLLP, e-mail, S3, DICOM)
```

### 12.2 Components

| Area | Technology |
|---|---|
| Runtime and API | C# on .NET 10, ASP.NET Core minimal APIs, JWT and scoped API tokens, rate limiting |
| Database | PostgreSQL 17 with Npgsql and Dapper; row-level security; `SKIP LOCKED` delivery queue |
| Scripting | Jint (sandboxed JavaScript); Roslyn for C# |
| Connectors | SSH.NET, FluentFTP, Confluent.Kafka, Apache NMS (JMS), MailKit, SQL Server, Oracle and MySQL clients, fo-dicom, AWS SDK |
| Security | Fido2 (WebAuthn), AWS KMS, AES-256-GCM |
| Formats and mapping | X12, HL7, EDIFACT and mapping engines written for NexBridge; ClosedXML for Excel |
| Observability | OpenTelemetry, Prometheus exporter |
| Front end | React 19, TypeScript, Vite, React Router, AG Grid Community |
| Infrastructure | Docker, Kubernetes, Terraform (AWS) |

### 12.3 Main settings

| Setting | Purpose |
|---|---|
| `ConnectionStrings__App` / `__Owner` | Database: runtime role without bypass rights, and owner for migrations |
| `Jwt__Key`, `Jwt__PreviousKeys` | Token signing key and keys accepted during rotation |
| `Security__MasterKeyFile` or `Security__KmsKeyId` | Encryption of stored secrets |
| `Engine__DataRoot`, `Engine__BlobBucket`, `Engine__ArchiveBucket` | Shared files, large bodies and archive |
| `Engine__RetentionDays`, `Engine__MaxMessageBytes` | Retention and largest message |
| `Engine__RunEngine`, `Engine__NodeName` | Engine on or off on a server; server name |
| `Cluster__InternalPort`, `Cluster__Secret` | Signed server-to-server calls |
| `Sso__*`, `Ldap__*`, `WebAuthn__*` | Sign-in options |
| `Ai__Provider` | Optional AI assistant (Bedrock or OpenAI-compatible) |

Server settings such as the environment name and colour, idle sign-out, login notice and mail server are set in the console.

### 12.4 Quality assurance

| Kind | Scope |
|---|---|
| Unit and API integration tests | 409 automated tests on a fresh PostgreSQL database per run, including DICOM against Orthanc and KMS against an emulator |
| Browser tests | 114-step end-to-end walk-through and 60 focused checks in Microsoft Edge; every page checked on desktop, tablet and phone |
| Interoperability | AS2 in both directions against an independent implementation; X12 acknowledgments checked with an independent parser |
| Load and resilience | Throughput, failover, rolling restart and soak tests with an independent delivery counter |
| Container | Smoke test of the built image |

---

## 13. Comparison with other platforms

The table compares NexBridge with integration engines and B2B/EDI platforms used in the same space. It is based on each vendor's public documentation, not on hands-on tests of those products. "Not confirmed" means the capability was not confirmed in public material for this document.

| Capability | Mirth Connect (NextGen) | Rhapsody, Cloverleaf, Corepoint | IBM Sterling B2B, Cleo, webMethods | NexBridge |
|---|---|---|---|---|
| Channels, connectors, scripting | Yes | Yes | Yes | Yes, more than 20 connector types |
| HL7 v2, FHIR | Yes | Strong | Partly | Yes |
| X12 and EDIFACT | Yes | Partly | Strong | Yes, with implementation guides |
| X12 implementation guides (837, 270/271…) with partner overlays | No | Not confirmed | Yes | Yes |
| AS2 with receipts | Not built in | Not confirmed | Yes | Yes |
| 997/999 and TA1 reconciliation, overdue alerts | No built-in report | Not confirmed | Yes | Yes |
| Business transaction tracking (order to invoice, claim to payment) | No | Not confirmed | Yes | Yes |
| No-code mapping with test cases and review | Mapper / Message Builder | Strong graphical mapper | Graphical maps | Mapping Studio with review and versions |
| No-code filter rules | Rule Builder | Yes | Yes | Rule Builder |
| Step-by-step channel debugger | Partly | Not confirmed | Not confirmed | Yes |
| Trading partner self-service portal | No | Not confirmed | Yes | Yes |
| Promotion between environments with approval and rollback | Manual export and import | Not confirmed | Yes | Yes |
| Configuration in Git, command line, scoped API tokens | CLI and API users | Not confirmed | Partly | Yes |
| Multi-tenant with database-enforced isolation | No | Not confirmed | Partly | Yes |
| SSO, LDAP, SCIM provisioning, passkeys | SSO and LDAP (commercial) | Not confirmed | SSO and LDAP | Yes |
| Encrypted secrets with key rotation, PHI masking, legal hold, break-glass | Partly | Not confirmed | Partly | Yes |
| Several servers with failover | Commercial extension | Yes | Yes | Yes, on one shared database |
| Metrics, traces and dashboards | JMX | Yes | Yes | Prometheus, OpenTelemetry, Grafana |
| Hosted service with 24/7 vendor monitoring | Not confirmed | Yes (Rhapsody) | Yes | No, operated by the customer |

Sources: vendor product pages and documentation for [IBM Sterling B2B Integrator](https://www.ibm.com/docs/en/b2b-integrator), [IBM webMethods](https://www.ibm.com/docs/en/webmethods-integration), [Cleo Integration Cloud](https://www.cleo.com/cleo-integration-cloud), [Rhapsody Integration Engine](https://rhapsody.health/solutions/integration/rhapsody/) and [Mirth Connect](https://www.nextgen.com/solutions/interoperability/mirth-integration-engine). Content was rephrased for compliance with licensing restrictions.

---

## 14. Technology by process

| Process | How NexBridge does it | Technology |
|---|---|---|
| Receiving files | Folder, SFTP, FTP/FTPS and S3 sources poll on a schedule; one server reads each source (lease), others take over | SSH.NET, FluentFTP, AWS SDK for S3, PostgreSQL leases |
| Receiving messages in real time | HTTP, SOAP, FHIR, AS2, MLLP and DICOM listeners on every server, optional mutual TLS | ASP.NET Core (Kestrel), System.Net sockets, fo-dicom |
| Queues and streams | Kafka and JMS sources and destinations | Confluent.Kafka, Apache NMS (OpenWire) |
| Storing every message | Message, content and each delivery stored; large bodies compressed outside the database | PostgreSQL 17, Npgsql, Dapper, gzip, file share or S3 |
| Filtering and transforming | Rule Builder, sandboxed JavaScript (also imported Mirth scripts), C# for administrators | Jint, Roslyn |
| Mapping formats | Mapping Studio definitions run by the mapping engine | NexBridge mapping engine; ClosedXML for Excel |
| Parsing and validating EDI | X12 and EDIFACT parsers, schemas, implementation guides and overlays | NexBridge X12/EDIFACT engine |
| Acknowledgments | 997, 999, TA1 and CONTRL generated and matched | NexBridge X12/EDIFACT engine, PostgreSQL |
| AS2 | Signing, encryption, compression, receipts with MIC | .NET cryptography (CMS/PKCS#7, X.509) |
| Delivering exactly once | Deliveries claimed with `FOR UPDATE SKIP LOCKED`, retried with back-off | PostgreSQL |
| Business tracking | Outbox written with the message, linked in the background | PostgreSQL, background service |
| Scheduling | Due times claimed once in the database, checked every second | Cron parser, PostgreSQL |
| Alerts and error e-mails | Rules evaluated every 30 seconds; mail and webhooks | MailKit, HTTPS webhooks (Teams, Slack) |
| Monitoring | Metrics, traces, dashboards, readiness checks | OpenTelemetry, Prometheus exporter, Grafana |
| Sign-in and access | Passwords, OIDC, LDAP, TOTP, passkeys, SCIM, scoped API tokens | ASP.NET Core authentication, JWT, Novell LDAP, Fido2 |
| Tenant isolation | Every query runs with the tenant set on the connection; policies in the database | PostgreSQL row-level security |
| Protecting secrets | Secrets sealed with data keys; keys wrapped by a key file or KMS; masked in every answer | AES-256-GCM, AWS KMS |
| Change management | Configuration as files, releases between environments, Git commits | System.Text.Json, git, NexBridge workspace API |
| AI assistant (optional) | Mapping suggestions, error explanations, script drafts; data masked first | AWS Bedrock or an OpenAI-compatible service |
| Web console | Single-page application served by the server | React 19, TypeScript, Vite, AG Grid |
| Running and deploying | Containers on Kubernetes; infrastructure as code | Docker, Kubernetes, Terraform (AWS) |

---

## 15. Validation status

NexBridge has been tested extensively on local infrastructure. The following have not yet been validated in a live environment:

- Deployment to AWS (EKS, Aurora, EFS, S3, KMS, Bedrock); the Terraform plan has been validated but not applied.
- Exchanges with real trading partners, payers and clearinghouses, and acceptance of claims by a payer.
- Single sign-on and SCIM with a specific identity provider (Entra ID, Okta), and passkeys with hardware keys in real browsers.
- A multi-day soak test at production volume.

The detailed status of every feature is kept in `STATUS.md`.


---

## 16. User guide: the menus

This section explains each menu in the console, what it is for, and how to use it. Some menus are shown only to users with the right role (Editor, Tenant admin or Platform admin).

### 16.1 Operations

**Dashboard**
- *What it shows*: every channel with its status (running, stopped, failed), connection state and counts of received, filtered, queued, sent and errored messages.
- *How to use it*: watch the counts during the day. Use the row actions to start, stop, pause or resume a channel, send a message by hand, clear statistics or remove its messages. The log panel at the bottom shows connection events and server messages.

**Channels**
- *What it is*: the list of all channels. A channel receives data (source), checks and changes it, and delivers it (destinations).
- *How to use it*:
  1. **New channel**: give it a name, choose the source type (for example SFTP) and fill in its settings, add one or more destinations, then press **Save**.
  2. Optional tabs: **Filter** (Rule Builder or script), **Transformer**, **Mapping**, **X12** (validation and 997/999), **Retries & pruning**, **Debug**.
  3. Press **Test connection** on a source or destination to check the address and credentials.
  4. Press **Deploy** to start the channel. **Undeploy** stops it.
  5. **Import channel** takes any files (Mirth exports, NexBridge channel files, backups or ZIP files), shows what it found, and creates the channels switched off.
  6. The **Debug** tab runs a message through the channel step by step without sending anything, so you can see the result of each step.

**Messages**
- *What it shows*: every message, with tabs for those needing attention, held, queued, sent and filtered.
- *How to use it*: search by channel, status, date or text. Click a message to see the original, the content after transformation, what each destination sent, the answers and any error. Use **Reprocess** to run it again or **Send again** on one destination. Select several messages to reprocess them together. **Explain this error** gives a plain-language explanation.

**Message browser**
- *What it shows*: one channel's messages in detail, with a row for the source and a row for each destination.
- *How to use it*: choose a channel and a time range. Select a row and use the tabs **Raw**, **Transformed**, **Sent**, **Response**, **Maps** and **Errors**. **Format** shows X12 and HL7 one segment per line. **Export** downloads the messages found; **Send message** sends a new one by hand.

**AS2 receipts**
- *What it shows*: every AS2 message sent or received, with its receipt (MDN) status and MIC.
- *How to use it*: look for receipts that were refused or missing; click through to the message.

**Transactions**
- *What it shows*: each order (850, 855, 856, 810) and claim (837, 277CA, 835) followed across its documents.
- *How to use it*: open the tabs for late, mismatched or rejected transactions. Click one to see its timeline and line comparison. **Not linked** lists documents whose number could not be read. **On time** shows the share of on-time transactions per partner. The **Processes** tab sets the steps, deadlines and checks.

**Partner portal** (staff side)
- *What it is*: the trading partners who can sign in to their own portal.
- *How to use it*: **New partner** with its ISA, GS or AS2 ids and the channels its uploads go to. Open a partner to invite its users, follow the onboarding checklist and see its service levels. **Approve production** moves it from test to production; someone other than the person who created the partner must approve.

**997 tracking**
- *What it shows*: every X12 group sent and the partner's 997 or 999 for it, and the TA1 for interchanges.
- *How to use it*: check the overdue and rejected counts; open a rejected group to see which segment was wrong.

**EDI guides**
- *What it shows*: the X12 and EDIFACT implementation guides, their loop trees and rules, and partner overlays.
- *How to use it*: paste a file in the checker to see every problem and the 999 it would produce. Add a partner overlay to tighten a guide for one partner.

**Health**
- *What it shows*: whether each connection works, delivery times, backlog and which server reads each source.
- *How to use it*: red rows need attention; the detail says what failed.

**Alerts**
- *What it is*: rules that warn you by Teams, Slack, webhook or e-mail.
- *How to use it*: **New alert**, choose what to watch (for example "Messages are failing", "997 overdue", "certificate expiring"), the channel, the limit and who to tell. For error e-mails tick **Send one e-mail for every error**; the preview shows the e-mail. Acknowledge alerts in the events list.

**Schedules**
- *What it is*: set times at which a channel checks for data.
- *How to use it*: **New schedule**, pick the channel, the time (for example every weekday at 06:00) and the time zone. **Run now** runs it at once; **Run history** shows each run.

### 16.2 Integration Portal

**Flows**
- *What it is*: guided onboarding of a partner document flow from test to production.
- *How to use it*: create a flow from a template, follow its six steps (profile, sample files, connections, test path, approval, production), and ask for the move to production; a second person approves.

**Held documents**
- *What it shows*: documents stopped by a profile check, with the reason code.
- *How to use it*: open a document, fix the cause (or the profile), then reprocess it.

**Find a document**
- *What it is*: a search by business number (invoice, order, claim) across all channels.
- *How to use it*: type the number to see every message and step it went through.

**Vendor profiles**
- *What it is*: how a vendor's documents are read and checked (format, routines, checks), with sample "golden" files.
- *How to use it*: edit the draft, test it on the golden files, send it for approval; channels use the approved version.

**Invoice setup**
- *What it is*: invoice rules for accounts payable (which rule reads which vendor's invoices, allowed tax difference).
- *How to use it*: upload a vendor invoice to see how it is read, choose the rule and save.

### 16.3 Design

**Mapping Studio**
- *What it is*: no-code conversion between formats.
- *How to use it*:
  1. **Setup**: choose the source and target formats and upload a sample of each.
  2. **Connect fields**: drag from a source field to a target field; add steps on the line (dates, numbers, lookups, conditions).
  3. **Test**: check the preview and save test cases.
  4. **Review & publish**: send for review; an administrator publishes. **Compare with previous** shows what changed between versions.

**Code library**
- *What it is*: shared JavaScript functions every script of your company can use.
- *How to use it*: **New entry**, write the function, save; call it from any filter or transformer.

**Configuration**
- *What it is*: values that differ between test and production, such as host names, folders and passwords.
- *How to use it*: **New value**, give a key (for example `FTP.host`) and the value; tick **Secret** for passwords. Use it in a channel as `{{cfg.FTP.host}}`.

**Certificates**
- *What it is*: the certificate store for AS2, TLS and mutual TLS.
- *How to use it*: upload a client certificate (PFX with its password) or a CA certificate (PEM), then choose it by name in a channel. Expiry dates are shown and can be alerted on.

**Partners**
- *What it is*: partner records with the identifiers and field positions of their documents.
- *How to use it*: **New partner**, set how its files are recognised, upload a sample and pick where each business field sits. **Try a file** shows who sent a file and what each field holds.

**Import from Mirth**
- *What it is*: migration of existing channels, code templates and alerts.
- *How to use it*: choose the export files (or a ZIP or server backup). The list shows each channel, anything that could not be converted and the configuration values to enter. Press **Create**; channels come in switched off. Enter the configuration values, test, then deploy.

**Environments**
- *What it is*: moving configuration between test and production.
- *How to use it*:
  - **Export & import**: download the configuration as a ZIP, or upload one to see every difference before applying; every import can be rolled back.
  - **Releases**: pick channels and mappings, create a release, and promote it to another environment with its address and an API token; someone else approves.
  - **Git**: connect a repository so every saved change is committed; **Check drift** compares the running configuration with the repository.

**API tokens**
- *What it is*: tokens for scripts, CI pipelines and the `nbx` command line.
- *How to use it*: **New token**, choose only the scopes needed and an expiry, and copy the token at once; it is shown only once. **Revoke** stops it immediately.

**Security**
- *What it is*: your passkeys, company security settings, legal holds and break-glass access.
- *How to use it*:
  - **My passkeys**: add a passkey or security key; it will be asked for at sign-in.
  - **Company settings** (administrators): mask health information for users without the View PHI permission, require passkeys, allow passwordless sign-in.
  - **Legal holds**: place a hold with a reason on a channel, period or search; held messages are kept until the hold is released.
  - **Break-glass**: in an emergency, designated users request administrator rights for up to four hours with a reason; the security group is told.

### 16.4 Help

**Assistant**
- *What it is*: answers about EDI and the product, and an X12 checker.
- *How to use it*: type a question, or paste an X12 file to check it and see the 997 it would produce.

### 16.5 Administration

**Users**
- *How to use it*: **New user** with an e-mail, a role and a temporary password (changed at first sign-in). Edit to change the role, switch the account off or reset two-step sign-in.

**Audit log**
- *What it shows*: who did what and when, including sign-ins, changes, exports and views of protected data. It cannot be edited.

**Backup**
- *How to use it*: download a backup of your channels, mappings and code library, or restore one (only missing items are added).

**Settings**
- *How to use it*: set the environment name and colour (so Production and Test are never confused), idle sign-out, the login notice, and the mail server used for alerts.

**Tenants** (platform administrators)
- *How to use it*: create a company with its first administrator, switch a company off, or set its limits.

### 16.6 Account menu

Click your initials at the bottom of the menu to change your password, set up two-step sign-in, choose your colour or sign out.
