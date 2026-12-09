# Real-world validation: what is ready and what needs your access

Everything below can be run without an AWS account or partner credentials, and was run on one laptop. The steps that need your
account, partners or production traffic are listed at the end; none of them has been run.

## Infrastructure (Terraform, `infra/terraform`)

VPC (create, or use an existing one), EKS 1.31 with a managed node group and the OIDC provider for IAM roles for service accounts,
Aurora PostgreSQL Serverless v2 (two instances, encrypted, 7-day backups, deletion protection), EFS for tenant files, an S3 bucket
(KMS, versioning, public access blocked), one KMS key with rotation, a Secrets Manager secret, and the IRSA role of the pods
(its secrets, the KMS key, its bucket, Bedrock).

```
cd infra/terraform
cp nonprod.tfvars.example nonprod.tfvars          # account id, region, zones; optionally an existing VPC
terraform init -backend-config=backend.hcl        # your S3 state bucket and lock table
terraform plan -var-file=nonprod.tfvars           # review before any apply
```

Checked here: `terraform fmt`, `terraform validate`, and a plan with dummy credentials against a local backend (43 resources to add,
no AWS call). The same runs in CI (`.github/workflows/infra.yml`). **Not applied to any account.**

## Images, deploy and smoke test

- `.github/workflows/images.yml` builds the API and worker images, starts the API image against a throw-away PostgreSQL and runs
  the smoke test, then pushes to ECR with a GitHub OIDC role (`vars.AWS_ROLE_ARN`, `vars.AWS_REGION`; no stored keys).
- `infra/k8s/aws-secrets.yaml`: the service account annotated with the IRSA role, and the `nexbridge-secrets` Secret filled from
  Secrets Manager by the External Secrets Operator (token signing key, database passwords, the KMS key for NexBridge's data keys).
  Both manifests pass kubeconform for Kubernetes 1.31 (the two External Secrets resources have no schema there and were skipped).
- `infra/smoke-test.mjs`: health, readiness, sign-in, a channel that receives over HTTP and writes a file, one message through it,
  clean-up. `NB_URL=... NB_EMAIL=... NB_PASSWORD=... node infra/smoke-test.mjs`.

## Soak and chaos (`tools/soak`)

- `counter.mjs`: an independent HTTP endpoint NexBridge delivers to; it counts each message by its sequence id, so lost and duplicated
  deliveries are found without trusting NexBridge's own numbers.
- `soak.mjs`: a load profile (70 % small X12, 25 % HL7, 5 % 256 KB files) at a fixed rate, and chaos on a schedule: the counter down for
  30 s, a server killed without draining and started 20 s later, the database paused for 15 s. Spawns its own servers from a build
  folder, or targets an installation (`NB_URL`), where pod and database chaos come from AWS FIS or `kubectl delete pod`.
- `report.mjs`: a Markdown report with pass or fail for: no accepted message lost, no duplicate, every send answered, p95 under 10 s.

```
node tools/soak/soak.mjs --api <Engine.Api build folder> --nodes 2 --minutes 120 --rate 20 --out results.json
node tools/soak/report.mjs results.json soak-report.md
```

The local result is in `docs/STATUS.md`.

## Shadow run next to Mirth

- `Engine__ShadowMode=true` (whole server): every destination except channel-to-channel routing only writes what it would send to the
  tenant folder (`_shadow/<channel>/<destination>/`, named after the source file). Nothing leaves the server. Feed such a server
  copies of the traffic only (a Mirth Channel Writer or a file copy), never the production pick-up folders.
- `tools/shadow/compare.mjs <capture folder> <Mirth output folder>`: file-by-file comparison with a Markdown report; X12 envelope dates,
  times and control numbers are ignored unless `--strict`; more with `--ignore <regex>`.

## Needs your access (not run)

| Step | What is needed |
|---|---|
| Apply Terraform, deploy three pods, smoke test | The AWS account and region, and approval of the plan and its cost |
| Live AWS tests (S3 with KMS, Bedrock through a logging proxy, STS) | The cluster's role in that account |
| Partner harnesses (AS2, SFTP, MLLP, clearinghouse) | Sandbox credentials and the partners' agreement |
| 7-day soak and chaos | The environment above and the budget |
| Shadow run | Which Mirth channels, and how their traffic is copied |
