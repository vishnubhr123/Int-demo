# Unit of Work Plan — DataGrid Integrated Charts

**Stage**: INCEPTION → Units Generation, Part 1 (Planning)
**Created**: 2026-10-08
**Mode**: Adapted execution (same adaptation as the previous DataGrid feature)
**Requirements**: `aidlc-docs/inception/requirements/datagrid-charts-requirements.md` (15 FRs)
**Execution plan**: `aidlc-docs/inception/plans/datagrid-charts-execution-plan.md`

---

## 0. Deviation Register

| ID | Deviation | Rationale |
|---|---|---|
| D-1 | Functional Requirements substitute for stories. Units own FRs | User Stories skipped (GRID-116 already holds the story and AC) |
| D-2 | `unit-of-work-story-map.md` becomes an FR-to-unit map, written as `datagrid-charts-fr-map.md` | No stories exist; feature prefix used like the previous feature |
| D-3 | Application Design prerequisite not met | Stage skipped — no new component or service. FR-first decomposition does not depend on service boundaries |
| D-4 | `Size_Thresholds` evaluated against FR counts | Values read from `unit-sizing-guardrails.md`: soft 8, hard 10 per unit; bounded contexts hard block at ≥ 2 |
| D-5 | `layer` tags assigned per FR | Canonical set `{data, API, UI, notifications}` |
| D-6 | Artifacts prefixed `datagrid-charts-` | `unit-of-work*.md` already exist from earlier features and are not overwritten |

---

## 1. Step 9.5 — Initial FR-Based Candidate Set (N = 15)

Bounded context for all FRs: `design-system-library` (the `lp-ui-components` package).
Layers for all FRs: `UI` — no persistence, endpoints or notifications in a client-side component library.

| Unit | FR | Title | `layers` | `unitType` |
|---|---|---|---|---|
| U-01 | FR-01 | Opt-in charts configuration | UI | Vertical_Slice |
| U-02 | FR-02 | Chart types allowed per grid | UI | Vertical_Slice |
| U-03 | FR-03 | Chart modules scoped per grid | UI | Vertical_Slice |
| U-04 | FR-04 | Lazy loading with fail-safe | UI | Vertical_Slice |
| U-05 | FR-05 | Consumer escape hatch via `gridOptions` | UI | Vertical_Slice |
| U-06 | FR-06 | Cell range selection | UI | Vertical_Slice |
| U-07 | FR-07 | Chart Range from the context menu | UI | Vertical_Slice |
| U-08 | FR-08 | Chart all rows | UI | Vertical_Slice |
| U-09 | FR-09 | Fields and aggregation in the chart window | UI | Vertical_Slice |
| U-10 | FR-10 | Charts follow filters | UI | Vertical_Slice |
| U-11 | FR-11 | Selection aggregation status bar (opt-in) | UI | Vertical_Slice |
| U-12 | FR-12 | Chart image export | UI | Vertical_Slice |
| U-13 | FR-13 | LP chart theme | UI | Vertical_Slice |
| U-14 | FR-14 | Web Component parity (Shadow DOM, Angular 6) | UI | Vertical_Slice |
| U-15 | FR-15 | Documentation and stories | UI | Vertical_Slice |

**Horizontal-slice detection — not detected.** Each FR lives wholly in one unit and every unit carries the single layer
`UI`; no FR is split across complementary layers. U-14 (Web Component) is a platform concern, but it owns its own FR,
so the rule does not apply.

**Foundation_Unit / NFR_Enabler — none declared.** FR-01/03/04 (config, per-grid modules, lazy loader) are needed by
most chart FRs, which would make them a Foundation_Unit candidate. They are instead kept inside the first vertical slice
(see Option A and B below), because on their own they deliver nothing user-visible and every downstream FR lives in the
same bounded context.

---

## 2. Step 10 — Refinement_Detectors (run on all 15 units)

| Detector | Result | Evidence |
|---|---|---|
| (a) Bounded-context span | Not fired — all 15 | Every FR is inside `design-system-library` |
| (b) Layer breadth (≥ 3 layers) | Not fired — all 15 | Every unit's `layers` = `{UI}` |
| (c) Mixed functional / non-functional criteria | Not fired — all 15, justification below | |

**Detector (c) justification.** FR-04 (lazy loading) and FR-03 (per-grid modules) read like performance targets. They
are treated as functional because each has an observable behaviour a test can assert: a plain grid gets no chart
modules and no context menu; a failed load still shows the grid's data and calls `onChartsError`. The measurable
non-functional targets (chunk size, Angular 6 chunk loading, license) are already separate NFRs (NFR-02, 03, 04) and
are verified in Build and Test, so there is no separable non-functional workstream to extract into an `NFR_Enabler`.

**Consequence**: no detector fired, so no split candidates are mandated. The grouping question is Q1 below.

---

## 3. Step 9 — Size Validation of the Initial Set

All 15 units hold 1 FR: no warning, no block, 1 bounded context each. The initial set is compliant; the question is how
far to consolidate.

**Merge constraint**: `small-unit-consolidation` only authorises merging units with ≤ 2 FRs each where the result stays
under the soft threshold (8). Any merged unit above 4 FRs therefore needs a `team-lead-requested` justification, which
your answer to Q1 provides.

---

## 4. Consolidation Options

### Option A — 3 units (recommended)

| Unit | Id | FRs | Count | Delivers |
|---|---|---|---|---|
| 1 | `datagrid-charts-core` | FR-01, 02, 03, 04, 05, 06, 07, 10 | 8 ⚠️ soft | A React grid where users select cells → right-click → Chart Range with only the allowed types; plain grids unchanged |
| 2 | `datagrid-charts-web-component` | FR-14, FR-13 | 2 | The same in `<lp-data-grid>` (Shadow DOM, Angular 6), with the LP chart theme |
| 3 | `datagrid-charts-extras` | FR-08, 09, 11, 12, 15 | 5 | Chart all rows, chart window panels and download, selection aggregation status bar, full story catalogue |

- Unit 1 sits at the soft threshold (8) — a `unit-warn` is logged and needs your confirmation.
- Unit 2 comes second because Hybrent's Angular 6 app is the first real consumer, and it carries the main risk (R1).
  The theme travels with it because chart-window styling inside Shadow DOM and chart colours are verified together.
- Each unit adds its own stories; FR-15 in Unit 3 means the complete catalogue and docs pass.

### Option B — 5 units (finer grained)

| Unit | Id | FRs | Count |
|---|---|---|---|
| 1 | `datagrid-charts-foundation` | FR-01, 03, 04, 05 | 4 |
| 2 | `datagrid-charts-range` | FR-02, 06, 07, 10 | 4 |
| 3 | `datagrid-charts-web-component` | FR-13, 14 | 2 |
| 4 | `datagrid-charts-window` | FR-08, 09, 12 | 3 |
| 5 | `datagrid-selection-aggregation` | FR-11, 15 | 2 |

- No soft warnings. More approval gates (Functional Design + Code Generation per unit).
- Unit 1 alone is not user-visible; it would have to be declared a `Foundation_Unit` with downstream FRs listed.

---

## 5. Planning Questions

## Question 1
Which decomposition should be used?

A) Option A — 3 units (Unit 1 at the soft threshold of 8 FRs; you confirm the warning)
B) Option B — 5 units (no warnings; Unit 1 becomes a Foundation_Unit; more approval gates)
C) Other (please describe after [Answer]: tag below)

[Answer]: C — Option A-prime (2 units) from the clarification file: React and Web Component together. See datagrid-charts-unit-of-work-clarification-questions.md

## Question 2
Unit order. Unit 1 (core React) must come first. Which comes next?

A) Web Component / Angular 6 parity next (recommended — Hybrent is the first consumer, and it carries risk R1)
B) Extras next (chart all rows, status bar), Web Component last
C) Other (please describe after [Answer]: tag below)

[Answer]: N/A — superseded by Option A-prime (only 2 units; Web Component is inside Unit 1)

## Question 3
Release cadence.

A) One release `0.3.0` after all units are done
B) Release after each unit (`0.3.0`, `0.3.1`, …) so Hybrent can start GRID-122 earlier
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08: "use your recomendations")

## Question 4
Spec handoff. Continue in the AI-DLC conversational flow, or generate a Kiro spec per unit under `.kiro/specs/`?

A) Continue in the AI-DLC flow (same as the previous feature)
B) Generate `.kiro/specs/<unit>/` per unit (max 20 tasks per `tasks.md`, max 400 lines per `design.md`)
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08: "use your recomendations")

## Question 5
Ownership. Who builds the units?

A) One developer, sequentially
B) Several developers in parallel after Unit 1 lands
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08: "use your recomendations")

---

## 6. Plan Checklist

- [x] Step 9.5 — initial FR-based set: 15 units
- [x] Step 10 — all 3 detectors run on all 15 units, none fired
- [x] Step 9 — size validation of the initial set: no warnings, no blocks
- [x] Step 9.6 — shared-state detection: no database schemas, queues or event topics; no Integration_Spec or Interface_Registry entry required
- [x] Answers collected and analysed
- [x] Merges applied and logged (`unit-merge-applied`); `unit-warn` for every unit in [8, 10]
- [x] Generate `aidlc-docs/inception/application-design/datagrid-charts-unit-of-work.md`
- [x] Generate `aidlc-docs/inception/application-design/datagrid-charts-unit-dependency.md`
- [x] Generate `aidlc-docs/inception/application-design/datagrid-charts-fr-map.md`
- [x] Validate every FR is assigned to exactly one unit

