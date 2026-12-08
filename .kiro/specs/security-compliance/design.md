# Design: Security and compliance

## Overview and choices

| Area | Approach | Library (licence) |
|---|---|---|
| WebAuthn | Registration and assertion ceremonies; credentials table per user | Fido2.AspNet / Fido2NetLib (MIT) |
| SCIM | Minimal SCIM 2.0 (Users, Groups, PATCH, filter `userName eq`) on its own route group with a tenant token | Own implementation (small surface) |
| API tokens | `nbt_<prefix>_<secret>`; SHA-256 hash stored; scopes as policy requirements; IP allow-list | none |
| Secret encryption | Envelope encryption: AES-256-GCM per secret, data key wrapped by KMS or a local key file; `key_version` column | AWSSDK.KeyManagementService (already uses AWSSDK) |
| JWT rotation | Signing keys with `kid` in a table; two active at once during rotation | built in |
| mTLS | Kestrel `ClientCertificateMode.RequireCertificate` on listener endpoints that ask for it; MLLP via `SslStream` | built in |
| PHI masking | One `PhiMasker` used by API serialisation, exports and the AI request builder; healthcare set detection by ST01/MSH | built in |
| Legal hold | `legal_holds` table with filters; pruner and archiver skip held rows | built in |
| Break-glass | `break_glass_grants` with expiry; role elevation checked per request; alert kind | built in |
| Scanning | GitHub Actions: CodeQL, dependency review, gitleaks, Trivy | open source |

## Data (all with row-level security)

`webauthn_credentials`, `api_tokens`, `scim_tokens`, `secret_keys`, `jwt_keys`, `legal_holds`, `break_glass_grants`; `key_version` columns on secret-holding tables.

## Testing

- Unit and API tests per requirement (WebAuthn with a software authenticator, SCIM conformance cases, token scope matrix, rotation while reading, mTLS refusal, masking snapshots, held messages survive pruning, break-glass expiry and alert).
- Browser: passkey registration with Edge's virtual authenticator (DevTools protocol), token page, legal hold page; layout audit.
- CI: scanners run on every pull request.
