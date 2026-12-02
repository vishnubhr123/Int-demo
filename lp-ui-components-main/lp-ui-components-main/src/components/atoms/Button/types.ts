/**
 * Button visual priority variant.
 *
 * - `'primary'` – Blue fill, white text (one per action group)
 * - `'secondary'` – White fill, blue border and text
 * - `'text'` – White fill, subtle border, blue text
 * - `'danger'` – Red fill, white text (destructive actions only)
 * - `'link-button'` – Anchor element styled as a button for navigation (Cancel, Back to list, Open record)
 * - `'ghost'` – Transparent fill, no border, blue label/icon, subtle hover tint
 *   (lowest-emphasis action; use for optional/auxiliary commands beside a stronger action)
 *
 * @since 0.3.0
 */
export type ButtonVariant = 'primary' | 'secondary' | 'text' | 'danger' | 'link-button' | 'ghost';

/**
 * Button component props – fully dynamic, data-driven configuration.
 *
 * A command button for triggering actions with visible text and optional icon.
 *
 * Design-system alignment:
 * - 40px control height, 6px border radius
 * - 13px bold text, 14px horizontal padding
 * - Primary: blue fill, white text, blue border
 * - Secondary: white fill, blue text, blue border
 * - Text: white fill, blue text, subtle field border
 * - Danger: red fill, white text
 * - Link-button: anchor with button chrome for navigation
 * - Focus: 4px input focus ring
 * - Disabled: disabled background + disabled text (no opacity)
 * - Loading: preserves width, shows spinner, prevents double activation
 *
 * @see design-system/components/atoms/button.yaml
 * @since 0.3.0
 */
export interface ButtonProps {
  /**
   * Visible button label.
   * For icon-only buttons, this is still rendered for screen readers unless `ariaLabel` is provided.
   */
  children?: React.ReactNode;

  /**
   * Font Awesome icon class string rendered inside the button
   * (e.g. `"fa-classic fa-solid fa-plus"`). Applied to a decorative
   * `<span>` element. When `iconOnly` is true, only the icon is
   * visible (text hidden).
   *
   * @example
   * ```tsx
   * <Button icon="fa-classic fa-solid fa-refresh" iconOnly ariaLabel="Refresh" />
   * <Button icon="fa-classic fa-solid fa-plus">Add Record</Button>
   * ```
   */
  icon?: string;

  /**
   * Whether to render as an icon-only button (40×40 square, no visible text).
   * Requires `ariaLabel` for accessibility.
   * @default false
   */
  iconOnly?: boolean;

  /**
   * Position of the icon relative to the text.
   * @default 'leading'
   */
  iconPosition?: 'leading' | 'trailing';

  /**
   * Visual variant.
   * @default 'primary'
   */
  variant?: ButtonVariant;

  /**
   * HTML button type. Ignored when variant is 'link-button'.
   * @default 'button'
   */
  type?: 'button' | 'submit' | 'reset';

  /**
   * Whether the button is disabled.
   * For link-button variant, uses aria-disabled and tabIndex=-1 instead of native disabled.
   * @default false
   */
  disabled?: boolean;

  /**
   * Whether the button is in a loading/busy state.
   * Shows a spinner and prevents activation.
   * @default false
   */
  loading?: boolean;

  /**
   * Click handler.
   */
  onClick?: () => void;

  /**
   * Navigation URL. Required when variant is 'link-button'.
   * Renders an anchor element preserving link semantics.
   */
  href?: string;

  /**
   * Link target. Only applies when variant is 'link-button'.
   */
  target?: '_blank' | '_self' | '_parent' | '_top';

  /**
   * Link rel attribute. Only applies when variant is 'link-button'.
   * Automatically includes 'noopener noreferrer' when target is '_blank'.
   */
  rel?: string;

  /**
   * Additional CSS class name(s).
   */
  className?: string;

  /**
   * DOM id.
   */
  id?: string;

  /**
   * Accessible label override (when visible text is insufficient).
   */
  ariaLabel?: string;

  /**
   * Exposes expanded/collapsed state for disclosure/toggle buttons (sets
   * `aria-expanded`). Omit for ordinary buttons.
   * @since 0.3.3
   */
  ariaExpanded?: boolean;

  /**
   * Exposes pressed/unpressed state for toggle buttons (sets `aria-pressed`).
   * Omit for ordinary buttons.
   * @since 0.3.4
   */
  ariaPressed?: boolean;

  /**
   * Control height in pixels. Overrides the default 40px.
   * Useful when embedding inside DataGrid cells or compact layouts.
   * - `'sm'` — 32px
   * - `'md'` — 40px (default)
   * - `'lg'` — 48px
   * @default 'md'
   */
  size?: import('../../../tokens').ComponentSize;
}
