# Code Generation Plan — Unit 1: `datagrid-pagination-sync-library`

**Stage**: CONSTRUCTION → Code Generation, Part 1 (Planning)
**Created**: 2026-08-03
**Unit**: `datagrid-pagination-sync-library`
**Owned FRs**: FR-01…FR-09, FR-12

> **This plan is the single source of truth for Code Generation.** Part 2 executes exactly these steps in order and
> nothing else. Deviations require returning here first.

---

## 1. Unit Context

| Attribute | Value |
|---|---|
| **Workspace root** | `/Users/deep/projects/code/lp-ui-components` (read from `aidlc-state.md`) |
| **Project type** | Brownfield component library |
| **Code location** | `src/components/molecules/DataGrid/` — existing structure, **never** `aidlc-docs/` |
| **Doc location** | `aidlc-docs/construction/datagrid-pagination-sync-library/code/` — markdown only |
| **Dependencies on other units** | None. Unit 1 is the root of the dependency graph. |
| **Units depending on this one** | Unit 2 (consumers) — consumes the `onPageSizeChanged` / `onPageChanged` contract and the retention behavior |
| **Database entities owned** | None |
| **Design inputs** | `construction/datagrid-pagination-sync-library/functional-design/` — 4 artifacts, 31 business rules |

### Brownfield modification rule
Every file below either exists (**MODIFY in place**) or does not (**CREATE**). No `*_new.ts`, no `*_modified.tsx`,
no duplicates. Verified against the directory listing before each step.

### Not applicable step categories
The generic step list in `code-generation.md` Step 2 includes several categories with nothing to generate here.
Recorded rather than silently dropped:

| Category | Status | Reason |
|---|---|---|
| Project Structure Setup | N/A | Brownfield; structure exists |
| API Layer | N/A | No HTTP surface; this is a browser component |
| Repository Layer | N/A | No persistence |
| Database Migration Scripts | N/A | No data model |
| Deployment Artifacts | N/A | Published as an npm package by the existing release process; no new artifacts |

---

## 2. Known Execution Risk — read before Step 9

The existing test suite (`DataGrid.test.tsx`, `DataGridColumnState.test.tsx`) renders AG Grid **for real** in jsdom and
drives it through the captured `GridApi`. That works for column state. For **request-count** assertions there is an open
question: jsdom reports zero-height elements, and AG Grid's server-side row model requests only the rows needed to fill
the viewport. A zero-height viewport may mean `getRows` is never called, making a naive
`expect(getRows).toHaveBeenCalledTimes(1)` assert nothing.

**This is unverified.** Step 9 therefore begins with an explicit feasibility check and has a predetermined fallback, so
Part 2 does not stall on a discovery. Test coverage is layered so that the bulk of the rules are proven without
depending on jsdom layout at all:

| Layer | What it proves | jsdom layout dependency |
|---|---|---|
| **L1** Pure resolver tests | BR-01, BR-02, BR-05, BR-07…BR-11, BR-15…BR-18, P1…P5 | None |
| **L2** Resolved-options tests | BR-03, BR-06, BR-30 — what DataGrid actually hands AG Grid at creation | None |
| **L3** Handler tests | BR-04, BR-12, BR-19…BR-24 — invoke the pagination handler with a fake event and fake api | None |
| **L4** Storybook + manual | BR-13, BR-14, NFR-01 — true end-to-end request counts | Real browser |

L1–L3 are deterministic. Only the true end-to-end counts (BR-13, BR-14) depend on a real viewport, and those are
already assigned to Storybook and manual verification by Q9=B and Q9=C.

---

## 3. Generation Steps

### Step 1 — Add the property-testing dependency
- [x] Resolve the current `fast-check` version with `npm view fast-check version` rather than guessing a number
- [x] Add it to `devDependencies` in `package.json` as an **exact pin, no caret** (SECURITY-10)
- [x] Run `npm install` and confirm `package-lock.json` updates
- [x] Confirm `fast-check` does not appear in `dependencies` and cannot reach the published bundle

*Satisfies*: PBT-09, SECURITY-10. *Files*: `package.json` (MODIFY), `package-lock.json` (MODIFY).

### Step 2 — Create the pure resolver
- [x] **CREATE** `src/components/molecules/DataGrid/paginationSync.ts`
- [x] Implement the 4-row decision table from `business-logic-model.md` §2
- [x] Implement 3-priority effective page size resolution with fall-through on non-positive-integer values
- [x] Return `{ options, decision }`; `decision` shaped per `domain-entities.md` §"Shapes Written"
- [x] Import nothing from React — the module must be testable without a DOM
- [x] Do not mutate the input; return a new object (BR-10)
- [x] JSDoc on every exported symbol, with `@since 0.2.0`, matching the conventions already in `types.ts`

*Satisfies*: FR-01, FR-05, FR-08, FR-09, and the CFD-3 derivation. *Rules*: BR-01, BR-02, BR-05, BR-07…BR-11, BR-15…BR-18.

### Step 3 — Resolver unit tests (example-based)
- [x] **CREATE** `src/components/molecules/DataGrid/paginationSync.test.ts`
- [x] One test per decision-table row: client-side skip, pagination-off skip, auto-page-size skip, align
- [x] One test per page-size source: `paginationPageSize`, `initialState.pagination.pageSize`, default `100`
- [x] Precedence test: both sources supplied → `paginationPageSize` wins (the `AuditLogPage.tsx` shape)
- [x] Invalid-value fall-through tests: `0`, `-1`, `2.5`, `NaN`, non-numeric
- [x] Override-detection tests: `decision.overridden` populated only when the consumer supplied a value
- [x] Explicit Arrange / Act / Assert comment blocks per `testing-standards.md`

*Rules*: BR-15…BR-18, BR-02.

### Step 4 — Resolver property tests
- [x] Add `fast-check` properties **P1…P5** to `paginationSync.test.ts`
- [x] Tag each one exactly as `testing-standards.md` mandates:
      `// Feature: datagrid-pagination-sync, Property {N}: {title}`
- [x] Minimum **100 runs** per property (`{ numRuns: 100 }`)
- [x] Domain-constrained generators per PBT-07 — page sizes from `{5,10,20,25,50,100}` plus boundaries
      `{1,0,-1,2.5,NaN,undefined}`; row model types from the real union plus `undefined`
- [x] Leave shrinking enabled; do not suppress it (PBT-08)
- [x] Centralise generators as reusable helpers in the same file (PBT-07 reusability)

*Satisfies*: PBT-01 through PBT-08, PBT-10.

### Step 5 — Extend the public prop surface
- [x] **MODIFY** `src/components/molecules/DataGrid/types.ts`
- [x] Add `onPageSizeChanged?: (pageSize: number) => void` with JSDoc stating it does **not** fire on initial or
      restored state, and that `onPageChanged` may fire alongside it
- [x] Add `onPageChanged?: (page: number) => void` with JSDoc stating the index is **0-based**
- [x] Both `@since 0.2.0`
- [x] **MODIFY** `src/components/molecules/DataGrid/index.ts` only if new *types* need exporting — the props
      themselves ride on `DataGridProps`

*Satisfies*: FR-06, FR-07, NFR-05. *Rules*: BR-21, BR-24, BR-29.

### Step 6 — Wire the resolver into grid creation
- [x] **MODIFY** `src/components/molecules/DataGrid/DataGrid.tsx`
- [x] Call `resolvePaginationOptions` on the already-destructured `gridOptionsRest`, memoised
- [x] Spread the **resolved** options onto `<AgGridReact>` in place of `gridOptionsRest`
- [x] **Destructure `onPaginationChanged` out of the spread** so the consumer's handler cannot silently replace the
      internal one — see §4 below, this is the highest-risk line in the unit
- [x] Add `lastAppliedBlockSizeRef`, initialised from the Align decision

*Satisfies*: FR-01, FR-02, FR-05, FR-08, FR-09. *Rules*: BR-03, BR-06.

### Step 7 — Runtime pagination handler and callback baselines
- [x] **MODIFY** `DataGrid.tsx`: add `handlePaginationChanged`
- [x] On `event.newPageSize`: re-align via `setGridOption('cacheBlockSize', size)` when it differs from
      `lastAppliedBlockSizeRef`; **never** call `refreshServerSide`
- [x] On `event.newPageSize`: report through `onPageSizeChanged`, de-duplicated against `lastReportedPageSizeRef`
- [x] On `event.newPage`: report through `onPageChanged` with the **0-based** index, de-duplicated against
      `lastReportedPageRef`
- [x] Always forward to a consumer-supplied `onPaginationChanged` **after** the internal work (BR-30)
- [x] Capture both baselines inside the existing `onGridReady`, **before** `onGridReadyProp?.()` is invoked
- [x] Add the four refs from `domain-entities.md` §"Runtime State" — refs, not state, so pagination events cause no
      re-render

*Satisfies*: FR-03, FR-04, FR-06, FR-07. *Rules*: BR-04, BR-12, BR-19…BR-24, BR-30.

### Step 8 — Developer warnings
- [x] **MODIFY** `DataGrid.tsx`: emit warnings from `decision`, guarded by `import.meta.env.DEV`
- [x] Warn when `cacheBlockSize` or `maxBlocksInCache` was overridden, naming the option, the supplied value and the
      applied value
- [x] Warn when `paginationAutoPageSize` is true on a paginated server-side grid, explaining that the page size is
      consumer-supplied and auto sizing is not synced
- [x] One warning per condition per grid instance, via `warnedRef`
- [x] No user data in any message — option names and numeric sizes only (SECURITY-03)

*Satisfies*: FR-12. *Rules*: BR-25…BR-28.
*Note*: introduces a new convention. A grep for `import.meta.env`, `process.env.NODE_ENV` and `console.warn` across
`src/` returned no matches, so there is no existing dev-warning pattern to follow.

### Step 9 — Component and handler tests
- [x] **Feasibility check first**: write one throwaway probe asserting whether a server-side `getRows` fires at all
      under jsdom. Record the outcome in the code summary either way.
- [x] **If `getRows` fires**: add L4-style end-to-end count tests to `DataGrid.test.tsx` — D1 at size 20, D3 one round
      per size change
- [x] **If it does not**: fall back to L2/L3 only, and record in the code summary that BR-13 and BR-14 rest on
      Storybook plus manual verification. Do **not** write a test that passes without asserting anything.
- [x] **MODIFY** `src/components/molecules/DataGrid/DataGrid.test.tsx` with L2 tests: mount with a restored page size
      of 20 and assert the options handed to AG Grid carry `cacheBlockSize: 20` and `maxBlocksInCache: 1`
- [x] L2 test: client-side mount leaves options untouched (FR-08)
- [x] L3 tests: invoke `handlePaginationChanged` with fake `{ newPageSize: true }` / `{ newPage: true }` events and a
      fake api; assert `setGridOption` called once, `refreshServerSide` **never**, callbacks fired with the right values
- [x] L3 test: restore does not fire either callback (BR-19, BR-20, BR-22)
- [x] L3 test: a size change on page 3 fires both callbacks, with `onPageChanged(0)` (BR-23)
- [x] **BR-30 test — mandatory**: mount with a consumer `gridOptions.onPaginationChanged` and assert **both** it and
      the internal alignment run. This is the regression guard for §4.
- [x] Confirm the existing DataGrid suites still pass with no modifications (BR-31, NFR-02)

*Rules*: BR-03, BR-04, BR-12, BR-19…BR-24, BR-30, BR-31.

### Step 10 — Storybook request log
- [x] **MODIFY** `src/components/molecules/DataGridServerSide.stories.tsx`
- [x] Add a story rendering a visible log of every `getRows` call with `startRow`, `endRow` and derived page
- [x] Include a page-size selector so the defect class is reproducible by hand
- [x] Add `data-testid` attributes to the log and selector per the automation-friendly rules, named
      `{component}-{element-role}` — e.g. `pagination-request-log`, `pagination-request-log-entry`

*Satisfies*: Q9=B.

### Step 11 — Documentation
- [x] **CREATE** `aidlc-docs/construction/datagrid-pagination-sync-library/code/code-summary.md` — files touched,
      decisions, the Step 9 feasibility outcome, and any rule left unproven by automated tests
- [x] **MODIFY** `CHANGELOG.md` — add a `0.2.0` section describing the fix, the two new props, and the behavior change
      that `cacheBlockSize` and `maxBlocksInCache` are now grid-controlled when paginated
- [x] **MODIFY** `README.md` only if it documents DataGrid server-side pagination usage; check first
- [x] Confirm every new exported symbol carries JSDoc (mandatory documentation rule)

### Step 12 — Version and build artifacts
- [x] **MODIFY** `package.json` — version `0.1.39` → `0.2.0` (Q8=B)
- [x] Run `npm run test` and confirm green
- [x] Run the type check and the build; confirm both clean
- [x] Regenerate `.d.ts` stubs if `scripts/generate-dts-stubs.mjs` participates in the build, so the new props reach
      consumers' type surface
- [x] Verify no duplicate files were created anywhere under `src/`

---

## 4. The Highest-Risk Line — Step 6 spread order

`DataGrid.tsx` today places explicit handler props **before** the options spread:

```tsx
onFilterChanged={onFilterChanged ? handleFilterChanged : undefined}
onDisplayedColumnsChanged={onColumnStateChanged ? handleDisplayedColumnsChanged : undefined}
{...gridOptionsRest}
```

Because the spread is last, **a consumer-supplied `gridOptions.onPaginationChanged` wins.** All five consumer screens
supply one today. If the internal handler is added as a plain prop, it is silently discarded on every existing screen —
the fix would pass in Storybook and do nothing in the product until Unit 2 lands.

Required shape:

```tsx
const { onPaginationChanged: consumerOnPaginationChanged, ...restWithoutPagination } = syncedGridOptions;
// ...
onPaginationChanged={handlePaginationChanged}   // internal handler owns the prop
{...restWithoutPagination}                      // consumer's handler removed from the spread
```

with `handlePaginationChanged` invoking `consumerOnPaginationChanged` after its own work. **BR-30 is the test that
locks this in.** Getting this wrong is worse than not shipping, because it fails invisibly.

---

## 5. FR Traceability

| FR | Steps | Verified by |
|---|---|---|
| FR-01 block size follows page size | 2, 6 | P1, BR-01, BR-02 |
| FR-02 applies at grid creation | 6 | BR-03 (L2) |
| FR-03 re-applies at runtime | 7 | BR-04 (L3) |
| FR-04 one round of requests | 7 | BR-12 (L3), BR-13 (L4) |
| FR-05 retain current page only | 2, 6 | P4, BR-05, BR-06, BR-14 (L4) |
| FR-06 `onPageSizeChanged` | 5, 7 | BR-19, BR-23, BR-24 |
| FR-07 `onPageChanged` | 5, 7 | BR-20, BR-21, BR-23 |
| FR-08 inert for client-side | 2, 6 | P3, BR-07 |
| FR-09 infinite row model parity | 2 | P1 with `rowModelType: 'infinite'` |
| FR-12 dev warning | 8 | BR-25…BR-28 |

FR-10 and FR-11 belong to Unit 2 and are out of scope here.

---

## 6. Scope Summary

| Metric | Value |
|---|---|
| Numbered steps | 12 |
| Files to CREATE | 3 — `paginationSync.ts`, `paginationSync.test.ts`, `code/code-summary.md` |
| Files to MODIFY | 8 — `DataGrid.tsx`, `types.ts`, `DataGrid.test.tsx`, `DataGridServerSide.stories.tsx`, `package.json`, `package-lock.json`, `CHANGELOG.md`, possibly `index.ts` / `README.md` |
| Files outside this repo | **None.** Unit 2 handles LP.Invoices. |
| Business rules to satisfy | 31 (BR-01…BR-31) |
| Properties to prove | 5 (P1…P5), 100+ runs each |
| New production logic | One pure function plus its wiring. The bulk of the work is tests. |

---

## Execution Record — 2026-08-03

All 12 steps executed. Deviations, evidence and caveats recorded in
`construction/datagrid-pagination-sync-library/code/code-summary.md`.

**Deviations from this plan** (each with its reason in the code summary):
1. Pagination tests placed in a new `DataGridPagination.test.tsx` rather than folded into `DataGrid.test.tsx`
2. Story path in Step 10 corrected — the real file is under `DataGrid/`, not `molecules/`
3. Seven properties implemented instead of five (P6 input-not-mutated, P7 no-unrelated-option-altered added)
4. A handler-level BR-12 test was written and deleted for asserting against its own mock

**Step 9 feasibility question — resolved**: `getRows` does fire under jsdom, first request `0-20`.
The L1–L4 fallback was not needed; end-to-end request counts are asserted by automated tests.

**Verification**: type check clean, 76/76 tests pass, build succeeds, new props present in the
built `.d.ts` surface.
