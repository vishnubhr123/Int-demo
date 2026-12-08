# Requirements: Real-world validation

## Introduction

Much of NexBridge is tested only locally: the Kubernetes manifest was never applied, S3 and Bedrock never ran against AWS, AS2 was tested against an open-source library, and the scheduler and failover were measured on one laptop. This feature runs NexBridge on the target AWS platform and against real or sandbox partners, measures it for 7 days under load and faults, and compares it with Mirth on the same traffic.

Most tasks need access that only you can give: an AWS account, budget approval, partner sandbox credentials and a copy of production traffic. Each such step is marked **needs your access** and is run only after you confirm the target account and environment.

## Requirements

### Requirement 1: AWS deployment

1. THE repository SHALL include infrastructure as code (Terraform) for EKS, Aurora PostgreSQL, EFS, S3 (blob and archive buckets with SSE-KMS), Secrets Manager, IAM roles for service accounts, ALB and internal NLB, in a non-production account.
2. WHEN the infrastructure is applied, THE System SHALL start three pods from `infra/k8s/nexbridge.yaml`, migrate the database once, and pass its health checks.
3. THE System SHALL read all secrets from Secrets Manager and SHALL hold no secret in the manifest, images or logs.
4. THE deployment SHALL keep the safety switches (private network targets, absolute paths, C# scripts, serial ports) off.

### Requirement 2: AWS services

1. THE System SHALL store and read large bodies and archives in S3 with SSE-KMS, verified by a test that writes, reads, prunes and restores.
2. THE System SHALL call Bedrock for the AI assistant with PHI masking on, and a test SHALL show that no unmasked identifier from a synthetic 837 reaches the request payload (captured through a logging proxy).
3. THE System SHALL use IAM roles for service accounts, with no static AWS keys.

### Requirement 3: Real partner connections

1. THE System SHALL exchange files end to end with at least one sandbox for each of AS2 (a commercial AS2 test service or a partner's test endpoint), SFTP and MLLP, and the results SHALL be recorded with dates, partner names (as you allow) and outcomes.
2. THE System SHALL exchange 837 and 270/271 with a clearinghouse sandbox when one is available, including the payer's 999 and 277CA.

### Requirement 4: Soak and chaos

1. THE System SHALL run 7 days at 1.5 times the expected daily volume (150,000 files per day) with no lost or duplicated message, measured by an independent counter.
2. THE System SHALL survive, without loss or duplication: a pod killed every hour, an Aurora failover, an EFS mount stall of 60 seconds, a partner endpoint down for 30 minutes, and a network partition between pods.
3. THE System SHALL record latency percentiles, error rates, memory and CPU for the whole run, and the report SHALL compare them with the targets.

### Requirement 5: Mirth shadow run

1. THE System SHALL receive a copy of production inbound traffic for selected channels (read-only taps; production stays on Mirth), process it with no real deliveries (destinations redirected to capture stores), and compare its outputs with Mirth's outputs per message.
2. THE shadow report SHALL list per channel: messages compared, identical, different (with the explained cause) and unexplained differences, and SHALL be reviewed before any production move.

### Requirement 6: Reporting

1. THE results SHALL update STATUS.md, MIRTH_PARITY.md and the comparison table, replacing "not tested" only where a real-system test passed.
