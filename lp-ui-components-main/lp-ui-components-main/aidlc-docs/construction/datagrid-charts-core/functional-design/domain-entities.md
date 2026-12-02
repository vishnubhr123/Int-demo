# Domain Entities — `datagrid-charts-core`

All types are TypeScript, exported from `src/components/molecules/DataGrid/types.ts` unless marked internal.
Every public type carries `@since 0.3.0`.

## E1 `DataGridChartType` (public)

Alias of AG Grid's `ChartType` (`ag-grid-community`). Q10 = A: consumers use AG Grid ids directly.

```ts
export type DataGridChartType = import('ag-grid-community').ChartType;
```

## E2 `DataGridChartsConfig` (public)

```ts
export interface DataGridChartsConfig {
  /**
   * Chart types offered on this grid (Chart Range submenu and the chart window picker).
   * Omit to offer every chart type. Unknown ids are ignored with a development warning.
   */
  chartTypes?: DataGridChartType[];
}
```

Unit 2 extends this interface additively (chart all rows, status bar, theme). No field defined here changes meaning.

## E3 New `DataGridProps` fields (public)

| Prop | Type | Default | Notes |
|---|---|---|---|
| `charts` | `boolean \| DataGridChartsConfig` | `undefined` (off) | `true` = all chart types |
| `onChartsError` | `(error: Error) => void` | — | Called when the chart modules fail to load |

## E4 Chart-type allowlist (internal, `charts/chartTypes.ts`)

The 12 AG Grid chart groups and their ids, copied from `ChartGroupsDef` in
`ag-grid-community/dist/types/src/interfaces/iChartOptions.d.ts` (v36.0.2):

| Group key | Ids |
|---|---|
| `columnGroup` | `column`, `stackedColumn`, `normalizedColumn` |
| `barGroup` | `bar`, `stackedBar`, `normalizedBar` |
| `pieGroup` | `pie`, `donut` |
| `lineGroup` | `line`, `stackedLine`, `normalizedLine` |
| `areaGroup` | `area`, `stackedArea`, `normalizedArea` |
| `scatterGroup` | `scatter`, `bubble` |
| `polarGroup` | `radarLine`, `radarArea`, `nightingale`, `radialColumn`, `radialBar` |
| `statisticalGroup` | `boxPlot`, `histogram`, `rangeBar`, `rangeArea` |
| `hierarchicalGroup` | `treemap`, `sunburst` |
| `specializedGroup` | `heatmap`, `waterfall` |
| `funnelGroup` | `funnel`, `coneFunnel`, `pyramid` |
| `combinationGroup` | `columnLineCombo`, `areaColumnCombo`, `customCombo` |

**Aliases** accepted by `ChartType` and normalised to the canonical id: `groupedColumn → column`,
`groupedBar → bar`, `doughnut → donut`.

## E5 `ResolvedCharts` (internal, output of the resolver)

```ts
type ResolvedCharts =
  | { status: 'off'; signature: 'charts:off'; issues: ChartConfigIssue[] }
  | {
      status: 'on';
      chartTypes: CanonicalChartType[];   // validated, de-duplicated, in allowlist order
      signature: string;                  // 'charts:' + chartTypes.join(',')
      gridOptions: ChartGridOptions;       // see E6
      issues: ChartConfigIssue[];
    };

type ChartConfigIssue =
  | { kind: 'invalid-config'; value: unknown }          // charts not boolean/object, chartTypes not an array
  | { kind: 'unknown-chart-type'; value: unknown }      // dropped id
  | { kind: 'no-valid-chart-types' };                   // list given but nothing valid left
```

The resolver never logs; `DataGrid` turns `issues` into console output (BR-06, BR-07).

## E6 `ChartGridOptions` (internal)

The AG Grid options the resolver produces when `status = 'on'`:

| Option | Value |
|---|---|
| `enableCharts` | `true` |
| `cellSelection` | `true` |
| `suppressCellFocus` | `false` |
| `enableCellTextSelection` | `false` |
| `chartToolPanelsDef` | `{ settingsPanel: { chartGroupsDef } }` built from `chartTypes` (only non-empty groups) |
| `getContextMenuItems` | `() => ['copy', 'copyWithHeaders', 'separator', 'chartRange', 'export']` |

## E7 Chart module loader state (internal, `charts/loadChartModules.ts`)

Module-level singleton shared by every grid on the page:

| State | Meaning |
|---|---|
| `idle` | Never requested |
| `loading` | Dynamic import in flight (one shared promise) |
| `ready` | `Module[]` available synchronously to later grids |
| `failed` | Last attempt rejected; the next request retries |

Loaded module set: `IntegratedChartsModule.with(AgChartsEnterpriseModule)`, `CellSelectionModule`,
`ContextMenuModule`, `ClipboardModule`.
