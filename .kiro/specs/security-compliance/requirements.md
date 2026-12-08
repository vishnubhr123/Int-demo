# Requirements: Security and compliance

## Introduction

NexBridge already has row-level tenant isolation, roles, lockout, TOTP MFA, OIDC and LDAP sign-in, per-channel access lists, an append-only audit log, secret masking and network/path guards. This feature adds what enterprise and HIPAA buyers expect: phishing-resistant MFA, automated user provisioning, scoped API tokens, secret rotation, mutual TLS for inbound connections, PHI masking by permission, legal hold, break-glass access and automated security scanning.

## Requirements

### Requirement 1: WebAuthn (passkeys)

1. THE System SHALL let users register WebAuthn authenticators (platform passkeys and security keys) as a second factor or as passwordless sign-in when the tenant allows it.
2. WHERE a tenant requires phishing-resistant MFA, THE System SHALL refuse TOTP for that tenant's users.
3. THE System SHALL let a user list and remove their authenticators, and an admin reset them, with audit entries.

### Requirement 2: SCIM 2.0 provisioning

1. THE System SHALL provide SCIM 2.0 `/scim/v2/Users` and `/scim/v2/Groups` per tenant, authenticated with a tenant SCIM token.
2. WHEN the identity provider deactivates a user, THE System SHALL disable the account and end its sessions within 60 seconds.
3. THE System SHALL map SCIM groups to NexBridge roles with the same rules as OIDC group mapping.

### Requirement 3: Scoped API tokens

1. THE System SHALL let users with permission create API tokens with scopes (for example `messages:read`, `channels:deploy`, `send`), an expiry (at most 1 year) and optional allowed IP ranges.
2. THE System SHALL store only a hash of each token, show the token once, and show prefix, scopes, last use and expiry afterwards.
3. WHEN a token is used outside its scopes, IP ranges or validity, THE System SHALL answer 403 or 401 and SHALL audit it.

### Requirement 4: Secret rotation

1. THE System SHALL encrypt stored secrets (connector passwords, keys, MFA secrets, certificates' private keys) with a data key from AWS KMS or a local key file, with key versions.
2. WHEN an admin rotates the key, THE System SHALL re-encrypt secrets in the background without downtime and SHALL keep old versions readable until done.
3. THE System SHALL support JWT signing key rotation with key ids, accepting the previous key until tokens issued with it expire.

### Requirement 5: Mutual TLS for inbound connections

1. THE System SHALL let HTTP, SOAP, FHIR, AS2 and MLLP listeners require client certificates, trusting CAs from the certificate store and optionally pinning certificate thumbprints per partner.
2. IF a client certificate is missing, expired or not trusted, THEN THE System SHALL refuse the connection and SHALL log the reason without the certificate's private data.

### Requirement 6: PHI masking by permission

1. THE System SHALL add a "View PHI" permission; users without it SHALL see healthcare message content, map values and issue values masked (keeping structure, for example `NM1*IL*1*****`), in the UI, API, exports and AI requests.
2. THE System SHALL audit each unmasked view of a healthcare message.

### Requirement 7: Legal hold

1. THE System SHALL let a compliance user place a legal hold on messages by channel, partner, date range or search, with a reason.
2. WHILE a hold is active, THE System SHALL not prune, archive-delete or edit the held messages, and SHALL show the hold on them.

### Requirement 8: Break-glass access

1. THE System SHALL let designated users request emergency elevated access with a reason, granted for at most 4 hours.
2. WHEN break-glass access is used, THE System SHALL alert the security group at once and SHALL tag every action in the audit log.

### Requirement 9: Security scanning

1. THE CI SHALL run static analysis (CodeQL for C# and TypeScript), dependency scanning (`dotnet list package --vulnerable`, `npm audit`), secret scanning, and container image scanning, failing the build on high or critical findings that have a fix.
2. THE repository SHALL contain a security policy and a third-party licence list.

### Requirement 10: Safety

1. THE System SHALL keep all new safety-related switches off by default, and SHALL keep tenant isolation and all existing tests, browser checks, layout audit, 375/375 dry run and real-channel harness passing.
