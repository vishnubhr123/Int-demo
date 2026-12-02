/**
 * Side-effect entry — auto-registers <lp-drawer> on import.
 *
 * Usage:
 *   import 'lp-ui-components/drawer';
 *   // <lp-drawer> is now available in the DOM
 */
import { registerDrawerElement } from './DrawerWebComponent';
registerDrawerElement();
export { registerDrawerElement };
