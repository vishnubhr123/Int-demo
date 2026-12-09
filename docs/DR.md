# Disaster recovery

This is how to back up NexBridge, restore it after a failure, and prove the restore works. It assumes the AWS deployment in `infra/k8s` (EKS, Aurora PostgreSQL, S3, Secrets Manager). Not tested against real AWS yet: the restore check below was tested on a local PostgreSQL only.

## What must be backed up

| Part | What is in it | How it is backed up |
|---|---|---|
| PostgreSQL (Aurora) | Everything that matters: tenants, users, channels and their versions, mappings, messages and their content, the delivery queue, schedules, alerts, audit log, certificates (encrypted), configuration values, partner overlays, business transactions | Aurora continuous backup (point-in-time restore), retention 35 days; plus a daily snapshot copied to a second region |
| Blob store (S3, `Engine__BlobBucket`) | Large message bodies kept outside the database | S3 versioning on, and cross-region replication to the DR region |
| Data folder (`Engine__DataRoot`, EFS) | Files waiting in file sources, files written by file destinations, archives | AWS Backup daily; files in flight are also in the database once read |
| Configuration and secrets | `ConnectionStrings__App`, `ConnectionStrings__Owner`, `Jwt__Key`, `Cluster__Secret`, the key that protects stored passwords, SSO settings | Secrets Manager, replicated to the DR region. Without the same `Jwt__Key` people sign in again; without the same protection key stored passwords cannot be read |
| Container image | The NexBridge version that ran | ECR with image tags kept; note the version in the restore record |

Targets: **RPO 5 minutes** (Aurora point-in-time restore loses at most the last few minutes), **RTO 1 hour** (new cluster from snapshot about 20 to 30 minutes, then the checks and start).

## Restore order

1. **Stop all NexBridge pods** (`kubectl scale deployment nexbridge --replicas=0`). Old servers must not write to the restored database.
2. **Restore the database**: Aurora "Restore to point in time" to a new cluster, at a time just before the problem. Point `ConnectionStrings__App` and `ConnectionStrings__Owner` at the new cluster (Secrets Manager).
3. **Restore the blob store** only if objects were lost: restore earlier object versions (S3 versioning) or switch `Engine__BlobBucket` to the replica bucket.
4. **Restore the data folder** if it was lost (AWS Backup), or start with an empty folder: files that had been read are in the database already.
5. **Run the restore check** (below) with `--repair`.
6. **Start one pod**, let it migrate (`Db__AutoMigrate=true`, the default), check the dashboard and the Monitoring page, then scale to three.
7. **Tell partners** about the restore point: messages received after it are gone and must be sent again; deliveries that were being sent at that moment are sent again (the partner may see a duplicate).

## Restore check

```
dotnet Engine.Worker.dll restore-check            # report only
dotnet Engine.Worker.dll restore-check --repair   # also clear leases and servers, queue deliveries again
```

It uses the same `ConnectionStrings` as the servers and checks:

- **Schema level**: the database has the level this version needs (`schema_info`), otherwise "start one server to migrate".
- **Tenant isolation**: every table with a `tenant_id` column has row-level security on, forced, and a policy. A restore that lost policies fails here and names the tables.
- **Source leases and servers**: leases and the server list from before the restore. `--repair` clears them, so the new servers take the sources at once instead of after 30 seconds.
- **Deliveries in progress**: deliveries marked as being sent at the restore point. `--repair` queues them again.
- **Channels** per tenant and **waiting deliveries**: what will start and be sent when the servers start.

The exit code is 0 only when every check passes, so it can run as a Kubernetes Job before the deployment scales up.

## Restore test (every quarter)

1. Restore the production database to a new Aurora cluster in the DR account at "now minus 1 hour".
2. Run the restore check against it (report only). Record the result.
3. Start one NexBridge pod in the DR namespace with all channels left as they are, but with `Engine__RunEngine=false` so nothing is sent to partners.
4. Sign in, open a few messages of the last hour, the audit log and the Transactions page; compare counts with production for the same time.
5. Note the time each step took (that is the real RTO) and delete the test cluster.

## Where this was tested

| Step | Tested |
|---|---|
| Restore check: passes on a migrated database, fails when isolation is off on one table, `--repair` clears leases and queues deliveries | Yes (automated test, local PostgreSQL) |
| Rolling restart of three servers without losing or duplicating a delivery | Yes (`web/e2e/rolling.mjs`, one laptop) |
| Aurora point-in-time restore, S3 replication, EFS backup, Secrets Manager replication | Not tested (needs AWS access) |
