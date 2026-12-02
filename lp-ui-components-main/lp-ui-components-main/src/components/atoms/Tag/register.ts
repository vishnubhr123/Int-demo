/**
 * Side-effect entry — auto-registers <lp-tag> on import.
 *
 * Usage:
 *   import 'lp-ui-components/tag';
 *   // <lp-tag> is now available in the DOM
 */
import { registerTagElement } from './TagWebComponent';
registerTagElement();
export { registerTagElement };
