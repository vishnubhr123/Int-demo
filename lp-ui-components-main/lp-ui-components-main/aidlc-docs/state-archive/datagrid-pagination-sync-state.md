# AI-DLC State Tracking

## Project Information
- **Project Type**: Brownfield
- **Start Date**: 2026-08-03T09:00:00Z
- **Current Stage**: CONSTRUCTION - Unit 1 complete, release gate closed via yalc. Ready for Unit 2.
- **User Request**: Fix DataGrid server-side pagination — restored page size fetches multiple default-size blocks, and scrolling within a page refetches already-loaded rows

## Previous Features (Completed)
- DataGrid design-system alignment (4 units, completed 2026-06-16)
- Font Awesome Icon Migration (2 units, completed 2026-06-19)
- Design-System Comprehensive Alignment (6 FRs, completed 2026-07-06)
- AG Grid Enterprise Migration (3 units, completed 2026-07-17)
- Drawer Component (10 FRs, completed 2026-07-24)
- Icon Expansion (Full Font Awesome Support) (7 FRs, completed 2026-07-27)

## Current Feature
- **DataGrid Pagination Block-Size Sync** — Keep AG Grid `cacheBlockSize` aligned with the effective `paginationPageSize` so one page equals one fetch
- **Start Date**: 2026-08-03T09:00:00Z
- **Request Type**: Bug Fix (2 defects, single root cause)
- **Defect 1**: Restored page size (e.g. 20) with hardcoded `cacheBlockSize: 10` → two `getRows` calls for page 1
- **Defect 2**: Page size 50 with `cacheBlockSize: 10` + `maxBlocksInCache: 1` → scrolling within page 2 purges and refetches blocks already loaded
- **Root Cause**: `cacheBlockSize` never follows `paginationPageSize`; the consumer-side `onPaginationChanged` guard (`if (newSize !== pageSize)`) does not fire when the size is *restored* rather than changed
- **Affected**: `src/components/molecules/DataGrid/DataGrid.tsx`, `types.ts` (+ 5 LP.Invoices consumers, pending Q2)

## Workspace State
- **Existing Code**: Yes
- **Programming Languages**: TypeScript, TSX (React)
- **Build System**: Vite + TypeScript + npm
- **Project Structure**: Component library (monolith)
- **Reverse Engineering Needed**: No (codebase well-understood from prior AI-DLC runs)
- **Workspace Root**: /Users/deep/projects/code/lp-ui-components

## Code Location Rules
- **Application Code**: Workspace root (NEVER in aidlc-docs/)
- **Documentation**: aidlc-docs/ only
- **Structure patterns**: See code-generation.md Critical Rules

## Extension Configuration
| Extension | Enabled | Enforcement Mode | Decided At |
|-----------|---------|------------------|------------|
| Property-Based Testing | Yes | Full (all rules blocking) | Requirements Analysis 2026-08-03 |
| Security Baseline | Yes | Full (all rules blocking) | Requirements Analysis 2026-08-03 |

**Note (PBT-09)**: No PBT framework currently installed (`vitest` + `@testing-library/react` only). `fast-check`
must be added as a pinned dependency, or PBT-09 recorded as a documented exception. Pending clarification C5.

## Stage Progress
- [x] Workspace Detection - COMPLETED (brownfield, prior artifacts current, Reverse Engineering skipped)
- [x] Requirements Analysis - COMPLETED (12 FRs, 7 NFRs, 4 defects, 4 testable properties) — APPROVED 2026-08-03
- [x] User Stories - SKIPPED (user explicitly declined 2026-08-03)
- [x] Workflow Planning - COMPLETED — APPROVED 2026-08-03
- [ ] Application Design - SKIP (no new components or services)
- [x] Units Generation - COMPLETED, **adapted execution** (Option A: FRs substitute for stories) — awaiting approval
  - [x] Part 1 Step 9.5 — initial FR-based set: 12 units
  - [x] Part 1 Step 10 — all 3 detectors run on all 12 units, none fired
  - [x] Part 1 Step 9 — threshold validation: Unit 1 soft warning, Unit 2 clear, no blocks
  - [x] Part 1 Step 9.6 — shared-state detection: no Integration_Spec or Interface_Registry required
  - [x] Part 1 — 8 planning questions SUPERSEDED by user instruction to create the unit of work directly
  - [x] Part 2 — 3 unit artifacts generated

## Final Unit Set
| Unit | Id | Repos | FRs | Count | Context | Type |
|---|---|---|---|---|---|---|
| 1 | `datagrid-pagination-sync-library` | `lp-ui-components` | FR-01..09, FR-12 | 10 ⚠️ | design-system-library | Vertical_Slice |
| 2 | `datagrid-pagination-sync-consumers` | `lp.sharedservice.ui`, `LP.Invoice.UI` | FR-10, FR-11 | 2 | lp-invoices-product-ui | Vertical_Slice |

- Unit 2 depends on Unit 1 — build-time, via published package version. Single edge, no cycles.
- Merging the units is **mechanically forbidden**: two bounded contexts hard-blocks at >=2.
- Unit 1 sits in the advisory soft range [8,10]; `unit-warn` + `unit-proceed-despite-warning` logged.
- Unit artifacts: `application-design/datagrid-pagination-sync-{unit-of-work,unit-dependency,fr-map}.md`

## Unconfirmed Default (flagged)
- **Q8 Kiro spec handoff**: defaulted to continuing in the AI-DLC conversational flow rather than generating
  `.kiro/specs/<unit>/` per unit. Not confirmed by the user. Choosing Kiro specs would activate the spec-artifact
  thresholds (max 20 tasks per `tasks.md`, max 400 lines per `design.md`).

## Units Generation — Adapted Execution Notes
- **6 deviations** recorded in `plans/datagrid-pagination-sync-unit-of-work-plan.md` §0 (D-1..D-6)
- **Hard constraint**: consumer FRs (FR-10, FR-11) cannot merge with library FRs — 2 bounded contexts hard-blocks at >=2
- **Merge authorization needed**: merging all 10 library FRs into one unit exceeds what `small-unit-consolidation` allows; requires Team_Lead justification (plan Q3)
- **Recommended**: Option 2 — three units (block-size alignment 8 FRs, callbacks 2 FRs, consumer migration 2 FRs)

### CONSTRUCTION PHASE — Unit 1: Library (`lp-ui-components`)
- [x] Functional Design - COMPLETED (minimal) — awaiting approval
  - [x] Plan + 4 questions, then 3 clarifications, all answered
  - [x] **PBT-01 CLOSED** — properties P1..P5 documented in a Functional Design artifact
  - [x] **PBT-09 CLOSED** — `fast-check`, exact pin, devDependencies, resolver-scoped
  - [x] 4 design artifacts generated in `construction/datagrid-pagination-sync-library/functional-design/`

## Unit 1 Design Decisions (settled)
| # | Decision |
|---|---|
| Q2 | `onPageChanged` reports **0-based** page indexes |
| Q3 | Callbacks never fire for initial/restored state; de-duplicated against a baseline captured in `onGridReady` |
| CFD-1 + CFD-2 | **Ownership split**: consumer passes the page size, DataGrid derives fetch behavior and notifies on change, consumer persists. Consequence: `paginationAutoPageSize` is **not** a supported sync source — skip + dev warning. No debounce needed. |
| CFD-3 | **Derived** (not explicitly chosen): `pagination: false` → nothing to align → leave `cacheBlockSize` untouched. Open to objection. |

## Carried Into Code Generation — Highest Risk
**The spread-order hazard**: `DataGrid.tsx` spreads `{...gridOptionsRest}` *after* its explicit handler props, so a
consumer's `gridOptions.onPaginationChanged` overrides anything DataGrid sets as a plain prop. All five consumer screens
supply one. Adding the internal handler naively means the fix passes in Storybook and does nothing in the product until
Unit 2 lands. Must destructure `onPaginationChanged` out of the spread and compose internal-then-consumer. Tested by BR-30.
- [ ] NFR Requirements - SKIP (NFRs already specified; PBT-09 relocated to Functional Design)
- [ ] NFR Design - SKIP
- [ ] Infrastructure Design - SKIP (no infrastructure)
- [x] Code Generation - **COMPLETE**, all 12 plan steps executed — awaiting approval
  - Summary: `construction/datagrid-pagination-sync-library/code/code-summary.md`
  - Created: `paginationSync.ts`, `paginationSync.test.ts`, `DataGridPagination.test.tsx`
  - Modified: `DataGrid.tsx`, `types.ts`, `DataGridServerSide.stories.tsx`, `package.json`, `package-lock.json`, `CHANGELOG.md`
  - **Verified**: type check clean · 76/76 tests pass · build succeeds · new props in built `.d.ts` · no duplicate files
  - **Measured**: D1 → 1 request (`0-20`), D2 → one block per page, D3 → 1 request + 0 `refreshServerSide`, D4 → 0-based page
  - **jsdom risk resolved favourably** — `getRows` does fire; the L1–L4 fallback was not needed
  - **Property test found a real crash**: `null` input threw; 24 example tests had missed it; guard added
  - Version bumped `0.1.39` → `0.2.0`; `fast-check@4.9.0` pinned exact in devDependencies

## Known Caveats (Unit 1)
- **BR-27 not automated**: "no warnings in production" is guarded by `import.meta.env.DEV`, replaced at build time.
  Asserting the production branch needs a second build inside a test. Verified by inspection only.
- **Latent flakiness**: 1 of 6 full-suite runs failed transiently in the pre-existing
  `DataGridColumnState.test.tsx` under CPU contention; not reproducible in 5 retries. New tests use fixed 300–400 ms
  settle waits — legitimate for proving no further request arrives, but raise the window rather than weakening
  assertions if CI ever flakes.
- **`maxBlocksInCache` is `@initial`** — revisiting one-page retention requires a library release, not a hotfix.

### RELEASE GATE — ✅ CLOSED 2026-08-03 via yalc (no registry publish)
- [x] `yalc publish` → `@procurementpartners/lp-ui-components@0.2.0` in the local store
- [x] `yalc add` in `lp.sharedservice.ui` → resolves `0.2.0`
- [x] `yalc add` in `LP.Invoice.UI` → resolves `0.2.0`
- [x] Verified `onPageSizeChanged` present in both consumers' linked `types.d.ts`
- ⚠️ **Link artifacts must not be committed**: `yalc add` rewrote both `package.json` files to
  `file:.yalc/@procurementpartners/lp-ui-components`, and created `.yalc/` + `yalc.lock`. Neither path is gitignored in
  either consumer repo. Committing them breaks CI and every other developer. Resolve before Unit 2 is committed — see
  `inception/application-design/datagrid-pagination-sync-unit-dependency.md` § "Release Gate".
- ⚠️ The `LP.Invoices` working tree also has unrelated pre-existing changes (several `SharedService` C# files, an
  untracked `AuditVisibilityResolver.cs`). Unit 2 must stage specific files, never `git add .`.

### CONSTRUCTION PHASE — Unit 2: Consumers (`LP.Invoices`)
- [ ] Functional Design - SKIP (removal and migration only, no new logic)
- [ ] Code Generation - EXECUTE (5 screens + 2 test files)

### BOTH UNITS
- [ ] Build and Test - EXECUTE (both repos + manual audit-log verification)

## Execution Plan Summary
- **Plan**: `aidlc-docs/inception/plans/datagrid-pagination-sync-execution-plan.md`
- **Stages to execute**: 6 — Workflow Planning, Units Generation, Functional Design (Unit 1), Code Generation ×2, Build and Test
- **Stages to skip**: 6 — Reverse Engineering, User Stories, Application Design, NFR Requirements, NFR Design, Infrastructure Design
- **Risk level**: Medium — wide blast radius (every grid screen), small and pure logic, easy rollback
- **Principal risk**: release ordering (NFR-07). Stripping consumer wiring before `0.2.0` is installed would leave `cacheBlockSize` at AG Grid's default of 100.

## Open Questions
- [x] `datagrid-pagination-sync-questions.md` — ANSWERED 2026-08-03
- [x] `datagrid-pagination-sync-clarification-questions.md` — ALL RESOLVED 2026-08-03 (C1=A, C2=A, C3=B, C4=C, C5=B, C6=A by delegation)

## Artifacts
- `aidlc-docs/inception/requirements/datagrid-pagination-sync-requirements.md` — 12 FRs, 7 NFRs
- `aidlc-docs/inception/personas/grid-end-user.md`
- `aidlc-docs/inception/personas/ui-consumer-developer.md`

## Settled Decisions
- Sync logic lives in `lp-ui-components` DataGrid; `cacheBlockSize` grid-controlled, one page = one fetch (Q2, Q3)
- Retention: current page only — `maxBlocksInCache: 1` with block == page (C1=A)
- No explicit `refreshServerSide` after a block-size change; the store reset reloads (C2=A)
- New props: `onPageSizeChanged` **and** `onPageChanged` (C3=B)
- Consumer cleanup: **all five** screens + 2 ProcessingQueuePanel test files (C4=C)
- Row models: `serverSide` **and** `infinite` when `pagination: true`; inert for client-side (Q7=A, C6=A)
- PBT: `fast-check` pinned, properties scoped to the pure resolver (C5=B)
- Release: MINOR → `0.2.0` (Q8=B)
- Verification: unit tests + Storybook request-log story + manual audit-log check (Q9=A+B+C)
- **Cross-repo**: `0.2.0` must be published and consumed before the five consumer cleanups land (NFR-07)

## Defects (4 — two reported, two found during verification)
- D1 (reported): restored page size 20 → two `getRows` calls of 10 for page 1
- D2 (reported): page size 50 on page 2 → scrolling purges and refetches loaded blocks
- D3 (found): page-size change issues two rounds of requests — store reset + redundant `refreshServerSide`
- D4 (found): consumers derive page as `floor(startRow / blockSize) + 1`, wrong when block < page, and persist it

## Carried Forward to Workflow Planning
- **PBT-01 conditional finding**: properties are documented in requirements §6, but PBT-01 requires them in a
  Functional Design artifact. Workflow Planning must either include a light Functional Design stage or formally
  satisfy PBT-01 in the requirements document. Must be resolved before Code Generation.
- **SECURITY-10 action item**: `fast-check` must be added with an exact pinned version, no caret.

## Third Defect Discovered (not in original report)
`setGridOption('cacheBlockSize', n)` is registered against `resetRootStore` in AG Grid's managed property
listeners, so it already refetches. The consumers' follow-up `refreshServerSide()` issues a redundant second
round of requests on every page-size change. Evidence in audit.md under 2026-08-03T09:40:00Z.
