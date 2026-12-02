# Business Rules — `datagrid-charts-core`

## Configuration and validation

| ID | Rule | FR |
|---|---|---|
| BR-01 | `charts` absent, `false`, `null` or `undefined` → status `off`. The grid renders through the exact pre-feature path: no `modules` prop, no chart options, no context menu, existing `suppressCellFocus` / `enableCellTextSelection` behaviour | FR-01, NFR-01 |
| BR-02 | `charts: true` or an object without `chartTypes` → status `on` with every allowlisted chart type | FR-01, FR-02, Q11 |
| BR-03 | `chartTypes` entries are normalised (aliases → canonical), de-duplicated, and returned in allowlist order | FR-02 |
| BR-04 | An entry not in the allowlist (unknown string, number, null, object) is dropped and reported as `unknown-chart-type` | FR-02, NFR-11 |
| BR-05 | `chartTypes` given but nothing valid remains (including `[]`) → status `off`, issue `no-valid-chart-types` | FR-02 |
| BR-06 | `charts` of any other type (string, number, array), or `chartTypes` that is not an array → status `off`, issue `invalid-config` (fail closed) | NFR-11, SECURITY-15 |
| BR-07 | Logging: `unknown-chart-type` → `console.warn` in development only. `invalid-config` and `no-valid-chart-types` → `console.error` in every environment, because the grid silently losing charts would otherwise look like "no feature" | FR-02, seam-contract |
| BR-08 | The resolver is pure: same input → same output; it never reads globals, logs or mutates input | NFR-06, NFR-07 |

## Grid options and precedence

| ID | Rule | FR |
|---|---|---|
| BR-10 | When `on`, the resolver's `ChartGridOptions` (E6) are applied to `AgGridReact` before the `gridOptions` spread, so any key in `gridOptions` wins | FR-05 |
| BR-11 | When `on`, the `suppressCellFocus` and `enableCellTextSelection` props are overridden. If the consumer explicitly passed `suppressCellFocus={true}` or `enableCellTextSelection={true}`, a development warning names the overridden prop | FR-06 |
| BR-12 | **Revised 2026-10-09.** Every chart type allowed → no `chartToolPanelsDef`; AG Grid's own Chart Range menu and chart picker are used untouched (all 12 groups, matching the product design). Restricted set → `chartGroupsDef` with only non-empty groups limits the chart window picker, and the Chart Range menu item is LP's own (same layout), because AG Grid 36 drops the Line and Funnel submenus when `chartGroupsDef` is set (their group key equals their first chart type's key in AG Grid's menu lookup) | FR-02, FR-07 |
| BR-13 | The context menu is exactly Copy, Copy with Headers, separator, Chart Range, Export. A consumer `gridOptions.getContextMenuItems` replaces it entirely | FR-07, FR-05 |
| BR-14 | Charts are built from the grid's displayed rows, so active filters apply and linked charts update when filters change (AG Grid built-in; verified, not re-implemented) | FR-10 |

## Module loading

| ID | Rule | FR |
|---|---|---|
| BR-20 | Chart modules are passed only through the `modules` prop of the chart grid. `ModuleRegistry.registerModules` is not changed | FR-03 |
| BR-21 | The `DataGrid` entry contains no static import of `ag-charts-enterprise`; the loader uses a dynamic `import()` | FR-04, NFR-01 |
| BR-22 | One import promise is shared by all grids on the page. Once `ready`, later chart grids receive the modules synchronously and skip the loading state | FR-04, NFR-02 |
| BR-23 | While `loading`, the grid area shows the loading state at the grid's height and width; no `AgGridReact` is created (Q1 = A) | FR-04 |
| BR-24 | On failure: loader state `failed`; the grid renders as a plain grid (status treated as `off`) with its data; `console.error` with the error; `onChartsError(error)` if provided. No unhandled promise rejection. The next mount retries | FR-04, NFR-10 |
| BR-25 | If the component unmounts while loading, the resolved promise does not set state on the unmounted component | NFR-10 |

## Runtime changes

| ID | Rule | FR |
|---|---|---|
| BR-30 | The grid is recreated when the resolver `signature` changes (off → on, on → off, different allowed set). Order or duplicates in `chartTypes` do not change the signature (Q2 = A) | FR-01, FR-02 |
| BR-31 | On recreation, DataGrid's per-grid refs (API ref, column-state baselines, pagination baselines, `gridReady`) are reset, so the new grid is treated as a fresh grid. The consumer's `onGridReady` receives the new API | FR-01 |
| BR-32 | A re-render with an equal signature never recreates the grid, even if `charts` is a new inline object each render | FR-01 |

## Web Component

| ID | Rule | FR |
|---|---|---|
| BR-40 | `<lp-data-grid>` accepts `charts` through `config` only; no new HTML attribute (Q3 = A) | FR-14 |
| BR-41 | `onChartsError` is wrapped like the other callbacks: the element dispatches a `charts-error` CustomEvent (`detail: { error }`, `bubbles`, `composed`) and then calls the user callback | FR-14 |
| BR-42 | The chart window, its tool panels and the context menu render inside the shadow root (AG Grid's default popup parent is the grid element) and are styled there | FR-14 |
| BR-43 | *Added 2026-10-09.* On chart grids, a `mousedown` on `<html>` (empty page area below `<body>`) closes the right-click menu via `api.hidePopupMenu()` — AG Grid otherwise treats `<html>` as part of a popup and keeps the menu open | FR-07 |
| BR-44 | *Added 2026-10-09.* `<lp-data-grid>` keeps the in-shadow target of pointer/mouse/touch-down events readable **after** dispatch (AG Grid reads it to start a range drag); during dispatch the native, re-targeted value is unchanged so outside-click handling still works | FR-06, FR-14 |

## Verification gates carried from the spike (Q4 = A)

| Gate | Status | Must pass before |
|---|---|---|
| G-1 Chart window, panels and menu styled inside `<lp-data-grid>` | UNVERIFIED | Code Generation approval |
| G-2 No license warning / watermark with the key set (enterprise-only chart) | UNVERIFIED | Code Generation approval |
