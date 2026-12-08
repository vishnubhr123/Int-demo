# Design: Business process tracking

## Overview

A `ProcessTracker` background service reads newly stored messages from an outbox table (written in the same transaction as the message, so nothing is lost), extracts match keys with the existing field-path readers (the same ones used by metadata columns and the Rule Builder), and upserts process instances. Linking is asynchronous: a tracker failure never affects delivery (Requirement 6.2).

```
ChannelRuntime ── stores message + outbox row (same transaction)
                                      │
ProcessTracker (every second, SKIP LOCKED batches) ─► extract keys ─► upsert instance, link, compare lines
                                      │
Deadline checker (every minute) ─► late flags ─► AlertService kinds
```

## Data model (row-level security on all tables)

- `process_definitions(id, tenant_id, name, steps jsonb, tolerances jsonb, version, active)`
- `process_instances(id, tenant_id, definition_id, keys jsonb, partner, status, opened_at, completed_at, late_since, flags jsonb)` with a GIN index on `keys`
- `process_documents(id, tenant_id, instance_id, step, message_id, transaction_control, received_at, late_ms, lines jsonb, ack_status)`
- `process_outbox(id, tenant_id, message_id, direction, created_at)`; rows deleted after processing.

## Key decisions

| # | Decision | Recommendation |
|---|---|---|
| D1 | Store extracted lines (item, quantity, price) per document, or re-read the message for comparisons | Store a small line summary (capped at 5,000 lines per document) so the timeline and variance checks do not re-parse files. |
| D2 | One instance per PO number, or per PO number and partner | PO number + partner (two partners may reuse numbers). |
| D3 | 277CA in "Claim to payment" | Optional step, off by default. |

## Components

- `Engine.Runtime/Tracking`: `ProcessDefinition`, `KeyExtractor` (reuses metadata-column paths), `LineExtractor` (built-in for 850/855/856/810/837/835, configurable for others), `VarianceChecker`, `ProcessTracker`, `DeadlineChecker`.
- API: `/api/processes/definitions`, `/api/processes/instances` (search), `/api/processes/instances/{id}` (timeline, lines), `/api/processes/unlinked`.
- Web: "Transactions" page (search, status tabs), instance timeline drawer with per-line comparison, definition editor.
- Alerts: two new kinds wired into `AlertService`.

## Testing

- Unit: key extraction per document type, line matching by number and by item, tolerances, late detection with a fake clock.
- Integration: send 850 → 855 → 856 → 810 through channels and check the instance; out-of-order arrival; 50 invoices in one 810; rejected 997 flags the instance; RLS between tenants.
- Load: 100 documents per second for 5 minutes with linking under 5 seconds (`web/e2e/load.mjs` extension).
- Browser: Transactions page, timeline, definition editor; layout audit.
