import type { ButtonVariant } from '../Button/types';
import type { ComponentSize } from '../../../tokens';

/**
 * A single selectable action inside the SplitActionButton's chevron menu.
 *
 * Selecting an item fires `onMenuSelect(id)` immediately. It never changes the
 * primary segment's label or handler.
 *
 * @since 0.3.0
 */
export interface SplitActionItem {
  /** Unique identifier reported to `onMenuSelect`. */
  id: string;
  /** Display label. */
  label: string;
  /** Optional Font Awesome icon name (e.g. `'pen-to-square'`, `'trash-can'`). */
  icon?: string;
  /** Renders the item in the danger color for destructive actions. @default false */
  destructive?: boolean;
  /** Disables the item: it is shown but cannot be selected. @default false */
  disabled?: boolean;
}

/**
 * A visual separator between groups of menu items.
 * @since 0.3.0
 */
export interface SplitActionSeparator {
  type: 'separator';
}

/** A menu entry — either a selectable item or a separator. */
export type SplitActionEntry = SplitActionItem | SplitActionSeparator;

/**
 * SplitActionButton props — a primary command fused with a chevron menu of
 * secondary actions, at full variant/size/disabled parity with `Button`.
 *
 * The two segments read as one visual control: the left segment runs the
 * primary action; the right chevron segment opens a menu whose items execute
 * immediately via `onMenuSelect`. A menu choice never replaces the primary
 * action.
 *
 * Styling uses CSS classes + `var(--lp-*)` tokens; override via `className`.
 *
 * @example
 * ```tsx
 * <SplitActionButton
 *   primaryLabel="Submit and next invoice"
 *   onPrimaryClick={handleSubmit}
 *   menuItems={[
 *     { id: 'next', label: 'Submit and next invoice (default)' },
 *     { id: 'list', label: 'Submit and return to list' },
 *     { type: 'separator' },
 *     { id: 'attention', label: 'Send to Needs Attention', destructive: true },
 *   ]}
 *   onMenuSelect={(id) => run(id)}
 * />
 * ```
 *
 * @see design-system/components/molecules/split-action-button.yaml
 * @since 0.3.0
 */
export interface SplitActionButtonProps {
  /** Label for the primary (left) segment. */
  primaryLabel: React.ReactNode;

  /** Menu items and separators for the chevron (right) segment. */
  menuItems: SplitActionEntry[];

  /** Runs when the primary segment is clicked. */
  onPrimaryClick?: () => void;

  /**
   * Fires immediately with the selected item's `id` when a menu item is chosen.
   * Does not change the primary segment.
   */
  onMenuSelect?: (itemId: string) => void;

  /**
   * Font Awesome icon class string for the primary segment
   * (e.g. `"fa-classic fa-solid fa-check"`).
   */
  primaryIcon?: string;

  /**
   * Visual variant, shared with `Button`. The chevron chrome mirrors it.
   * @default 'primary'
   */
  variant?: ButtonVariant;

  /**
   * Control height tier, shared with `Button`. Both segments share the height.
   * - `'sm'` — 32px
   * - `'md'` — 40px (default)
   * - `'lg'` — 48px
   * @default 'md'
   */
  size?: ComponentSize;

  /** Disables both segments (primary and chevron menu). @default false */
  disabled?: boolean;

  /**
   * Disables only the primary segment, leaving the chevron and its menu fully
   * operable. Use for the "independent disabled actions" pattern where the main
   * command is unavailable but secondary actions remain reachable. Each menu item
   * can still carry its own `disabled` flag independently.
   *
   * Ignored when `disabled` (both segments) or `loading` is set.
   * @default false
   */
  primaryDisabled?: boolean;

  /** Puts the primary segment in a loading state and disables both segments. @default false */
  loading?: boolean;

  /**
   * Preferred alignment of the menu relative to the chevron trigger.
   * @default 'bottom-end'
   */
  menuAlign?: 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end';

  /**
   * Accessible label for the chevron trigger / menu.
   * @default 'More actions'
   */
  menuAriaLabel?: string;

  /** Additional CSS class on the outer group wrapper. */
  className?: string;

  /** DOM id on the outer group wrapper. */
  id?: string;
}
