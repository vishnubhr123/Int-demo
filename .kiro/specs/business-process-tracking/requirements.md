# Requirements: Business process tracking

## Introduction

NexBridge tracks single messages and, since the 997 tracking page, X12 groups and their acknowledgments. It does not follow a business transaction across documents. This feature links the documents of one order (850 → 855 → 856 → 810) and one claim (837 → 277CA → 835) into a transaction with a timeline, flags missing, late and mismatched documents, checks quantity and amount variances, and alerts on them.

Comparable products: IBM Sterling (Business Process Visibility), Cleo (order visibility, Chargeback Prevention), OpenText (Business Network tracking). Mirth Connect has no equivalent.

## Glossary

- **Process definition:** the ordered list of document steps of one business process, with match keys, deadlines and variance checks, for example "PO to invoice".
- **Process instance:** one tracked transaction, for example PO 4711 with its 850, 855, 856 and 810.
- **Match key:** the field that links documents, for example the PO number in BEG03 (850), BAK03 (855), PRF01 (856) and BIG04 (810).

## Requirements

### Requirement 1: Process definitions

**User story:** As an integration analyst, I want to define which documents form a process and how they are linked, without code.

1. THE System SHALL provide built-in definitions "Order to invoice" (850, 855, 856, 810) and "Claim to payment" (837, 277CA, 835), each editable per tenant.
2. THE System SHALL let an Editor set, per step, the document type, the match key field paths (X12, EDIFACT, XML, JSON, CSV), whether the step is required, and the deadline relative to an earlier step.
3. WHERE a partner uses different fields for the match key, THE System SHALL allow a per-partner field path.
4. WHEN a definition is saved, THE System SHALL validate the field paths against a sample file when one is given and SHALL refuse unknown document types.

### Requirement 2: Linking documents

**User story:** As an operator, I want each document attached to the right transaction automatically.

1. WHEN a message of a step's document type is received or sent on any channel of the tenant, THE System SHALL extract the match keys and attach the document to the open process instance with the same keys, or open a new instance when it is the first step.
2. WHEN a document's key matches no instance and the step is not the first, THE System SHALL open an instance marked "started out of order" and keep the document.
3. THE System SHALL handle one file with many transactions (for example an 810 with 50 invoices) as one document per transaction.
4. THE System SHALL link documents within 5 seconds of the message being stored, measured at 100 documents per second.
5. IF key extraction fails, THEN THE System SHALL record the document as "not linked" with the reason and SHALL show it in a work queue.

### Requirement 3: Missing, late and mismatch flags

1. WHEN a required step's deadline passes without its document, THE System SHALL flag the instance "late" naming the missing step.
2. WHEN a document arrives after its deadline, THE System SHALL record how late it was.
3. WHEN a later document disagrees with an earlier one on a checked field (for example 855 item price differs from 850, 810 quantity exceeds 856 shipped quantity), THE System SHALL flag a mismatch with both values.
4. THE System SHALL check variances per line with tolerances set in the definition (absolute and percentage), and SHALL match lines by line number or by item id, as configured.
5. WHEN a 997 or 999 rejects a document of an instance, THE System SHALL flag the instance with the rejection.

### Requirement 4: Timeline and search

1. THE System SHALL show, per instance, a timeline of every document with time, channel, partner, status, its 997/999, and a link to the message.
2. THE System SHALL let users search instances by any match key, partner, status (open, complete, late, mismatch) and date, with server-side paging.
3. THE System SHALL show per-line comparison across the documents of an order (ordered, acknowledged, shipped, invoiced quantity and price).

### Requirement 5: Alerts and service levels

1. THE System SHALL offer alert kinds "Business document late" and "Business document mismatch", per process definition and partner.
2. THE System SHALL report per partner and process the share of instances complete on time over a period.

### Requirement 6: Safety and scale

1. THE System SHALL store instances and links under row-level security.
2. THE System SHALL keep linking off the delivery path, so a tracking failure never delays or fails a delivery.
3. THE System SHALL keep PHI from 837/277/835 out of logs, and SHALL mask claim values for Viewers.
4. WHILE this feature is built, THE System SHALL keep the existing tests, browser checks, layout audit, 375/375 dry run and real-channel harness passing.
