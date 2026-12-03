# NexBridge against "Integration Platform: vision and first steps"

This compares the leadership deck (VP Engineering, Platform) with what NexBridge does today. "Built" means implemented and covered by automated tests.

## Read this first: the engine decision

The deck records decisions that NexBridge does not match:

- **Oct 18:** Mirth is the integration engine. No second transformation engine.
- **Nov 20:** Mirth is the configurable integration layer, and the canonical document is PP-standard cXML.
- **Dec 1:** Mirth receives, converts and checks. Tracking and delivery move to the LP control plane.

NexBridge is a second engine. The work below follows the deck's design, so it can also serve as:

- A reference or prototype for the Mirth routines and profiles.
- A parity harness against the OnCare parsers.
- A candidate for the Integration Portal control plane: profiles, review, tracing and held-document queue.

Whether NexBridge runs production traffic is a leadership decision, not a technical one.

## What the deck asks for, and where it stands

| Deck | NexBridge | State |
|---|---|---|
| One canonical document per business document | `invoice/v0` canonical invoice and credit (`src/Engine.Canonical`), shaped after cXML. Has a business transaction id and ADR-021 identity (Platform, CustomerCode, TenantId). | Built for invoices. PO, POA and ship notice are not built. The model is provisional until the WS4 contract is signed off (Dec 15–18). |
| Parse: one parser per format | Base mappers for X12 810, cXML invoice and delimited files (CSV, tab). | Built |
| Map: one base mapper per format family | The same base mappers. They only move fields; business decisions are routines. | Built |
| Routines r1–r10 | r1 resolve parties, r2 sign and type, r3 summary, r4 tie-out (with optional tax variance), r5 allocate, r6 lookups, r7 charge-code table, r10 defaults and cleanup. | Built and tested. r8 (acknowledgement status) is listed but has no effect, because POAs are not processed yet. |
| A vendor is a profile: an ordered list of routines | Vendor profiles page: format, format settings and ordered routines with parameters, stored as versioned JSON. No routine branches on a vendor name. | Built |
| Every profile approved by a second person | The author cannot approve. Approval is tied to the exact draft number, so a reviewer cannot approve something that changed. Approval creates version N. The review shows the line diff. Channels only run approved versions. | Built |
| Check: totals tie out or the document is held with a reason | Check stage with reason codes TOTAL_MISMATCH, UNKNOWN_CHARGE_CODE, UNKNOWN_PARTY, MISSING_INVOICE_NUMBER, NO_LINES, LOOKUP_MISSING, PARSE_FAILED and DUPLICATE. Held messages are never delivered or pruned. | Built. A file with several invoices is held as a whole when one invoice is held. |
| Error management: held documents in a work queue | Held documents page: grouped by reason, with what to do, "Process again" and "Reject" (reason required, audited). | Built |
| Traceability: find any document by PO, invoice, partner or customer | Find a document page: each step (received, mapped, routines, check, delivered), the routine log, the payloads and replay. | Built |
| Golden files, replay, every difference explained | Golden files per profile. The expected output can come from OnCare's own parser (old path) or be pasted. Each file is replayed through the draft, and every money difference must be explained (who, when, why) before go-live. | Built. Replay runs on demand, not in CI. |
| Shadow at least 5 working days, go/no-go with the business owner, rollback ready | Go/no-go checklist per profile: approved, golden files saved, 0 unexplained money differences, shadow ≥ 5 working days, business owner's go, rollback confirmed. | Built as a recorded checklist. The shadow run itself is not automated; its start date is entered by hand. |
| "0 unexplained money differences against PCU" | The parity check counts unexplained money differences. | Built (against the OnCare parsers; PCU output can be pasted as expected totals) |
| "100% of invoices land balanced, or held with a reason code" | Every document either passes the check or is held with a code. | Built |
| Retire ~90 OnCare vendor parser classes | OnCare's parsers are available as the old path for parity proof (Invoice setup, golden files). The canonical path replaces them. | Parity tool built. The retirement itself is a migration project. |
| Receive: SFTP, AS2, HTTPS; raw file kept; 997 sent | SFTP, FTP, HTTP, folders, and more. Raw content is stored. 997/999 acknowledgements are sent. | Built, except AS2 |
| Route by configuration; replaceable delivery | Each delivery can take only the documents for a platform, customer, tenant, ship-to account or document type (no code). Deliveries go over HTTPS, SFTP, a folder, or any channel destination. | Built |
| Git as the source of truth, CI replay, drift check | Profiles are versioned JSON in the database, with history and audit. | Not built: no git export or import, and no CI replay. |
| Messages on SQS with a schema registry | Kafka, JMS and HTTP delivery. | Not built (no SQS destination) |
| Portal onboarding: profile from a template | New profile starts from the usual routines and OnCare's charge-code table. Invoice setup recommends a rule from a sample file. | Built |
| Test to production with approval and audit | Integration Portal flows: a test path and a production path. Promotion copies exactly the tested configuration, with production connection settings, after a second person approves. It is audited and can be rolled back. | Built (test and production paths on the same server; separate servers per environment are not built) |
| Alerts and service levels per flow | Service levels per flow (on-time delivery, failed messages, held documents resolved in time), measured on the production path. New alert types: "A flow misses its service level" and "Documents are held too long". | Built |
| HL7 later; PDF through PDF extraction | HL7 v2 and CDA formats exist. | PDF invoice extraction is not built (out of scope in the deck too). |

## How a support person onboards a vendor

1. **Invoice setup:** upload one real invoice and see which OnCare rule reads it in balance today. This is the old path.
2. **Vendor profiles, New profile:** choose the format. The usual routines and charge codes are filled in.
3. **Try a file:** see the canonical invoice, the totals and any hold with what to do. Add a missing charge code to r7, an account to r1 or a unit to r6.
4. **Send for review:** a second person approves, and it becomes v1.
5. **Parity & go-live:** add golden files (the old path's output comes from OnCare's parser), explain every money difference, record the shadow start, the business owner's go and rollback readiness. The page says GO only when every check passes.
6. **Channel:** choose the profile on the channel's Filter & transform tab. Held documents appear in the work queue. Any document can be found by PO or invoice number.

## Integration Portal (LP domain, 2027 in the deck): what is in NexBridge now

The Portal is the **Integration Portal** section of the menu.

| Deck: Integration Portal | NexBridge |
|---|---|
| Onboarding: partner profile from a template | Onboard a partner: the flow and its vendor profile start from the template. |
| Onboarding: upload sample files, preview the mapped output | Flow, Samples & certification: try a file and see the canonical invoice, totals, holds and steps. |
| Onboarding: certification test set before go-live | Golden files per flow. Production needs the set with no unexplained money differences. |
| Configuration: profiles, connections, lookups, routing, delivery, schedules | Profile (routines, charge codes, lookups) plus Connections & routing (inbound SFTP/FTP/folder/HTTPS with a pickup schedule; deliveries with routing). |
| Configuration: test to production with approval and audit | Test to production: request, second-person approval, production settings, history, rollback. Every step is in the audit log. |
| Traceability: find any document by PO, invoice, partner or customer | Find a document. |
| Traceability: see each step and the payload; replay | The steps and routine log on Find a document; payloads and replay on the message. |
| Error management: held documents in a work queue, with reason codes | Held documents. |
| Error management: alerts and service levels per flow | Service levels tab per flow; the two new alert types. |

A flow moves through six steps:
1. Profile from a template.
2. Certification set.
3. Approved by a second person.
4. Running in test.
5. Go/no-go (shadow, business owner, rollback).
6. Promoted to production with approval.

Moving to production is refused until steps 1 to 5 are done, and the person who asks cannot approve.

What it is not: a separate LP service. It runs inside NexBridge, uses NexBridge's sign-in and tenants, and drives NexBridge channels. It does not drive Mirth.
