# Tasks: X12 and EDIFACT implementation-guide validation

Each task is one small commit. A task is done only when its own tests and the full regression pass: `dotnet test NexBridge.slnx`, `web/e2e/run.mjs`, `web/e2e/browser.mjs`, `web/e2e/layout.mjs`, the 375-channel Mirth dry run (375/375) and the real-channel harness.

- [x] 1. Regression baseline and 835 fix
  - Store the current validator issues and 997/999 output for every X12 sample as golden files; add a test that compares them.
  - Fix the 835 functional identifier (HP instead of PR) in `Schemas/sets.txt`; update the golden file for 835 only, and say so in the commit.
  - Tests: golden comparison; 835 GS01 check.
  - _Requirements: 1.7, 5.2, 10.5_

- [x] 2. Rule pack model, JSON Schema and loader
  - `RulePack` model, `Guides/rule-pack.schema.json`, `RulePackLoader` with precise errors (file, JSON path, reason); embedded resource discovery; version registry with "newest active".
  - Tests: valid pack loads; each kind of invalid pack is refused with the right path; versions resolve.
  - _Requirements: 1.1, 1.2, 1.3, 1.4_

- [x] 3. Compiled guide and loop structure
  - `CompiledGuide` (trigger tables with qualifiers, loop tree, slots, counters); `IgValidator` loop walk with loop paths; missing, over-repeated and not-used loops and segments; HL hierarchy checks.
  - Tests: one per structural rule, on a small test pack; HL numbering and parent errors.
  - _Requirements: 2.1 – 2.6_

- [x] 4. Element rules, conditions and syntax notes
  - Usage per loop context, inline and named code lists, external lists with "not checked" when not installed, the condition language with a 50 ms budget, P/R/E/C/L syntax notes, NPI check digit, date and amount checks, patterns with timeouts.
  - Tests: one per rule type, including a condition that times out and a missing external list.
  - _Requirements: 3.1 – 3.7, 10.3_

- [x] 5. 999 and 997 output
  - Extend `X12Issue` (optional fields only); IK3/IK4/CTX with implementation codes; IK5 I5; 997 mapping table and AK303 loop id; "automatic" acknowledgment kind. Confirm the 999 code values against 005010X231A1 and correct the design table if needed.
  - Add pyx12 as a dev-only test oracle (script in `tests/oracle/`, not shipped) that reads every generated 999/997.
  - Tests: each code; golden files from task 1 unchanged; pyx12 reads all outputs.
  - _Requirements: 4.1 – 4.5_

- [x] 6. 837P, 837I and 837D starter packs
  - Packs for 005010X222A1, X223A2, X224A2 authored from public sources (per decision D1), with coverage metadata; synthetic file generator (made-up data); passing and failing corpora with expected 999s.
  - Tests: corpora pass/fail as expected; pyx12 differential results recorded and explained.
  - _Requirements: 5.1, 5.3, 5.4_

- [x] 7. 270/271, 276/277 and 846 packs
  - Packs for 005010X279A1, 005010X212 and 846 (004010); corpora; differential check where pyx12 has a map.
  - _Requirements: 5.1, 5.3, 5.4_

- [x] 8. Base schemas for 278, 940, 945 and 214
  - Add to `Schemas/sets.txt` and `segments.txt`; a 278 starter pack (005010X217) if time allows within the task, otherwise base schema only and noted.
  - Done: base schemas for all four; the 278 starter pack was not built (noted in STATUS.md).
  - Tests: sample files parse into loops, convert to JSON and back, and are acknowledged.
  - _Requirements: 5.2_

- [x] 9. Tenant overlays
  - `x12_overlays` table (row-level security), repository, API with audit, "cannot loosen" check, partner matching by ISA06/ISA08, GS02/GS03 or AS2 id; issues carry `Source = overlay`.
  - Tests: overlay tightens a rule; loosening refused; two tenants cannot see each other's overlays; partner matching.
  - _Requirements: 6.1 – 6.4_

- [x] 10. Channel integration
  - `X12Options.Guide` and `AckKind = auto`; run `IgValidator` after `X12Validator`; store pack and overlay versions with the validation content; PHI masking in logs and for Viewers.
  - Tests: channel with a guide rejects a bad 837P with the right 999; channel without a guide is byte-for-byte unchanged; Viewer sees masked values.
  - _Requirements: 1.5, 1.6, 1.7, 4.4, 4.6, 10.4_

- [x] 11. TA1 tracking
  - Send TA1 when ISA14 = 1 and on unreadable envelopes (hold the message); `x12_interchanges` table; record outbound ISA14 = 1; match inbound TA1; TA1 column on the 997 tracking page; TA1 alert kind.
  - Tests: TA1 built and sent; outbound waiting then matched; rejected TA1 fires the alert; live check through two channels.
  - _Requirements: 8.1 – 8.5_

- [x] 12. EDIFACT message guides and CONTRL details
  - EDIFACT packs for ORDERS, INVOIC, DESADV and ORDRSP in D.96A and D.01B (per decision D2); segment groups; CONTRL with UCM/UCS/UCD.
  - Tests: each message passes and fails as expected; CONTRL content; existing EDIFACT tests unchanged.
  - _Requirements: 7.1 – 7.4_

- [x] 13. Guides page and editor changes
  - Guides page (list, detail with loop tree and coverage, test a file, overlays with version diff); channel editor guide select; Validation tab with loop path, rule id and versions.
  - Tests: browser checks in `web/e2e/browser.mjs`; page added to the layout audit.
  - _Requirements: 9.1 – 9.4, 4.6_

- [x] 14. Performance
  - Benchmark a 5,000-claim 837P (time and memory); fix hot spots; record the numbers in SCALING.md.
  - Tests: a performance test with a generous limit in CI and the measured numbers in the docs.
  - _Requirements: 10.1, 10.2_

- [x] 15. Documentation and final regression
  - Update STATUS.md (and correct its stale test counts), MIRTH_PARITY.md, the comparison table and the guide PDF; mark real-payer acceptance and licensed TR3 import "not tested".
  - Run the full regression and record the results in the commit message.
  - _Requirements: all_
