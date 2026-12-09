# Running NexBridge on several servers, and large files

## How work is shared

| Part | With several servers |
|---|---|
| Web UI, API, `/ingest` | Any server answers. Put them behind a load balancer. |
| Deliveries (sending to destinations) | Shared through PostgreSQL with `FOR UPDATE SKIP LOCKED`. Each delivery is claimed by one server. |
| Polling sources (folder, SFTP, FTP, database, API, S3, script) | One server holds a lease per channel and reads it. The lease lasts 30 seconds and is renewed every 10. If the server stops, another takes over within about 40 seconds. |
| Listeners (HTTP, MLLP, DICOM) | Every server listens; the load balancer spreads the connections. |
| Kafka sources | Every server joins the same consumer group; Kafka splits the partitions. |
| Configuration changes | Every server restarts the affected channels within 10 seconds. |
| Single sign-on | Sign-in state is in PostgreSQL, so the callback can land on any server. |
| Database migrations | Serialised with a PostgreSQL advisory lock, so pods can start together. |

A file that is read twice (for example when a server stops after saving the message but before moving the file) is recognised by its name, size and time and becomes one message. Set `allowDuplicates` on the source to turn this off.

Settings: `Engine__NodeName` (use the pod name), `Engine__DataRoot` (a shared folder such as EFS when file connectors are used), `Engine__SourceParallelism` (files at the same time per source, default 4), `Engine__DispatcherParallelism` (deliveries at the same time per server, default 16).

## Large messages

- Bodies larger than `Engine__InlineContentLimit` (default 512 KB) are stored as gzip outside PostgreSQL: in `DataRoot/_blobs`, or in S3 when `Engine__BlobBucket` is set. The database keeps a short reference.
- `Engine__MaxMessageBytes` (default 200 MB) is the largest accepted message. Larger files are moved to the source's `error` folder.
- At most `Engine__LargeMessageParallelism` (default 2) large messages are processed at the same time on one server, so a burst of big files cannot use up memory.
- Messages are still processed in memory. A 200 MB file needs roughly 1 GB of memory while it is processed; size the pods for the largest file you expect.

## Measured (one laptop, PostgreSQL in Docker)

| Test | Result |
|---|---|
| Two servers, 1,000 X12 files (about 2 KB each) dropped into one folder | All 1,000 processed exactly once in 38 s (about 1,580 files per minute) |
| Two servers, 2,000 files, the server reading the folder killed after 600 | All 2,000 processed exactly once; the other server took over; 107 s in total including the take-over wait (about 1,120 files per minute) |
| One server, HTTP in, file out, 5,000 messages | About 250 per second |

Run it yourself: start two servers on ports 5229 and 5230 with the same database and `Engine__DataRoot`, then `node web/e2e/cluster.mjs <DataRoot> 1000`.

| One server, 3,000 small X12 files in one folder | All delivered in 17 s (about 10,700 files per minute) |
| One server, one X12 file with 5,000 invoices, split per invoice (`batchSplit` x12) | 5,000 messages delivered in 62 s (about 4,900 per minute) |
| One server, single X12 files of 10, 50 and 100 MB, folder to folder | 5.5 s, 7.0 s and 7.5 s; output identical in size; server memory peaked at about 800 MB |

`src/Engine.Api/appsettings.json` sets `MaxMessageBytes` to 25 MB, lower than the 200 MB code default. Larger files go to the source's `error` folder. Raise it (for example `Engine__MaxMessageBytes=209715200`) where large files are expected, and size memory for it.

## Cluster settings
| Setting | Default | Meaning |
|---|---|---|
| `Cluster__InternalPort` | 0 (off) | Second listener for server-to-server calls and `/metrics` (8081 in Kubernetes). Not exposed by the ingress; a NetworkPolicy allows it only from NexBridge pods and monitoring. |
| `Cluster__InternalUrl` | `http://<machine>:<port>` | How other servers reach this one (in Kubernetes `http://$(POD_IP):8081`). |
| `Cluster__Secret` | none | Shared secret (32+ characters) for server-to-server calls; required when the internal port is on. Calls are signed with HMAC-SHA256 over method, path, time and body, and refused after 60 s. |
| `Cluster__DrainSeconds` | 30 | How long a stopping server waits for deliveries in progress. |

- **Run now from any server**: the Run now buttons (channel and schedule) work on whichever server the browser reaches. When another server reads the channel's source, the request is forwarded to it (5 s limit, with a message naming the server when it does not answer).
- **Graceful drain**: on SIGTERM (or a signed `POST /internal/drain`) a server reports not-ready on `/ready` (503), takes no new deliveries, stops its sources and releases their leases, finishes deliveries in progress, then stops. `/health` stays the liveness check.
- **Fast takeover**: every server looks for leases nobody holds every 2 seconds, so a released source is read again within about 2 seconds (an expired one after 30 seconds, as before).
- **Tenant limits** (Tenants page, Limits): messages received per minute, deliveries per minute and stored data. Over the intake limit HTTP, SOAP, FHIR and AS2 senders get 429 with Retry-After and other sources are slowed; over the storage limit HTTP senders get 507. Each limit hit is in the audit log ("quota.exceeded") and counted in `nexbridge_quota_exceeded_total`. Limits are counted per server (three servers with a limit of 600 per minute take up to 1,800 together).
- **Fair share**: each batch first gives every tenant with due deliveries up to its share (batch size / tenants), then the rest to whoever still has work. Tested: with 5,000 waiting deliveries for one tenant and 20 for another, all 20 are in the first batch of 100; a tenant alone still fills the batch.
- **Metrics** on `/metrics` (internal port; with no internal port only for platform admins): `nexbridge_messages_received_total`, `_filtered_total`, `_errored_total` (tenant, channel), `nexbridge_deliveries_sent_total`, `_failed_total` (tenant, channel, destination, final), `nexbridge_delivery_duration_seconds` (histogram), `nexbridge_queue_depth` and `nexbridge_queue_oldest_seconds` (tenant), `nexbridge_sources_read` (node), `nexbridge_schedule_runs_total` (result), `nexbridge_alerts_fired_total` (kind), `nexbridge_quota_exceeded_total` (kind), `nexbridge_tenant_info` (tenant id to name), plus ASP.NET Core HTTP and .NET runtime metrics. No message ids or file names are labels (tested). The Prometheus exporter package is a beta release (OpenTelemetry.Exporter.Prometheus.AspNetCore 1.21.0-beta.1).
- **Traces**: spans for intake, scripts and delivery, tagged with the message id, sent by OTLP when `OTEL_EXPORTER_OTLP_ENDPOINT` is set. Not tested against a real collector.
- **Dashboards and alert rules**: `infra/grafana/` (overview, per tenant, per channel, cluster health) and `infra/prometheus/alerts.yml` (errors rising, deliveries failing, queue too old, slow deliveries, no source reader, server down). A test checks that they use only metrics NexBridge exports. Not loaded into a real Grafana yet.
- **Disaster recovery**: `docs/DR.md` and `Engine.Worker restore-check [--repair]`.

## Measured: rolling restart of three servers
`node web/e2e/rolling.mjs <Engine.Api build folder> <dataRoot> 600`: three servers on one laptop (ports 5241 to 5243, internal 8091 to 8093), one file channel, 600 files dropped at about 10 per second, and each server drained and started again in turn while files kept arriving. Result: 600 messages, 600 sent, 600 output files, none left in the inbox: every file delivered exactly once. Each draining server answered 503 on `/ready` and stopped about 0.5 s after the drain request; 72 s in total.

## Implementation guide checks (X12)
Measured with `Pack837PTests.Five_thousand_claims_validate_quickly`: one made-up 837P file of 1.2 MB with 5,000 claims, base X12 checks plus the 837P guide (005010X222A1), in one process on one laptop.

| Run | Time | Managed memory growth |
|---|---|---|
| Earlier run (task 6) | 587 ms | 24 MB |
| Four runs on 2026-12-08, one after another | 565 ms to 2,795 ms | 20 to 22 MB |

The spread comes from a cold start (test host start, regular expressions compiled on first use) and other work on the laptop at the time; the warm runs are about 0.6 s. The test fails above 10 s, so CI catches a real slowdown without failing on a busy machine. A guide is compiled once per pack version (and per partner overlay version) and shared by all channels. EDIFACT message guides run in the same way and are not measured separately yet.

## Business process tracking
Measured with `Documents_are_linked_within_seconds_at_about_100_per_second`: 300 made-up 850 files sent at about 100 per second through one channel (each is tracked twice, as received and as delivered). All 300 transactions were linked 0.5 s after the last file was stored (requirement: within 5 s). Before the batch was linked in parallel with one update per transaction it took 26.6 s; that is the version the test now guards. Linking reads an outbox with `SKIP LOCKED`, so several servers share the work.

Not measured yet: real EKS, Aurora, EFS or S3; large files at volume on several servers.
