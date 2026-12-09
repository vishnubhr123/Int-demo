# Status

All nine phases have working code. Honest limits are listed at the end. Sections are in the order they were added; the first one is the current state.

## Current state (2026-12-09)
- Automated tests: 409 (116 X12 and EDIFACT, 293 engine and API, including integration tests on PostgreSQL, Orthanc for DICOM and LocalStack for KMS), all passing; the whole suite runs with encryption of stored secrets on. Browser checks (`web/e2e/browser.mjs`, 60 checks), the walk-through (`web/e2e/run.mjs`, 114 checks) and the layout audit (`web/e2e/layout.mjs`, now with the API tokens, Environments and Security pages) pass. The 375 real Mirth exports still load (295 + 80). The API image passes `infra/smoke-test.mjs`. The test counts in older sections below are what they were at the time.
- Error e-mails like Mirth: one e-mail per failed message or failed delivery, subject and body templates with Mirth variable names, regex filter, optional attachment, preview, import of Mirth alerts. The stored error has the full report (channel, connector, script, source code with the failing line, line number, details, frames, target, attempt, what to check), with secrets masked.
- Files by e-mail: the Email destination can use the Settings mail server, Cc/Bcc/Reply-To, and attach binary files with their original name (`{{filename}}`), so a File/SFTP/S3 source mails every file that arrives.
- X12 implementation guides: 837P (005010X222A1), 837I (005010X223A2), 837D (005010X224A2), 270/271 (005010X279A1), 276/277 (005010X212), 846 (004010); base schemas also for 278, 940, 945 and 214. Partner overlays per tenant (row-level security, version history, audit, refused when they would loosen a rule). TA1 sent when ISA14 = 1, files with a broken envelope held and rejected with a TA1, outbound ISA14 = 1 interchanges tracked until the partner's TA1 arrives, TA1 alert.
- EDIFACT guides: ORDERS, ORDRSP, INVOIC, DESADV for D.96A and D.01B; CONTRL with UCM/UCS/UCD. Used by the checker and the Guides page; channels do not yet check EDIFACT guides on their own. Viewers see validation results with the values masked; raw message content is still visible to them, as before.
- Differential check with pyx12 (dev tool only): 14 of 21 comparable claim files get the same verdict; every difference is a rule only NexBridge checks (NPI check digit, ZIP+4, REF*F8 on replacements, patient loop when the patient is the subscriber, revenue code form). 837D, 270/271, 276/277 and 846 have no pyx12 map.
- Business process tracking (Transactions page): each order (850 → 855 → 856 → 810) and claim (837 → 277CA → 835) is linked across channels by its number and the trading pair; out-of-order starts, several transactions in one file, line comparison (partial shipments added up, tolerances, match by line or item), late documents at their deadline, late arrivals, 997/999 rejections, the "not linked" queue, on-time share per partner, two alert kinds, editable processes checked against a sample. Linking runs off the delivery path from an outbox written with the message. Measured: 300 documents at about 100 per second, all linked 0.5 s after the last one (one laptop). Claim numbers and amounts are masked for Viewers and kept out of logs and alert texts.
- Cluster operations: Run now from any server (forwarded to the server that reads the source, signed server-to-server calls on an internal port), graceful drain with `/ready`, lease takeover in about 2 s, tenant limits (intake, deliveries, storage) with 429/507, fair-share delivery claiming, Prometheus metrics and OpenTelemetry traces, Grafana dashboards and alert rules, DR guide and `restore-check`. Tested on one laptop: three-server rolling restart under load, every file delivered exactly once. The restore check found that `tenant_settings` had no row-level security; it has now (access was already through trusted server code only).
- Partner portal: trading partners (ISA, GS and AS2 ids; ids cannot be shared between partners) with their own users, who must change the temporary password and set up two-step sign-in before the portal opens. Partners send files (size and type limits, a per-partner rate limit), see only their own messages with the 997/999, TA1 and AS2 receipts (row-level security through the partner id on every connection), follow the onboarding checklist and see their service levels; every other staff call answers 404 and is audited. Production needs approval by someone other than the person who created the partner; rollback to test. Partner SLO alert.
- API tokens: scopes per route, expiry of at most 365 days, optional IP ranges, only a SHA-256 hash stored, shown once; outside its scopes or ranges a token gets 403, expired or revoked 401, all audited. A token never has more rights than its owner's role and cannot manage users, tokens or tenants.
- Environments page: export as a folder of JSON files (one per channel, mapping, code library entry, alert rule; sorted keys, LF endings, ids replaced by names, passwords, webhook addresses and configuration values left out); import with a dry-run diff, apply in one database transaction or not at all, rollback of any apply. Releases promoted to a URL plus API token (another installation, or another tenant here) with the target's diff, missing configuration keys blocking, a second person's approval, refusal when the target changed after the diff, and rollback in one action. Git: every saved change committed with the author and a message, pushed when a remote is set (HTTPS token or SSH deploy key, encrypted), drift check, repository files usable as an import preview. `nbx` command line (`docs/NBX.md`). Mapping version diff. API contract tests for a Terraform provider (`docs/TERRAFORM.md`).
- DICOM query/retrieve: `dicom-qr` source (C-FIND on a schedule; per new study one message with its attributes, its images by C-GET, or a C-MOVE to an AE title; de-duplicated by Study and SOP Instance UID) and `dicom-find` destination (JSON in, matches out). Tested against Orthanc 1.13 in Docker, including C-MOVE back to a NexBridge DICOM listener.
- Security: passkeys and security keys (WebAuthn, Fido2 library) as the second sign-in step or, when the company allows it, alone; a company setting that refuses authenticator-app codes (it cannot be switched on by an administrator without a key of their own). SCIM 2.0 Users and Groups per tenant with a tenant SCIM token; group to role with the OIDC rules; deactivation and deletion end the user's sessions (refused within 30 s on every server, at once on the server that got the call; disabling a user on the Users page does the same). Stored secrets (connector passwords and keys, secret configuration values, MFA secrets, certificate private keys, the mail password, Git and promotion tokens) sealed with AES-256-GCM data keys that are wrapped by a master key file or AWS KMS; rotation adds a data key at once and re-encrypts in the background, old keys stay readable; values stored before encryption was on are sealed by the same job. Token signing keys rotate with key ids, the previous key is accepted until its tokens expire. Inbound mutual TLS for the HTTP, SOAP, FHIR, AS2 and MLLP listeners (trusted CA from the certificate store, optional thumbprint pins, refusals logged with subject and thumbprint only). View PHI permission: with the company setting on, users without it see healthcare messages (X12 health sets, HL7 v2, FHIR, CDA, DICOM pictures) masked with their structure kept, in the API and exports; every unmasked view of a healthcare message is audited as such. Legal holds by channel, partner, period or search, with reasons; held messages survive pruning, archive-delete, "remove all messages" and channel deletion until released. Break-glass access for designated users (reason, at most 4 hours, administrator rights), the security group alerted at once, every action tagged in the audit log, ended at once by an administrator. CI security scanning (CodeQL, dependency review, NuGet and npm advisories, gitleaks, Trivy), `SECURITY.md` and `THIRD_PARTY_LICENSES.md`. Security page in the console. All new switches are off by default.
- Local soak with chaos (`tools/soak`, report in `docs/SOAK_LOCAL.md`): 2 servers, 10 minutes at 20 messages per second (11,940 messages, 5 % of them 256 KB), with the counter down for 30 s, a server killed and restarted, and the database paused for 15 s: every message delivered exactly once (counted by the independent counter), none lost; p50 about 0.3 s; p95 0.5 s outside the chaos windows and 10.8 s including them (messages waited out the outages by design). The first run found two faults, both fixed: a restarted server said "ready" before its channels were deployed (40 sends got 404; `/ready` now waits for the engine), and the container image could not write its data folder as the non-root user (found by the smoke test).
- Real-world preparation (`docs/REAL_WORLD.md`): Terraform for VPC, EKS with IRSA, Aurora, EFS, S3 and KMS, Secrets Manager (validated, planned offline, 43 resources, not applied); image workflow with a smoke test; External Secrets manifest (kubeconform-valid); soak kit with an independent counter, chaos and a report; shadow mode that captures instead of sending, and a comparator.
- Not tested: real AWS for all of the above (no account used); KMS against real AWS KMS (tested against LocalStack); WebAuthn with real browsers and hardware keys (tested with a software authenticator); SCIM with Entra ID or Okta (tested with requests shaped like theirs); the CI security workflow on GitHub (the scanners were not run here except the licence check); Git with GitHub, GitLab or an SSH deploy key (tested with a local bare repository); promotion between two separate installations over the network (tested tenant to tenant through the same API path); DICOM query/retrieve with a commercial PACS; the Terraform provider (not built: needs Go and its own repository); acceptance by a real payer or clearinghouse; import of licensed TR3 guide data; real Mirth alert exports; e-mail through a real mail server (tested against a local test SMTP server); the 278 starter pack (base schema only); the cluster on real Kubernetes, Prometheus and Grafana, an OTLP collector, and an Aurora point-in-time restore.


## Verified by automated tests (142 tests, plus a browser test)
- Tenant isolation with PostgreSQL row-level security; login, lockout, forced password change, roles; audit log.
- Channels: file, SFTP (against a real SFTP server), Kafka (real broker), HTTP in and out, MLLP, PostgreSQL, REST API polling, SMTP (against a fake mail server), DICOM (real C-STORE round trip), channel to channel.
- Retries with back-off, resend, reprocess, message search, secret masking, path and network guards, script sandbox limits.
- X12: parser with any delimiters, loops from schemas, validator, 997/999/TA1, JSON round trip, real sample files.
- Mapping engine: X12 810 to JSON, CSV to X12 810, JSON to HL7 and back, XML, lookups, conditions, 100,000-row file.
- Mapping lifecycle: draft, review, publish blocked by failing tests, channels refuse unpublished mappings, X12 channel sends 997 back and stops bad files.
- Scheduler (cron, time zones, run now), alerts with webhook and cool-down, reconciler that starts channels switched on in the database.
- AI: invented fields and unknown steps are dropped, data is masked before leaving, generated scripts run in the sandbox before being offered, everything falls back when no provider is set.
- Mirth importer on a hand-written channel export.
- Browser test: opens the Mapping Studio, reads samples, takes suggestions, connects fields, edits a line, previews, saves, tests, sends for review and publishes.

## Added in the last round
- Interface rebuilt on the Leveraged Platform design tokens (blue #005390, Nunito Sans, 6 px radius, orange tab indicator, outlined status tags) and on AG Grid Community, themed the way the lp-ui-components reference does it. The reference package itself is not imported (it is proprietary); only its patterns and token values were followed. Every list uses one grid wrapper (`web/admin-console/src/components/grid`): floating filter row, column menu (sort, pin, resize, reorder), Columns panel with show/hide and four row densities, native pager ("Rows per page", page x / y), tag cells, ⋮ row-action menus, CSV export, remembered column layout, and server-side paging, sorting and filtering for Messages. Also a Drawer for message details, toasts, and lazy-loaded pages.
- Messages: tabs with live counts, server-side sort and search, select several and reprocess, export the page.
- Excel (.xlsx) workbooks can be read as a mapping source (sheet name, header row).
- Code library: shared JavaScript functions available in every filter and transformer of a company.
- Change password from the account menu.

## Not verified or not built
- **Mirth importer** was written from the Mirth channel XML layout and tested on a hand-made file. Run it against your real 4.6/5.6 exports; connector property names may differ in places. JavaScript that uses Mirth's XML objects (msg['PID']...) is imported switched off with the original code in comments. (Code templates and alerts are imported now; see the current state.)
- **Amazon S3 and Bedrock** are implemented but not tested against AWS. S3 can be tried against MinIO or LocalStack with the `endpoint` setting.
- **Docker images and Kubernetes manifests** exist; the manifests were not applied to a cluster. No Terraform yet.
- **Kafka** is a connector. The internal delivery queue is PostgreSQL, not Kafka. Payloads are stored in PostgreSQL; offloading large payloads to S3 is not built.
- **X12 schemas** (at the time) covered 810, 820, 824, 834, 835, 850, 855, 856, 860, 997, 999. Now also 214, 278, 940, 945, and implementation guides for 837P/I/D, 270/271, 276/277 and 846 (see the current state).
- **HL7 v2** parsing and writing is generic (no per-message-type validation). No FHIR or CDA converters.
- **Not built**: (at the time) SSO/LDAP, high-availability clustering of sources, EDIFACT, SQL Server connector, Excel as an output format. Most were built later, see below.
- **Worker node**: `Engine.Worker` runs channels, scheduler and alerts without the web server; HTTP-source channels are only served by the API node.

## Added in the latest round (tested)
- HL7 helper (Hl7.parse) and E4X conversion, Mirth code-template import, SSO (OIDC, fake IdP test), per-channel access lists, SQL Server and SOAP connectors, FHIR destination, EDIFACT with CONTRL, message archive before pruning, mapping template gallery with sum functions.

## Still not built
- (CDA, NCPDP, Oracle/MySQL, JMS, PDF writer and LDAP were built later, see below.) S3 offload of large payloads, SSO state shared across nodes, live AWS tests (S3, Bedrock), Terraform, applying the Kubernetes manifest.

## Added after that
- Tenant backup and restore (Backup page, admin only).
- Shadow check: run recorded input through a mapping and compare with the output the old system produced (Backup page, POST /api/mappings/shadow-compare). Only one message at a time in the UI; the API takes up to 500.
- Browser test now also covers the template gallery and the Backup page.

## Added in the latest round (tested unless noted)
- Respond from a destination and response transformers; attachment handler; ASTM over TCP; serial ports (built, not tested on hardware, off by default); alert groups and escalation with acknowledgment; certificate store page; FHIR Listener read, history, delete and search; per-user colour. See `docs/MIRTH_PARITY.md`.
- The IMAP Email Reader now reads on one server only (it uses the source lease like file and SFTP sources), so two servers do not take the same mail.

## Measured load (laptop, one channel, HTTP in, file out, PostgreSQL in Docker)
- 5,000 messages of 500 bytes, 40 parallel senders: about 167 delivered per second (`web/e2e/load.mjs`).
- The plan target is 5,000 per second per cluster. This is about 3% of it on one laptop node, so the target is not met and has not been tuned for. The ingest limit of 1,200 per minute (`RateLimits__IngestPerMinute`) was raised for the run.

## Partners and field rules
- A partner (for example Medline or OnCare) records where each business field, such as SKU or Quantity, sits in its files (X12, EDIFACT, HL7, CSV, JSON, XML). People pick the field from a list read from a sample file.
- Mapping Studio: 'Start from two partners' connects every business field both partners define, so Medline SKU in PO107 goes to OnCare SKU in PO109 without anyone writing EDI paths. The result is a normal mapping: review, test, publish, then use it in a scheduled channel to fetch and post.
- 'Try a file' (Partners page) recognises the sender from a field value (for example ISA06), shows what each field holds, and converts for another partner.
- Limits: each business field maps one-to-one with no change of value; add steps in the Studio for conversions. Channels do not yet choose a mapping by sender on their own; the mapping is chosen when you set up the channel. Fields are matched by name ignoring letter case.

## Real Mirth exports
- 64 real channel exports were analysed and dry-run imported. Results and remaining blockers: docs/MIRTH_SAMPLE_ANALYSIS.md.
- Mirth-compatible script mode (E4X-style msg/tmp over X12, HL7, XML, JSON, delimited), Channel Reader source, Script-only destination, router.routeMessage, multi-file import.

## Monitoring, Teams and performance
- Test connection button on every network connector (SFTP, FTP, HTTP/API/SOAP/FHIR, MLLP, Kafka, database, SMTP, S3, DICOM). Saved passwords are filled in on the server.
- Background connection check every 5 minutes (`Engine__ConnectivityCheckMinutes`, 0 = off). Results on the Monitoring page; alert type `connection-down`.
- Monitoring page: connection status, delivery time (average and 95th percentile), backlog, oldest waiting message and failures per destination, messages per minute; AWS access check for administrators (credentials source, STS identity, S3, Bedrock endpoint). AWS checks not yet run against a real account.
- Microsoft Teams: alert webhooks to Teams Workflows get an Adaptive Card, classic connectors (webhook.office.com) a MessageCard, others plain JSON. Not yet sent to a real Teams channel.
- Dispatcher marks a whole batch as sent in one transaction, intake writes in one round trip, and the database pool is capped at 40 per node so bursts wait instead of failing. Local load test (5,000 messages, one laptop): about 250 delivered per second, stable with 100 parallel senders (before: about 167 per second, and 100 senders exhausted PostgreSQL connections).
- UI: grid toolbar (search, row count, filter chip, refresh, export, columns), tooltips for cut-off text, columns that do not fit are hidden on narrow screens (name and status are kept); phone and tablet layout with a top bar and a slide-in menu.

## Configuration and lifecycle scripts
- Configuration page (per tenant, secrets masked), JavaScript Reader source, deploy/undeploy/postprocessor scripts, DatabaseConnectionFactory, Apache HttpClient look-alike, FileUtil, java.util collections. Monitoring separates messages waiting on stopped channels.
- Limits: a configuration change restarts channels on the node that handled the request only; postprocessor runs after queueing, not after delivery.

## Several servers and large files
- See `docs/SCALING.md`. Source leases (one server reads each polling source, failover in about 40 s), file fingerprints (a file read twice is one message), configuration changes reach every server, SSO state in PostgreSQL, serialised migrations, large bodies outside PostgreSQL (gzip files or S3), memory guard for large messages, parallel file reading.
- Measured: two servers, 1,000 files once each in 38 s; 2,000 files with the reading server killed mid-run, all once each.
- Fixed: saving a schedule without a channel gave a server error; bad request bodies now get a clear 400 naming the field.

## Mirth administrator screens
- Dashboard like Mirth (statistics, Rev Δ, connection status, send message, pause, clear statistics, remove all messages, redeploy all, connection/server log and global maps panel), channel groups and tags, global scripts, server settings (environment bar, auto logout, login consent, SMTP and test e-mail), user details, SOAP Web Service Listener, destination set filter. See the table at the end of `docs/MIRTH_PARITY.md`.
- Fixed: tests could fail at sign-in when the shell had Db__AutoMigrate=false; the test fixture now always migrates its own database.

## Added: remaining Mirth items (tested)
- JMS Listener and Sender (ActiveMQ OpenWire). Document Writer (PDF/RTF). MySQL/MariaDB and Oracle databases. CDA, NCPDP D.0 and fixed-width formats.
- LDAP / Active Directory sign-in (`Ldap__*` settings; falls back to the directory when the local password does not match; platform admins never sign in through LDAP).
- Per-channel data pruning: days to keep messages (or forever), days to keep content, archive on/off.
- Message viewer for pictures, PDF and DICOM (tags and a picture of uncompressed images; compressed DICOM shows tags only).
- Test connection for every connector type: listeners check their port, folders are checked inside the tenant area, JMS opens the queue, databases run a query.
- 21 more mapping steps (date math, today, number format, divide, if contains/matches/empty, short value lists, length and required checks, HL7/X12 escaping, Base64).
- Grid filter row: search boxes, drop-downs, number boxes accepting >10 or <5, date choices (today, last 7 days); no funnel icons. Collapsed side bar: the avatar opens the account menu.
- Tests: 157 automated (140 + 17), 72 browser checks. Services used: ActiveMQ 5.18.6, MariaDB 11.4 (port 3307), OpenLDAP 1.5.0, Oracle Free 23 (`--profile oracle`).
- Limits: MySQL tested on MariaDB, not on MySQL 8 (that image does not start on this machine). PDF output is plain text (no HTML, tables or images). JMS needs an OpenWire broker (not IBM MQ or AMQP-only brokers).

## Added: OnCare invoice rules for support staff (tested)
- `src/Engine.Oncare`: OnCare's invoice parsers (9 EDI 810, 12 cXML, 18 flat-file) and the harness balance/fit analysis, copied from the OnCare parser harness without logic changes. The harness's own 59 checks pass against the copy.
- Invoice setup page (Design > Invoice setup): upload one vendor invoice, see which rule reads it in balance, the vendor's document next to what OnCare stores, the charges and how they count, and a plain "what to do". Then answer a few questions (vendor, where files arrive, where OnCare invoices go, what to do when an invoice does not balance) and a stopped channel is created.
- Channel step "OnCare invoice rule" (Filter & transform tab): a fixed rule or automatic choice per file; unbalanced invoices stop with the reason, or are passed on and marked. The output is OnCare invoice JSON (header, lines, charges with IgnoreOnGlCoding, balanced, problems), which a mapping can reshape.
- Message details show the OnCare invoices of a message with their balance.
- Limits: the price, confirmation and splitter parsers of OnCare are not included (the harness does not run them either). "Automatic" picks the harness's best-scoring rule per file; a fixed rule per vendor is safer.

## Added: the integration platform vision (tested)
- See `docs/VISION_FIT.md` for the item-by-item comparison with the leadership deck, including the open engine question (the deck chose Mirth as the only engine).
- `src/Engine.Canonical`: canonical invoice (`invoice/v0`), base mappers for X12 810, cXML and delimited files, routines r1-r10, Check stage with reason codes, golden-file parity.
- Vendor profiles page (draft, second-person approval tied to the exact draft, versions with diff), Try a file, Parity & go-live checklist.
- Held documents work queue (reason codes, what to do, process again, reject) and Find a document (by PO, invoice, vendor, customer; steps and replay).
- Channel step "Vendor profile"; duplicates per vendor are held; held messages are never delivered or pruned.
- Layout: pages scroll instead of cutting content off on short screens (the Health page grid could not be reached); `web/e2e/layout.mjs` checks every page at 1366x768, 1024x600, tablet and phone. Empty charts say so. Tabs scroll on phones. Notifications moved to the bottom right.
- Tests: 169 automated, 83 browser checks, layout audit clean.

## Added: Integration Portal (tested)
- Flows (Integration Portal > Flows): onboarding from a template, samples and certification set, connections with pickup schedule, deliveries with routing by platform/customer/tenant/ship-to/document type, test path, production with a second person's approval, production connection settings, rollback, audit.
- Service levels per flow (on-time delivery, failed messages, held documents resolved in time) and alert types "A flow misses its service level" and "Documents are held too long".
- Tests: 171 automated, 92 browser checks; layout audit clean at 1366x768, 1024x600, tablet and phone (the dashboard log no longer runs off a phone screen).
