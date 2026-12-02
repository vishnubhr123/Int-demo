/**
 * Drawer variant.
 *
 * - `'panel'` – Compact fixed-width utility panel (~302px). For filters, column managers, settings.
 * - `'resizable'` – Full-height panel with a draggable inboard edge. For document previews, side-by-side views.
 *
 * @since 0.9.0
 */
export type DrawerVariant = 'panel' | 'resizable';

/**
 * Side to which the drawer is attached.
 *
 * @since 0.9.0
 */
export type DrawerSide = 'left' | 'right';

/**
 * Drawer component props — fully dynamic, data-driven configuration.
 *
 * A side-attached overlay surface for compact utility workflows (panel variant)
 * or large document/preview surfaces (resizable variant).
 *
 * Design-system alignment:
 * - Flush top/side/bottom attachment (no inset gap)
 * - White surface with primary-blue leading edge accent (panel variant)
 * - Sticky header (title + close icon) and sticky footer
 * - Scrollable body overflow
 * - Focus trap + Escape close + scroll lock + focus restore (when modal)
 * - Slide-in CSS transition from attached edge
 * - Resizable inboard edge via pointer drag (resizable variant)
 *
 * @see design-system/components/molecules/drawer-side-panel.yaml
 * @see design-system/components/molecules/resizable-drawer.yaml
 * @since 0.9.0
 */
export interface DrawerProps {
  /**
   * Whether the drawer is visible/open.
   * When false, the drawer is unmounted from the DOM (after exit animation).
   */
  open: boolean;

  /**
   * Callback fired when the drawer requests to close.
   * Triggered by: close button, Escape key (when dismissible).
   */
  onClose: () => void;

  /**
   * Drawer title displayed in the header.
   */
  title: string;

  /**
   * Body content of the drawer.
   */
  children: React.ReactNode;

  /**
   * Visual/behavioral variant.
   * - `'panel'` — Compact fixed-width utility panel (default)
   * - `'resizable'` — Draggable inboard edge for document previews
   * @default 'panel'
   */
  variant?: DrawerVariant;

  /**
   * Which viewport edge the drawer attaches to.
   * @default 'right'
   */
  side?: DrawerSide;

  /**
   * Whether the drawer is modal (scrim, scroll lock, focus trap).
   * @default true
   */
  modal?: boolean;

  /**
   * Whether close button and Escape key are enabled.
   * @default true
   */
  dismissible?: boolean;

  /**
   * Whether clicking the backdrop/scrim closes the drawer.
   * Disabled by default for utility drawers with staged changes.
   * @default false
   */
  closeOnBackdropClick?: boolean;

  /**
   * Whether to render via React portal to document.body.
   * Set to false for Shadow DOM or in-place rendering.
   * @default true
   */
  portal?: boolean;

  /**
   * Drawer width preset. Uses the shared `ComponentSize` type.
   * - `'sm'` — 320px (compact utility: filters, settings)
   * - `'md'` — 400px (medium: column managers, forms)
   * - `'lg'` — 480px (wide: review panels, document preview)
   * @default 'md'
   */
  size?: import('../../../tokens').ComponentSize;

  /**
   * Custom drawer width (CSS value). Overrides `size` when provided.
   * Use `size` for standard presets; use `width` only for non-standard widths.
   * @default undefined (uses size preset)
   */
  width?: string;

  /**
   * Minimum width when resizing (resizable variant only, CSS value).
   * @default '240px'
   */
  minWidth?: string;

  /**
   * Maximum width when resizing (resizable variant only, CSS value).
   * Clamped to 90vw regardless of this value.
   * @default '90vw'
   */
  maxWidth?: string;

  /**
   * Concise instructional copy displayed below the title.
   * Per design-system: optional description referenced by aria-describedby.
   */
  description?: string;

  /**
   * Primary action button label in the sticky footer.
   * @example 'Apply Filters', 'Save'
   */
  primaryAction?: string;

  /**
   * Callback fired when the primary action is clicked.
   */
  onPrimaryAction?: () => void;

  /**
   * Secondary action button label in the sticky footer (left-aligned).
   * @example 'Clear Filters', 'Reset'
   */
  secondaryAction?: string;

  /**
   * Callback fired when the secondary action is clicked.
   */
  onSecondaryAction?: () => void;

  /**
   * Whether the primary action is in a loading/busy state.
   * @default false
   */
  loading?: boolean;

  /**
   * Whether the primary action is disabled.
   * @default false
   */
  primaryDisabled?: boolean;

  /**
   * Custom footer content. When provided, replaces the default footer buttons.
   */
  footer?: React.ReactNode;

  /**
   * Additional CSS class on the drawer panel element.
   */
  className?: string;

  /**
   * DOM id for the drawer dialog element.
   */
  id?: string;

  /**
   * Accessible label for the drawer when title alone is insufficient.
   * Overrides aria-labelledby if provided.
   */
  'aria-label'?: string;
}
