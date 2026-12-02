# Code Summary — `datagrid-charts-extras`

**Date**: 2026-10-08 · **FRs**: FR-08, 09, 11, 12, 13, 15 · **Version**: `0.2.6` → **`0.3.0`**

## Files

**Created**
- `DataGrid/charts/chartAllRows.ts` — `buildChartAllRowsMenu` (pure), `getChartableColumnIds`, `buildChartAllRowsItem`
- `DataGrid/charts/chartTheme.ts` — `LP_GRID_CHART_THEME` (`lp`, based on `ag-default` + `LP_CHART_THEME`)
- `DataGrid/charts/selectionAggregation.ts` — `resolveSelectionAggregation`
- `DataGrid/charts/chartAllRows.test.ts` — labels, menu structure, columns filter, disabled rule, action args; P7, P8, P9
- `DataGrid/charts/selectionAggregation.test.ts` — example + property test

**Modified**
- `DataGrid/charts/chartTypes.ts` — group and type labels (E10)
- `DataGrid/charts/resolveChartOptions.ts` — `chartAllRows`, signature suffix, per-right-click menu, LP-only themes
- `DataGrid/charts/resolveChartOptions.test.ts` — menu with/without Chart All Rows, BR-51, themes, signature; P10
- `DataGrid/charts/index.ts` — new internal exports
- `DataGrid/types.ts` — `chartAllRows`, `selectionAggregation`
- `DataGrid/DataGrid.tsx` — aggregation, `cellSelectionOn`, combined key and de-duplicated modules, spread order, `data-cell-selection`
- `DataGrid/DataGrid.styles.ts` — focus ring keyed on `data-cell-selection`
- `DataGrid/DataGridCharts.test.tsx` — 9 new tests (Chart All Rows, filters, disabled, theme, aggregation ×5)
- `DataGrid/DataGridCharts.stories.tsx` — `ChartAllRowsOff`, `SelectionAggregation`, `ChartsWithSelectionAggregation`; docs table
- `package.json`, `package-lock.json` — `0.3.0`
- `CHANGELOG.md` — `[0.3.0]` entry covering both units

## Verification

| Check | Result |
|---|---|
| `npx tsc --noEmit` | clean |
| `npm test` (two consecutive runs) | 19 files, **231 / 231 passed** both runs |
| `npm run build` | succeeded; no `INEFFECTIVE_DYNAMIC_IMPORT` |
| Charts chunk | `main.esm-C_0vCnha.js` (has `AgChartsEnterpriseModule`): no static importers, one dynamic importer (DataGrid chunk) |
| Public types | `dist/components/molecules/DataGrid/types.d.ts` contains `chartAllRows?` and `selectionAggregation?` |
| Added-lines grep (TODO/FIXME/XXX/HACK/console.log/NotImplemented/placeholder/stub) | clean |

## Bundle (ES build)

| Chunk | Before feature | After Unit 2 |
|---|---|---|
| DataGrid chunk | 1,970.74 kB / 495.96 kB gzip | 2,391.78 kB / 594.83 kB gzip (**≈ +100 kB gzip**) |
| Lazy charts chunk | — | 2,770.16 kB / 693.36 kB gzip |

The "before" figure was measured on the pre-feature source; `0.2.6` was merged into the branch mid-feature, so a small
part of the difference may come from it.

## FR status

| FR | Status |
|---|---|
| FR-08 Chart All Rows | Done — unit + integration tests, including filtered rows |
| FR-09 Chart window panels / category aggregation | AG Grid built-in, not suppressed — **manual check** in stories |
| FR-11 Selection aggregation | Done — unit + integration tests |
| FR-12 Image download | AG Grid built-in — **manual check** in stories |
| FR-13 LP theme | Done — options tested; **visual check** in stories |
| FR-15 Docs and stories | Done — JSDoc, stories, CHANGELOG |

## Open gates (carried to Build and Test, block the `0.3.0` release)

- G-1 Chart window, panels and menu styled inside `<lp-data-grid>` — UNVERIFIED
- G-2 No license warning / watermark with the key set — UNVERIFIED
- Angular 6 loads the lazy chunk — UNVERIFIED
