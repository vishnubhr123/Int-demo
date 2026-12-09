# Tasks: Real-world validation

Tasks marked **needs your access** start only after you confirm the account, environment and budget.

- [x] 1. Terraform modules (`infra/terraform`) and CI `terraform validate` / `plan` against a dummy backend (`.github/workflows/infra.yml`); run here: validate passes, offline plan 43 resources. _Req 1.1, 1.4_
- [x] 2. Image build and push workflow (`.github/workflows/images.yml`); `infra/k8s/aws-secrets.yaml` for Secrets Manager (External Secrets) and IRSA; `infra/smoke-test.mjs`, run against a local image. _Req 1.2, 1.3_
- [ ] 3. **Needs your access:** apply to the non-production account; three pods healthy; smoke test. _Req 1.2_
- [ ] 4. Live AWS tests (S3 with KMS, Bedrock with PHI masking through a logging proxy, STS). **Needs your access** to run. _Req 2.1 – 2.3_
- [ ] 5. Partner harnesses (AS2, SFTP, MLLP, clearinghouse). **Needs your access** for credentials. _Req 3.1, 3.2_
- [x] 6. Load profile, independent counter, chaos scenarios, report generator (`tools/soak`); a local dry run of 10 minutes with 2 servers (not 2 hours), see docs/STATUS.md. _Req 4.1 – 4.3_
- [ ] 7. **Needs your access:** 7-day soak and chaos run; report. _Req 4.1 – 4.3_
- [x] 8. Shadow mode switch (`Engine__ShadowMode`, capture instead of send) and comparator report (`tools/shadow/compare.mjs`), tested locally.
  - [ ] 8b. **Needs your access:** the shadow run itself (which Mirth channels, how traffic is copied). _Req 5.1, 5.2_
- [ ] 9. Update docs only where real-system tests passed. _Req 6.1_
