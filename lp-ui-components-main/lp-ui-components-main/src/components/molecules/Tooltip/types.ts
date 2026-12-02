/**
 * Tooltip component props.
 *
 * Provides short explanatory text for compact controls, badges, icons,
 * and dense UI elements without changing page layout.
 *
 * Design-system alignment:
 * - Dark surface (#31374a), white text, 6px radius
 * - 12px font, medium weight
 * - Show on hover (with delay) and keyboard focus
 * - Hide on pointer leave, blur, Escape
 * - Non-interactive — no links, buttons, or inputs inside
 * - Connected via aria-describedby
 * - Collision-aware positioning
 *
 * @see design-system/components/molecules/tooltip.yaml
 * @since 0.5.0
 */
export interface TooltipProps {
  /**
   * The tooltip content text.
   * Keep to a short phrase or sentence.
   */
  content: string;

  /**
   * The trigger element that the tooltip describes.
   * Must be a single focusable React element (button, link, badge, etc.).
   */
  children: React.ReactNode;

  /**
   * Preferred placement of the tooltip relative to the trigger.
   * Adjusts automatically on viewport collision.
   * @default 'top'
   */
  placement?: 'top' | 'right' | 'bottom' | 'left';

  /**
   * Delay in ms before showing the tooltip on hover.
   * @default 200
   */
  showDelay?: number;

  /**
   * Delay in ms before hiding the tooltip after pointer leaves.
   * @default 100
   */
  hideDelay?: number;

  /**
   * Whether the tooltip is disabled (never shows).
   * @default false
   */
  disabled?: boolean;

  /**
   * What triggers the tooltip to show.
   * - `'hover'` — show on mouseenter, hide on mouseleave (default)
   * - `'click'` — toggle on click, hide on outside click or Escape
   * - `'focus'` — show on focus only, hide on blur
   * - `'hover-focus'` — show on hover OR focus (default behavior matches this)
   *
   * Note: keyboard focus always shows the tooltip regardless of this prop
   * (accessibility requirement). This prop controls pointer behavior.
   * @default 'hover'
   */
  trigger?: 'hover' | 'click' | 'focus' | 'hover-focus';

  /**
   * Container element to portal the tooltip into.
   * - `undefined` (default) — portals to `document.body`
   * - `true` — portals to `document.body` (same as default, explicit)
   * - `HTMLElement` — portals to the provided element
   * - `false` — renders inline (no portal, use only if you know parent won't clip)
   *
   * Defaults to body portal so `position: fixed` works in all contexts
   * (including Storybook Docs, modals, scroll containers).
   * @default undefined (portals to body)
   */
  container?: HTMLElement | boolean;

  /**
   * Additional CSS class for the tooltip surface.
   */
  className?: string;

  /**
   * Custom id for the tooltip element.
   * Auto-generated if not provided.
   */
  id?: string;
}
