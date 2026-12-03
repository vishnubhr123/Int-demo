# NexBridge compared with Mirth Connect 4.6+ (licensed)

Target: replace Mirth Connect 4.6 and later, including the commercial extensions. "Done" means built and covered by an automated test. "Partly" means it works with limits written next to it. "Not yet" is not built.

## Channels and messages
| Mirth 4.6+ feature | NexBridge | Notes |
|---|---|---|
| Source and destination connectors per channel | Done | |
| Filter, transformer, preprocessor | Done | JavaScript sandboxed, including Mirth E4X-style `msg`/`tmp`; C# for platform admins |
| Destination queue, retry, back-off, resend | Done | Persistent in PostgreSQL, survives restarts |
| Message browser, search, reprocess, bulk reprocess | Done | Server-side paging and sort |
| Channel dependencies, groups, tags | Not yet | Tabs and search replace groups for now |
| Message pruning and archiving | Done | Pruning by age; messages are archived first to a gzip file or S3 (S3 untested live) |
| Attachments | Partly | Binary content as base64; no large-object store |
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
| Database Reader / Writer | Partly: PostgreSQL and SQL Server (no Oracle/MySQL) |
| Channel Reader / Writer | Done: Channel Reader source, "Another channel" destination, `router.routeMessage` in scripts |
| SMTP Sender | Done |
| DICOM Listener / Sender | Done (store only, no query/retrieve) |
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
| Alerts | Done: errors, missing data, stuck queue, stopped channel; email and webhook |
| Scheduler | Done: cron with time zones |
| Audit log (commercial) | Done: append-only |
| Clustering / HA (commercial) | Partly: API scales out; one worker for polling sources |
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
| Settings: background colour per user | Not yet |
