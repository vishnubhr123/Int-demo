# NexBridge compared with Mirth Connect 4.6+ (licensed)

Target: replace Mirth Connect 4.6 and later, including the commercial extensions. "Done" means built and covered by an automated test. "Partly" means it works with limits written next to it. "Not yet" is not built.

## Channels and messages
| Mirth 4.6+ feature | NexBridge | Notes |
|---|---|---|
| Source and destination connectors per channel | Done | |
| Filter, transformer, preprocessor | Done | JavaScript sandboxed, including Mirth E4X-style `msg`/`tmp`; C# for platform admins |
| Destination queue, retry, back-off, resend | Done | Persistent in PostgreSQL, survives restarts |
| Message browser, search, reprocess, bulk reprocess | Done | Server-side paging and sort |
| Channel dependencies, groups, tags | Done | Groups and tags on the Channels page; "Depends on" starts the needed channels first and refuses circles |
| Message pruning and archiving | Done | Pruning by age; messages are archived first to a gzip file or S3 (S3 untested live) |
| Attachments | Done | Attachment handler (see below); binary content as Base64 |
| Code template libraries | Done | "Code library", shared JavaScript functions |
| Global, channel and source maps | Done | `globalMap`, `channelMap`, `sourceMap` (`$g`, `$c`, `$s`) |
| Channel history and rollback | Done | Every save keeps a version |
| Import of Mirth channels | Partly | Connectors, Rule Builder, Message Builder, Mapper and JavaScript steps convert; Mirth-style scripts run in a compatible mode; scripts that use Java classes or database access are imported switched off. Several files can be imported together. See `docs/MIRTH_SAMPLE_ANALYSIS.md` |
| Import of Mirth code templates | Done | `POST /api/import/mirth-code-templates`; E4X converted to the `Hl7` helper where possible |

## Connectors
| Mirth connector | NexBridge |
|---|---|
| File (local) | Done |
| SFTP, FTP/FTPS | Done |
| HTTP Listener / Sender | Done |
| TCP / MLLP Listener and Sender | Done (HL7 ACK built in) |
| Database Reader / Writer | Done: PostgreSQL, SQL Server, MySQL/MariaDB, Oracle |
| Channel Reader / Writer | Done: Channel Reader source, "Another channel" destination, `router.routeMessage` in scripts |
| SMTP Sender | Done. Can use the mail server from the Settings page; Cc, Bcc, Reply-To; attach the message as a file, also binary files (Base64) with their original name. |
| DICOM Listener / Sender | Done. Also query/retrieve: a source that asks a PACS with C-FIND on a schedule and retrieves new studies with C-GET or C-MOVE, and a C-FIND destination that answers with JSON (tested against Orthanc) |
| JavaScript Writer | Done ("Script only" destination; script runs per message) |
| JavaScript Reader | Done ("Script" source on a schedule; each returned value is a message) |
| Web Service (SOAP) | Done (sender only) |
| JMS | Done: Listener and Sender over OpenWire (ActiveMQ Classic, Artemis, Amazon MQ); queues and topics, selectors, durable subscriptions; tested against ActiveMQ 5.18 |
| Document Writer (PDF/RTF) | Done: text templates, A4/letter, page breaks; no HTML layout or images |
| Kafka, Amazon S3, REST API polling | Done (beyond Mirth 4.6 core) |

## Data types
| Mirth | NexBridge |
|---|---|
| HL7 v2 | Done: parse, build, ACK; generic (no per-message-type schema) |
| X12 | Done: full schemas for 810 820 824 834 835 850 855 856 860 997 999; any other set in generic mode; 997/999/TA1 |
| EDI/X12 acknowledgments | Done |
| JSON, XML, delimited text | Done |
| Excel | Done (read) |
| FHIR, CDA/HL7 v3 | Done: FHIR destination and template; CDA read and written as XML in the urn:hl7-org:v3 namespace (no schema validation) |
| NCPDP, EDIFACT | Done: EDIFACT with CONTRL; NCPDP Telecommunication D.0 requests and responses (field ids, not named fields) |
| DICOM | Done (as binary payload) |
| Fixed-width text | Done (not in Mirth core): layout name:width per field |
| Databases | Done: PostgreSQL, SQL Server, MySQL/MariaDB, Oracle (tested against MariaDB 11.4 and Oracle Free 23) |

## Administration
| Mirth | NexBridge |
|---|---|
| Users and roles | Done: four roles, lockout, forced password change |
| LDAP / SSO (commercial) | Done: OIDC with PKCE, group to role; LDAP / Active Directory sign-in with group to role and first-login account creation (tested against OpenLDAP) |
| Multi-tenant isolation | Done (not in Mirth): row-level security |
| Alerts | Done: errors, missing data, stuck queue, stopped channel; email and webhook. Error alerts can send one e-mail per error with the Mirth layout and a subject and body template (see below). |
| Scheduler | Done: cron with time zones |
| Audit log (commercial) | Done: append-only |
| Clustering / HA (commercial) | Done: several servers; each polling source is read by one server at a time (leases), others take over |
| Role-based channel permissions (commercial) | Done: optional per-channel access lists (view/edit) |
| Dashboard and statistics | Done |
| Data pruner | Done (by age) |
| Server and channel backup | Done per tenant: `GET /api/backup`, `POST /api/backup/restore` (adds missing items, secrets not included); use PostgreSQL backups for the whole server |

## Where NexBridge goes further
- Multi-tenant by design, with per-company data isolation.
- A no-code Mapping Studio for support staff: two-pane mapper, lookup tables, saved tests, review and publish, plain-English explanation. Mirth has no equivalent.
- X12 validation with automatic 997/999 acknowledgments and plain-language error messages.
- Optional AI assistant (mapping suggestions, error explanations, script drafts) that masks data before it leaves the server and checks every answer.
- Kafka, S3, REST polling and Excel sources.

## Gaps worth closing next, in order
1. SSO (OIDC) and per-channel permissions.
2. FHIR and CDA conversion.
3. SOAP web service connector and SQL Server / Oracle database connectors.
4. Mirth code-template import and an E4X-to-JavaScript porting helper.
5. Archive store and large-payload offload to S3.

## Added for the real exports
| Mirth | NexBridge |
|---|---|
| Configuration map, properties loaded in deploy scripts | Done: Configuration page; `{{cfg.KEY}}` in connector settings, `configurationMap`, `$cfg`, `globalMap.get('props').getProperty`. Secrets masked |
| Deploy and undeploy scripts | Done |
| Postprocessor | Done, but it runs after deliveries are queued, not after they are delivered |
| DatabaseConnectionFactory (executeCachedQuery, executeUpdate) | Done for PostgreSQL and SQL Server |
| Apache HttpClient in scripts (DefaultHttpClient, HttpGet/Post, EntityUtils, BufferedReader) | Done (look-alike over NexBridge's guarded HTTP client) |
| FileUtil | Done, inside the tenant data folder |
| java.util lists and maps | Done (ArrayList, LinkedList, HashMap and similar) |
| Other Java classes (java.io.File, java.net.URL, Apache POI, net.sf.json) | Not supported; such scripts import switched off |

## Administrator screens (from the Mirth 4.5 screenshots)
| Mirth | NexBridge |
|---|---|
| Dashboard: Status, Rev Δ, Last Deployed, Received, Filtered, Queued, Sent, Errored, Connection | Done |
| Current / Lifetime statistics, Clear Statistics | Done (current = since the last clear) |
| Send Message, Pause, Stop, Remove All Messages, Redeploy All | Done |
| Server Log, Connection Log, Global Maps | Done (in memory per server; Server Log for platform admins only) |
| Channel groups and tags | Done (group and tags per channel; group tabs on the Dashboard) |
| Edit Global Scripts (deploy, undeploy, preprocessor, postprocessor) | Done (per tenant) |
| Settings: environment name and colour, auto logout, login notification and consent | Done |
| Settings: SMTP with Send Test Email | Done |
| Settings: Configuration Map, Data Pruner, Backup/Restore Config | Done earlier (Configuration page, retention setting, Backup page) |
| Users: first and last name, phone, organisation, description, last login | Done |
| Web Service Listener (SOAP) | Done (`/ws/{channel}`, WSDL at `?wsdl`) |
| Destination Set Filter step | Done (`destinationSet.remove` / `removeAllExcept`) |
| JMS Sender / Listener | Done (see Connectors) |
| Document Writer (PDF/RTF) | Done (own minimal writer, no third-party licence) |
| HL7 v3, DICOM data types, image and DICOM viewers | Done: CDA format; message viewer shows pictures, PDF, and DICOM tags with a picture of the first frame (uncompressed images only) |
| External Script step | Not planned (runs files from the server disk; use the code library) |
| Resources (custom Java libraries) | Not applicable |
| Settings: per-channel data pruner | Done: days to keep messages, days to keep content, archive on/off per channel |
| Settings: background colour per user | Done ("My colour" in the account menu: a stripe on every page, only for that person) |

## Added in this round (all tested)

| Mirth feature | NexBridge |
|---|---|
| Channel Reader / Channel Writer | Done. Channel Writer has Mirth's name, a message template, passes the channel map on (map.key), and refuses to write to its own channel. |
| Wait for previous destination | Done. A destination can wait until the ones above it are delivered; if one fails for good, the ones behind it are not sent (marked with the reason). |
| Channel dependencies | Done. Needed channels start first (also after a restart); missing or circular dependencies are refused. |
| Channel History (commercial) | Done. Every saved revision, compared line by line with the current settings, and "Go back to this" (it becomes a new revision). |
| Channel export / import | Done. One channel as a JSON file; passwords and keys are never exported and must be entered again. |
| Multi-Factor Authentication (commercial) | Done. Authenticator-app codes (TOTP, RFC 6238). The secret is encrypted at rest, each code works once, and an administrator can reset it. |
| Custom metadata columns | Done. Up to 20 values per channel (HL7 field, X12 element, JSON or XML path, pattern), shown and searchable on the Messages page. |
| Batch processing | Done for file, SFTP, FTP and S3 sources (and HTTP): lines, HL7 (one per MSH), X12 (one per ST..SE with its envelope), CSV rows, XML elements, JSON array items. |
| Email Reader | Done. IMAP source: the mail body or each attachment becomes a message; filters by sender and subject; mark read, move or delete afterwards. |
| FHIR Listener (commercial FHIR connector) | Done. Create (POST), update (PUT), Bundle, CapabilityStatement at /metadata, OperationOutcome errors, allowed resource types. Since the next round also read, version read, history, delete and search (see below). |
| SSL Manager (commercial) | Done per connector. A client certificate (PFX) for mutual TLS and a private CA to trust, on HTTP, SOAP, FHIR and REST API connectors. Since the next round also a central certificate store (see below). |
| Message Generator (commercial) | Done. HL7 ADT/ORM, X12 850/810, JSON orders or your own template, sent through a running channel. |

## Added in the round after (all tested)

| Mirth feature | NexBridge |
|---|---|
| Respond from a destination | Done. HTTP, SOAP and MLLP sources can reply with what one destination's system answered (setting "Reply to the caller with"). The caller waits up to the set time (default 30 s); after that it is told so and the delivery still goes ahead. A Channel Writer gets the other channel's reply the same way. |
| Response transformers | Done for HTTP, SOAP, MLLP, FHIR and Channel Writer destinations. msg is the answer; the result is stored with the delivery (shown on the message) and is what the caller gets. An error in it fails the delivery so it retries. |
| Attachment handler | Done. HL7 (OBX of type ED/RP), a pattern, or the whole message. Large parts are stored apart, the message keeps `${ATTACH:id}`, destinations get them back unless switched off per destination, and the message page can open or download them. |
| ASTM E1381 / E1394 | Done over TCP: listener (instruments send results) and sender. ENQ/ACK handshake, frame numbers, checksums, NAK and resend, frames split at 240 characters. Tested against our own implementation of the protocol, not a real analyser. |
| Serial ports (RS-232) | Built (source and destination; framing ASTM, MLLP, line or end character). Off unless the server sets Engine:AllowSerialPorts=true, because it opens ports of the machine itself. Not tested: the test machine has no serial device. |
| Alert groups | Done. Named lists of e-mail addresses and a Teams/webhook address, used by many alert rules. |
| Alert escalation | Done. An alert that nobody acknowledges within the set minutes goes to the escalation groups, once. Acknowledge (with a note) on the Recent Alerts tab. |
| Certificate store (SSL Manager) | Done. Certificates page: client certificates (PFX with private key) and CA certificates (PEM), checked on upload, with expiry warnings and the channels that use each. Connectors choose one by name; replacing it restarts those channels. Content and passwords are never sent back to the browser. |
| FHIR Listener: read and search | Done. Read, version read (`_history/{v}`), history, delete, search with paging (`_count`, next link): `_id`, `_lastUpdated`, identifier, name, family, given, gender, birthdate, status, code, subject/patient, encounter, date, telecom, address-city, address-postalcode, category, `:exact`, comma for OR, and any dotted path (for example `?code.text=glucose`). Not supported: chained parameters, `_include`, `_has`, sorting, and the date prefixes other than on `_lastUpdated`. |

## Java and Mirth objects in scripts (added after a dry run of 375 production channel exports)

NexBridge imitates these in Mirth-style scripts and code templates: `java.net.URL` with `HttpURLConnection` (and `OutputStreamWriter`, `DataOutputStream`, `BufferedReader`), `java.text.SimpleDateFormat`, `java.util.Base64`, `new java.lang.String(...).getBytes()`, Java-style `.length()`, `ResponseFactory` and `Status`, `SerializerFactory.getSerializer(type).toXML / fromXML`, E4X `Namespace` / `QName`, `RawMessage`, and MySQL/MariaDB and Oracle JDBC addresses in `DatabaseConnectionFactory`. HTTP calls go through the same network guard as connectors.

Also provided: `java.io.File` and file streams (`FileOutputStream`, `FileInputStream`, buffered streams, `FileWriter`, byte-array streams), kept inside the tenant's data folder; Apache POI workbooks (`HSSFWorkbook` / `XSSFWorkbook`: sheets, rows, cells; written as .xlsx, styles ignored); commons-codec `Base64`; `BasicNameValuePair` / `UrlEncodedFormEntity` form posts; binary HTTP answers; `SMTPConnectionFactory` (server mail settings, 20 mails per run); `HTTPUtil.parseHeaders` / `httpBodyToXml`; `Runtime.exec` for `mkdir [-p] <folder>` only (any other operating-system command is refused, on purpose); database connectors whose JDBC address comes from a configuration value. Very long `||` / `&&` chains (Rule Builder "any of" lists) are regrouped so they parse.

Still not imitated (a script that uses them is imported switched off with the reason): other operating-system commands, sockets, `AttachmentUtil` (NexBridge's attachment handler does this outside scripts), `ObjectUtil`, `XmlUtil`, and Java libraries not listed here.

Result on the two interface inventories (375 production channel exports, dry run): all 375 import with every script switched on; one needs nothing, 374 need only configuration values, folders, keys or schedules.

## Added in this round: error e-mails, files by e-mail, X12 and EDIFACT guides (all tested)
| Mirth feature | NexBridge |
|---|---|
| Error alert e-mail per error (`${channelName}`, `${connectorName}`, `${error}`, `${date}`, `${systemTime}` and so on) | Done. Alert type "Messages are failing" with "Send one e-mail for every error". Subject and body templates use the Mirth variable names (also `${fileName}`, `${messageLink}`, `${errorType}`, `${lineNumber}`). Each error is mailed once, also with several servers. Optional regular-expression filter (Mirth trigger regex) and optional attachment of the message. Preview built from the latest real error. |
| Error text: CHANNEL, CONNECTOR, SCRIPT SOURCE, SOURCE CODE, LINE NUMBER, DETAILS and the script frames | Done. Stored with the failed message and used in the mail. Line numbers point into the user's script, also when the error comes from a helper such as `conn.getInputStream()`. NexBridge adds TARGET, ATTEMPT and a WHAT TO CHECK hint (for example HTTP 401 = credentials). Passwords, tokens and keys in URLs are replaced by ****. Mail has an HTML copy so Outlook keeps the layout. |
| Errors of Java calls caught by `try/catch` in a script | Done. Failing host calls (HTTP, files, database) are script errors a script can catch, as in Mirth. |
| Alert import (Alerts, Export Alert, or a server backup) | Done. Recipients, subject, template, regex and channels become per-error e-mail alerts. Velocity `$channelName` / `$!{error}` become `${...}`. Channels are found through the channels imported before. Mirth "User" recipients and partial-connector selections are listed as warnings. Not tested on real Mirth alert exports (none were available). |
| X12 implementation guides | NexBridge goes further: 837P, 837I, 837D, 270/271, 276/277 and 846 starter guides, 999 with IK3/IK4/CTX, partner overlays (companion guides that can only tighten), TA1 tracking. Mirth has no guide validation. |
| EDIFACT | ORDERS, ORDRSP, INVOIC and DESADV guides (D.96A and D.01B) with segment groups; CONTRL with UCM, UCS and UCD. |
| Clustering | Mirth needs a commercial extension. NexBridge: several servers on one database, Run now from any server, graceful drain, lease takeover in about 2 s, tenant limits and fair share, Prometheus metrics and dashboards. |
| Business process tracking | NexBridge goes further (Mirth has none): orders 850 → 855 → 856 → 810 and claims 837 → 277CA → 835 followed across channels, with late, mismatch and rejection flags, line comparison, alerts and on-time share. |

## Added in this round: error e-mails, files by e-mail, X12 and EDIFACT guides (all tested)
| Mirth feature | NexBridge |
|---|---|
| Error alert e-mail per error (`${channelName}`, `${connectorName}`, `${error}`, `${date}`, `${systemTime}` and so on) | Done. Alert type "Messages are failing" with "Send one e-mail for every error". Subject and body templates use the Mirth variable names (also `${fileName}`, `${messageLink}`, `${errorType}`, `${lineNumber}`). Each error is mailed once, also with several servers. Optional regular-expression filter (Mirth trigger regex) and optional attachment of the message. Preview built from the latest real error. |
| Error text: CHANNEL, CONNECTOR, SCRIPT SOURCE, SOURCE CODE, LINE NUMBER, DETAILS and the script frames | Done. Stored with the failed message and used in the mail. Line numbers point into the user's script, also when the error comes from a helper such as `conn.getInputStream()`. NexBridge adds TARGET, ATTEMPT and a WHAT TO CHECK hint (for example HTTP 401 = credentials). Passwords, tokens and keys in URLs are replaced by ****. Mail has an HTML copy so Outlook keeps the layout. |
| Errors of Java calls caught by `try/catch` in a script | Done. Failing host calls (HTTP, files, database) are script errors a script can catch, as in Mirth. |
| Alert import (Alerts, Export Alert, or a server backup) | Done. Recipients, subject, template, regex and channels become per-error e-mail alerts. Velocity `$channelName` / `$!{error}` become `${...}`. Channels are found through the channels imported before. Mirth "User" recipients and partial-connector selections are listed as warnings. Not tested on real Mirth alert exports (none were available). |
| X12 implementation guides | NexBridge goes further: 837P, 837I, 837D, 270/271, 276/277 and 846 starter guides, 999 with IK3/IK4/CTX, partner overlays (companion guides that can only tighten), TA1 tracking. Mirth has no guide validation. |
| EDIFACT | ORDERS, ORDRSP, INVOIC and DESADV guides (D.96A and D.01B) with segment groups; CONTRL with UCM, UCS and UCD. |

## Added in this round: partner portal, change management, tokens, CLI, DICOM query/retrieve (tested unless noted)
| Mirth feature | NexBridge |
|---|---|
| Partner self-service | NexBridge goes further (Mirth has none): a partner portal where each trading partner signs in (two-step sign-in required), sends files, sees only its own files with the 997/999, TA1 and AS2 receipts, follows its onboarding checklist and its service levels. Production needs approval by a second person. |
| Channel export / import, Mirth CLI | Done and extended: the whole configuration (channels, mappings, code library, alert rules, configuration key names) as a folder of JSON files with stable ordering and no secrets; import shows every difference first and applies all or nothing, with rollback. |
| Moving channels from test to production | Releases: a chosen set of items, a diff against the target, approval by a second person, all-or-nothing apply on the target and rollback in one action. Missing configuration keys block the promotion; secret values never travel. |
| Version control | Each saved change is committed to Git with the author and a message (HTTPS token or SSH deploy key, stored encrypted); drift shows where the running configuration and the repository differ. Tested with a local bare repository, not with GitHub or GitLab. |
| Mirth CLI and API users | `nbx` command line (list, export, import, deploy, undeploy, send, tail, releases) with scoped API tokens: scopes, expiry of at most one year, optional IP ranges, only a hash stored, every refusal audited. |
| Mapping version history | Compare any two versions of a mapping rule by rule, with the saved tests run against both. |
| User management (LDAP, SSO; commercial user authorization) | Extended: SCIM 2.0 provisioning, passkeys and security keys with a "passkeys only" policy, break-glass access, View PHI permission. |
| Encrypted credentials (Mirth encrypts some properties with its keystore) | All stored secrets sealed with rotating data keys under a key file or KMS; token signing keys rotate too. |
| Data pruner | Plus legal holds that the pruner, archive-delete and "remove all messages" respect. |
| TLS on listeners (commercial SSL Manager) | Inbound mutual TLS on HTTP, SOAP, FHIR, AS2 and MLLP listeners, with a trusted CA and optional pins. |

## Still not built

| Mirth feature | Why or what instead |
|---|---|
| External Script step, custom Java libraries | Not planned: they run code from the server disk. Use the code library. |
