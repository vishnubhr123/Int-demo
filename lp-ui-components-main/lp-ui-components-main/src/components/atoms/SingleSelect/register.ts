/**
 * Side-effect entry — auto-registers <lp-single-select> on import.
 *
 * Usage:
 *   import 'lp-ui-components/single-select';
 *   // <lp-single-select> is now available in the DOM
 */
import { registerSingleSelectElement } from './SingleSelectWebComponent';
registerSingleSelectElement();
export { registerSingleSelectElement };
