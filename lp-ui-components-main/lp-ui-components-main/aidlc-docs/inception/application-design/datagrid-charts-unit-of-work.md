# Units of Work — DataGrid Integrated Charts

**Requirements**: `aidlc-docs/inception/requirements/datagrid-charts-requirements.md`
**Plan**: `aidlc-docs/inception/plans/datagrid-charts-unit-of-work-plan.md` (+ clarification file)
**Decomposition**: Option A′ — 2 units, React and Web Component delivered together
**Repository**: `lp-ui-components` only · **Bounded context**: `design-system-library` · **Layers**: `UI`

---

## Unit 1 — `datagrid-charts-core`

| Field | Value |
|---|---|
| `unitType` | Vertical_Slice |
| FRs | FR-01, FR-02, FR-03, FR-04, FR-05, FR-06, FR-07, FR-10, FR-14 (**9** — soft warning acknowledged) |
| Personas | `persona:ui-consumer-developer`, `persona:grid-end-user` |
| Starts with | Technical spike (timeboxed, throwaway): chart window inside `<lp-data-grid>` Shadow DOM + license check |

**Delivers (user-visible)**: on a grid with `charts` set, users select a range of cells, right-click → Chart Range →
pick from the grid's allowed chart types, and a chart opens built from the selection and honouring filters. Works in
React and in `<lp-data-grid>` (Angular 6). Grids without `charts` behave exactly as today.

**Responsibilities**
- `charts` prop and exported types; allowlist validation of chart type ids (FR-01, FR-02, NFR-11)
- Pure resolver: `charts` config → AG Grid options (`enableCharts`, `cellSelection`, `suppressCellFocus`,
  `enableCellTextSelection`, `chartToolPanelsDef.settingsPanel.chartGroupsDef`), with `gridOptions` taking precedence (FR-05)
- Lazy loader for `ag-charts-enterprise` + IntegratedCharts / CellSelection / ContextMenu / Clipboard modules, cached
  per page, fail-safe with `onChartsError` (FR-04, NFR-10)
- Per-grid `modules` on `AgGridReact`; global `ModuleRegistry` untouched (FR-03)
- AG Grid default context menu with Chart Range (FR-06, FR-07)
- `<lp-data-grid>` `config.charts` pass-through and chart-window / menu styling in Shadow DOM (FR-14)
- Unit + property tests for the resolver; stories: plain grid, charts enabled, restricted types, Web Component

**Done when**: quality gates for plain-grid parity, allowlist, filters, Shadow DOM styling and license pass; existing
suite green; `dist/DataGrid.js` has no static `ag-charts-enterprise` import.

---

## Unit 2 — `datagrid-charts-extras`

| Field | Value |
|---|---|
| `unitType` | Vertical_Slice |
| FRs | FR-08, FR-09, FR-11, FR-12, FR-13, FR-15 (**6**) |
| Personas | `persona:grid-end-user`, `persona:ui-consumer-developer` |
| Depends on | Unit 1 (build-time, same repo) |

**Delivers (user-visible)**: right-click → Chart all rows (all displayed, loaded rows; allowed types only); chart window
Settings / Data / Format panels with category aggregation; chart image download; LP chart theme as the only theme;
opt-in status bar with Sum / Average / Count / Min / Max of selected cells; complete Storybook catalogue and JSDoc.

**Responsibilities**
- Custom "Chart all rows" menu item via `api.createRangeChart` (FR-08)
- Chart tool panel and toolbar configuration (FR-09, FR-12)
- LP custom chart theme from `LP_CHART_THEME` (FR-13)
- Status bar aggregation option, with StatusBar module added to the lazy set (FR-11)
- Stories for each, CHANGELOG, version `0.3.0` (FR-15, NFR-08)

---

## Code Organization

```
src/components/molecules/DataGrid/
  charts/
    chartTypes.ts          allowlist of AG Grid ChartType ids + chartGroupsDef mapping
    resolveChartOptions.ts pure resolver (config -> AG Grid options)
    loadChartModules.ts    lazy loader, cached, fail-safe
    chartAllRows.ts        "Chart all rows" menu item          (Unit 2)
    chartTheme.ts          LP custom chart theme               (Unit 2)
    *.test.ts              example + property tests
  DataGrid.tsx             wires resolver output, modules, loading gate
  DataGridWebComponent.ts  config.charts pass-through, popup styles
  types.ts                 DataGridChartsConfig and related types
```

Exact file names are confirmed in Functional Design.
