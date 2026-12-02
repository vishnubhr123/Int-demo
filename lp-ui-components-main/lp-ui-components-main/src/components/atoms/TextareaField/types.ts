/**
 * Validation/visual state for the TextareaField.
 *
 * @since 0.4.0
 */
export type TextareaFieldState = 'default' | 'error' | 'disabled';

/**
 * TextareaField component props – fully dynamic, data-driven configuration.
 *
 * A multi-line text input with label, validation states, and optional
 * character count. Aligned with the Convergence design system.
 *
 * Design-system alignment:
 * - 6px border radius (radius.control token)
 * - 12px bold label with 6px left inset
 * - 14px light-weight input value
 * - Focus: primary-blue border + 4px ring
 * - Error state with error ring and text
 * - Disabled styling with reduced contrast
 *
 * @see design-system/components/atoms/textarea-field.yaml
 * @since 0.4.0
 */
export interface TextareaFieldProps {
  /**
   * Visible label text (title-case recommended).
   * Associated with the textarea via `htmlFor`.
   */
  label: string;

  /**
   * Current field value.
   */
  value?: string;

  /**
   * Placeholder text shown when value is empty.
   */
  placeholder?: string;

  /**
   * Validation/visual state.
   * @default 'default'
   */
  state?: TextareaFieldState;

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
   * Number of visible text rows.
   * @default 4
   */
  rows?: number;

  /**
   * Whether the textarea is resizable.
   * @default 'vertical'
   */
  resize?: 'none' | 'vertical' | 'horizontal' | 'both';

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
   * Maximum character length.
   * When set, a character counter is displayed below the field.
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
   * DOM id for the textarea element.
   * Auto-generated if not provided.
   */
  id?: string;
}
