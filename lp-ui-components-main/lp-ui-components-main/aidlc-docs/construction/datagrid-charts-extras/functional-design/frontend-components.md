# Frontend Components — `datagrid-charts-extras`

## Files

| File | Change |
|---|---|
| `DataGrid/charts/chartTypes.ts` | Group and type labels (E10) |
| `DataGrid/charts/chartAllRows.ts` | New — `buildChartAllRowsMenu` (pure) + `buildChartAllRowsItem` |
| `DataGrid/charts/chartTheme.ts` | New — `LP_GRID_CHART_THEME` |
| `DataGrid/charts/selectionAggregation.ts` | New — `resolveSelectionAggregation` |
| `DataGrid/charts/resolveChartOptions.ts` | `chartAllRows`, signature, menu, themes |
| `DataGrid/charts/*.test.ts` | New/updated example + property tests (P7–P10) |
| `DataGrid/types.ts` | `chartAllRows`, `selectionAggregation` |
| `DataGrid/DataGrid.tsx` | Aggregation wiring, combined key and modules |
| `DataGrid/DataGridCharts.test.tsx` | Chart All Rows, theme, aggregation tests |
| `DataGrid/DataGridCharts.stories.tsx` | Stories: Chart All Rows off, Selection Aggregation (with and without charts); docs table |
| `package.json`, `CHANGELOG.md` | `0.3.0` |

## User flows

1. **Chart all rows**: right-click anywhere in a chart grid → Chart All Rows → group → type → chart of all displayed
   rows. Disabled (greyed) when the grid shows no rows.
2. **Chart window**: Settings (chart type, LP theme only), Data (categories, series, aggregation), Format; toolbar
   Download saves an image.
3. **Selection totals**: select cells → status bar shows Sum, Average, Count, Min, Max.

## Web Component

Both options pass through `config`: `charts: { chartAllRows: false }`, `selectionAggregation: true`. No new attributes
or events.

## Test ids

No new DOM is rendered by the library in this unit; menu items, chart window and status bar are AG Grid DOM.
