/**
 * Validation/visual state for the InputField.
 *
 * @since 0.3.0
 */
export type InputFieldState = 'default' | 'error' | 'success' | 'caution' | 'disabled';

/**
 * InputField component props – fully dynamic, data-driven configuration.
 *
 * A single-line text/numeric input with label, validation states,
 * optional prefix/suffix indicators, and optional action icon.
 *
 * Design-system alignment:
 * - 40px control height
 * - 6px border radius (radius.control token)
 * - 12px bold label with 6px left inset
 * - 14px light input value
 * - Focus ring: 4px rgba(0,83,144,0.24)
 * - Error ring: 4px #fabcb3
 * - Numeric right-alignment with tabular-nums
 *
 * @see design-system/components/atoms/input-field.yaml
 * @since 0.3.0
 */
export interface InputFieldProps {
  /**
   * Visible label text (title-case recommended).
   * Associated with the input via `htmlFor`.
   */
  label: string;
  /**
   * Visually hides the label while keeping it as the accessible name. Use when the label is shown
   * elsewhere, e.g. in a label column next to the field. @default false @since 0.2.34
   */
  hideLabel?: boolean;

  /**
   * Current field value.
   */
  value?: string;

  /**
   * Placeholder text shown when value is empty.
   */
  placeholder?: string;

  /**
   * Input type.
   * Use `'date'` for a native date picker (ISO `yyyy-mm-dd` value).
   * @default 'text'
   */
  type?: 'text' | 'email' | 'password' | 'tel' | 'url' | 'search' | 'date';

  /**
   * Input mode hint for mobile keyboards.
   * Use `'numeric'` or `'decimal'` for number-like fields that need type="text" for formatting.
   */
  inputMode?: 'text' | 'numeric' | 'decimal' | 'tel' | 'email' | 'url' | 'search';

  /**
   * Whether the field contains a numeric value.
   * When true, right-aligns the value and uses tabular-nums.
   * @default false
   */
  numeric?: boolean;

  /**
   * Validation/visual state.
   * @default 'default'
   */
  state?: InputFieldState;

  /**
   * Helper text displayed below the field.
   */
  helperText?: string;

  /**
   * Error text displayed below the field.
   * When set, field shows error styling regardless of `state`.
   */
  errorText?: string;

  /**
   * Success text displayed below the field.
   */
  successText?: string;

  /**
   * Caution text displayed below the field.
   */
  cautionText?: string;

  /**
   * Non-interactive prefix content (e.g. "$", "https://").
   * Displayed inside the field on the left.
   */
  prefix?: string;

  /**
   * Non-interactive suffix content (e.g. "%", "kg", "USD").
   * Displayed inside the field on the right.
   */
  suffix?: string;

  /**
   * Whether the field is disabled.
   * @default false
   */
  disabled?: boolean;

  /**
   * Whether the field is read-only.
   * @default false
   */
  readOnly?: boolean;

  /**
   * Whether the field is required.
   * @default false
   */
  required?: boolean;

  /**
   * HTML `name` attribute for form submission.
   */
  name?: string;

  /**
   * HTML `autocomplete` attribute.
   */
  autoComplete?: string;

  /**
   * Maximum character length.
   */
  maxLength?: number;

  /**
   * Callback fired on value change.
   */
  onChange?: (value: string) => void;

  /**
   * Callback fired on blur.
   */
  onBlur?: () => void;

  /**
   * Callback fired on focus.
   */
  onFocus?: () => void;

  /**
   * Additional CSS class name(s) on the outer container.
   */
  className?: string;

  /**
   * DOM id for the input element.
   * Auto-generated if not provided.
   */
  id?: string;

  /**
   * Control height.
   * - `'sm'` — 32px
   * - `'md'` — 40px (default)
   * - `'lg'` — 48px
   * @default 'md'
   */
  size?: import('../../../tokens').ComponentSize;
}
