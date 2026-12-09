# Tasks: Business process tracking

Each task is one commit with its tests; the full regression must pass after each.

- [x] 1. Tables, outbox written with the message, RLS tests. _Req 2.1, 6.1, 6.2_
- [x] 2. Definitions model with built-in "Order to invoice" and "Claim to payment"; API; validation against a sample. _Req 1.1 – 1.4_
- [x] 3. Key and line extractors for 850/855/856/810/837/835 and configurable paths; per-partner paths. _Req 1.3, 2.3_
- [x] 4. ProcessTracker: link, open, out-of-order, not-linked queue. _Req 2.1 – 2.5_
- [x] 5. Variance checker with tolerances and line matching; mismatch flags. _Req 3.3, 3.4_
- [x] 6. Deadline checker, late flags, 997/999 rejection flags, two alert kinds, on-time share per partner. _Req 3.1, 3.2, 3.5, 5.1, 5.2_
- [x] 7. Transactions page, timeline drawer, line comparison, definition editor; browser checks and layout audit. _Req 4.1 – 4.3_
- [x] 8. Load test at 100 documents per second; PHI masking. _Req 2.4, 6.3_
- [x] 9. Docs (STATUS, MIRTH_PARITY, comparison table, guide PDF) and full regression. _Req 6.4_
