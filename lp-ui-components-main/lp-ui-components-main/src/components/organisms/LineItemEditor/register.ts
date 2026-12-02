/**
 * Side-effect entry — auto-registers <lp-line-item-editor> on import.
 *
 * Usage:
 *   import 'lp-ui-components/line-item-editor';
 *   // <lp-line-item-editor> is now available in the DOM
 */
import { registerLineItemEditorElement } from './LineItemEditorWebComponent';
registerLineItemEditorElement();
export { registerLineItemEditorElement };
