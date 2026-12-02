import type { ReactNode } from 'react';

/**
 * A single tab item definition.
 *
 * @since 0.3.0
 */
export interface TabItem {
  /** Unique key identifying this tab. */
  key: string;
  /** Visible label text. */
  label: string;
  /** Optional count displayed as a badge next to the label. */
  count?: number;
  /** Whether this tab is disabled (visible but not selectable). */
  disabled?: boolean;
}

/**
 * Tabs visual variant.
 *
 * - `'standard'` – Bordered card-style tabs (69px height, full border, 6px radius)
 * - `'listing'` – Compact listing-band tabs (56px height, bottom border only, no radius)
 *
 * @since 0.3.0
 */
export type TabsVariant = 'standard' | 'listing';

/**
 * Tabs component props – fully dynamic, data-driven configuration.
 *
 * A page-level tab group for organizing sections in dense feature areas.
 *
 * Design-system alignment:
 * - Standard: 69px min-height, bordered, 6px radius, white surface
 * - Listing: 56px min-height, bottom border only, no radius
 * - Tab items: 14px medium-weight text, passive color
 * - Active tab: primary-blue text, extra-bold, 3px caution-orange underline
 * - Hover: subtle background
 * - Focus: inset primary ring + outer focus ring
 *
 * @see design-system/components/molecules/page-tab-group.yaml
 * @see design-system/components/molecules/page-tab.yaml
 * @since 0.3.0
 */
export interface TabsProps {
  /**
   * Array of tab items to render.
   * At least two items are recommended.
   */
  items: TabItem[];

  /**
   * Currently active tab key.
   * Must match one of `items[].key`.
   */
  activeKey: string;

  /**
   * Callback fired when a tab is activated.
   */
  onChange?: (key: string) => void;

  /**
   * Visual variant.
   * @default 'standard'
   */
  variant?: TabsVariant;

  /**
   * Accessible label for the tab group.
   * Required for screen readers to identify the section switcher.
   * @example 'Invoice sections', 'Budget views'
   */
  ariaLabel?: string;

  /**
   * Additional CSS class name(s) on the outer container.
   */
  className?: string;

  /**
   * DOM id for the tab group container.
   */
  id?: string;
  /**
   * Independent control rendered beside the ACTIVE tab only (design-system
   * `page-tab-active-companion`), for example a filter launcher icon button.
   *
   * It is not a tab: it is rendered outside the tablist (which then owns only tabs, as ARIA
   * requires) and placed over space reserved after the active tab. It is not part of the roving
   * focus order (it follows the active tab in the Tab order), and it never
   * changes the active tab. The active underline extends under it so the tab
   * and its companion read as one unit. Pass a stable element (or a host
   * element a portal can fill); it is mounted only while a tab is active.
   * React only - the `<lp-tabs>` web component does not expose it.
   *
   * @since 0.2.43
   */
  activeCompanion?: ReactNode;
}
