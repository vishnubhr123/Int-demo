# NexBridge: features and technology

NexBridge is an integration engine and mapping tool built to replace Mirth Connect 4.6+ (including its commercial features). It receives data from partner and hospital systems, checks it, converts it and delivers it, for many customers (tenants) on one installation. It is built for healthcare logistics: purchase orders, invoices, shipments and patient data in X12, HL7, EDIFACT, XML, JSON and CSV.

This document describes what the tool does and what it is built with. For the state of testing and the known gaps, see `STATUS.md` and `MIRTH_PARITY.md`.

---

## 1. Main ideas

| Term | Meaning |
|---|---|
| Tenant | One customer. Its channels, messages, users and settings are invisible to other tenants (enforced in the database). |
| Channel | One flow: a **source** that receives data, optional steps that check and change it, and one or more **destinations** that deliver it. |
| Message | One item a channel received (a file, an HL7 message, an HTTP call). Every message and every delivery attempt is stored and can be searched and resent. |
| Mapping | A no-code conversion from one format to another (for example CSV lines to an X12 810 invoice), built in the Mapping Studio, tested and published with a review step. |
| Partner | A vendor or customer, with rules saying where each business field (SKU, quantity) sits in their files. |

---

## 2. Features

### 2.1 Channels and connectors

| Sources (receive) | Destinations (deliver) |
|---|---|
| Folder (local or shared) | Folder |
| SFTP, FTP, FTPS | SFTP, FTP, FTPS |
| HTTP / REST listener (`/ingest/{channel}`) | HTTP / REST call |
| SOAP Web Service Listener (`/ws/{channel}`, WSDL) | SOAP Web Service Sender |
| MLLP / TCP listener with HL7 ACK | MLLP / TCP sender |
| Database query (PostgreSQL, SQL Server) | Database statement |
| REST API polling | FHIR server |
| Amazon S3 | Amazon S3 |
| Kafka | Kafka |
| DICOM listener (C-STORE) | DICOM sender |
| Channel Reader (from other channels) | Another channel |
| Script (JavaScript Reader) | Script only (JavaScript Writer) |
| AS2 Listener (`/as2/{channel}`) | AS2 Sender |
| | E-mail (SMTP) |

Every network connector has a **Test connection** button that explains failures in plain words ("refused the password", "nothing is listening on that port").

Per channel you can set:

- Preprocessor, filter, mapping and transformer. Each destination can also have its own filter, mapping and transformer.
- **Rule Builder (no code)**, like Mirth's: a filter can be a list of rules in place of a script. Each rule tests a field (X12 `ST.01` or `BIG.02`, HL7 `PID.5.1`, XML or JSON `order/line[1]/sku`, `map:originalFilename`, or the whole message) with equals, does not equal, contains, starts with, matches a pattern, greater or less than, exists, is empty, and their opposites. Several values per rule, ignore case, switch a rule off, and/or (and is checked before or, as in Mirth). Values cannot change the script; a field that is not a path is refused.
- **Deploy, undeploy and postprocessor scripts**, plus tenant-wide **global scripts**.
- **Retries** with back-off, and the number of attempts before a delivery is marked failed.
- **X12 checking**, with automatic 997 or 999 acknowledgments sent back to the partner.
- **Group and tags**, to organise many channels.
- **Access list**: who may view or change this channel.
- **Revision history**: every save keeps the previous version.

### 2.2 Formats

| Format | What NexBridge does |
|---|---|
| X12 EDI | Reads and writes; full schemas for 810, 820, 824, 834, 835, 850, 855, 856, 860, 997, 999; other sets in generic mode; 997/999/TA1 acknowledgments; reads delimiters from the ISA |
| HL7 v2 | Reads, writes, MLLP framing, ACK; `Hl7.parse(msg)` helper in scripts |
| EDIFACT | Reads, writes, CONTRL acknowledgments |
| XML, JSON, CSV/delimited | Reads and writes |
| Excel | Reads |
| FHIR | Destination and templates (for example HL7 ADT to FHIR Patient) |
| DICOM | Stored and sent as binary |

### 2.3 Mapping Studio (no-code)

- Two panels showing the source and target fields, read from sample files. You draw lines between fields.
- **Suggestions** connect fields with matching names. The optional AI assistant can propose more.
- **Steps on a line**: change case, trim, format dates, convert numbers, look up a code table, fixed value, default value, conditions, sums.
- **Repeating groups**: one line item becomes one segment.
- **Live preview** on the sample, plus saved **test cases** that must pass before the mapping can be published.
- **Workflow**: draft, then in review, then published, with versions. A channel only uses a published mapping.
- **Gallery** of ready-made mappings (CSV to 810, 850 to CSV, HL7 ADT to FHIR and others).
- **Start from two partners**: pick a sender and a receiver, and fields both partners define (for example the SKU in PO107 for one and PO109 for the other) are connected for you.

### 2.4 Scripting

- **JavaScript**, sandboxed: time, memory and recursion limits, and no access to the server.
- **Mirth-style JavaScript**: Mirth channel scripts run as they are written.
  - `msg` and `tmp` are XML objects built from X12, HL7, XML, JSON or CSV.
  - `for each`, `.@attribute` and XML literals work.
  - Mirth's helpers are available: `channelMap`, `globalMap`, `globalChannelMap`, `configurationMap`, `$('name')`, `DateUtil`, `router.routeMessage`, `destinationSet`, `DatabaseConnectionFactory`, `FileUtil`, `logger`.
  - Apache HttpClient look-alikes (`DefaultHttpClient`, `HttpGet`/`HttpPost`, `EntityUtils`) and `java.util` lists and maps are provided.
- **C#**, for platform administrators only.
- **Code library**: shared functions available to every script of the tenant.

### 2.5 Moving from Mirth

- **Import channel exports**, one or many files at once:
  - Connectors, filters (Rule Builder and JavaScript), transformer steps (Mapper, Message Builder, JavaScript), templates and data types are converted.
  - Deploy, undeploy and postprocessor scripts and JavaScript Readers and Writers come across too.
  - Channel Writers find their target channel across the imported files.
- **Import code template libraries.**
- **Configuration values**: values a channel read from Mirth properties (hosts, folders, passwords) are listed, so they can be entered on the Configuration page.
- **Switched off where needed**: anything that cannot run (for example Java file classes or Apache POI) is imported switched off, with the original code kept in comments.
- **Shadow check**: run a recorded input through a NexBridge mapping and compare the result with the output Mirth produced.
- **Result on 375 production channel exports** (dry run; no production system touched): all 375 load and run once their configuration values are entered, and the 65 shared code templates run as they are. Two real channels (an inbound file reader and an inbound vendor channel) also ran end to end against local test systems.

### 2.6 Operations

**Dashboard**, like Mirth's:

- Per-channel status, Rev Δ, last deployed time and connection status (Idle, Polling, Receiving, Sending, Paused, Standby).
- Received, Filtered, Queued, Sent and Errored counts, as current (since last cleared) or lifetime figures.
- Actions: send a message by hand, pause or resume a source, start, stop, clear statistics, remove all messages, redeploy all.
- A log panel with the Connection log, Server log and Global maps.

**Messages**

- Search by channel, status, date and text; reprocess or resend one message, or many at once.
- **Export and import** (Mirth's Export Results and Import Messages): Export in the Message browser downloads the messages of the search (up to 200) with their content, source map and what each destination sent and got back. Choosing that file in Send message processes each message again, with its source map, in any channel (for example from test to production, or after a fix).
- **Message browser** (like Mirth's Channel Messages): each message has a Source row and one row per destination, with status, received and sent times and errors.
  - Opens on **today**. Other ranges: last hour, 24 hours, 7 or 30 days, any time or custom dates. Several statuses at once, text search, page size, refresh every 10 seconds.
  - Source: **Raw**, **Transformed**, **Response** (the acknowledgment sent back), **Maps** and **Errors**.
  - Destination: **Sent** (exactly what was delivered), **Response** (what the other system answered), **Maps** (the channel map) and **Errors**.
  - **Format** shows X12 and EDIFACT one segment per line, HL7 by segment, and XML and JSON indented. Line numbers, wrap lines, highlighted search text, Copy and Download.
- **Send message** (Mirth's Send Message), from the channel editor, the Dashboard, the Messages page or the Message browser:
  - paste your own message, or pick one or more files (each file becomes one message)
  - add source map values such as `originalFilename`
  - send it up to 100 times, then open the result in the Message browser
  - it goes through the preprocessor, filter, transformer and destinations as if the source had received it, and is marked as sent by hand

**Monitoring**

- Every connection is tested every 5 minutes.
- Delivery time (average and 95th percentile), backlog and oldest waiting message per destination, and messages per minute.
- Which server reads each polling source.
- An AWS access check.

**Alerts**

Alert rules notify by **Microsoft Teams** (formatted card), Slack, other webhooks or e-mail, with a cool-down so an alert does not repeat every minute. They can fire when:

- a 997 or 999 is overdue, or the partner rejects a group
- a certificate (AS2, TLS) expires within a number of days
- a scheduled run was skipped
- messages fail
- expected data does not arrive
- deliveries are stuck
- a channel is not running
- a system cannot be reached

**Schedules and polling**

- Every polling source (folder, SFTP, FTP, database, e-mail, S3, API, JavaScript Reader) checks for data **by itself**: every few seconds, or at set times (cron) in a chosen time zone. "Check for data now" only makes it check at once.
- **Only on some days or hours**: days of the week (for example 1-5), one day of the month, and an hours window that may pass midnight. Outside the window only "Check for data now" and schedules read data.
- **Check as soon as the channel starts**, or wait for the first scheduled time (Mirth's "poll on start").
- Mirth's advanced polling settings (inactive days, day of month, hours window) are imported, so weekly and monthly jobs stay weekly and monthly. Mirth's fixed times are imported in UTC; set the Mirth server's time zone on the source.
- The **Schedules** page starts any polling channel at set times, in addition to its own polling:
  - **on time to the second**: the scheduler looks every second (measured: a run started 5 ms after its due time; a schedule in India time (Asia/Kolkata) and one in UTC fired together at the same moment)
  - **once with several servers**: each due time is claimed once in the database, by the server that reads the channel's source
  - **Next run** column, **Run now** and **Run history** (when it was due, how late it started, on which server, how it was started, the result)
  - a run the channel cannot take (stopped or paused) is retried for 20 seconds, then recorded as **Skipped** with the reason; the "A scheduled run was skipped" alert can tell you
  - **Catch up** (per schedule): when the server was down at a run time (up to 24 hours ago), the schedule runs once when it starts again. Measured: the server was stopped across 19:16, and at start-up the 19:16 run ran once, marked "Catch-up"; 19:17 then ran on time.
  - when a run comes while the channel is still busy with the previous check, it checks again right after (no overlap, nothing lost)

**AS2 and EDI acknowledgments**

- **AS2** (RFC 4130), as used by retailers and EDI networks:
  - AS2 Listener source at `/as2/{channel}` and AS2 Sender destination.
  - Signs (SHA-256, 384, 512 or SHA-1), encrypts (AES-128, 192, 256 or 3DES) and optionally compresses.
  - Receipts (MDN): synchronous or asynchronous, signed or not. The Sender checks the receipt's signature and that its MIC matches what was sent; a refusal or a wrong MIC fails the delivery, which is retried.
  - The Listener refuses unknown AS2 IDs, unsigned or unencrypted messages (each can be allowed), answers a partner who resends the same message without processing it twice, and gives the reason in the receipt (for example `decryption-failed`).
  - Certificates come from the Certificates page: ours as a PFX with its key, the partner's as a PEM. Replacing a certificate restarts the channels that use it.
  - Tested in both directions against `pyas2lib`, an independent AS2 implementation.
- **AS2 receipts** page: every AS2 message sent or received, with its receipt status, detail and MIC, and a link to the message.
- **997 / 999 tracking** page (reconciliation, as in IBM Sterling, Cleo and webMethods):
  - every X12 group a destination sends is recorded (sender, receiver, group type, control number, number of transaction sets)
  - the partner's 997 or 999 is matched when it arrives on any channel
  - counts of overdue, waiting, rejected and accepted groups, with the AK3/IK3 segment errors of a rejection
  - overdue means no acknowledgment after 1 to 72 hours (you choose)

**Configuration**

Per-tenant values that differ between test and production:

- used as `{{cfg.NAME}}` in connector settings and through `configurationMap` in scripts
- secrets are masked
- changes reach every server within 10 seconds

**Backup and data**

- Tenant backup and restore.
- Messages older than the retention period are archived (gzip files or S3) and then removed.
- Large message bodies are kept outside the database.

### 2.7 Partners

- A partner record gives the file format and how to recognise the partner's files (for example `ISA06 = BUYER`).
- It also says where each business field sits, chosen from a list read from a sample file.
- **Try a file**: paste a file to see who sent it and what each field holds, then convert it for another partner.

### 2.8 Users, security and administration

**Users and sign-in**

- Roles: Viewer, Editor, Tenant admin, Platform admin.
- Per-channel access lists on top of roles.
- Passwords must be strong. Accounts lock after repeated failures, and a password change is forced at first sign-in.
- Single sign-on with OpenID Connect (PKCE), with identity-provider groups mapped to roles.
- User details: name, phone, organisation and description.

**Settings**

- Environment name and colour bar, so Production and Test are never confused.
- Sign-out after a set number of idle minutes.
- A login notice with "I agree".
- SMTP settings with a test e-mail.

**Tenant isolation**

- PostgreSQL row-level security, using a database role that cannot bypass it.

**Network safety**

- Outbound calls cannot reach private or cloud-metadata addresses unless an administrator allows it.
- Addresses are checked again at connect time.

**Secrets**

- Secrets are never sent to the browser in clear text.
- SFTP host keys can be pinned.

**Audit log**

- Who did what and when, append-only.

**Rate limits**

- Sign-in and incoming messages are rate-limited.

### 2.9 Scale and reliability

- **Several servers** share one PostgreSQL database:
  - Deliveries are claimed with `FOR UPDATE SKIP LOCKED`, so each is sent once.
  - Polling sources hold a lease, so one server reads each source, and another takes over within about 40 seconds if that server stops.
  - Listeners run on every server.
- **No duplicates after a crash**: a file read twice after a crash is recognised by its fingerprint and becomes one message.
- **Large messages**: bodies over 512 KB are stored compressed outside the database. The largest accepted message is set by `Engine__MaxMessageBytes` (`appsettings.json` ships with 25 MB; raise it, for example to 200 MB, where large files are expected). Only a few large messages are processed at once, to protect memory.
- **Measured on one laptop**:
  - one server: 3,000 small X12 files in 17 seconds (about 10,700 per minute); one file with 5,000 invoices split into 5,000 messages in 62 seconds; single files of 10, 50 and 100 MB in 5.5, 7.0 and 7.5 seconds (about 800 MB of memory at the peak)
  - 100,000 files a day is about 70 a minute, well below these rates
  - two servers processed 1,000 files once each in 38 seconds (about 1,580 per minute)
  - with the reading server killed mid-run, 2,000 files were still processed once each
  - one server, HTTP in and file out: about 250 messages per second

  Details are in `SCALING.md`.

### 2.10 AI assistant (optional)

- Explains mappings and errors, suggests field mappings, and writes script snippets that are tested before they are offered.
- Answers questions from a built-in knowledge base.
- Works with AWS Bedrock or an OpenAI-compatible service. Patient data is masked unless allowed.

### 2.11 Interface

- React single-page app with a collapsible dark navy menu, blue page titles and orange tab underlines.
- **AG Grid lists** with search, row count, filters, column chooser, row density, CSV export and server-side paging for large lists.
- **Small screens**: on phones and tablets, the menu becomes a slide-in drawer and columns that do not fit are hidden (name and status are kept).
- Toast messages, side drawers and clear empty states.

---

## 3. Technology

### 3.1 Overview

```
Browser (React + AG Grid)
        │  HTTPS, JSON, JWT
        ▼
NexBridge server (ASP.NET Core, .NET 10)          ← one or many identical servers
  • Web UI and REST API
  • /ingest, /ws (SOAP), MLLP, DICOM listeners
  • Channel engine: sources, scripts, mappings, X12/HL7, dispatcher
  • Scheduler, alerts, connection monitor
        │
        ├── PostgreSQL 17  (configuration, messages, queue, audit; row-level security per tenant)
        ├── Shared folder or S3 (files for file connectors, large message bodies, archive)
        └── Partner systems (SFTP, HTTP, databases, Kafka, MLLP, e-mail, S3, DICOM)
```

### 3.2 Back end

| Area | Technology |
|---|---|
| Language and runtime | C# on .NET 10 |
| Web server and API | ASP.NET Core minimal APIs, JWT bearer authentication, built-in rate limiting |
| Database | PostgreSQL 17 with Npgsql 10 and Dapper 2.1; row-level security per tenant; `SKIP LOCKED` delivery queue; advisory lock for migrations |
| JavaScript engine | Jint 4.18 (sandboxed) |
| C# scripts | Roslyn scripting (Microsoft.CodeAnalysis.CSharp.Scripting 5.12) |
| SFTP | SSH.NET 2026.0 |
| FTP / FTPS | FluentFTP 55 |
| Kafka | Confluent.Kafka 2.16 |
| E-mail | MailKit 5 |
| SQL Server | Microsoft.Data.SqlClient 8 |
| DICOM | fo-dicom 5.2 |
| Excel | ClosedXML 0.105 |
| AWS | AWSSDK.S3, AWSSDK.BedrockRuntime, AWSSDK.SecurityToken (IAM roles or EKS service accounts) |
| X12, HL7, EDIFACT, mapping engine | Written for NexBridge (no third-party parser) |

**Projects** (in `src/`):

| Project | Contents |
|---|---|
| `Engine.Core` | Shared models and contracts |
| `Engine.Data` | Database access and migrations |
| `Engine.Formats.X12` | X12 and EDIFACT parsing, writing and acknowledgments |
| `Engine.Mapping` | Mapping engine, formats and templates |
| `Engine.Runtime` | Connectors, scripting, channel engine, scheduler, alerts and AI |
| `Engine.Api` | Web server, API and UI hosting |
| `Engine.Worker` | Engine-only host |

### 3.3 Front end

| Area | Technology |
|---|---|
| Framework | React 19, TypeScript 7 |
| Build | Vite 8 (output served by the .NET server from `wwwroot`) |
| Routing | React Router 7 |
| Lists | AG Grid Community 36 in a shared `LpGrid` wrapper |
| Styling | CSS with design tokens (no UI framework) |

### 3.4 Testing

| Kind | Tool | Size |
|---|---|---|
| Unit and API integration | xUnit, ASP.NET Core test host; each run creates its own PostgreSQL database | 241 tests |
| Browser | Puppeteer with Microsoft Edge (`run.mjs`, `browser.mjs`, `layout.mjs` in `web/e2e`) | 108-step walk-through; Message browser and Send message; every page checked on desktop, tablet and phone |
| AS2 | `pyas2lib` (an independent AS2 implementation) | both directions; synchronous and asynchronous receipts |
| Load | `web/e2e/load.mjs` | HTTP in, file out |
| Two servers | `web/e2e/cluster.mjs` | files processed exactly once, failover |

### 3.5 Running it

**Locally**

1. Start the supporting services with `docker compose -f infra/local/docker-compose.yml up -d`. This runs PostgreSQL 17, Kafka 3.9 and a test SFTP server.
2. Start the server: `cd src/Engine.Api; dotnet run`.
3. Open http://localhost:5229.

**Containers**

- The `Dockerfile` builds two images: `api` (everything) and `worker` (engine only).

**AWS (planned target)**

- EKS running three or more identical pods, managed by an autoscaler and a disruption budget.
- Aurora PostgreSQL for the database.
- EFS for shared files, S3 for large message bodies and the archive.
- An ALB for the web and API, and an internal NLB for MLLP.
- Secrets in Secrets Manager.
- The manifest is in `infra/k8s/nexbridge.yaml`. It has not yet been applied to a real cluster.

### 3.6 Main settings (environment variables)

| Setting | Purpose |
|---|---|
| `ConnectionStrings__App` / `__Owner` | Database (runtime role without bypass rights / owner for migrations) |
| `Jwt__Key` | Signing key for sign-in tokens |
| `Engine__RunEngine` | `false` for a server that only serves the UI and API |
| `Engine__NodeName` | Server name in source leases (use the pod name) |
| `Engine__DataRoot` | Folder for file connectors and large bodies (shared storage with several servers) |
| `Engine__BlobBucket`, `Engine__ArchiveBucket` | S3 buckets for large bodies and the archive |
| `Engine__RetentionDays` | How long messages are kept |
| `Engine__MaxMessageBytes`, `Engine__InlineContentLimit` | Largest message; size above which bodies leave the database |
| `Engine__SourceParallelism`, `Engine__DispatcherParallelism` | Files and deliveries processed at the same time |
| `Engine__ConnectivityCheckMinutes` | How often connections are tested |
| `Engine__AllowPrivateNetworkTargets`, `Engine__AllowAbsolutePaths`, `Engine__AllowCSharpScripts` | Safety switches; keep `false` in production unless needed |
| `Sso__*` | Single sign-on (issuer, client, allowed domains, group-to-role mapping) |
| `Ai__Provider`, `Ai__Region` | AI assistant (`bedrock`, `openai` or none) |

Server settings such as the environment name, auto logout, login notice and SMTP are set on the Settings page and stored in the database.

---

## 4. Recently added

- **Scheduler**: on time to the second, once with several servers, Next run, Run now, Run history, skipped runs recorded, catch-up after downtime.
- **Rule Builder** for filters (no code), like Mirth's.
- **Message export and import**.
- New alerts: 997/999 overdue or rejected, certificate expiring, scheduled run skipped.

- **AS2** Listener and Sender with synchronous and asynchronous receipts, and the **AS2 receipts** page.
- **997 / 999 tracking**: X12 groups sent and the partner's acknowledgment for each; overdue, waiting, rejected and accepted.
- **Message browser** and the **Send message** dialog (also in the channel editor).
- Polling on days of the week, a day of the month and an hours window; poll on start; imported from Mirth.
- Channel Writer destinations pick the target channel from a list; "None" stays a Channel Writer whose script routes messages, as in Mirth.
- File, SFTP, FTP and S3 destinations have a "File content" template (Mirth's File Writer template), so `${outInvoice}` and similar work.
- Connection checks fill in configuration values (`{{cfg.NAME}}`), so they no longer report false failures.

- JMS Listener and Sender (ActiveMQ, Artemis, Amazon MQ over OpenWire).
- Document Writer: PDF or RTF files from a text template.
- Formats: HL7 v3 / CDA, NCPDP D.0, fixed-width text (field layout editor in the Mapping Studio).
- Databases: MySQL/MariaDB and Oracle, next to PostgreSQL and SQL Server.
- Message viewer for pictures, PDF and DICOM (tags and a picture of the first frame).
- Data pruning per channel (Retries & pruning tab): days to keep messages, days to keep content, archive on/off.
- LDAP / Active Directory sign-in, configured with the `Ldap__*` settings (host, bind account, base DN, user filter, group to role).
- Test connection for every connector type, including listeners (port check) and folders.
- More mapping steps: date math, today, number format, if contains/matches/empty, short value lists, length and required checks, HL7/X12 escaping, Base64.

Not yet built: per-user background colour, DICOM query/retrieve, pictures of compressed DICOM images.

Not yet run against real AWS (EKS, Aurora, EFS, S3, Bedrock) or against real partner systems. See `STATUS.md` for the full list.

---

## 5. Compared with similar products

This is a short comparison with integration engines and B2B/EDI platforms in the same space. It is based on the vendors' public documentation, not on hands-on tests of those products. "Not checked" means it was not confirmed for this guide.

| Area | Mirth Connect (NextGen) | Rhapsody, Cloverleaf, Corepoint (healthcare engines) | IBM Sterling B2B, Cleo, webMethods (B2B/EDI) | NexBridge today |
|---|---|---|---|---|
| Channels, connectors, scripting | Yes, JavaScript and Java | Yes | Yes | Yes; runs Mirth JavaScript; 375 of 375 real exports load |
| HL7, FHIR, X12, EDIFACT | Yes (some via extensions) | Strong HL7/FHIR | Strong X12/EDIFACT | Yes |
| AS2 | Not built in | Not checked | Yes | Yes, tested against an independent AS2 library |
| 997/999 reconciliation and overdue report | No built-in report | Not checked | Yes | **Yes (new)** |
| Message browser, send by hand, export / import | Yes | Yes | Yes | Yes |
| Scheduler: to the second, once on several servers, run history, catch-up | Polling settings | Not checked | Yes | **Yes (new)** |
| Alerts: overdue 997, certificate expiry, skipped runs | No | Not checked | Yes | **Yes (new)** |
| No-code mapping | Mapper / Message Builder | Strong graphical mapper | Graphical maps | Mapping Studio (drag and drop, about 55 steps) |
| No-code filter rules | Rule Builder | Yes | Yes | **Yes (new): Rule Builder** |
| Trading partner onboarding, profiles | No | Not checked | Yes | Partners and vendor profiles, test-to-production with approval |
| Multi-tenant, single sign-on, audit | Partly | Not checked | Yes | Yes (row-level security per tenant, OIDC, LDAP, audit log) |
| Several servers, failover | Commercial extension | Yes | Yes | Yes (shared PostgreSQL), tested on one laptop |
| Business tracking (PO, invoice, ship notice) | No | Not checked | Yes | Find a document, held documents |
| Implementation-guide checks (837, 270/271 and others) | Not checked | Not checked | Yes | Generic for those sets; full schemas for 11 common sets |
| Hosted service, 24/7 monitoring by the vendor | Not checked | Yes (Rhapsody AMS) | Yes | No (you run it) |

Sources: [IBM Sterling: EDI overdue acknowledgment check](https://www.ibm.com/docs/en/b2b-integrator/5.2.0?topic=801-edi-overdue-acknowledgment-check-service), [IBM webMethods: functional acknowledgment reconciliation](https://www.ibm.com/docs/en/SSQX2X8/eeo-doc/edi_install_and_ug/to-reonciling_fas.html), [Cleo Integration Cloud](https://www.cleo.com/cleo-integration-cloud), [Rhapsody Integration Engine](https://rhapsody.health/solutions/integration/rhapsody/). Content was rephrased for compliance with licensing restrictions.

**Added after this comparison:** the 997 overdue / rejected alert, certificate expiry alerts, the Rule Builder, message export and import, and the scheduler improvements above.

**Still worth adding**, in order of value for EDI work:

1. Full implementation-guide checks for 837, 270/271, 276/277 and 846 (today these sets are checked for structure only).
2. A partner portal where partners upload files and see their own 997s (Sterling and Cleo have one).
3. Business process tracking across documents (850 → 855 → 856 → 810 for one PO, with missing steps flagged).
4. Run now from any server (today Run now must reach the server that reads the channel's source, which is always true with one server).
