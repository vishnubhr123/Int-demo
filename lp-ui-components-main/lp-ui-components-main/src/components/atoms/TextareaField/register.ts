/**
 * Side-effect entry — auto-registers <lp-textarea-field> on import.
 *
 * Usage:
 *   import 'lp-ui-components/textarea-field';
 *   // <lp-textarea-field> is now available in the DOM
 */
import { registerTextareaFieldElement } from './TextareaFieldWebComponent';
registerTextareaFieldElement();
export { registerTextareaFieldElement };
