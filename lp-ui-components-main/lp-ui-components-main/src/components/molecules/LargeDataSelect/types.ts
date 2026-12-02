import type React from 'react';

/**
 * Selection mode for {@link LargeDataSelect}.
 * - `'single'` — one value; selecting closes the menu.
 * - `'multi'` — many values; selecting toggles and the menu stays open.
 *
 * @since 0.6.0
 */
export type LargeDataSelectMode = 'single' | 'multi';

/**
 * Action performed by the multi-select count summary affordance.
 * - `'clear'` — clears the current selection.
 * - `'reset'` — resets the selection to its initial / default state.
 *
 * @since 0.6.0
 */
export type LargeDataCountAction = 'clear' | 'reset';

/**
 * Visual / interaction state of the control. Controlled by the parent.
 *
 * @since 0.6.0
 */
export type LargeDataSelectState =
  | 'default'
  | 'focused'
  | 'open'
  | 'disabled'
  | 'error'
  | 'loading'
  | 'empty'
  | 'hover-clear';

/**
 * Visual state of the in-menu search field.
 *
 * @since 0.6.0
 */
export type LargeDataSearchState = 'default' | 'focused' | 'filled' | 'filled-with-clear';

/**
 * A single option in the {@link LargeDataSelect} listbox.
 *
 * @since 0.6.0
 */
export interface LargeDataSelectOption {
  /** Unique value for programmatic tracking. */
  value: string;
  /** Human-readable label displayed in the listbox and trigger. */
  label: string;
  /** Pre-selected hint (snapshots). The controlled `selectedValues` is authoritative. */
  selected?: boolean;
  /** When true, the option is visible but not selectable. */
  disabled?: boolean;
  /** Hierarchy indentation depth for single-select trees (0 = root, 1/2 = nested). */
  depth?: 0 | 1 | 2;
  /** Secondary muted line rendered under the label (e.g. an address). */
  supportingText?: string;
}

/**
 * Non-option status rendered inside the open menu in place of the option list.
 *
 * @since 0.6.0
 */
export interface LargeDataSelectMenuStatus {
  /** Which status to render. */
  kind: 'loading' | 'empty' | 'error' | 'minimum-query';
  /** Optional override message. Sensible defaults are used when omitted. */
  message?: string;
}

/**
 * LargeDataSelect component props.
 *
 * A searchable single / multi-select listbox designed for large data sets,
 * selected-count summaries, and compact single selects. It is a **fully
 * controlled** component: the parent owns `selectedValues`, `searchValue`,
 * and open state (via `state === 'open'` and `onOpenChange`), and the
 * component emits changes through the `on*` callbacks only.
 *
 * @see src/components/molecules/MultiSelect — the closest sibling
 * @since 0.6.0
 */
export interface LargeDataSelectProps {
  /** DOM id for the trigger button. */
  id?: string;

  /** Title-case visible field label. */
  label: string;

  /** Selection mode. */
  mode: LargeDataSelectMode;

  /**
   * Action performed by the multi-select count summary affordance.
   * @default 'clear'
   */
  countAction?: LargeDataCountAction;

  /** Accessible / visible label for the count action. */
  countActionLabel?: string;

  /**
   * When true, the count badge is a plain, non-interactive indicator that always shows
   * the selected count — it never swaps to the clear/reset action icon and does not fire
   * `onCountAction`. Use when the reset/clear affordance lives elsewhere (e.g. a separate
   * "Reset Filters" button) and the badge should only communicate how many are selected.
   * @default false
   */
  staticCountBadge?: boolean;

  /** Placeholder shown on the trigger when nothing is selected. */
  placeholder?: string;

  /** Options to render. When `filterOptions` is true these are filtered locally. */
  options: LargeDataSelectOption[];

  /** Controlled selected values (array of option value strings). */
  selectedValues?: string[];

  /**
   * Snapshots of currently-selected options so the trigger / summary can render
   * labels even when the matching option isn't in the current (filtered) list.
   */
  selectedOptionSnapshots?: LargeDataSelectOption[];

  /** Controlled visual / interaction state. `'open'` opens the menu. */
  state?: LargeDataSelectState;

  /** Controlled search query. */
  searchValue?: string;

  /** Controlled visual state of the search field. */
  searchState?: LargeDataSearchState;

  /** Placeholder for the search field. */
  searchPlaceholder?: string;

  /** Whether to render the in-menu search field. */
  includeSearch?: boolean;

  /** Whether to render the multi-select "Select All" row. */
  includeSelectAll?: boolean;

  /** Whether to render the Clear Selection + Done footer. */
  showFooter?: boolean;

  /** Compact list variant — small list, no search / scroll affordances. */
  compactList?: boolean;

  /**
   * Whether to filter `options` locally by label.
   * Set false when the parent supplies pre-filtered remote results.
   * @default true
   */
  filterOptions?: boolean;

  /** Non-option status rendered in place of the option list. */
  menuStatus?: LargeDataSelectMenuStatus;

  /**
   * Label for the footer Clear Selection button.
   * @default 'Clear Selection'
   */
  clearLabel?: string;

  /**
   * Label for the footer Done button.
   * @default 'Done'
   */
  doneLabel?: string;

  /** Whether the whole control is disabled. */
  disabled?: boolean;

  /** Additional CSS class on the outer container. */
  className?: string;

  /** When true, trigger + menu span the container width. */
  fitToContainer?: boolean;

  /**
   * Menu width when not fitting to container.
   * @default 250
   */
  menuWidth?: React.CSSProperties['width'];

  /** Viewport-clamped maximum list height, in pixels. */
  preferredOptionsMaxHeight?: number;

  /** Forwarded ref to the trigger button. */
  triggerRef?: React.Ref<HTMLButtonElement>;

  /** Id of external helper / description text, wired onto the trigger. */
  ariaDescribedBy?: string;

  /** Fired when the menu should open or close. */
  onOpenChange?: (open: boolean) => void;

  /** Fired when the search query changes. */
  onSearchChange?: (value: string) => void;

  /** Fired when the clear-search affordance is used. */
  onClearSearch?: () => void;

  /** Fired when an option is activated. In multi mode this usually toggles. */
  onOptionSelect?: (option: LargeDataSelectOption) => void;

  /**
   * Fired when Select All is toggled.
   * @param visibleOptions - The currently visible (selectable) options.
   * @param nextSelected - Whether they should become selected (true) or cleared (false).
   */
  onSelectAll?: (visibleOptions?: LargeDataSelectOption[], nextSelected?: boolean) => void;

  /** Fired when the count summary action (clear / reset) is used. */
  onCountAction?: () => void;

  /** Fired when the footer Clear Selection button is used. */
  onClearSelection?: () => void;

  /** Fired when the footer Done button is used. */
  onDone?: () => void;
}
