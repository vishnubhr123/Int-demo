/**
 * CheckboxField component props.
 *
 * Represents one independent binary or tri-state selection.
 *
 * Design-system alignment:
 * - 16px × 16px indicator with 4px border-radius
 * - Unchecked: neutral border (#9fa6bc), white surface
 * - Checked: green fill (#23890b), white check glyph
 * - Indeterminate: green fill (#23890b), white minus glyph
 * - Focus: 3px green ring (#bee8b4)
 * - Disabled: muted colors, no interaction
 * - Label + optional explainer text
 *
 * @see design-system/components/atoms/checkbox-field.yaml
 * @since 0.5.0
 */
export interface CheckboxFieldProps {
  /**
   * Visible label identifying the checkbox.
   */
  label: string;

  /**
   * Whether the checkbox is checked.
   */
  checked?: boolean;

  /**
   * Default checked state (uncontrolled mode).
   */
  defaultChecked?: boolean;

  /**
   * Whether the checkbox is in an indeterminate (mixed) state.
   * Used for parent checkboxes with partially-selected children.
   * @default false
   */
  indeterminate?: boolean;

  /**
   * Callback fired when the checkbox is toggled.
   * @param checked - The new checked state
   */
  onChange?: (checked: boolean) => void;

  /**
   * Optional explainer text below the label.
   * Associated via `aria-describedby` when it provides decision-critical context.
   */
  explainer?: string;

  /**
   * Whether the checkbox is disabled.
   * @default false
   */
  disabled?: boolean;

  /**
   * HTML name attribute for form submission.
   */
  name?: string;

  /**
   * The value submitted with the form when checked.
   */
  value?: string;

  /**
   * Additional CSS class name(s).
   */
  className?: string;

  /**
   * DOM id for the input element.
   */
  id?: string;
}
