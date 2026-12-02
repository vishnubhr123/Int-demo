/**
 * Side-effect entry — auto-registers <lp-breadcrumb> on import.
 *
 * Usage:
 *   import 'lp-ui-components/breadcrumb';
 *   // <lp-breadcrumb> is now available in the DOM
 */
import { registerBreadcrumbElement } from './BreadcrumbWebComponent';
registerBreadcrumbElement();
export { registerBreadcrumbElement };
