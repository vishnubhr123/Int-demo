/**
 * A single option in the select listbox.
 *
 * @since 0.3.0
 */
export interface SelectOption {
  /** Unique value submitted/tracked programmatically. */
  value: string;
  /** Human-readable label displayed in the trigger and listbox. */
  label: string;
  /** When true, the option is visible but not selectable. */
  disabled?: boolean;
}

/**
 * SingleSelect component props – fully dynamic, data-driven configuration.
 *
 * A compact single-value select for filters, forms, and controls.
 * Uses native button-backed combobox semantics with a listbox overlay.
 *
 * Design-system alignment:
 * - 40px control height, 6px border radius
 * - 12px bold label with 6px left inset
 * - 14px light-weight value, muted placeholder
 * - Right-side chevron (action affordance)
 * - Listbox renders as overlay (never shifts layout)
 * - Focus ring: 4px rgba(0,83,144,0.24)
 * - Error ring: 4px #fabcb3
 * - Selected option: primary highlight background + check icon
 *
 * @see design-system/components/atoms/single-select.yaml
 * @since 0.3.0
 */
export interface SingleSelectProps {
  /**
   * Visible label text (title-case recommended).
   * When omitted, no label is rendered — use `ariaLabel` for accessibility
   * (e.g., when embedding inside a DataGrid cell).
   */
  label?: string;

  /**
   * Currently selected value.
   * Must match one of the `options[].value` entries.
   */
  value?: string;

  /**
   * Placeholder text when no value is selected.
   * @default 'Select'
   */
  placeholder?: string;

  /**
   * Available options.
   */
  options: SelectOption[];

  /**
   * Callback fired when an enabled option is selected.
   */
  onChange?: (value: string) => void;

  /**
   * Helper text below the field.
   */
  helperText?: string;

  /**
   * Error text below the field. Sets error styling.
   */
  errorText?: string;

  /**
   * Whether the select is disabled.
   * @default false
   */
  disabled?: boolean;

  /**
   * Whether the field is required.
   * @default false
   */
  required?: boolean;

  /**
   * HTML name attribute for form submission.
   */
  name?: string;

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
   * Required for accessibility when `label` is omitted (e.g., inside a DataGrid cell).
   */
  ariaLabel?: string;

  /**
   * Control height in pixels. Overrides the default 40px.
   * Useful when embedding inside DataGrid cells or compact layouts.
   * - `'sm'` — 32px
   * - `'md'` — 40px (default)
   * - `'lg'` — 48px
   * @default 'md'
   */
  size?: import('../../../tokens').ComponentSize;

  /**
   * When true, renders the dropdown listbox in a portal (appended to document.body).
   * Use this when the SingleSelect is inside a container with `overflow: hidden`
   * (e.g., AG Grid cells, modals with scroll constraints).
   *
   * @default false
   * @since 0.5.0
   */
  portal?: boolean;
}
