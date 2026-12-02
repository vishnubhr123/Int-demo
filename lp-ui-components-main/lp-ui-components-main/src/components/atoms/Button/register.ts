/**
 * Side-effect entry — auto-registers <lp-button> on import.
 *
 * Usage:
 *   import 'lp-ui-components/button';
 *   // <lp-button> is now available in the DOM
 */
import { registerButtonElement } from './ButtonWebComponent';
registerButtonElement();
export { registerButtonElement };
