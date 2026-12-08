# Tasks: Real-world validation

Tasks marked **needs your access** start only after you confirm the account, environment and budget.

- [ ] 1. Terraform modules and CI `terraform validate` / `plan` against a dummy backend. _Req 1.1, 1.4_
- [ ] 2. Image build and push workflow; manifest updates for Secrets Manager and IRSA; smoke-test script. _Req 1.2, 1.3_
- [ ] 3. **Needs your access:** apply to the non-production account; three pods healthy; smoke test. _Req 1.2_
- [ ] 4. Live AWS tests (S3 with KMS, Bedrock with PHI masking through a logging proxy, STS). **Needs your access** to run. _Req 2.1 – 2.3_
- [ ] 5. Partner harnesses (AS2, SFTP, MLLP, clearinghouse). **Needs your access** for credentials. _Req 3.1, 3.2_
- [ ] 6. Load profile, independent counter, chaos scenarios, report generator; a 2-hour dry run locally. _Req 4.1 – 4.3_
- [ ] 7. **Needs your access:** 7-day soak and chaos run; report. _Req 4.1 – 4.3_
- [ ] 8. Shadow tap, shadow mode switch, comparator report; **needs your access** for traffic. _Req 5.1, 5.2_
- [ ] 9. Update docs only where real-system tests passed. _Req 6.1_
