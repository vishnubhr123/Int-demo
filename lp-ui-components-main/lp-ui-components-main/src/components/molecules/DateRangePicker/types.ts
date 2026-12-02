/**
 * Validation/visual state for the DateRangePicker.
 *
 * @since 0.6.0
 */
export type DateRangePickerState = 'default' | 'error' | 'disabled';

/**
 * DateRangePicker component props – visible-two-field-range variant.
 *
 * A compound date input showing two native `<input type="date">` fields
 * (From / To) side by side. Cross-bounding ensures an invalid (reversed)
 * range cannot be selected.
 *
 * Design-system alignment:
 * - 40px control height per field
 * - 6px border radius (radius.control token)
 * - 12px bold sub-labels with 6px left inset
 * - Focus ring: 4px rgba(0,83,144,0.24)
 * - Error ring: 4px #fabcb3
 * - `role="group"` with `aria-label` for the range
 *
 * @see design-system/components/molecules/date-range-picker.yaml
 * @since 0.6.0
 */
export interface DateRangePickerProps {
  /**
   * Accessible name for the range group.
   * Rendered as the group's `aria-label`.
   */
  label: string;

  /**
   * ISO `yyyy-mm-dd` start value; "" = empty.
   */
  fromValue: string;

  /**
   * ISO `yyyy-mm-dd` end value; "" = empty.
   */
  toValue: string;

  /**
   * Callback fired when the "From" date changes.
   */
  onFromChange: (value: string) => void;

  /**
   * Callback fired when the "To" date changes.
   */
  onToChange: (value: string) => void;

  /**
   * Visible sub-label for the start field.
   * @default 'From'
   */
  fromLabel?: string;

  /**
   * Visible sub-label for the end field.
   * @default 'To'
   */
  toLabel?: string;

  /**
   * Minimum selectable date (ISO `yyyy-mm-dd`).
   * Applied in addition to cross-field bounding.
   */
  minDate?: string;

  /**
   * Maximum selectable date (ISO `yyyy-mm-dd`).
   * Applied in addition to cross-field bounding.
   */
  maxDate?: string;

  /**
   * Validation/visual state.
   * @default 'default'
   */
  state?: DateRangePickerState;

  /**
   * Whether the picker is disabled.
   * @default false
   */
  disabled?: boolean;

  /**
   * Helper or error text displayed below the range.
   * Wired to both inputs via `aria-describedby`.
   */
  helperText?: string;

  /**
   * Additional CSS class name(s) on the outer container.
   */
  className?: string;

  /**
   * Control height.
   * - `'sm'` — 32px
   * - `'md'` — 40px (default)
   * - `'lg'` — 48px
   * @default 'md'
   */
  size?: import('../../../tokens').ComponentSize;
}
