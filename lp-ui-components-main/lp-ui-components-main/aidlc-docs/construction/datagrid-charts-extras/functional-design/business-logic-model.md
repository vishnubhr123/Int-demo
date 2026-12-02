# Business Logic Model — `datagrid-charts-extras`

## 1. Resolver changes — `resolveChartOptions(charts)`

After step 9 of the core resolver:

10. `chartAllRows = config.chartAllRows !== false` (BR-51).
11. `signature = 'charts:' + ids.join(',') + (chartAllRows ? '|all-rows' : '')`.
12. `getContextMenuItems(params)` returns the core list, inserting `buildChartAllRowsItem(params.api, ids)` after
    `chartRange` when `chartAllRows` is on (BR-50).
13. `chartThemes: ['lp']`, `customChartThemes: { lp: LP_GRID_CHART_THEME }` (BR-65, BR-66).

## 2. Chart All Rows item — `buildChartAllRowsItem(api, allowed)`

1. `columns = api.getAllDisplayedColumns().map(c => c.getColId()).filter(id => !id.startsWith('ag-Grid-'))` (BR-54).
2. `disabled = api.getDisplayedRowCount() === 0 || columns.length === 0` (BR-55).
3. `subMenu` = for each group in `CHART_GROUPS` order with at least one allowed id → `{ name: groupLabel, subMenu:
   allowed ids in that group → { name: typeLabel, action: () => api.createRangeChart({ chartType: id, cellRange:
   { columns } }) } }` (BR-52, BR-53).
4. Returns `{ name: 'Chart All Rows', icon: <AG chart icon>, disabled, subMenu }`.

The menu-structure part (step 3 without the action) is a pure function `buildChartAllRowsMenu(allowed)` so it can be
property-tested; the API calls are injected.

## 3. Selection aggregation — `resolveSelectionAggregation(flag)`

`flag === true` → `{ on: true, modules: [CellSelectionModule, StatusBarModule, ClipboardModule], gridOptions: E13 }`,
otherwise `{ on: false }`. Pure.

## 4. DataGrid integration

- `aggregation = resolveSelectionAggregation(selectionAggregation)`.
- `gridKey = (chartsOn ? chartsSignature : 'charts:off') + (aggregation.on ? '|agg' : '')` (BR-80).
- `modules = dedupe([...(chartsOn ? chartModules : []), ...(aggregation.on ? aggregation.modules : [])])` (BR-81).
- Loading state only while chart modules are pending; an aggregation-only grid renders at once (BR-73).
- Spread order on `AgGridReact`: aggregation options, then chart options, then `gridOptions` (BR-75, BR-66, FR-05).
- Prop-override warning (BR-11) fires when charts **or** aggregation is on.

## 5. Testable Properties (PBT — Partial)

| # | Property | Category | Rule |
|---|---|---|---|
| P7 | Flattening the Chart All Rows submenu (group → type) gives exactly the resolver's `chartTypes`, in order | Round-trip (PBT-02) | BR-52 |
| P8 | The submenu's groups appear in `CHART_GROUPS` order and none is empty | Invariant (PBT-03) | BR-52 |
| P9 | `chartAllRows: false` never produces the item; any other value (including invalid ones) produces it when charts are on | Invariant (PBT-03) | BR-50, BR-51 |
| P10 | Signature changes if and only if the allowed set or the all-rows flag changes | Invariant (PBT-03) | BR-80 |

Example-based: every allowlisted id has a label (E10); disabled with no rows; `createRangeChart` called with the
filtered column ids; aggregation modules / status bar / no context menu without charts; consumer `statusBar` wins.
