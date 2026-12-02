/**
 * A single breadcrumb item.
 *
 * @since 0.3.0
 */
export interface BreadcrumbItem {
  /** Visible label. Use empty string for home icon-only item. */
  label: string;
  /** Navigation href. When provided, item renders as a link. Omit for current page. */
  href?: string;
  /** Click handler (alternative to href for SPA routing). */
  onClick?: () => void;
  /** Whether this is the home (icon-only) item. @default false */
  isHome?: boolean;
}

/**
 * Breadcrumb component props.
 *
 * A compact page-location trail showing the current position within the app.
 *
 * Design-system alignment:
 * - nav landmark with aria-label="Breadcrumb"
 * - 12px Nunito Sans, 7px gap between parts
 * - Active ancestors: bold, primary-blue, link
 * - Current page: regular weight, passive color, aria-current="page"
 * - Dividers: "/" in passive color, aria-hidden
 * - Home: icon-only link with accessible name
 *
 * @see design-system/components/molecules/breadcrumb.yaml
 * @since 0.3.0
 */
export interface BreadcrumbProps {
  /**
   * Ordered array of breadcrumb items (first = root/home, last = current page).
   * The last item is always rendered as the current page (non-interactive).
   */
  items: BreadcrumbItem[];

  /**
   * Additional CSS class name(s).
   */
  className?: string;

  /**
   * DOM id.
   */
  id?: string;
}
