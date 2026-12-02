/**
 * LP Chart configuration types.
 *
 * Provides a simplified, config-driven interface for ag-charts-community.
 * Consumers pass a single `LpChartConfig` object via the `.config` property
 * on the `<lp-chart>` custom element.
 *
 * @since 0.3.0
 */

/**
 * Supported chart types (Phase 1).
 * @since 0.3.0
 */
export type LpChartType = 'bar' | 'pie' | 'line';

/**
 * Bar direction for bar charts.
 * - `'vertical'` — standard column chart (default)
 * - `'horizontal'` — horizontal bar chart
 * @since 0.3.0
 */
export type BarDirection = 'horizontal' | 'vertical';

/**
 * Series configuration — passed directly to ag-charts.
 * Each entry corresponds to one data series on the chart.
 * @since 0.3.0
 */
export interface LpChartSeriesOptions {
  /** Series type. Defaults to the parent chart `type` if omitted. */
  type?: 'bar' | 'pie' | 'line';

  /** Key in the data array for the category axis (x-axis for bar/line, labels for pie). */
  xKey?: string;

  /** Key in the data array for the value axis (y-axis for bar/line, angles for pie). */
  yKey?: string;

  /** Human-readable name for the series (shown in legend/tooltip). */
  yName?: string;

  /** For pie charts: the key used for angle values. */
  angleKey?: string;

  /** For pie charts: the key used for slice labels. */
  calloutLabelKey?: string;

  /** For pie charts: the key used for legend labels. */
  legendItemKey?: string;

  /** For pie charts: the key used for sector labels. */
  sectorLabelKey?: string;

  /** Bar direction override at series level. */
  direction?: BarDirection;

  /** Stroke color for line charts. */
  stroke?: string;

  /** Fill color for bars/slices. */
  fill?: string;

  /** Series-level tooltip configuration. */
  tooltip?: { enabled?: boolean };

  /** Any additional ag-charts series options (pass-through). */
  [key: string]: unknown;
}

/**
 * Axis configuration for bar and line charts.
 * @since 0.3.0
 */
export interface LpChartAxisOptions {
  /** Axis type: 'category', 'number', 'time', 'log'. */
  type: 'category' | 'number' | 'time' | 'log';

  /** Position of the axis. */
  position: 'top' | 'right' | 'bottom' | 'left';

  /** Axis title. */
  title?: { text: string };

  /** Axis label configuration. */
  label?: {
    rotation?: number;
    formatter?: (params: { value: unknown }) => string;
    [key: string]: unknown;
  };

  /** Any additional ag-charts axis options (pass-through). */
  [key: string]: unknown;
}

/**
 * Click event detail dispatched by `<lp-chart>`.
 * @since 0.3.0
 */
export interface LpChartClickEvent {
  /** The data object for the clicked element. */
  datum: unknown;
  /** The series ID that was clicked. */
  seriesId: string;
}

/**
 * Full chart configuration interface.
 *
 * The host app sets this on the element via the `.config` property:
 * ```js
 * document.querySelector('lp-chart').config = { type: 'bar', data: [...], ... };
 * ```
 *
 * @since 0.3.0
 */
export interface LpChartConfig {
  /** Chart type. */
  type: LpChartType;

  /** Array of data objects. */
  data: unknown[];

  /** Series definitions. */
  series: LpChartSeriesOptions[];

  /** Axis definitions (optional, ag-charts auto-generates sensible defaults). */
  axes?: LpChartAxisOptions[];

  /** Chart title. */
  title?: { text: string };

  /** Chart subtitle. */
  subtitle?: { text: string };

  /** Legend configuration. */
  legend?: { enabled?: boolean; position?: 'top' | 'right' | 'bottom' | 'left' };

  /** Bar chart direction. @default 'vertical' */
  direction?: BarDirection;

  /** Container height in pixels. @default 300 */
  height?: number;

  /** Container width (CSS value). @default '100%' */
  width?: string;

  /** Callback when a chart element (bar, slice, point) is clicked. */
  onClick?: (event: LpChartClickEvent) => void;

  /** AG Charts theme overrides (pass-through). */
  theme?: object;

  /** Tooltip configuration. @default { enabled: true } */
  tooltip?: { enabled?: boolean };
}
