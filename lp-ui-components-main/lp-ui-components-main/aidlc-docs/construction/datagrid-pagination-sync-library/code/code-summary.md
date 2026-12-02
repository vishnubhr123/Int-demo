# Code Summary — Unit 1: `datagrid-pagination-sync-library`

**Completed**: 2026-08-03
**Version**: `0.1.39` → `0.2.0`
**Plan**: `construction/plans/datagrid-pagination-sync-library-code-generation-plan.md` — all 12 steps complete

---

## Files

### Created
| Path | Purpose |
|---|---|
| `src/components/molecules/DataGrid/paginationSync.ts` | Pure resolver. No React import, so its rules are testable without a DOM. |
| `src/components/molecules/DataGrid/paginationSync.test.ts` | 28 tests — example-based plus 7 fast-check properties |
| `src/components/molecules/DataGrid/DataGridPagination.test.tsx` | 13 tests asserting request counts through a real grid |

### Modified
| Path | Change |
|---|---|
| `src/components/molecules/DataGrid/DataGrid.tsx` | Resolver applied at creation; runtime pagination handler; 4 refs; dev warnings; spread-order fix |
| `src/components/molecules/DataGrid/types.ts` | `onPageSizeChanged`, `onPageChanged` with JSDoc |
| `src/components/molecules/DataGrid/DataGridServerSide.stories.tsx` | Story 8 — request log |
| `package.json` | `fast-check@4.9.0` pinned exact; version `0.2.0` |
| `package-lock.json` | Lock updated |
| `CHANGELOG.md` | `0.2.0` section: Fixed / Added / Changed |

No duplicate files created; verified with a `find` for `*_new*`, `*_modified*` and `*copy*`.
`index.ts` needed no change — the new props ride on `DataGridProps`, which it already exports.

---

## Verification

| Check | Result |
|---|---|
| Type check (`tsc --noEmit`) | **Clean** |
| Test suite (`vitest --run`) | **76 passed / 76** |
| Existing DataGrid suites | **Pass unmodified** — BR-31, NFR-02 |
| Build (`npm run build`) | **Success** — modules, dts stubs, IIFE bundle |
| New props in built types | **Present** in `dist/components/molecules/DataGrid/types.d.ts`, re-exported via `dist/DataGrid.d.ts` |
| `fast-check` placement | `devDependencies` only — cannot reach the published bundle |
| `npm audit` | 3 findings, all pre-existing toolchain transitives (`brace-expansion`, `esbuild`, `postcss`). `fast-check` introduced none. |

### Defect evidence — measured, not asserted by hope

Request ranges captured from a real grid in jsdom:

| Defect | Configuration | Result |
|---|---|---|
| **D1** | page size 20, stale `cacheBlockSize: 10` | `['0-20']` — **1 request**, was 2 |
| **D1** | page size 50 via `initialState` only | `['0-50']` — **1 request** |
| **D2** | page size 50, navigate to page 2 | `['0-50', '50-100']` — one block per page |
| **D3** | change size 20 → 50 | **1 additional request**, `refreshServerSide` called **0 times** |
| **D4** | navigate to page index 3 | `onPageChanged(3)` — 0-based, from the grid rather than derived |

---

## Feasibility question from the plan — resolved favourably

The plan flagged that request-count assertions might be unprovable under jsdom, since AG Grid's
server-side model fetches only what fills the viewport and jsdom reports zero-height elements. A
throwaway probe settled it: `getRows` **does** fire, and the first request was `startRow: 0,
endRow: 20` — exactly the aligned block.

The planned L1–L4 fallback was therefore **not needed**. End-to-end counts are asserted in
`DataGridPagination.test.tsx`, so BR-13 and BR-14 are covered by automated tests rather than
resting on manual verification alone.

One probe caveat worth recording: a datasource that returns fewer rows than requested makes AG Grid
re-request indefinitely — the first probe logged 54 calls before the datasource was corrected to
honour `endRow - startRow`. Not a product bug, but a trap for anyone writing similar tests.

---

## Bug found by a property test

`P5` (totality) failed on the first run. `fc.anything()` generated `null`, and the resolver threw
`TypeError: Cannot read properties of null (reading 'rowModelType')`. Every example-based test had
passed.

The type signature says the input cannot be null and `DataGrid` always passes a real object, so this
was unreachable in practice — but a resolver that throws can take a grid down, and the guard costs
one line. Fixed by treating a missing options object as the client-side path.

This is the concrete payoff for enabling the PBT extension: 24 example-based tests missed it.

---

## Deviations from the plan

| Plan said | Actually done | Why |
|---|---|---|
| Extend `DataGrid.test.tsx` with pagination tests | Created `DataGridPagination.test.tsx` | 13 tests with their own datasource and warning-spy helpers; folding them into the general file would have buried them. Existing file untouched, which also keeps BR-31 evidence clean. |
| Story path `src/components/molecules/DataGridServerSide.stories.tsx` | `src/components/molecules/DataGrid/DataGridServerSide.stories.tsx` | Plan had the path wrong; corrected to the real location. |
| 5 properties (P1–P5) | 7 (P1–P7) | P6 (input never mutated) and P7 (no unrelated option altered) make BR-10 and BR-11 checkable rather than review-only. |
| Handler-level test for BR-12 | Deleted | It asserted against its own mock and would have passed regardless of the component. BR-12 is proven properly in the D3 test, which spies the real grid API. The plan explicitly forbade tests that pass without asserting anything. |

---

## Open items and honest caveats

**Test flakiness — pre-existing, not introduced.** One full-suite run out of six reported 4
failures; the snippet pointed at `DataGridColumnState.test.tsx` line 25, an existing
timing-sensitive suite, during a run where `tsc` competed for CPU. Not reproducible in five
subsequent runs. The new pagination tests passed 3/3 in isolation and in every suite run.

That said, `DataGridPagination.test.tsx` does use fixed `setTimeout` waits of 300–400 ms. They are
legitimate — proving *no further* request arrives requires waiting — but they are a latent
flakiness source under heavy CI load. If it ever bites, raise the settle window rather than
weakening the assertions.

**`maxBlocksInCache` is the least reversible decision here.** It is an `@initial` AG Grid option, so
changing the one-page retention choice later needs a library release, not a consumer hotfix.

**BR-27 (no warnings in production) is not covered by an automated test.** The guard is
`import.meta.env.DEV`, which Vite replaces at build time; asserting the production branch would mean
building twice inside a test. Verified by inspection instead, and recorded here rather than claimed
as tested.

---

## Compliance

**PBT**: PBT-01 properties documented in functional design and implemented. PBT-02 N/A (no
round-trip pair). PBT-03, PBT-04, PBT-07, PBT-08, PBT-10 satisfied — 7 properties at 100 runs each,
tagged `// Feature: datagrid-pagination-sync, Property {N}: {title}` per `testing-standards.md`,
shrinking left enabled, running inside `npm test` so CI picks them up. PBT-05 N/A (no oracle).
PBT-06 N/A (resolver is pure). PBT-09 satisfied — `fast-check` pinned.

**Security**: SECURITY-03 — warnings carry option names and integers only, no row data.
SECURITY-05 — page sizes validated as positive integers before use, with safe fall-through.
SECURITY-10 — `fast-check` pinned exactly, lock file committed, no new vulnerabilities.
SECURITY-15 — resolver is total; the `paginationGetPageSize` baseline read is wrapped for grids
without the pagination module. Remaining rules N/A for a browser component library.

---

## What Unit 2 can now rely on

- `cacheBlockSize` and `maxBlocksInCache` are grid-controlled when paginated — consumers should delete theirs
- `onPageSizeChanged(pageSize)` replaces the hand-rolled `onPaginationChanged` guard
- `onPageChanged(page)` is **0-based**; consumer APIs that are 1-based must add 1 at the boundary
- A consumer-supplied `onPaginationChanged` still runs, so migration can be done screen by screen
- **`0.2.0` must be published and installed before consumer wiring is removed**, or `cacheBlockSize`
  falls back to AG Grid's default of 100
