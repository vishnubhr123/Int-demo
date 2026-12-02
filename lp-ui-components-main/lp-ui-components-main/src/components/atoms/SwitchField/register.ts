/**
 * Side-effect entry — auto-registers <lp-switch-field> on import.
 *
 * Usage:
 *   import 'lp-ui-components/switch-field';
 *   // <lp-switch-field> is now available in the DOM
 */
import { registerSwitchFieldElement } from './SwitchFieldWebComponent';
registerSwitchFieldElement();
export { registerSwitchFieldElement };
