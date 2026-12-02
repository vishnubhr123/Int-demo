/**
 * Chart-type allowlist for DataGrid Integrated Charts.
 *
 * Mirrors `ChartGroupsDef` from `ag-grid-community/dist/types/src/interfaces/iChartOptions.d.ts`
 * (AG Grid 36.0.2). Consumer config is validated against this list, so a value coming from a
 * consumer backend can never reach AG Grid unless it is a known chart type.
 *
 * @internal
 */
import type { ChartGroupsDef, ChartType } from 'ag-grid-community';

/** Group key → canonical chart type ids, in AG Grid's menu order. */
export const CHART_GROUPS = {
  columnGroup: ['column', 'stackedColumn', 'normalizedColumn'],
  barGroup: ['bar', 'stackedBar', 'normalizedBar'],
  pieGroup: ['pie', 'donut'],
  lineGroup: ['line', 'stackedLine', 'normalizedLine'],
  areaGroup: ['area', 'stackedArea', 'normalizedArea'],
  scatterGroup: ['scatter', 'bubble'],
  polarGroup: ['radarLine', 'radarArea', 'nightingale', 'radialColumn', 'radialBar'],
  statisticalGroup: ['boxPlot', 'histogram', 'rangeBar', 'rangeArea'],
  hierarchicalGroup: ['treemap', 'sunburst'],
  specializedGroup: ['heatmap', 'waterfall'],
  funnelGroup: ['funnel', 'coneFunnel', 'pyramid'],
  combinationGroup: ['columnLineCombo', 'areaColumnCombo', 'customCombo'],
} as const satisfies { [K in keyof Required<ChartGroupsDef>]: readonly NonNullable<ChartGroupsDef[K]>[number][] };

export type ChartGroupKey = keyof typeof CHART_GROUPS;

/** A chart type id as it appears in `ChartGroupsDef` (aliases resolved). */
export type CanonicalChartType = (typeof CHART_GROUPS)[ChartGroupKey][number];

/** Group labels, matching AG Grid's own Chart Range submenu (E10). */
export const CHART_GROUP_LABELS: Readonly<Record<ChartGroupKey, string>> = {
  columnGroup: 'Column',
  barGroup: 'Bar',
  pieGroup: 'Pie',
  lineGroup: 'Line',
  areaGroup: 'Area',
  scatterGroup: 'X Y (Scatter)',
  polarGroup: 'Polar',
  statisticalGroup: 'Statistical',
  hierarchicalGroup: 'Hierarchical',
  specializedGroup: 'Specialized',
  funnelGroup: 'Funnel',
  combinationGroup: 'Combination',
};

/** Chart type labels within their group, matching AG Grid's own menu (E10). */
export const CHART_TYPE_LABELS: Readonly<Record<CanonicalChartType, string>> = {
  column: 'Grouped',
  stackedColumn: 'Stacked',
  normalizedColumn: '100% Stacked',
  bar: 'Grouped',
  stackedBar: 'Stacked',
  normalizedBar: '100% Stacked',
  pie: 'Pie',
  donut: 'Donut',
  line: 'Line',
  stackedLine: 'Stacked',
  normalizedLine: '100% Stacked',
  area: 'Area',
  stackedArea: 'Stacked',
  normalizedArea: '100% Stacked',
  scatter: 'Scatter',
  bubble: 'Bubble',
  radarLine: 'Radar Line',
  radarArea: 'Radar Area',
  nightingale: 'Nightingale',
  radialColumn: 'Radial Column',
  radialBar: 'Radial Bar',
  boxPlot: 'Box Plot',
  histogram: 'Histogram',
  rangeBar: 'Range Bar',
  rangeArea: 'Range Area',
  treemap: 'Treemap',
  sunburst: 'Sunburst',
  heatmap: 'Heatmap',
  waterfall: 'Waterfall',
  funnel: 'Funnel',
  coneFunnel: 'Cone Funnel',
  pyramid: 'Pyramid',
  columnLineCombo: 'Column & Line',
  areaColumnCombo: 'Area & Column',
  customCombo: 'Custom Combination',
};

/** Every canonical chart type id, in allowlist (menu) order. */
export const ALLOWED_CHART_TYPES: readonly CanonicalChartType[] = (
  Object.keys(CHART_GROUPS) as ChartGroupKey[]
).flatMap((key) => CHART_GROUPS[key] as readonly CanonicalChartType[]);

/** `ChartType` values that AG Grid accepts as synonyms of a canonical id. */
export const CHART_TYPE_ALIASES: Readonly<Record<string, CanonicalChartType>> = {
  groupedColumn: 'column',
  groupedBar: 'bar',
  doughnut: 'donut',
};

const ALLOWED_SET: ReadonlySet<string> = new Set(ALLOWED_CHART_TYPES);
const ORDER: ReadonlyMap<string, number> = new Map(ALLOWED_CHART_TYPES.map((id, i) => [id, i]));

/**
 * Resolves an arbitrary value to a canonical chart type id, or `null` when it is not a known
 * chart type. Only strings can match; aliases are mapped to their canonical id.
 */
export function normalizeChartType(value: unknown): CanonicalChartType | null {
  if (typeof value !== 'string') return null;
  const canonical = Object.hasOwn(CHART_TYPE_ALIASES, value) ? CHART_TYPE_ALIASES[value] : value;
  return ALLOWED_SET.has(canonical) ? (canonical as CanonicalChartType) : null;
}

/** Sorts canonical ids into allowlist order (does not mutate the input). */
export function sortByAllowlist(ids: readonly CanonicalChartType[]): CanonicalChartType[] {
  return [...ids].sort((a, b) => (ORDER.get(a) ?? 0) - (ORDER.get(b) ?? 0));
}

/**
 * Builds AG Grid's `chartGroupsDef` from a set of allowed ids. Groups with no allowed id are
 * omitted, so AG Grid shows neither the group in the Chart Range submenu nor in the chart
 * window picker.
 */
export function buildChartGroupsDef(allowed: readonly CanonicalChartType[]): ChartGroupsDef {
  const allowedSet = new Set<string>(allowed);
  const def: Record<string, ChartType[]> = {};
  for (const key of Object.keys(CHART_GROUPS) as ChartGroupKey[]) {
    const ids = (CHART_GROUPS[key] as readonly CanonicalChartType[]).filter((id) => allowedSet.has(id));
    if (ids.length > 0) def[key] = ids;
  }
  return def as ChartGroupsDef;
}
