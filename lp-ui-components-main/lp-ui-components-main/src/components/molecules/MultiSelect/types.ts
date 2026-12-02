import type { ComponentSize } from '../../../tokens';

/**
 * A single option in the multi-select listbox.
 *
 * @since 0.5.0
 */
export interface MultiSelectOption {
  /** Unique value for programmatic tracking. */
  value: string;
  /** Human-readable label displayed in the listbox. */
  label: string;
  /** When true, the option is visible but not selectable. */
  disabled?: boolean;
  /** Hierarchy indentation depth (0 = root, 1/2 = nested). */
  depth?: 0 | 1 | 2;
}

/**
 * MultiSelect component props – fully dynamic, data-driven configuration.
 *
 * A searchable multi-value select with checkboxes, Select All, count badge,
 * and footer actions. Supports both single and multi selection modes.
 *
 * Design-system alignment:
 * - 40px control height, 6px border radius
 * - 12px bold label with 6px left inset
 * - Checkbox indicators per option (green selected state)
 * - Search input with clear action
 * - Select All / Clear / Done footer
 * - Count badge with inline clear
 * - Portal mode for overflow:hidden containers
 *
 * @see design-system/components/molecules/large-data-select.yaml
 * @since 0.5.0
 */
export interface MultiSelectProps {
  /**
   * Visible label text.
   * When omitted, no label is rendered — use `ariaLabel` for accessibility.
   */
  label?: string;

  /**
   * Selection mode.
   * - `'multi'` — multiple options selectable with checkboxes (default)
   * - `'single'` — single option, closes on select (like SingleSelect but with search)
   * @default 'multi'
   */
  mode?: 'single' | 'multi';

  /**
   * Placeholder text when no value is selected.
   * @default 'Select items...'
   */
  placeholder?: string;

  /**
   * Available options.
   */
  options: MultiSelectOption[];

  /**
   * Currently selected values (array of option value strings).
   */
  selectedValues?: string[];

  /**
   * Whether the component is disabled.
   * @default false
   */
  disabled?: boolean;

  /**
   * Whether to show the search input in the dropdown.
   * @default true
   */
  includeSearch?: boolean;

  /**
   * Whether to show a "Select All" checkbox (multi mode only).
   * @default true (when mode is 'multi')
   */
  includeSelectAll?: boolean;

  /**
   * Whether to show the footer with Clear/Done buttons (multi mode only).
   * @default true (when mode is 'multi')
   */
  showFooter?: boolean;

  /**
   * Label for the Clear Selection footer button.
   * @default 'Clear Selection'
   */
  clearLabel?: string;

  /**
   * Label for the Done footer button.
   * @default 'Done'
   */
  doneLabel?: string;

  /**
   * Whether to perform client-side filtering on options.
   * Set to false when options are already filtered server-side.
   * @default true
   */
  filterOptions?: boolean;

  /**
   * Error text below the field. Enables error styling.
   */
  errorText?: string;

  /**
   * Helper text below the field.
   */
  helperText?: string;

  /**
   * Whether the field is required.
   * @default false
   */
  required?: boolean;

  /**
   * Callback fired when an option is toggled.
   */
  onOptionSelect?: (option: MultiSelectOption) => void;

  /**
   * Callback fired when Select All is toggled.
   * @param visibleOptions - The currently visible (filtered) options
   * @param nextSelected - Whether they should be selected (true) or deselected (false)
   */
  onSelectAll?: (visibleOptions: MultiSelectOption[], nextSelected: boolean) => void;

  /**
   * Callback fired when Clear Selection is clicked.
   */
  onClearSelection?: () => void;

  /**
   * Callback fired when Done is clicked.
   */
  onDone?: () => void;

  /**
   * Callback fired when the search input changes.
   */
  onSearchChange?: (value: string) => void;

  /**
   * Callback fired when the dropdown opens or closes.
   */
  onOpenChange?: (open: boolean) => void;

  /**
   * When true, renders the dropdown in a portal (document.body).
   * Use inside AG Grid cells or overflow:hidden containers.
   * @default false
   */
  portal?: boolean;

  /**
   * Control height.
   * @default 'md'
   */
  size?: ComponentSize;

  /**
   * Additional CSS class on the outer container.
   */
  className?: string;

  /**
   * DOM id for the trigger button.
   */
  id?: string;

  /**
   * Accessible label when no visible `label` is provided.
   */
  ariaLabel?: string;
}
