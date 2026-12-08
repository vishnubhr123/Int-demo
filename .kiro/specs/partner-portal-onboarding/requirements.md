# Requirements: Partner portal and onboarding workflow

## Introduction

Trading partners today depend on the NexBridge team to see whether their files arrived and were accepted. This feature gives partners a scoped login where they upload files, see their own messages, 997/999s, TA1s and AS2 receipts, and follow an onboarding checklist from test to production with approval. It adds per-partner service levels.

Comparable products: IBM Sterling (Partner Engagement Manager, B2B portal), Cleo (Partner portal), OpenText (Trading Grid community). Mirth Connect has no partner portal.

## Requirements

### Requirement 1: Partner accounts and scope

1. THE System SHALL support partner users that belong to one tenant and one partner, separate from tenant staff users.
2. WHEN a partner user signs in, THE System SHALL show only data of that partner: messages whose sender or receiver ids, AS2 id or upload channel belong to the partner.
3. THE System SHALL enforce the partner scope in the database (row-level security with a partner predicate), not only in the API.
4. THE System SHALL require MFA for partner users, and SHALL let tenant admins invite, disable and reset them.
5. IF a partner user calls a staff endpoint, THEN THE System SHALL answer 404 and SHALL write an audit entry.

### Requirement 2: Upload

1. WHEN a partner user uploads a file, THE System SHALL send it to the partner's configured inbound channel, with the partner id and user in the source map.
2. THE System SHALL check the file type and size limits of the partner's channel before accepting it, and SHALL show the validation result (for example the 999) to the partner.
3. WHERE the partner is in test, THE System SHALL route uploads to the test path only.

### Requirement 3: Visibility

1. THE portal SHALL list the partner's messages with status, date, document type, control numbers and acknowledgment status (997/999, TA1, AS2 receipt).
2. THE portal SHALL show a message's content only for the partner's own documents, and SHALL hide internal transformations and other partners' destinations.
3. THE portal SHALL show the partner's process instances (feature 2) when that feature is enabled.

### Requirement 4: Onboarding checklist and approval

1. THE System SHALL provide an onboarding checklist per partner: contacts, connection (AS2 / SFTP / HTTPS), certificates exchanged, test files sent, test files accepted, implementation-guide checks passed (feature 1), go-live date.
2. WHEN all required checklist items are done, THE System SHALL let the partner request production, and SHALL require approval by a tenant user other than the one who set up the partner.
3. WHEN production is approved, THE System SHALL switch the partner to production routing and SHALL record who approved and when; THE System SHALL support rolling back to test.

### Requirement 5: Per-partner service levels

1. THE System SHALL let a tenant set per-partner targets: files acknowledged within N minutes, error rate below N%, documents complete on time (feature 2).
2. THE System SHALL show actuals per partner over 7 and 30 days to staff, and to the partner for its own targets.
3. THE System SHALL offer an alert when a partner misses a target.

### Requirement 6: Safety

1. THE portal SHALL never return secrets, certificates' private keys or other partners' identifiers.
2. THE System SHALL rate-limit partner sign-in and upload per partner.
3. WHILE this feature is built, THE System SHALL keep existing tests, browser checks, layout audit, 375/375 dry run and real-channel harness passing.
