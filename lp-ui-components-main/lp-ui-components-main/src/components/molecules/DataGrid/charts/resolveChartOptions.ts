/**
 * Pure resolver: `DataGrid` `charts` prop → AG Grid options for Integrated Charts.
 *
 * Never logs, never reads globals, never mutates its input (BR-08). `DataGrid` turns the
 * returned `issues` into console output, so this function stays trivially testable.
 *
 * @internal
 */
import type {
  ChartGroupsDef,
  CustomChartThemes,
  DefaultMenuItem,
  GetChartMenuItems,
  GetContextMenuItemsParams,
  MenuItemDef,
} from 'ag-grid-community';
import { buildChartAllRowsItem, buildChartRangeItem } from './chartAllRows';
import { buildChartMenuItems } from './chartDownload';
import { DEFAULT_CHART_DATE_FORMAT, resolveChartDateFormat } from './chartLabels';
import { LP_GRID_CHART_THEME, LP_GRID_CHART_THEME_NAME, buildGridChartTheme } from './chartTheme';
import {
  ALLOWED_CHART_TYPES,
  buildChartGroupsDef,
  normalizeChartType,
  sortByAllowlist,
  type CanonicalChartType,
} from './chartTypes';

/** Context menu on chart-enabled grids (FR-07, product design). */
export const CHART_CONTEXT_MENU_ITEMS: readonly DefaultMenuItem[] = [
  'copy',
  'copyWithHeaders',
  'separator',
  'chartRange',
  'export',
];

/** Signature of a grid without charts. */
export const CHARTS_OFF_SIGNATURE = 'charts:off';

/** A problem found in the consumer's `charts` value. */
export type ChartConfigIssue =
  | { kind: 'invalid-config'; value: unknown }
  | { kind: 'unknown-chart-type'; value: unknown }
  | { kind: 'no-valid-chart-types' };

/** AG Grid options applied to a chart-enabled grid (E6). */
export interface ChartGridOptions {
  enableCharts: true;
  cellSelection: true;
  suppressCellFocus: false;
  enableCellTextSelection: false;
  /** Only when the chart types are restricted (BR-12). */
  chartToolPanelsDef?: { settingsPanel: { chartGroupsDef: ChartGroupsDef } };
  getContextMenuItems: (params: Pick<GetContextMenuItemsParams, 'api'>) => (DefaultMenuItem | MenuItemDef)[];
  /** Only the LP theme is offered (BR-66). */
  chartThemes: string[];
  customChartThemes: CustomChartThemes;
  /**
   * Custom chart toolbar menu: only set when the grid supplies `downloadFileName`, to rename
   * the download to `${downloadFileName}-${chartType}`. Omitted otherwise so AG Grid's default
   * menu and filename are used unchanged.
   */
  chartMenuItems?: GetChartMenuItems;
}

/** Result of resolving the `charts` prop (E5). */
export type ResolvedCharts =
  | { status: 'off'; signature: typeof CHARTS_OFF_SIGNATURE; issues: ChartConfigIssue[] }
  | {
      status: 'on';
      chartTypes: CanonicalChartType[];
      /** "Chart All Rows" menu item shown (BR-50, BR-51). */
      chartAllRows: boolean;
      signature: string;
      gridOptions: ChartGridOptions;
      issues: ChartConfigIssue[];
    };

function off(issues: ChartConfigIssue[] = []): ResolvedCharts {
  return { status: 'off', signature: CHARTS_OFF_SIGNATURE, issues };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Charts are off (BR-01). */
const CHARTS_OFF = Symbol('charts-off');
/** The `charts` value is a bad shape (BR-06). */
const CHARTS_INVALID = Symbol('charts-invalid');

/**
 * Normalises the `charts` prop to a config object (BR-01, BR-02, BR-06). Returns a sentinel for
 * the off and invalid cases so a real config object can never be mistaken for one.
 */
function parseChartsConfig(charts: unknown): Record<string, unknown> | typeof CHARTS_OFF | typeof CHARTS_INVALID {
  if (charts === undefined || charts === null || charts === false) return CHARTS_OFF;
  if (charts === true) return {};
  if (isPlainObject(charts)) return charts;
  return CHARTS_INVALID;
}

/** Outcome of validating `config.chartTypes` (BR-03, BR-04, BR-05, BR-06). */
type ChartTypesResult =
  | { ok: true; allowed: CanonicalChartType[]; issues: ChartConfigIssue[] }
  | { ok: false; result: ResolvedCharts };

/** Validates `config.chartTypes` against the allowlist, collecting per-value issues. */
function resolveAllowedChartTypes(requested: unknown): ChartTypesResult {
  // BR-02: no list → every chart type.
  if (requested === undefined) {
    return { ok: true, allowed: [...ALLOWED_CHART_TYPES], issues: [] };
  }
  // BR-06: a non-array is a bad shape.
  if (!Array.isArray(requested)) {
    return { ok: false, result: off([{ kind: 'invalid-config', value: requested }]) };
  }

  // BR-03 / BR-04: keep allowlisted ids, report the rest.
  const issues: ChartConfigIssue[] = [];
  const seen = new Set<CanonicalChartType>();
  for (const entry of requested) {
    const id = normalizeChartType(entry);
    if (id === null) issues.push({ kind: 'unknown-chart-type', value: entry });
    else seen.add(id);
  }

  const allowed = sortByAllowlist([...seen]);
  // BR-05: a list that resolves to nothing turns charts off.
  if (allowed.length === 0) {
    return { ok: false, result: off([...issues, { kind: 'no-valid-chart-types' }]) };
  }
  return { ok: true, allowed, issues };
}

/**
 * Resolves the `charts` prop. Accepts `unknown` on purpose: the value may come from a consumer
 * backend (Q9), so its runtime shape is validated here rather than trusted (NFR-11).
 */
export function resolveChartOptions(charts: unknown): ResolvedCharts {
  const config = parseChartsConfig(charts);
  if (config === CHARTS_OFF) return off(); // BR-01
  if (config === CHARTS_INVALID) return off([{ kind: 'invalid-config', value: charts }]); // BR-06

  const chartTypes = resolveAllowedChartTypes(config.chartTypes);
  if (!chartTypes.ok) return chartTypes.result;
  const { allowed, issues } = chartTypes;

  // BR-51 (revised 2026-10-09): opt-in — only an explicit `true` shows the item.
  const chartAllRows = config.chartAllRows === true;
  const menuItems = [...CHART_CONTEXT_MENU_ITEMS];
  const chartRangeIndex = menuItems.indexOf('chartRange');

  // Optional per-grid download filename prefix. When a non-empty string is supplied, the chart
  // toolbar's download is renamed to `${prefix}-${chartType}` (e.g. `facilities-stackedBar`).
  // Any other value (including an empty/blank string) leaves AG Grid's default filename.
  const downloadPrefix =
    typeof config.downloadFileName === 'string' && config.downloadFileName.trim().length > 0
      ? config.downloadFileName.trim()
      : null;

  // BR-12 (revised 2026-10-09): with every chart type allowed, AG Grid's own menu and chart
  // picker are used untouched (`chartToolPanelsDef` omitted) — identical to the product design.
  // A restricted set needs `chartGroupsDef` for the chart window picker, and LP's own Chart Range
  // item, because AG Grid 36 drops the Line and Funnel submenus when `chartGroupsDef` is set.
  const restricted = allowed.length < ALLOWED_CHART_TYPES.length;

  // GRID-209: display format for ISO dates in chart labels. The default theme is shared; a custom
  // format gets its own theme and a signature suffix, so changing it re-applies the chart options.
  const dateFormat = resolveChartDateFormat(config.dateFormat);
  const customDateFormat = dateFormat !== DEFAULT_CHART_DATE_FORMAT;

  // Signature parts, joined with '|': `charts:<types>`, then the optional flags in a fixed order.
  const signatureParts = ['charts:' + allowed.join(',')];
  if (chartAllRows) signatureParts.push('all-rows');
  if (downloadPrefix) signatureParts.push('dl:' + downloadPrefix);
  if (customDateFormat) signatureParts.push('df:' + dateFormat);

  return {
    status: 'on',
    chartTypes: allowed,
    chartAllRows,
    signature: signatureParts.join('|'),
    issues,
    gridOptions: {
      enableCharts: true,
      cellSelection: true,
      suppressCellFocus: false,
      enableCellTextSelection: false,
      ...(restricted ? { chartToolPanelsDef: { settingsPanel: { chartGroupsDef: buildChartGroupsDef(allowed) } } } : {}),
      ...(downloadPrefix ? { chartMenuItems: buildChartMenuItems(downloadPrefix) } : {}),
      // Built per right-click, so the items reflect the current selection and rows (BR-50).
      getContextMenuItems: (params) => {
        const items: (DefaultMenuItem | MenuItemDef)[] = [...menuItems];
        if (restricted) items[chartRangeIndex] = buildChartRangeItem(params.api, allowed);
        if (chartAllRows) items.splice(chartRangeIndex + 1, 0, buildChartAllRowsItem(params.api, allowed));
        return items;
      },
      chartThemes: [LP_GRID_CHART_THEME_NAME],
      customChartThemes: {
        [LP_GRID_CHART_THEME_NAME]: customDateFormat ? buildGridChartTheme(dateFormat) : LP_GRID_CHART_THEME,
      },
    },
  };
}
