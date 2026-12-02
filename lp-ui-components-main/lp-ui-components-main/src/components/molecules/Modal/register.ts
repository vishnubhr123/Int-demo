/**
 * Side-effect entry — auto-registers <lp-modal> on import.
 *
 * Usage:
 *   import 'lp-ui-components/modal';
 *   // <lp-modal> is now available in the DOM
 */
import { registerModalElement } from './ModalWebComponent';
registerModalElement();
export { registerModalElement };
