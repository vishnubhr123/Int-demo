/**
 * Chart (`<lp-chart>`) — Web-Component-only molecule.
 *
 * ## Why Web-Component-only (no React `Chart.tsx`)
 * `project-conventions.md` allows composite/utility components to ship as
 * Web-Component-only when a React wrapper adds no value. That applies here:
 * ag-charts-community renders imperatively into a plain DOM container and does
 * not expose a React component of its own. A React wrapper would be a thin
 * `useRef` + `useEffect` shim that assigns `.config` on the element — it would
 * add a React/react-dom coupling to a component that has none, without
 * improving the API. Consumers in a React app use the element directly (see the
 * `ChartWrapper` pattern in `Chart.stories.tsx`); framework-agnostic consumers
 * import `'lp-ui-components/chart'` to auto-register `<lp-chart>`.
 *
 * @since 0.3.0
 */
export { LpChartElement, registerChartElement } from './LpChartElement';
export {
  LP_CHART_THEME,
  LP_CHART_PALETTE_FILLS,
  LP_CHART_PALETTE_STROKES,
} from './theme';
export type {
  LpChartConfig,
  LpChartType,
  LpChartSeriesOptions,
  LpChartAxisOptions,
  LpChartClickEvent,
  BarDirection,
} from './types';
