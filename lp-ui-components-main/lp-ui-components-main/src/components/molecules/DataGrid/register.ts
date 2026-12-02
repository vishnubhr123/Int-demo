/**
 * Side-effect entry — auto-registers <lp-data-grid> on import.
 *
 * Usage:
 *   import 'lp-ui-components/data-grid';
 *   // <lp-data-grid> is now available in the DOM
 */
import { registerDataGridElement } from './DataGridWebComponent';
registerDataGridElement();
export { registerDataGridElement };
