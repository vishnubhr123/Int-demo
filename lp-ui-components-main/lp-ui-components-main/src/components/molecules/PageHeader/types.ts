import type React from 'react';

/**
 * PageHeader component props.
 *
 * A reusable page-level header lockup: a page title on the left and an
 * optional group of header-level action controls on the right, with a
 * divider below. Reusable across every page to establish page identity
 * and expose the most important page-level actions.
 *
 * Design-system alignment:
 * - Renders a native `<header>` element.
 * - The visible page title is the page `<h1>` (exactly one h1).
 * - Title: 24px bold, primary-blue text.
 * - Divider below the lockup (visual only, not interactive).
 * - 10px top/bottom padding, 20px horizontal padding.
 * - Minimum height 70px (`compact`: 56px, the design-system value); grows when content wraps.
 * - Header actions align right; primary action rightmost, secondary to its
 *   left; 10px gap between header-level controls.
 * - On narrow widths the action group wraps below the title block.
 *
 * @see design-system/components/molecules/page-header-actions.yaml
 * @since 0.6.0
 */
export interface PageHeaderProps {
  /**
   * The page title. Rendered as the single page `<h1>`.
   * Accepts a plain string or a composed React node.
   */
  title: string | React.ReactNode;

  /**
   * Composed slot of header-level action controls, rendered as-is in the
   * right-aligned action group. Place secondary actions to the left and the
   * single primary action rightmost. Use governed button/link semantics;
   * icon-only actions require accessible names.
   */
  actions?: React.ReactNode;

  /**
   * Additional CSS class name(s) applied to the `<header>` element.
   */
  className?: string;

  /**
   * DOM id applied to the `<header>` element.
   */
  id?: string;
  /**
   * Use the design-system header height (minimum 56px, `.page-header-inner`) instead of the default
   * 70px minimum. Off by default so existing hosts keep their current header height; the header grows
   * past either minimum when the title and actions wrap.
   * @default false
   * @since 0.2.36
   */
  compact?: boolean;
}
