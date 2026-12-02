# Code Generation Plan — `datagrid-charts-extras`

**Single source of truth for Code Generation of this unit.**

| Item | Value |
|---|---|
| Unit | `datagrid-charts-extras` — FR-08, 09, 11, 12, 13, 15 |
| Design | `aidlc-docs/construction/datagrid-charts-extras/functional-design/` (BR-50..BR-90, E8..E13, P7..P10) |
| Depends on | `datagrid-charts-core` (approved) — extends `charts/` and `DataGridChartsConfig` additively |
| Code location | `src/components/molecules/DataGrid/` (brownfield, modify in place), `package.json`, `CHANGELOG.md` |
| Data / API / DB | None |

## Steps

### Business logic
- [x] **Step 1** — `charts/chartTypes.ts`: group and type labels (E10). *(FR-08)*
- [x] **Step 2** — Create `charts/chartAllRows.ts`: pure `buildChartAllRowsMenu(allowed)` + `buildChartAllRowsItem(api, allowed)` (columns filter, disabled rule, `createRangeChart` action). *(FR-08; BR-52..BR-55)*
- [x] **Step 3** — Create `charts/chartTheme.ts`: `LP_GRID_CHART_THEME` from `LP_CHART_THEME`. *(FR-13; BR-65)*
- [x] **Step 4** — `charts/resolveChartOptions.ts`: `chartAllRows` (default on), signature suffix, menu insertion, `chartThemes` / `customChartThemes`. *(FR-08, FR-13; BR-50, BR-51, BR-66)*
- [x] **Step 5** — Create `charts/selectionAggregation.ts`: pure `resolveSelectionAggregation(flag)`. *(FR-11; BR-70..BR-73)*
- [x] **Step 6** — Tests: update `resolveChartOptions.test.ts` (menu with/without Chart All Rows, themes, signatures); create `chartAllRows.test.ts` (P7, P8, P9 + labels for every id, disabled rule, action args with a fake API) and `selectionAggregation.test.ts`; add P10 to the resolver properties. *(PBT-02, 03, 07, 08)*

### Component integration
- [x] **Step 7** — `types.ts`: `chartAllRows` on `DataGridChartsConfig`; `selectionAggregation` prop with JSDoc. *(E8, E9)*
- [x] **Step 8** — `DataGrid.tsx`: aggregation wiring, combined key (BR-80), combined de-duplicated modules (BR-81), spread order, prop-override warning for aggregation. *(FR-11; BR-72..BR-75)*
- [x] **Step 9** — `DataGridCharts.test.tsx`: Chart All Rows item present / absent / disabled; LP theme only; aggregation alone (status bar, cell selection, no context menu, no loading state); aggregation + charts; consumer `statusBar` wins; toggling aggregation recreates the grid. *(FR-08, 11, 13)*

### Stories, docs, release
- [x] **Step 10** — `DataGridCharts.stories.tsx`: add `ChartAllRowsOff`, `SelectionAggregation`, `ChartsWithSelectionAggregation`; update the docs table. *(FR-15)*
- [x] **Step 11** — `package.json` `0.2.6` → `0.3.0` (0.2.6 was released on main during this feature); `CHANGELOG.md` entry for both units (features, behaviour notes, bundle impact, open gates). *(NFR-08; BR-90)*

### Verification and summary
- [x] **Step 12** — `npx tsc --noEmit`, `npm test` (twice), `npm run build`; re-check the charts chunk has no static importers; record sizes; grep added lines for TODO / FIXME / console.log / placeholder / stub.
- [x] **Step 13** — Write `aidlc-docs/construction/datagrid-charts-extras/code/code-summary.md`.

## FR traceability

| FR | Steps |
|---|---|
| FR-08 Chart all rows | 1, 2, 4, 6, 9, 10 |
| FR-09 Chart window panels / aggregation | Built-in; verified manually in step 10 stories |
| FR-11 Selection aggregation | 5, 6, 7, 8, 9, 10 |
| FR-12 Image export | Built-in; verified manually in step 10 stories |
| FR-13 LP theme | 3, 4, 6, 9 |
| FR-15 Docs and stories | 7, 10, 11 |
