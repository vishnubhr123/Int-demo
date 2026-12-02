/**
 * Modal visual variant.
 *
 * - `'decision'` – Footer actions (Cancel + primary action). For confirmations and reviews.
 * - `'functional'` – Header action (primary left of close). For focused feature work.
 * - `'destructive'` – Uses alertdialog role. Danger-styled primary action.
 *
 * @since 0.3.0
 */
export type ModalVariant = 'decision' | 'functional' | 'destructive';

/**
 * Modal component props – fully dynamic, data-driven configuration.
 *
 * A focused overlay surface for bounded decisions or functional tasks.
 *
 * Design-system alignment:
 * - Centered in viewport over subtle scrim
 * - White surface, 6px radius, 1px border, shadow
 * - Constrained to max 90vw × 90vh
 * - Sticky header (80px min) + sticky footer
 * - Scrollable body overflow
 * - Focus trap + Escape close + scroll lock + focus restore
 * - Decision variant: footer actions (secondary left, primary right)
 * - Functional variant: primary action in header left of close
 * - Destructive variant: alertdialog role, danger-styled action
 *
 * @see design-system/components/molecules/modal-dialog.yaml
 * @since 0.3.0
 */
export interface ModalProps {
  /**
   * Whether the modal is visible/open.
   * When false, the modal is unmounted from the DOM.
   */
  open: boolean;

  /**
   * Callback fired when the modal requests to close.
   * Triggered by: close button, Escape key, or secondary/cancel action.
   */
  onClose: () => void;

  /**
   * Modal title displayed in the header.
   */
  title: string;

  /**
   * Body content of the modal.
   */
  children: React.ReactNode;

  /**
   * Visual variant determining action placement.
   * @default 'decision'
   */
  variant?: ModalVariant;

  /**
   * Primary action button label.
   * @example 'Save Changes', 'Apply', 'Delete Item'
   */
  primaryAction?: string;

  /**
   * Callback fired when the primary action is clicked.
   */
  onPrimaryAction?: () => void;

  /**
   * Secondary action button label (decision variant only).
   * @default 'Cancel'
   */
  secondaryAction?: string;

  /**
   * Callback fired when the secondary action is clicked.
   * Defaults to `onClose` if not provided.
   */
  onSecondaryAction?: () => void;

  /**
   * Whether the primary action is in a loading/busy state.
   * Disables the button and shows aria-busy.
   * @default false
   */
  loading?: boolean;

  /**
   * Whether the primary action is disabled.
   * @default false
   */
  primaryDisabled?: boolean;

  /**
   * Custom footer content. When provided, replaces the default footer
   * (Cancel + primary action buttons) with arbitrary JSX.
   * Use for complex footers like Cancel + Upload with dynamic labels,
   * multi-button layouts, or progress indicators.
   *
   * @example
   * ```tsx
   * footer={
   *   <>
   *     <Button variant="ghost" onClick={onClose}>Cancel</Button>
   *     <Button disabled={!hasFiles} onClick={onUpload}>Upload ({count})</Button>
   *   </>
   * }
   * ```
   *
   * @since 0.6.0
   */
  footer?: React.ReactNode;

  /**
   * Whether Escape key and close button are enabled.
   * Set to false for blocking modals that require explicit action.
   * @default true
   */
  dismissible?: boolean;

  /**
   * Modal width.
   * @default '480px'
   */
  width?: string;

  /**
   * Additional CSS class on the dialog container.
   */
  className?: string;

  /**
   * DOM id for the dialog element.
   */
  id?: string;
}
