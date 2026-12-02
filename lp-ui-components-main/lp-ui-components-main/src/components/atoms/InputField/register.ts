/**
 * Side-effect entry — auto-registers <lp-input-field> on import.
 *
 * Usage:
 *   import 'lp-ui-components/input-field';
 *   // <lp-input-field> is now available in the DOM
 */
import { registerInputFieldElement } from './InputFieldWebComponent';
registerInputFieldElement();
export { registerInputFieldElement };
