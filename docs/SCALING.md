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

Not measured yet: real EKS, Aurora, EFS or S3; files above 2 MB at volume.
