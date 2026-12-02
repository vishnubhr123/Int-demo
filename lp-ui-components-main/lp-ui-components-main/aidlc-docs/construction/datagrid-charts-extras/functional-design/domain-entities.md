# Domain Entities — `datagrid-charts-extras`

## E8 `DataGridChartsConfig` — added field (public)

```ts
interface DataGridChartsConfig {
  chartTypes?: DataGridChartType[];            // Unit 1
  /**
   * Show "Chart All Rows" in the right-click menu: charts every displayed row without a selection.
   * @default true
   * @since 0.3.0
   */
  chartAllRows?: boolean;
}
```

## E9 `DataGridProps` — added prop (public)

| Prop | Type | Default | Notes |
|---|---|---|---|
| `selectionAggregation` | `boolean` | `false` | Status bar with Sum / Average / Count / Min / Max of selected cells; turns on cell selection |

## E10 Chart type labels (internal, `charts/chartTypes.ts`)

English labels matching AG Grid's own menu, used to build the Chart All Rows submenu.

| Group | Label | Type labels |
|---|---|---|
| columnGroup | Column | Grouped, Stacked, 100% Stacked |
| barGroup | Bar | Grouped, Stacked, 100% Stacked |
| pieGroup | Pie | Pie, Donut |
| lineGroup | Line | Line, Stacked, 100% Stacked |
| areaGroup | Area | Area, Stacked, 100% Stacked |
| scatterGroup | X Y (Scatter) | Scatter, Bubble |
| polarGroup | Polar | Radar Line, Radar Area, Nightingale, Radial Column, Radial Bar |
| statisticalGroup | Statistical | Box Plot, Histogram, Range Bar, Range Area |
| hierarchicalGroup | Hierarchical | Treemap, Sunburst |
| specializedGroup | Specialized | Heatmap, Waterfall |
| funnelGroup | Funnel | Funnel, Cone Funnel, Pyramid |
| combinationGroup | Combination | Column & Line, Area & Column, Custom Combination |

## E11 `ResolvedCharts` — changes (internal)

- `chartAllRows: boolean` on the `on` variant.
- `signature` becomes `charts:<ids>` or `charts:<ids>|all-rows` (all-rows on).
- `gridOptions.getContextMenuItems(params)` now takes AG Grid's `GetContextMenuItemsParams` and returns
  `(DefaultMenuItem | MenuItemDef)[]`.
- `gridOptions.chartThemes = ['lp']`, `gridOptions.customChartThemes = { lp: LP_GRID_CHART_THEME }`.

## E12 `LP_GRID_CHART_THEME` (internal, `charts/chartTheme.ts`)

`{ baseTheme: 'ag-default', palette: { fills, strokes }, overrides }` derived from `LP_CHART_THEME`
(`src/components/molecules/Chart/theme.ts`, which depends only on `src/tokens.ts`).

## E13 Selection aggregation options (internal)

| Option | Value |
|---|---|
| `cellSelection` | `true` |
| `suppressCellFocus` | `false` |
| `enableCellTextSelection` | `false` |
| `statusBar` | `{ statusPanels: [{ statusPanel: 'agAggregationComponent', align: 'right' }] }` |
| modules | `CellSelectionModule`, `StatusBarModule`, `ClipboardModule` |
