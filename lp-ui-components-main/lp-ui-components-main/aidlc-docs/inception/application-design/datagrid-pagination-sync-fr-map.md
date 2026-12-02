# FR-to-Unit Map — DataGrid Pagination Block-Size Sync

**Created**: 2026-08-03
**Note**: This artifact stands in for `unit-of-work-story-map.md` (deviation **D-2**). User Stories were declined, so
Functional Requirements are mapped to units instead of stories.

---

## Complete FR Assignment

| FR | Title | Unit | Defect addressed | `layer` |
|---|---|---|---|---|
| FR-01 | Block size follows the effective page size | Unit 1 — Library | D1 | `UI` |
| FR-02 | Sync applies at grid creation | Unit 1 — Library | **D1 (the specific gap)** | `UI` |
| FR-03 | Sync re-applies on runtime page-size change | Unit 1 — Library | — | `UI` |
| FR-04 | Exactly one round of requests per page-size change | Unit 1 — Library | D3 | `UI` |
| FR-05 | Retain the current page only | Unit 1 — Library | **D2** | `UI` |
| FR-06 | `onPageSizeChanged` callback | Unit 1 — Library | — | `UI` |
| FR-07 | `onPageChanged` callback | Unit 1 — Library | D4 | `UI` |
| FR-08 | Inert for client-side row models | Unit 1 — Library | — | `UI` |
| FR-09 | Infinite row model parity | Unit 1 — Library | — | `UI` |
| FR-10 | Consumer cleanup across five screens | Unit 2 — Consumers | D3, D4 in the running apps | `UI` |
| FR-11 | Update consumer tests asserting removed behavior | Unit 2 — Consumers | — | `UI` |
| FR-12 | Developer warning on overridden configuration | Unit 1 — Library | — | `UI` |

## Assignment Validation

| Check | Result |
|---|---|
| Total FRs in requirements | 12 |
| Total FRs assigned | 12 |
| FRs assigned to more than one unit | 0 |
| FRs unassigned | 0 |
| Unit 1 FR count | 10 — soft warning range [8, 10] |
| Unit 2 FR count | 2 — clear |

## Defect Coverage

Every reported and discovered defect maps to at least one FR in a unit:

| Defect | Reported? | Fixed by | Unit |
|---|---|---|---|
| **D1** — restored page size 20 issues two `getRows` calls of 10 | Yes | FR-01, FR-02 | Unit 1 |
| **D2** — scrolling on page 2 refetches loaded rows | Yes | FR-05 | Unit 1 |
| **D3** — page-size change issues two rounds of requests | No, found during verification | FR-04 (library), FR-10 (consumers) | Unit 1, Unit 2 |
| **D4** — consumers derive and persist the wrong page number | No, found during verification | FR-07 (library), FR-10 (consumers) | Unit 1, Unit 2 |

D1 and D2 — the two you reported — are fixed entirely within Unit 1. D3 and D4 need both units, because the redundant
`refreshServerSide` call and the faulty page derivation live in consumer code.

## Persona Coverage

| Persona | FRs serving it |
|---|---|
| `persona:grid-end-user` | FR-01, FR-02, FR-03, FR-04, FR-05, FR-10 |
| `persona:ui-consumer-developer` | FR-01, FR-04, FR-06, FR-07, FR-08, FR-09, FR-10, FR-11, FR-12 |

Every FR cites at least one persona, and both personas resolve to definitions at
`aidlc-docs/inception/personas/`. The Inception_Completion_Gate persona-reference check is satisfied.
