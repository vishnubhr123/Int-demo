# Design: Real-world validation

## Overview

Work splits into what can be prepared in the repository and what must run in your environment.

| Part | Prepared in the repository | Run by you or with your access |
|---|---|---|
| Infrastructure | Terraform modules in `infra/terraform` (VPC use or create, EKS, Aurora, EFS, S3 + KMS, Secrets Manager, IRSA roles, ALB/NLB), `terraform plan` checked in CI against a dummy backend | `terraform apply` in a non-production account you name |
| Deploy | Helm-free manifest updates, image build and push workflow, a smoke-test script | Pushing images to your ECR, applying to your cluster |
| AWS services | Integration tests behind `NB_LIVE_AWS=1` (S3, KMS, Bedrock, STS) | Running them with the cluster's role |
| Partners | Harnesses per protocol (AS2, SFTP, MLLP, clearinghouse) with pass/fail reports | Sandbox credentials and partner agreement |
| Soak and chaos | k6 or `web/e2e/load.mjs` load profile; an independent counter service; chaos with AWS FIS and Kubernetes pod deletion; report generator | Running for 7 days; budget |
| Shadow run | A tap channel type that writes to a capture store only; comparator from the existing shadow-compare API; report | Mirroring traffic from Mirth (Mirth's Channel Writer or a file copy) |

## Safety

- Every live test runs in a separate non-production account and namespace; no production endpoint is configured.
- Shadow destinations are forced to capture stores by a deployment-level switch (`Engine__ShadowMode=true`) that refuses any other destination type at start-up.
- Costs: the Terraform defaults use the smallest sizes that hold the soak volume; the plan output is shown to you before apply.

## Decisions needed from you

1. The AWS account and region for the test environment.
2. Which sandbox partners can be used (AS2 test service, clearinghouse sandbox), and whether their names may appear in reports.
3. Which Mirth channels to shadow and how traffic is copied.
4. Budget for 7 days of EKS, Aurora and load generation.
