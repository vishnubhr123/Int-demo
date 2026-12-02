# Business Rules — `datagrid-charts-extras`

Numbering continues from `datagrid-charts-core` (BR-01..BR-42).

## Chart all rows (FR-08)

| ID | Rule |
|---|---|
| BR-50 | **Revised 2026-10-09 (user):** by default the chart-grid menu is the product design's: Copy, Copy with Headers, separator, Chart Range, Export (BR-13). With `chartAllRows: true`, **Chart All Rows** is added between Chart Range and Export |
| BR-51 | **Revised 2026-10-09 (user):** opt-in — only `chartAllRows === true` shows the item; any other value means off. It never turns charts on by itself |
| BR-52 | The Chart All Rows submenu mirrors Chart Range: same groups, same order, only the grid's allowed chart types (Q1 = A) |
| BR-53 | Choosing a type calls `api.createRangeChart({ chartType, cellRange: { columns } })` with no row bounds, so every displayed row is charted — after filters and sorting, and on server-side grids the rows loaded in the browser |
| BR-54 | `columns` = the grid's displayed columns, excluding AG Grid's own generated columns (selection checkbox, row numbers, auto-group — ids starting `ag-Grid-`). AG Grid decides which are categories and which are series |
| BR-55 | The item is shown but disabled when the grid displays no rows, or when no chartable column is displayed |
| BR-56 | A consumer `gridOptions.getContextMenuItems` still replaces the whole menu (BR-13, FR-05) |

## Chart window and export (FR-09, FR-12)

| ID | Rule |
|---|---|
| BR-60 | The Settings, Data and Format panels are not suppressed; category aggregation and image download are AG Grid built-ins and are not re-implemented |

## LP chart theme (FR-13)

| ID | Rule |
|---|---|
| BR-65 | Chart grids register one custom theme, `lp`, built on `ag-default` with the LP palette (`LP_CHART_PALETTE_FILLS` / `STROKES`) and LP text/axis overrides from `LP_CHART_THEME` |
| BR-66 | `chartThemes: ['lp']` — the theme picker offers only the LP theme. `gridOptions.chartThemes` / `customChartThemes` / `chartThemeOverrides` still win (FR-05) |

## Selection aggregation (FR-11)

| ID | Rule |
|---|---|
| BR-70 | `selectionAggregation` is its own `DataGridProps` boolean, independent of `charts` (Q2 = B). Only `true` turns it on |
| BR-71 | When on, a status bar below the grid shows AG Grid's aggregation panel (`agAggregationComponent`, right-aligned): Sum, Average, Count, Min, Max of the selected cells. Numeric aggregates appear only for numeric selections (AG Grid behaviour) |
| BR-72 | It needs cell selection, so it turns on `cellSelection`, cell focus and turns off in-cell text selection, with the same prop-override warning as charts (BR-11) |
| BR-73 | Its modules (`CellSelectionModule`, `StatusBarModule`, `ClipboardModule`) come from `ag-grid-enterprise`, which DataGrid already bundles, so they are passed synchronously — no lazy load and no loading state when charts are off |
| BR-74 | It adds no context menu on its own (grids without charts keep the browser menu) |
| BR-75 | A consumer `gridOptions.statusBar` wins |

## Grid identity

| ID | Rule |
|---|---|
| BR-80 | The AG Grid instance key combines the charts signature (which now includes the all-rows flag) and the aggregation flag; changing either recreates the grid (extends BR-30/BR-31) |
| BR-81 | Per-grid `modules` = chart modules (when charts are on and loaded) ∪ aggregation modules (when on), de-duplicated |

## Release (NFR-08)

| ID | Rule |
|---|---|
| BR-90 | `package.json` version `0.2.2` → `0.3.0`; `CHANGELOG.md` entry covering both units, including the behaviour notes (text selection off on chart grids, bundle impact) |
