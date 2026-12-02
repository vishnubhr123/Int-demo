/**
 * Side-effect entry — auto-registers <lp-large-data-select> on import.
 *
 * Usage:
 *   import 'lp-ui-components/large-data-select';
 *   // <lp-large-data-select> is now available in the DOM
 */
import { registerLargeDataSelectElement } from './LargeDataSelectWebComponent';
registerLargeDataSelectElement();
export { registerLargeDataSelectElement };
