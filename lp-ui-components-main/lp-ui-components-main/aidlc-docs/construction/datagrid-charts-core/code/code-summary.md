# Code Summary — `datagrid-charts-core`

**Date**: 2026-10-08 · **FRs**: FR-01, 02, 03, 04, 05, 06, 07, 10, 14 · **Version**: unchanged (`0.3.0` bump in Unit 2)

## Files

**Created**
- `src/components/molecules/DataGrid/charts/chartTypes.ts` — allowlist (12 groups, 35 ids), aliases, `chartGroupsDef` builder
- `src/components/molecules/DataGrid/charts/resolveChartOptions.ts` — pure resolver (BR-01..BR-08, BR-10, BR-13)
- `src/components/molecules/DataGrid/charts/loadChartModules.ts` — page-wide lazy loader (BR-20..BR-24)
- `src/components/molecules/DataGrid/charts/index.ts` — internal barrel
- `src/components/molecules/DataGrid/charts/chartTypes.arbitraries.ts` — shared fast-check generators (PBT-07)
- `src/components/molecules/DataGrid/charts/resolveChartOptions.test.ts` — 17 example + 6 property tests (P1–P6)
- `src/components/molecules/DataGrid/charts/loadChartModules.test.ts` — 5 tests (shared promise, failure + retry, real import)
- `src/components/molecules/DataGrid/DataGridCharts.test.tsx` — 15 jsdom integration tests
- `src/components/molecules/DataGrid/DataGridWebComponentCharts.test.ts` — 2 Web Component tests
- `src/components/molecules/DataGrid/DataGridCharts.stories.tsx` — Plain grid, All chart types, Restricted (Facilities), License check

**Modified**
- `DataGrid/types.ts` — `DataGridChartType`, `DataGridChartsConfig`, `charts`, `onChartsError`
- `DataGrid/DataGrid.tsx` — resolve/memoise, loader effect, loading state, `key`, per-grid `modules`, option merge before `gridOptions`, prop overrides + dev warning, reset on recreate, `data-charts` marker
- `DataGrid/DataGrid.styles.ts` — loading state; visible focus ring on chart grids (NFR-05)
- `DataGrid/DataGridWebComponent.ts` — `charts-error` event, JSDoc
- `DataGrid/DataGridWebComponent.stories.tsx` — `WithCharts` story
- `DataGrid/index.ts` — exports `DataGridChartType`, `DataGridChartsConfig`

**Deleted**: `DataGrid/__spike__/` (throwaway spike story + test)

## Verification

| Check | Command | Result |
|---|---|---|
| Types | `npx tsc --noEmit` | clean |
| Unit + property + integration | `npm test` (run twice) | 17 files, **202 / 202 passed** both runs |
| Build | `npm run build` | succeeded; no `INEFFECTIVE_DYNAMIC_IMPORT` warning |
| No static charts import | scanned `dist/*.js` | `main.esm-C_0vCnha.js` (contains `AgChartsEnterpriseModule`) has **no static importers**; only `import("./main.esm-C_0vCnha.js")` from the DataGrid chunk |
| Public types shipped | `dist/components/molecules/DataGrid/{index,types}.d.ts` | contain `DataGridChartsConfig` |
| Stub grep (added lines) | TODO / FIXME / console.log / NotImplemented / placeholder / stub | clean (one false positive: `autodocs`) |

## Measured bundle impact (ES build)

| Chunk | Before | After |
|---|---|---|
| DataGrid chunk (every DataGrid consumer) | 1,970.74 kB / 495.96 kB gzip | 2,374.41 kB / 590.53 kB gzip (**+404 kB / +95 kB gzip**) |
| Lazy charts chunk (only chart grids) | — | 2,770.16 kB / 693.36 kB gzip |

The +95 kB gzip on the main chunk is AG Grid's own grid-side chart, cell-selection, context-menu and clipboard code.
`ag-grid-enterprise` ships as one module that DataGrid already imports statically, so those modules cannot be split
out (Rollup reported the dynamic import of it as ineffective; it now imports them statically). `ag-charts-enterprise`,
the larger part, is lazy as required (NFR-01, BR-21). The IIFE `lp-ui-common.global.js` inlines everything; no
consumer uses it (Q18a = C).

## Gates

| Gate | Status |
|---|---|
| G-1 Chart window, panels and menu styled inside `<lp-data-grid>` | **UNVERIFIED** — check `Molecules/DataGrid/Web Component → With Charts` |
| G-2 No license warning / watermark with the key set | **UNVERIFIED** — check `Molecules/DataGrid/Charts → License Check` with `VITE_AG_GRID_LICENSE_KEY` in `.env` |
| Angular 6 loads the lazy chunk | **UNVERIFIED** — Build and Test (NFR-03) |

## Known limitations / notes

- Pre-existing timing flakiness: under full parallel load, existing tests in `DataGridSideBar`, `DataGridPagination`,
  `DataGridColumnState`, `DataGridColumnPreservation`, `DataGridDefaultColDefStability` fail intermittently. Reproduced
  with the charts changes stashed (6 failures in 1 of 3 baseline runs), so not caused by this unit. New chart tests use
  a 10 s `waitFor` timeout and preload the modules to avoid the same problem.
- No load-failure story: the loader is a page-wide singleton, so a story cannot force a failure without affecting the
  others. Covered by `DataGridCharts.test.tsx` and `DataGridWebComponentCharts.test.ts`.
- Pre-existing, out of scope: a consumer `gridOptions.onGridReady` replaces DataGrid's own `onGridReady` (spread order).
- FR-10 (charts follow filters) is AG Grid behaviour; verify manually in the stories by filtering a column with a chart open.
