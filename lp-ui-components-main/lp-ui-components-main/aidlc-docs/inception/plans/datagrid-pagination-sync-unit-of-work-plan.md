# Unit of Work Plan — DataGrid Pagination Block-Size Sync

**Stage**: INCEPTION → Units Generation, Part 1 (Planning)
**Created**: 2026-08-03
**Mode**: **Adapted execution** (user chose Option A at 12:20:00Z)
**Requirements**: `aidlc-docs/inception/requirements/datagrid-pagination-sync-requirements.md`
**Execution plan**: `aidlc-docs/inception/plans/datagrid-pagination-sync-execution-plan.md`

---

## 0. Deviation Register

This stage is being executed in adapted form. Every deviation from `units-generation.md` is recorded here rather
than silently absorbed.

| ID | Deviation | Rationale |
|---|---|---|
| **D-1** | **Functional Requirements substitute for stories** throughout. Units own FRs, not stories. | User Stories were explicitly declined (2026-08-03T11:50Z). The stage's mechanics are story-driven; FRs are the closest available unit of scope. |
| **D-2** | `unit-of-work-story-map.md` becomes an **FR-to-unit map** | No stories exist to map. Artifact name retained for tooling compatibility. |
| **D-3** | Application Design prerequisite **not met** — no `components.md` or service matrix | Application Design was SKIP: no new components or services. The decomposition-strategy anti-pattern warns *against* using service boundaries as the decomposition axis anyway, so their absence does not weaken the FR-first process. |
| **D-4** | `Size_Thresholds` evaluated against **FR counts** rather than story counts | Threshold **values are read at runtime** from `unit-sizing-guardrails.md` and not restated as new numbers: stories/unit soft = **8**, hard = **10**; bounded contexts/unit hard block at **≥ 2**. |
| **D-5** | `layer` tags assigned **per FR** rather than per story | Canonical set from `decomposition-strategy.md`: `{data, API, UI, notifications}`. |
| **D-6** | Plan filename prefixed with the feature name | `aidlc-docs/inception/plans/unit-of-work-plan.md` already exists from the June 2026 DataGrid feature. Not overwritten. |

---

## 1. Step 9.5 — Default Decomposition_Strategy: Initial FR-Based Candidate Set

**MANDATORY STARTING POINT**: exactly N units where N = FR count. **N = 12.**

Bounded contexts in play:
- `design-system-library` — the `lp-ui-components` package
- `lp-invoices-product-ui` — the LP.Invoices consumer screens

| Unit | FR | Title | `layers` | Bounded context | `unitType` |
|---|---|---|---|---|---|
| U-01 | FR-01 | Block size follows effective page size | `UI` | design-system-library | Vertical_Slice |
| U-02 | FR-02 | Sync applies at grid creation | `UI` | design-system-library | Vertical_Slice |
| U-03 | FR-03 | Sync re-applies on runtime page-size change | `UI` | design-system-library | Vertical_Slice |
| U-04 | FR-04 | Exactly one round of requests per page-size change | `UI` | design-system-library | Vertical_Slice |
| U-05 | FR-05 | Retain the current page only | `UI` | design-system-library | Vertical_Slice |
| U-06 | FR-06 | `onPageSizeChanged` callback | `UI` | design-system-library | Vertical_Slice |
| U-07 | FR-07 | `onPageChanged` callback | `UI` | design-system-library | Vertical_Slice |
| U-08 | FR-08 | Inert for client-side row models | `UI` | design-system-library | Vertical_Slice |
| U-09 | FR-09 | Infinite row model parity | `UI` | design-system-library | Vertical_Slice |
| U-10 | FR-10 | Consumer cleanup across five screens | `UI` | lp-invoices-product-ui | Vertical_Slice |
| U-11 | FR-11 | Update consumer tests asserting removed behavior | `UI` | lp-invoices-product-ui | Vertical_Slice |
| U-12 | FR-12 | Developer warning on overridden configuration | `UI` | design-system-library | Vertical_Slice |

**Audit**: `decomposition-initial-set` logged, count = 12.

### Horizontal-Slice Detection — NOT DETECTED

The rule fires when two or more units are scoped to **single complementary layers for the same FR**. In this set each
FR lives wholly within one unit, and every unit carries the same single layer (`UI`). No FR is split across layers.
No warning required.

### Foundation_Unit / NFR_Enabler Validation — NOT APPLICABLE

- No `Foundation_Unit` declared. The block-size resolver is the closest candidate, but it is consumed only by FRs that
  live inside the same unit, so no FR outside its owner needs it. It does not meet the definition.
- No `NFR_Enabler` declared. See detector (c) determination below.

---

## 2. Step 10 — Refinement_Detectors

All three detectors were checked against **every one of the 12 units**.

| Detector | Fires when | Result | Evidence |
|---|---|---|---|
| **(a)** Bounded-context span | Unit spans ≥ 2 bounded contexts | **NOT FIRED** — all 12 | Each unit owns one FR, and every FR sits wholly in either `design-system-library` or `lp-invoices-product-ui`. No single FR straddles both. |
| **(b)** Layer breadth | Unit touches ≥ 3 layers | **NOT FIRED** — all 12 | Every unit's `layers` = `{UI}`, a single layer. This work has no persistence, no HTTP/RPC endpoints, and no notifications. |
| **(c)** Mixed-concern criteria | Acceptance criteria mix functional with non-functional targets | **NOT FIRED** — all 12, with justification below | |

### Detector (c) — explicit justification for a not-fired determination

FR-04 ("exactly one round of requests") and FR-05 ("retain the current page only") read superficially like
non-functional targets, since they are expressed as request counts and memory retention. The determination is that (c)
does **not** fire, because the request count *is* the functional outcome under repair — the reported defects are
literally "too many requests". There is no separable non-functional workstream to extract into an `NFR_Enabler`;
removing the redundant fetches and the functional fix are the same change. Extracting an `NFR_Enabler` here would
produce a unit with no independently shippable content.

Recorded explicitly because `units-generation.md` Step 3 requires that categories are not skipped without
justification.

**Audit**: `unit-indicator-checked` logged for each of the 12 units, `result=none-fired`.

**Consequence** (Step 10): when no Refinement_Detector fires and units are within `Size_Thresholds`, candidate
generation is skipped and the standard grouping question is asked instead of a candidate-choice prompt. That question
is Q1 below.

---

## 3. Step 9 — Size_Threshold Validation of the Initial Set

Each of the 12 initial units owns exactly 1 FR.

| Check | Result |
|---|---|
| FR count per unit vs soft threshold (8) | All 12 units at 1 — no warning |
| FR count per unit vs hard threshold (10) | All 12 units at 1 — no block |
| Bounded contexts per unit vs hard block (≥ 2) | All 12 units at 1 — no block |

The initial set is compliant. The question is not whether it is legal but whether 12 units for one defect fix is
useful — hence the consolidation options below.

---

## 4. Merge Analysis — Constraints Before Options

Two hard constraints shape every option:

**Constraint 1 — bounded contexts cannot be merged.** `unit-sizing-guardrails.md` hard-blocks any unit spanning ≥ 2
bounded contexts. U-10 and U-11 (`lp-invoices-product-ui`) therefore **cannot** be merged with any library unit. The
library/consumer separation is mandatory, not a preference.

**Constraint 2 — `small-unit-consolidation` does not authorize an unlimited merge.** The justification category reads:
"Both units have ≤ 2 stories each **and merging keeps the combined unit under the soft threshold**." Merging all ten
library units yields 10 FRs, which is *not* under the soft threshold of 8. That merge therefore requires
justification **category 2** — an explicit Team_Lead request with a documented rationale. This is Q3.

### Option 1 — Two units

| Unit | FRs | Count | Context | Threshold status |
|---|---|---|---|---|
| Unit 1 — Library | 01,02,03,04,05,06,07,08,09,12 | **10** | design-system-library | ⚠️ soft warning (in [8,10]) |
| Unit 2 — Consumers | 10,11 | 2 | lp-invoices-product-ui | clear |

Matches the structure in the approved execution plan. Needs a Team_Lead merge authorization **and** a
`unit-warn` acknowledgement.

### Option 2 — Three units *(recommended)*

| Unit | FRs | Count | Context | Threshold status |
|---|---|---|---|---|
| Unit 1 — Block-size alignment | 01,02,03,04,05,08,09,12 | **8** | design-system-library | ⚠️ soft warning (8 is in [8,10]) |
| Unit 2 — Pagination callbacks | 06,07 | 2 | design-system-library | clear |
| Unit 3 — Consumer migration | 10,11 | 2 | lp-invoices-product-ui | clear |

Splits along three genuinely different concerns: the defect fix, an additive API addition, and a cross-repo
migration. Each is independently verifiable, which is what `execution-discipline.md` asks for. Still needs one
`unit-warn` acknowledgement for Unit 1 at exactly the soft threshold.

### Option 3 — Four units, no warnings

| Unit | FRs | Count | Context | Threshold status |
|---|---|---|---|---|
| Unit 1 — Resolver and application | 01,02,03,05,08,09 | 6 | design-system-library | clear |
| Unit 2 — Single-fetch and dev warning | 04,12 | 2 | design-system-library | clear |
| Unit 3 — Pagination callbacks | 06,07 | 2 | design-system-library | clear |
| Unit 4 — Consumer migration | 10,11 | 2 | lp-invoices-product-ui | clear |

Avoids every warning, but Unit 1 and Unit 2 are the same code path — FR-04 ("no explicit refresh") and FR-12 ("dev
warning") are lines inside the resolver wiring that Unit 1 builds. The split is threshold-driven rather than
meaningful, and it creates a false impression of independent shippability.

---

## 5. Step 9.6 — Shared-State Detection

| Check | Result |
|---|---|
| Database schemas or tables shared between units | **None.** No unit touches persistence. This is a browser-side component library and browser-side screens; the `layers` set for every unit is `{UI}`. |
| SQS queues or event-bus topics with producer ≠ consumer | **None.** No async messaging in scope. |
| → `Integration_Spec` required? | **No** — the first blocking condition (shared schema) does not trigger. |
| → `Interface_Registry` entry required? | **No** — the second blocking condition (message/event contract) does not trigger. |

### The one genuine cross-unit surface, and why it is not an Interface_Registry entry

The consumer unit depends on the library unit's `DataGrid` prop contract — specifically `onPageSizeChanged` and
`onPageChanged`. That is a real integration surface across a package boundary, so it is recorded here rather than
ignored.

It does not fit the `Interface_Registry` shape as defined in `integration-contracts.md`:

- `schema-path` expects OpenAPI 3.x, Avro, or JSON Schema. This contract is a **compile-time TypeScript interface**.
  Its nearest schema equivalent is the generated `.d.ts` produced by `scripts/generate-dts-stubs.mjs`.
- Contract violations here are caught by the **TypeScript compiler at build time**, not by runtime contract tests.
  A consumer calling a prop that does not exist fails to compile — a stronger guarantee than a contract test.

**Documented determination**: no `Interface_Registry` entry and no `Integration_Spec` is created. The prop contract is
instead governed by (i) the generated type declarations, (ii) the library's own unit tests on the provider side, and
(iii) the consumer test suites. This is logged as a documented non-applicability, per Step 9.6's requirement that
deferrals be recorded in `audit.md`. Q5 offers you the chance to overrule this.

---

## 6. Planning Questions — SUPERSEDED 2026-08-03T12:35Z

> **These questions were not answered.** The user instructed: *"We font need separaate FR, create unit of work
> directly."* Part 2 generation was run directly with a two-unit decomposition matching the already-approved execution
> plan. Questions are retained unmodified for the audit trail.
>
> **How each question was resolved by that instruction:**
>
> | Q | Resolution |
> |---|---|
> | Q1 decomposition | **Option 1** — two units. Matches the structure approved at Workflow Planning. My recommendation of Option 2 not taken. |
> | Q2 soft warning | Unit 1 at 10 FRs is in [8, 10]. `unit-warn` logged; the instruction to proceed directly recorded as `unit-proceed-despite-warning`. |
> | Q3 merge authorization | Recorded as `team-lead-requested`, the rationale being the direct instruction. |
> | Q4 consumer independence | **A** — kept `Vertical_Slice`, build-time dependency recorded in the dependency matrix. |
> | Q5 cross-unit contract | **A** — no `Interface_Registry` entry; determination documented in the dependency matrix. |
> | Q6 ownership | Left open. Affects parallelism only, not correctness. Revisit at Construction. |
> | Q7 release granularity | Single `0.2.0` release, since Option 1 has one library unit. |
> | Q8 Kiro spec handoff | **Defaulted to A** — continue in the AI-DLC flow, consistent with the six prior features in this workspace. ⚠️ Flagged: this was not confirmed by the user. |

### Q1 — Decomposition choice
Which consolidation do you want? *(Constraint 1 means the consumer unit stays separate in every option.)*

A) Option 1 — two units: library, consumers
B) Option 2 — three units: block-size alignment, callbacks, consumers *(recommended)*
C) Option 3 — four units, no threshold warnings
D) Keep all 12 FR-based units, no merging
X) Other (please describe after [Answer]: tag below)

[Answer]:

---

### Q2 — Soft-warning acknowledgement
Options 1 and 2 both place one unit inside the soft warning range [8, 10] — Option 1's library unit at 10 FRs,
Option 2's alignment unit at 8. Soft thresholds are advisory: you may acknowledge and proceed, and the decision is
logged as `unit-proceed-despite-warning`.

A) Acknowledge the warning and proceed with my Q1 choice
B) Split further to stay under 8 — go with Option 3
C) Not applicable, because I chose an option with no warning
X) Other (please describe after [Answer]: tag below)

[Answer]:

---

### Q3 — Merge authorization and rationale
Any merge from the 12-unit initial set needs a justification category. `small-unit-consolidation` covers merges that
stay under 8 FRs; anything larger needs your explicit authorization with a documented benefit.

A) Authorized — the benefit is a single coherent library change reviewed and released as one version, rather than
   artificial splits of one code path
B) Authorized — with a different rationale that I will state after the tag
C) Not authorized — keep units at or under the soft threshold
X) Other (please describe after [Answer]: tag below)

[Answer]:

---

### Q4 — Consumer unit independence
The consumer unit cannot ship until the library version is published, so it fails the strict Vertical_Slice clause
"shippable without depending on a peer unit". How should it be classified?

A) Keep it `Vertical_Slice` and record the build-time dependency in `unit-of-work-dependency.md`. A published-package
   dependency is a build-order constraint, not a runtime coupling. *(recommended)*
B) Reclassify the library unit as `Foundation_Unit` with the consumer FRs named as downstream
C) Merge them — **not available**: blocked by Constraint 1, two bounded contexts
X) Other (please describe after [Answer]: tag below)

[Answer]:

---

### Q5 — Cross-unit contract handling
Do you accept the §5 determination that the `DataGrid` prop contract needs no `Interface_Registry` entry?

A) Accept — TypeScript compilation plus both test suites are sufficient
B) Create an `Interface_Registry` entry anyway, using the generated `.d.ts` as `schema-path` with a documented
   technology-override rationale
C) Create a full `Integration_Spec` under `.kiro/specs/`
X) Other (please describe after [Answer]: tag below)

[Answer]:

---

### Q6 — Ownership and parallelism
Who executes the consumer migration unit?

A) Same developer, sequentially after the library units
B) A different developer or team, in parallel once the library version is published
C) Not decided yet — plan it sequentially and revisit
X) Other (please describe after [Answer]: tag below)

[Answer]:

---

### Q7 — Release granularity
If you pick Option 2 or 3, the library units could ship together or separately.

A) One release — all library units land in `0.2.0` together
B) Separate releases — alignment fix first as `0.2.0`, callbacks after as `0.3.0`
C) Not applicable, I chose Option 1
X) Other (please describe after [Answer]: tag below)

[Answer]:

---

### Q8 — Kiro spec handoff
Should each approved unit become a Kiro spec under `.kiro/specs/<unit>/`, per `aidlc-kiro-spec-bridge.md`? This
brings the spec-artifact thresholds into play — max 20 tasks per `tasks.md`, max 400 lines per `design.md`.

A) No — continue in the AI-DLC conversational flow through Construction
B) Yes — generate a Kiro spec per unit for task-by-task execution
C) Only for the consumer migration unit, since it spans five files in another repo
X) Other (please describe after [Answer]: tag below)

[Answer]:

---

## 7. Part 2 — Generation Steps (execute after approval)

- [x] Generate unit definitions with responsibilities, owned FRs, `layers`, bounded context and `unitType` per unit
      → `application-design/datagrid-pagination-sync-unit-of-work.md`
- [x] Generate the dependency matrix including the publish-before-consume constraint from NFR-07
      → `application-design/datagrid-pagination-sync-unit-dependency.md`
- [x] Generate the FR-to-unit map (deviation D-2)
      → `application-design/datagrid-pagination-sync-fr-map.md`
- [x] Log `unit-merge-applied` events for every merge from the 12-unit initial set, naming source units, target unit
      and justification category — 2 events logged
- [x] Log `unit-warn` and `unit-proceed-despite-warning` for Unit 1 at 10 FRs
- [x] Re-run Step 9 threshold validation across the full selected unit set — Unit 1 soft warning, Unit 2 clear, no blocks
- [x] Validate that no `Vertical_Slice` unit spans ≥ 2 bounded contexts — Unit 1 has 1, Unit 2 has 1
- [x] Confirm every FR is assigned to exactly one unit — 12 of 12 assigned, 0 duplicated, 0 dropped
- [x] Confirm every unit records its `unitType` — both `Vertical_Slice`
- [x] Update `aidlc-docs/aidlc-state.md` with the final unit set and per-unit Construction progress
- [x] Update the execution plan's Package Change Sequence if the unit count changed from two — unchanged, still two units

**Filenames deviate from the spec's generic names** (`unit-of-work.md`, `unit-of-work-dependency.md`,
`unit-of-work-story-map.md`) because all three already exist in `application-design/` from the June 2026 DataGrid
feature. Feature-prefixed names follow the convention used by the `ag-grid-enterprise-*` and `icon-migration-*`
artifacts alongside them. Extension of deviation D-6.

---

## 8. Recommendation Summary

| Q | Recommended | Why |
|---|---|---|
| Q1 | **B** — three units | Splits by concern rather than by threshold arithmetic; each unit independently verifiable |
| Q2 | **A** — acknowledge | Unit 1 sits exactly at 8, the boundary; the alternative is an artificial split of one code path |
| Q3 | **A** — authorized | Keeps the resolver and its wiring in one reviewable change |
| Q4 | **A** — keep `Vertical_Slice`, record the dependency | A published-package dependency is build-order, not runtime coupling |
| Q5 | **A** — accept | The compiler is a stronger guarantee here than a runtime contract test |
| Q6 | — | Your call; it affects parallelism, not correctness |
| Q7 | **A** — one release | Fewer publish-and-install cycles across two consumer repos |
| Q8 | **A** — stay in AI-DLC flow | Consistent with the six prior features in this workspace |
