/**
 * Side-effect entry — auto-registers <lp-tabs> on import.
 *
 * Usage:
 *   import 'lp-ui-components/tabs';
 *   // <lp-tabs> is now available in the DOM
 */
import { registerTabsElement } from './TabsWebComponent';
registerTabsElement();
export { registerTabsElement };
