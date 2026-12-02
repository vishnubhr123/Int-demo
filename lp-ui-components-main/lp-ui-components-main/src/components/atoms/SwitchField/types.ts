/**
 * SwitchField component props.
 *
 * A toggle switch for settings and modes with immediate effect.
 *
 * Design-system alignment:
 * - 40px × 20px track, 15px thumb, full border-radius
 * - Off: dark neutral border + thumb, white background
 * - On: green fill (#23890b), white thumb
 * - Focus: 3px green ring (#bee8b4)
 * - Disabled: muted colors, no interaction
 * - Label + optional explainer text
 *
 * @see design-system/components/atoms/switch-field.yaml
 * @since 0.3.0
 */
export interface SwitchFieldProps {
  /**
   * Visible label identifying the setting.
   */
  label: string;

  /**
   * Whether the switch is on (checked).
   */
  checked?: boolean;

  /**
   * Default checked state (uncontrolled mode).
   */
  defaultChecked?: boolean;

  /**
   * Callback fired when the switch is toggled.
   */
  onChange?: (checked: boolean) => void;

  /**
   * Optional explainer text below the label.
   */
  explainer?: string;

  /**
   * Whether the switch is disabled.
   * @default false
   */
  disabled?: boolean;

  /**
   * HTML name attribute for form submission.
   */
  name?: string;

  /**
   * Additional CSS class name(s).
   */
  className?: string;

  /**
   * DOM id for the input element.
   */
  id?: string;
}
