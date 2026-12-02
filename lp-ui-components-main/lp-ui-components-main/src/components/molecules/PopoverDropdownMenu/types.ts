/**
 * A single item in the dropdown menu.
 * @since 0.16.0
 */
export interface PopoverDropdownMenuItem {
  /** Unique identifier for the item. */
  id: string;
  /** Display label. */
  label: string;
  /** Optional Font Awesome icon name (e.g., 'pen-to-square', 'trash-can'). */
  icon?: string;
  /** Secondary line under the label (e.g. why an item is unavailable). @since 0.2.34 */
  description?: string;
  /** Whether this item is destructive (renders in danger color). @default false */
  destructive?: boolean;
  /** Whether this item is disabled. @default false */
  disabled?: boolean;
  /**
   * When set, the item renders as an anchor (`<a href>`) instead of a button, so
   * native browser navigation works (open in new tab, copy link, middle-click).
   * `onSelect` still fires on activation. @since 0.3.1
   */
  href?: string;
  /** Anchor target, used only when `href` is set (e.g. `'_blank'`). @since 0.3.1 */
  target?: '_self' | '_blank';
  /**
   * When set (true or false), the item is a checkbox item: it renders a checkbox before the label, has
   * `role="menuitemcheckbox"` with `aria-checked`, and choosing it calls `onSelect` WITHOUT closing the menu,
   * so the user sees the new state. The consumer owns the value: flip it in `onSelect` and pass it back.
   * `icon` and `href` are ignored on a checkbox item. @since 0.2.40
   */
  checked?: boolean;
}

/**
 * A separator between menu item groups.
 * @since 0.16.0
 */
export interface PopoverDropdownMenuSeparator {
  type: 'separator';
}

/** Menu entry — either an item or a separator. */
export type PopoverDropdownMenuEntry = PopoverDropdownMenuItem | PopoverDropdownMenuSeparator;

/**
 * PopoverDropdownMenu component props.
 *
 * Renders an anchored action menu that opens on trigger click.
 * Supports icon-only triggers (3-dot overflow), text triggers, and custom triggers.
 *
 * @since 0.16.0
 */
export interface PopoverDropdownMenuProps {
  /** Menu items and separators. */
  items: PopoverDropdownMenuEntry[];

  /** Called when an enabled menu item is clicked. */
  onSelect: (itemId: string) => void;

  /**
   * Trigger style.
   * - `'icon'` — renders a 3-dot (ellipsis-vertical) icon button (default)
   * - `'button'` — renders a text button with a chevron
   * - `'custom'` — renders `children` as the trigger
   *
   * @default 'icon'
   */
  triggerType?: 'icon' | 'button' | 'custom';

  /** Label for the trigger button (used with `triggerType: 'button'`). */
  triggerLabel?: string;

  /** Accessible label for the trigger (required for icon-only triggers). */
  ariaLabel?: string;

  /**
   * Preferred alignment of the menu relative to the trigger.
   * @default 'bottom-end'
   */
  align?: 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end';

  /** Custom trigger element (used with `triggerType: 'custom'`). */
  children?: React.ReactNode;

  /** Additional CSS class on the outer wrapper. */
  className?: string;

  /** Whether the menu is disabled (trigger is non-interactive). @default false */
  disabled?: boolean;

  /**
   * Render the open menu in a portal to `document.body`, positioned with `fixed`
   * coordinates against the trigger, instead of `position: absolute` inside the
   * wrapper. Use this when the menu lives inside a scroll/overflow container that
   * would otherwise clip it — e.g. an AG Grid cell. Keyboard nav, outside-click
   * dismissal, and selection are unchanged.
   *
   * Do NOT enable this inside a Web Component / Shadow DOM wrapper: a body-level
   * portal escapes the shadow root where the `<style>` block lives.
   *
   * @default false
   * @since 0.3.1
   */
  portal?: boolean;

  /**
   * Fixed height (px) for each menu item. When set, every item uses this height
   * instead of its default vertical padding. Useful for larger touch targets.
   *
   * @since 0.3.1
   */
  itemHeight?: number;

  /**
   * Gap (px) between the trigger and the open menu surface, used only by the
   * portaled variant. Positive values push the menu away from the trigger
   * (downward for `bottom-*` alignment, upward for `top-*`). Defaults to `3`.
   *
   * @default 3
   * @since 0.3.2
   */
  menuGap?: number;

  /**
   * Optional CSS selector for an ancestor element whose box supplies the
   * VERTICAL anchor (top/bottom) of the portaled menu, instead of the trigger
   * itself. The horizontal anchor stays on the trigger. Use this when the
   * trigger's box does not match the visual row it sits in — e.g. a fixed-size
   * grid row-actions button whose square is taller than a dense row, which
   * would otherwise make the menu's gap look different per density. When the
   * selector matches no ancestor, the trigger box is used (same as omitting it).
   * Portaled variant only.
   *
   * @since 0.3.2
   */
  verticalAnchorSelector?: string;

  /**
   * Height (px) of the icon (kebab) trigger's square box. Overrides the default
   * 39px HEIGHT only — the width stays fixed. Use this when the host row is
   * shorter than 39px (e.g. a dense grid row) so the active box's top/bottom
   * borders are not clipped by the row's overflow. Applies only to the `'icon'`
   * trigger type.
   *
   * @default 39
   * @since 0.3.2
   */
  triggerHeight?: number;
}
