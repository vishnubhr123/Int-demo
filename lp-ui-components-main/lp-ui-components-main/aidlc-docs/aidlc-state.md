# AI-DLC State Tracking

## Project Information
- **Project Type**: Brownfield
- **Start Date**: 2026-10-08T10:48:13Z
- **Current Stage**: CONSTRUCTION - Unit 2 `datagrid-charts-extras` Functional Design (awaiting answers)
- **User Request**: Implement AG Grid Integrated Charts in the lp-ui-components DataGrid so it is fully configurable
  (plain grid or grid with charts) and reusable by Hybrent and Oncare (Jira GRID-116, sub-task GRID-121)

## Previous Features (Completed)
- DataGrid design-system alignment (4 units, completed 2026-06-16)
- Font Awesome Icon Migration (2 units, completed 2026-06-19)
- Design-System Comprehensive Alignment (6 FRs, completed 2026-07-06)
- AG Grid Enterprise Migration (3 units, completed 2026-07-17)
- Drawer Component (10 FRs, completed 2026-07-24)
- Icon Expansion (Full Font Awesome Support) (7 FRs, completed 2026-07-27)

## Paused Features
- **DataGrid Pagination Block-Size Sync** — Unit 1 (library) complete and shipped as 0.2.0–0.2.2; Unit 2
  (`LP.Invoices` consumers) Code Generation and Build & Test still outstanding. Full state preserved verbatim at
  `aidlc-docs/state-archive/datagrid-pagination-sync-state.md`. Resume from that file.

## Current Feature
- **DataGrid Integrated Charts** — opt-in AG Grid Integrated Charts on `DataGrid` (React + `<lp-data-grid>`)
- **Source**: Jira GRID-116 "FR-13 Charts" (epic GRID-103); sub-tasks GRID-121 (lp-ui, in progress),
  GRID-122 (Hybrent Facility page), GRID-123 (Oncare Facility page)
- **Request Type**: New Feature (enhancement of existing DataGrid)
- **Feature file prefix**: `datagrid-charts-`

## Workspace State
- **Existing Code**: Yes
- **Programming Languages**: TypeScript, TSX (React 19)
- **Build System**: Vite 8 + TypeScript 6 + npm; Vitest 4; Storybook 10
- **Project Structure**: Component library (monolith)
- **Reverse Engineering Needed**: No — no `reverse-engineering/` artifacts exist, but prior AI-DLC runs and the
  pre-inception code analysis (2026-10-08) cover the DataGrid and Chart molecules; recorded in audit.md
- **Workspace Root**: d:\Procurement-github\common ui repo\lp-ui-components

## Code Location Rules
- **Application Code**: Workspace root (NEVER in aidlc-docs/)
- **Documentation**: aidlc-docs/ only
- **Structure patterns**: See code-generation.md Critical Rules

## Extension Configuration
| Extension | Enabled | Enforcement Mode | Decided At |
|-----------|---------|------------------|------------|
| Property-Based Testing | Yes | Partial (PBT-02, 03, 07, 08, 09 blocking; others advisory) — scoped to the chart-options resolver | Requirements Analysis 2026-10-08 |
| Security Baseline | Yes | Full (all rules blocking where applicable) | Requirements Analysis 2026-10-08 |

## Pre-Inception Findings (2026-10-08)
- `ag-charts-enterprise@14.0.2` installed, exact pin — matches `ag-grid-enterprise@36.0.2` optionalDependencies
- License: team confirmed the existing AG Grid key is an Enterprise Bundle key; `src/license.ts` already sets it.
  To be confirmed at runtime (no AG Charts license warning / watermark on an enterprise-only chart type)
- **Deferred by user**: `ag-charts-community` direct dependency stays at `^14.1.0` (used by `<lp-chart>`), so two
  ag-charts-community copies ship. Cleanup later; no tracking item created yet
- `DataGrid.tsx` registers modules explicitly; IntegratedCharts, CellSelection, ContextMenu, RowGrouping, Pivot are
  NOT registered. `suppressCellFocus` and `enableCellTextSelection` both default to `true`, which blocks cell range
  selection. ag-grid/ag-charts are bundled (not externalized) in `vite.config.ts`

## Stage Progress
### INCEPTION PHASE
- [x] Workspace Detection - COMPLETED (brownfield; prior feature paused and archived)
- [x] Reverse Engineering - SKIPPED (codebase understood; see Workspace State)
- [x] Requirements Analysis - COMPLETED (15 FRs, 11 NFRs) — awaiting approval
  - Questions: `aidlc-docs/inception/requirements/datagrid-charts-questions.md` (most answers = AI recommendation,
    accepted by user, subject to product review)
  - Requirements: `aidlc-docs/inception/requirements/datagrid-charts-requirements.md`
- [x] User Stories - SKIPPED (GRID-116 already provides the story and acceptance criteria)
- [x] Workflow Planning - COMPLETED — awaiting approval
  - Plan: `aidlc-docs/inception/plans/datagrid-charts-execution-plan.md`
- [ ] Application Design - SKIP (inside existing DataGrid boundary)
- [x] Units Generation - COMPLETED — awaiting approval
  - [x] Initial FR set: 15 units; detectors run on all 15, none fired; no shared state
  - [x] Final: Option A′ — 2 units (React + Web Component together)

## Final Unit Set
| Unit | Id | FRs | Count | Type |
|---|---|---|---|---|
| 1 | `datagrid-charts-core` | FR-01..07, FR-10, FR-14 | 9 ⚠️ (warning acknowledged) | Vertical_Slice |
| 2 | `datagrid-charts-extras` | FR-08, 09, 11, 12, 13, 15 | 6 | Vertical_Slice |
- Unit 2 depends on Unit 1 (same repo). One release `0.3.0` after both. One developer. AI-DLC flow (no Kiro specs).
- Artifacts: `application-design/datagrid-charts-{unit-of-work,unit-dependency,fr-map}.md`

### CONSTRUCTION PHASE
- [ ] Technical Spike - IN PROGRESS (automated half done; manual browser check pending)
  - Files (throwaway, delete after): `src/components/molecules/DataGrid/__spike__/ChartsSpike.{stories,test}.tsx`
  - [x] Dynamic import of `ag-grid-enterprise` + `ag-charts-enterprise` resolves under Vitest/Vite
  - [x] Per-grid `modules` isolates features: chart grid has IntegratedCharts/CellSelection/ContextMenu; plain grid on
    the same page has none (measured via `api.isModuleRegistered`)
  - [x] Source: AG Grid default popup parent = grid GUI element (inside the shadow root); AG Charts injects its CSS into
    the shadow root when the chart lives in one → chart window expected to be styled in `<lp-data-grid>`
  - [x] License banner reads "AG Grid and AG Charts Enterprise License" → one key governs both
  - [ ] License key not present locally (no `.env`); runtime license check pending
  - [ ] Manual: chart window + menus styled in Shadow DOM; plain grid keeps native menu (Storybook "Spike/…")
  - Design finding: a consumer `gridOptions.onGridReady` overrides DataGrid's own `onGridReady` (spread order) — to be
    handled in Functional Design like `onPaginationChanged`
- [x] Functional Design - COMPLETED (`datagrid-charts-core`) — awaiting approval
  - Plan: `aidlc-docs/construction/plans/datagrid-charts-core-functional-design-plan.md` (Q1–Q4 = A, recommended)
  - Artifacts: `aidlc-docs/construction/datagrid-charts-core/functional-design/` (4 files, BR-01..BR-42, P1..P6)
  - Spike Q1 answered: keep "Chart all rows" (FR-08, Unit 2)
  - Gates G-1 (Shadow DOM styling) and G-2 (license) UNVERIFIED — must pass before Code Generation approval
- [ ] NFR Requirements - SKIP (NFRs specified; PBT-09 already met)
- [ ] NFR Design - SKIP (covered in Functional Design)
- [ ] Infrastructure Design - SKIP (no infrastructure)
- [x] Code Generation - `datagrid-charts-core` COMPLETE (15/15 steps) — awaiting approval
  - Summary: `aidlc-docs/construction/datagrid-charts-core/code/code-summary.md`
  - Verified: tsc clean · 202/202 tests (2 full runs) · build OK · charts chunk has no static importers
  - Measured: DataGrid chunk +95 kB gzip (grid-side modules); lazy charts chunk 693 kB gzip
  - UNVERIFIED gates: G-1 Shadow DOM styling, G-2 license, Angular 6 lazy chunk
  - Approved 2026-10-08 by user with G-1/G-2 UNVERIFIED → carried to Build and Test as 0.3.0 release blockers
- [x] Functional Design - `datagrid-charts-extras` COMPLETE (Q1=A, Q2=B, Q3=B) — awaiting approval
  - Artifacts: `aidlc-docs/construction/datagrid-charts-extras/functional-design/` (BR-50..BR-90, E8..E13, P7..P10)
- [x] Code Generation - `datagrid-charts-extras` COMPLETE (13/13 steps) — awaiting approval
  - Summary: `aidlc-docs/construction/datagrid-charts-extras/code/code-summary.md`
  - Verified: tsc clean · 231/231 tests (2 runs) · build OK · charts chunk still lazy · version 0.3.0 + CHANGELOG
  - Open gates (release blockers): G-1 Shadow DOM styling, G-2 license, Angular 6 lazy chunk
- [ ] Build and Test - BLOCKED (instructions + summary in `aidlc-docs/construction/build-and-test/datagrid-charts/`)
  - Automated: tsc clean · build OK · 231/231 tests · `npm audit --omit=dev` 0
  - PBT-08 (tests not run in CI): **documented exception** — user chose to leave CI unchanged (2026-10-08);
    run `npm test` locally before publishing
  - Manual gates open: G-1, G-2, Angular 6 (M11, M12, M14) + M1–M10, M13
- [ ] Build and Test - EXECUTE

## Execution Plan Summary
- **Stages to execute**: Workflow Planning, Units Generation, Technical Spike, Functional Design, Code Generation, Build and Test
- **Stages to skip**: Reverse Engineering, User Stories, Application Design, NFR Requirements, NFR Design, Infrastructure Design
- **Risk level**: Medium (opt-in; unknowns R1 Shadow DOM, R2 webpack 4 lazy chunk)
- **Spec handoff**: AI-DLC conversational flow (no `.kiro/specs/`)

---

## Feature Record — SplitActionButton (retroactive, documented 2026-10-21)

> Separate feature from the DataGrid charts lifecycle tracked above. Shipped first,
> documented after, to bring it under the `aidlc-spec-enforcement.md` paper trail.
> Artifacts use feature-scoped filenames:
> - `inception/requirements/split-action-button-requirements.md`
> - `inception/user-stories/split-action-button-stories.md`, `-personas.md`
> - `inception/application-design/split-action-button-components.md`, `-unit-of-work.md`
> - persona added: `inception/personas/app-end-user.md` (reuses existing `persona:ui-consumer-developer`)

- **Type**: Brownfield, single UI atom; React component + Web Component.
- **Unit**: U1 `split-action-button` → `src/components/atoms/SplitActionButton/`.
- **Inception**: Workspace Detection, Requirements, User Stories, Application Design,
  Units Generation — all recorded (minimal–standard depth).
- **Construction**: Code Generation complete (React + WC). NFR/Infra stages N/A.
- **Build & Test**: tsc clean · 421/421 tests · `npm run build` emits
  `dist/SplitActionButton.*` and `dist/split-action-button.register.*` · storybook build green.
- **Size guardrails**: stories=4 (≤8), contexts=1, layers=1 — within thresholds.

---

## Feature Record — DataEntryGrid (generic schema-driven grid)

> Separate NEW feature from the DataGrid charts lifecycle above. Generalizes the
> `LineItemEditor` organism into a platform-agnostic, schema-driven editable grid.
> Feature file prefix: `line-item-editor-schema` (artifacts), component name `DataEntryGrid`.

- **Type**: Brownfield, UI organism (React + Web Component via JS properties).
- **Request**: Make LineItemEditor fully dynamic (fields/values/labels/semantics) so it is reusable across platforms. User chose Option B (fully generic, schema-driven).
- **Request Type**: New Feature + breaking-change-free migration (new component; LineItemEditor becomes an invoice preset/wrapper).

### Extension Configuration (DataEntryGrid)
| Extension | Enabled | Enforcement Mode | Decided At |
|-----------|---------|------------------|------------|
| Property-Based Testing | Yes | Applied to schema solver (layout, emptiness, derived-check) + invariants | Requirements Analysis 2026-11-03 |
| Security Baseline | Yes | Full (input handling; no injection via formatters/select options) | Requirements Analysis 2026-11-03 |

### Requirements Decisions (from line-item-editor-schema-questions.md)
- Q1=C: design for maximum generality (multiple platforms, shapes not finalized).
- Q2=B: row = generic record + reserved system keys (`rowId`, optional `lineNumber`).
- Q3=C: rich field descriptor (id, label, kind, required, width/floor, shortLabel, align, editable, selectOptions, role, validate, format, confidence).
- Q4=A: domain semantics via field roles + consumer-supplied `derivedCheck { factors, equals }`; subtotal sums the `subtotalSource` field.
- Q5=A: OCR confidence/flag/confirm is an opt-in capability per field.
- Q6=B: consumer-configurable stacked chip groups; fall back to schema order.
- Q7=B: additive — ship new `DataEntryGrid`; `LineItemEditor`/`ItemsTabPanel` kept as a thin invoice-preset wrapper (no consumer breakage).
- Q8=B: new generic organism `DataEntryGrid` under `src/components/organisms/`.
- Q9=C: Web Component accepts `fields`/`rows`/callbacks via JS properties only (no attribute serialization); React primary.
- Q10a=A / Q10b=A: PBT + Security Baseline enabled.
- Q11=A: one unit, one release, sequenced after the in-flight charts work.
- **Sizing flag**: scope (rich schema + roles/derived-check + opt-in confidence + stack groups + Web Component + invoice preset + tests) likely exceeds `unit-sizing-guardrails.md` thresholds. To be validated mechanically at Units Generation; split proposed there if breached (Q11=A honored as intent).

### Stage Progress (DataEntryGrid)
#### INCEPTION PHASE
- [x] Workspace Detection — brownfield (shared with repo; no new RE needed)
- [x] Reverse Engineering — SKIPPED (LineItemEditor already understood; analyzed this session)
- [x] Requirements Analysis — COMPLETED, awaiting approval
  - Questions: `aidlc-docs/inception/requirements/line-item-editor-schema-questions.md` (13 answers, no contradictions)
  - Requirements: `aidlc-docs/inception/requirements/line-item-editor-schema-requirements.md` (FR-1..FR-15, NFR-1..NFR-7)
- [ ] User Stories — RECOMMENDED (user-facing; multiple personas) — pending user choice
- [ ] Workflow Planning — pending
- [ ] Application Design — likely SKIP (inside component-library boundary)
- [ ] Units Generation — REQUIRED (sizing flag: likely split; thresholds in unit-sizing-guardrails.md)

#### Workflow Planning (DataEntryGrid) — COMPLETED, awaiting approval
- Plan: `aidlc-docs/inception/plans/line-item-editor-schema-execution-plan.md`
- Execute: Units Generation, Functional Design (per unit), Code Generation (per unit), Build and Test
- Skip: Reverse Engineering, User Stories, Application Design, NFR Requirements, NFR Design, Infrastructure Design
- Risk: Medium; Rollback: Easy (additive); Testing: Moderate (+PBT)
- Next: Units Generation (sizing validation + likely split proposal)

#### Units Generation (DataEntryGrid) — COMPLETED (Part 2), awaiting approval
- Plan: `aidlc-docs/inception/plans/line-item-editor-schema-unit-of-work-plan.md`
- Single-unit (15 FRs) BLOCKED by hard threshold (10). Detector (b) fired. Team_Lead chose **Option A (3 units)** after Option B's 8-FR core hit the soft boundary.
- Final units (all Vertical_Slice, one bounded context, UI layer, < soft threshold 8):
  | Unit | Id | FRs | Count |
  |---|---|---|---|
  | 1 | `data-entry-grid-core` | FR-1,2,3,4,8,9,10 | 7 |
  | 2 | `data-entry-grid-semantics` | FR-5,6,7,11,12 | 5 |
  | 3 | `data-entry-grid-preset-wc` | FR-13,14,15 | 3 |
- Dependency chain 1 → 2 → 3. One combined release (Q2=A). Names: DataEntryGrid + invoiceLineItemPreset (Q3=A).
- No shared state → no Integration_Spec / Interface_Registry.
- Artifacts: `application-design/line-item-editor-schema-{unit-of-work,unit-dependency,fr-map}.md`
- Next: CONSTRUCTION — Functional Design (Unit 1 `data-entry-grid-core` first).

### CONSTRUCTION PHASE (DataEntryGrid) — per-unit loop
#### Unit 1 `data-entry-grid-core` — Code Generation COMPLETE (generalized IN PLACE), awaiting approval
- Revised approach: generalize in place within `src/components/organisms/LineItemEditor/` (Q7→C, Q8→A per user directive), not a separate folder.
- Code-gen plan: `aidlc-docs/construction/plans/data-entry-grid-core-code-generation-plan.md` — all 8 steps [x].
- Created: `schema.ts`, `invoiceSchema.ts`, `schema.test.ts`, `schema.pbt.test.ts`.
- Modified: `gridTypes.ts` (GRID_COLUMNS/REQUIRED_FIELDS derived from schema; emptiness via generic rule), `lineItemLayout.ts` (`solveSchemaLayout`; widened VisibleColumn.field), `ItemsGrid.tsx` (isNumericField/CHIP_LABELS schema-derived), `index.ts` (schema exports), `lineItemLayout.test.ts` (helper type).
- Verified: tsc clean · LineItemEditor 121/121 (94 existing unchanged + 27 new) · full project 701/701.
- Code summary: `aidlc-docs/construction/data-entry-grid-core/code/code-summary.md`.
- Honest status: field definitions now dynamic & invoice routed through the schema; public generic entry point for other platforms + invoice-specific semantics generalization are Units 3 & 2.
- Next (after approval): Unit 2 `data-entry-grid-semantics` Functional Design.

#### Unit 2 `data-entry-grid-semantics` — Functional Design COMPLETED (Q1–Q9 = A), awaiting approval
- Plan: `aidlc-docs/construction/plans/data-entry-grid-semantics-functional-design-plan.md`
- Artifacts: `aidlc-docs/construction/data-entry-grid-semantics/functional-design/` (domain-entities E1..E8, business-rules BR-S01..S14 + P-S1..P-S4, business-logic-model M1..M7, frontend-components)
- Key design: subtotal via `subtotalSource` role; `DerivedCheck { factors(+fallback lists), equals, tolerance }`; opt-in confidence/confirm; `attentionField` (default subtotalSource); `stackGroups`; `mergeFields`; schema-generated add-row; one implementation in new `semantics.ts` with `lineItemReview.ts` delegating.
- Next (after approval): Code Generation for Unit 2.

#### Unit 2 `data-entry-grid-semantics` — Code Generation COMPLETE (logic layer; renderer wiring re-scoped to Unit 3), awaiting approval
- Created: `semantics.ts` (M1–M7), `semantics.test.ts` (18), `semantics.pbt.test.ts` (9).
- Modified: `schema.ts` (DerivedCheck/CellConfidence/Confidence/SemanticsConfig), `invoiceSchema.ts` (`invoiceSemantics`), `lineItemReview.ts` (subtotal+mismatch delegate; removed CENT), `index.ts` (exports).
- **Re-scope (user-approved option 1)**: Steps 5–8 (renderer consumption of config — stacked grouping, merged cell, attention placement, schema add-row, panel subtotal render) DEFERRED to Unit 3, to be validated by a generic non-invoice consumer (seam-contract).
- Verified: tsc clean · LineItemEditor 148/148 (94 existing unchanged + 27 schema + 27 semantics) · lineItemReview 32/32.
- Code summary: `aidlc-docs/construction/data-entry-grid-semantics/code/code-summary.md`.
- Next (after approval): Unit 3 `data-entry-grid-preset-wc` Functional Design. **Unit 3 scope now ALSO includes the deferred Unit 2 renderer wiring** (FR-12 + render-from-config for FR-5/6/7/11) plus FR-13/14/15 (public API + wrappers + Web Component).

#### Unit 3 `data-entry-grid-preset-wc` — Functional Design COMPLETED (Q1–Q8 = A), awaiting approval
- Plan: `aidlc-docs/construction/plans/data-entry-grid-preset-wc-functional-design-plan.md`
- Artifacts: `aidlc-docs/construction/data-entry-grid-preset-wc/functional-design/` (domain-entities E1..E5, business-rules BR-P01..P14, business-logic-model M1..M5, frontend-components)
- Scope: public `DataEntryGrid` (M1); invoice wrapper delegation (M2); config-driven renderers = deferred Unit 2 wiring (M3); `SchemaAddRow` (M4); `<lp-data-entry-grid>` WC via JS properties (M5); non-invoice generic story/test (seam-contract); New Component Checklist.
- Governing constraint: invoice UI pixel-identical (94 existing tests as drift detector).
- Next (after approval): Code Generation for Unit 3 (final unit) → then Build and Test.

#### Unit 3 `data-entry-grid-preset-wc` — Code Generation COMPLETE (full parity), awaiting approval
- Created: `DataEntryGrid.tsx`, `SchemaAddRow.tsx`, `DataEntryGridWebComponent.ts`, `registerDataEntryGrid.ts`, `DataEntryGrid.test.tsx` (10), `DataEntryGrid.stories.tsx`.
- Modified: `ItemsGrid.tsx` (generic accessors + schema columns + fieldMeta + generic props + StackedRowView rewrite), `schema.ts` (+stackLabel), `invoiceSchema.ts` (+stackLabel overrides), `index.ts`, `src/global.ts`, `vite.config.ts`, `package.json` (v0.3.0 + exports), `CHANGELOG.md`.
- Deferred Unit 2 renderer wiring completed (stacked grouping, attention placement, schema add-row).
- Verified: tsc clean · LineItemEditor 157/157 (invoice unchanged + generic) · full project 764/764 · `npm run build` emits DataEntryGrid + data-entry-grid.register + WC chunks + d.ts.
- Code summary: `aidlc-docs/construction/data-entry-grid-preset-wc/code/code-summary.md`.
- Next (after approval): Build and Test stage (final).

#### Build and Test (DataEntryGrid) — COMPLETE
- Instructions: `aidlc-docs/construction/build-and-test/data-entry-grid/` (build-instructions, unit-test-instructions, build-and-test-summary)
- Results: tsc clean · LineItemEditor 157/157 · full project 764/764 · `npm run build` emits all new chunks + d.ts
- Backward compatible (NFR-1): all invoice tests pass unmodified; version 0.3.0.
- **DataEntryGrid feature COMPLETE** across all three units + Build and Test.

#### CORRECTION (2026-11-04) — generalize in place; no separate DataEntryGrid
- Reverted Q7=B/Q8=B. Developers use `LineItemEditor`/`ItemsTabPanel` only; that component is now dynamic via optional `fields` + `semantics` props (omit → invoice default).
- Removed: DataEntryGrid.tsx, DataEntryGridWebComponent.ts, registerDataEntryGrid.ts, DataEntryGrid.stories.tsx, DataEntryGrid.test.tsx; reverted global.ts/vite.config.ts/package.json entries.
- Added: ItemsTabPanel dynamic-mode wiring (schema rows, solveSchemaLayout, computeSubtotal) + `ItemsTabPanel.dynamic.test.tsx` (4).
- Corrected md artifacts: requirements questions (Q7/Q8), requirements FR-13/14/15, unit-of-work naming, Unit 3 code summary, CHANGELOG, build-and-test summary.
- Verified: tsc clean · LineItemEditor 152/152 · full project 759/759.
