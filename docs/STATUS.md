# Status

All nine phases have working code. Honest limits are listed at the end.

## Verified by automated tests (95 tests, plus a browser test)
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
- New interface in the style of the reference screenshot: collapsible navy sidebar, blue page titles, orange tab underline with count pills, data grid with column menus, filter row, column chooser, sorting and paging on every list.
- Messages: tabs with live counts, server-side sort and search, select several and reprocess, export the page.
- Excel (.xlsx) workbooks can be read as a mapping source (sheet name, header row).
- Code library: shared JavaScript functions available in every filter and transformer of a company.
- Change password from the account menu.

## Not verified or not built
- **Mirth importer** was written from the Mirth channel XML layout and tested on a hand-made file. Run it against your real 4.6/5.6 exports; connector property names may differ in places. JavaScript that uses Mirth's XML objects (msg['PID']...) is imported switched off with the original code in comments. Code template libraries and Mirth alerts are not imported.
- **Amazon S3 and Bedrock** are implemented but not tested against AWS. S3 can be tried against MinIO or LocalStack with the `endpoint` setting.
- **Docker images and Kubernetes manifests** exist; the manifests were not applied to a cluster. No Terraform yet.
- **Kafka** is a connector. The internal delivery queue is PostgreSQL, not Kafka. Payloads are stored in PostgreSQL; offloading large payloads to S3 is not built.
- **X12 schemas** cover 810, 820, 824, 834, 835, 850, 855, 856, 860, 997, 999. 837, 270/271, 276/277, 278, 846 and others work in generic mode (parse, envelope checks, convert, acknowledge) but their segments are not checked against an implementation guide. Schemas are checked for structure and element syntax, not for partner-specific code lists.
- **HL7 v2** parsing and writing is generic (no per-message-type validation). No FHIR or CDA converters.
- **Not built**: SSO/LDAP, high-availability clustering of sources (use one worker for file/SFTP/FTP/DB/MLLP), EDIFACT, SQL Server connector, Excel as an output format.
- **Worker node**: `Engine.Worker` runs channels, scheduler and alerts without the web server; HTTP-source channels are only served by the API node.
