/**
 * Side-effect entry — auto-registers <lp-chart> on import.
 *
 * Usage:
 *   import 'lp-ui-components/chart';
 *   // <lp-chart> is now available in the DOM
 *
 * @since 0.3.0
 */
import { registerChartElement } from './LpChartElement';
registerChartElement();
export { registerChartElement };
