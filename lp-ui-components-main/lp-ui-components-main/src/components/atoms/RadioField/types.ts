/**
 * RadioField component props.
 *
 * Represents one option in a mutually exclusive choice set.
 *
 * Design-system alignment:
 * - 20px × 20px circular indicator
 * - Off: neutral border (#9fa6bc), white surface
 * - On: green fill (#23890b), white dot
 * - Focus: 3px green ring (#bee8b4)
 * - Error: red border + dot (#ec1f00)
 * - Disabled: muted colors, no interaction
 * - Label + optional explainer text
 *
 * @see design-system/components/atoms/radio-field.yaml
 * @since 0.5.0
 */
export interface RadioFieldProps {
  /**
   * Visible label identifying the radio option.
   */
  label: string;

  /**
   * The value submitted when this radio is selected.
   */
  value: string;

  /**
   * Shared name for all options in the same group.
   * Required for native radio group behavior.
   */
  name: string;

  /**
   * Whether this radio is currently selected.
   */
  checked?: boolean;

  /**
   * Default checked state (uncontrolled mode).
   */
  defaultChecked?: boolean;

  /**
   * Callback fired when this radio is selected.
   * @param value - The value of the selected radio
   */
  onChange?: (value: string) => void;

  /**
   * Optional explainer text below the label.
   * Associated via `aria-describedby` when it changes the user's decision.
   */
  explainer?: string;

  /**
   * Whether the radio is disabled.
   * @default false
   */
  disabled?: boolean;

  /**
   * Whether the radio is in an error state.
   * @default false
   */
  error?: boolean;

  /**
   * Additional CSS class name(s).
   */
  className?: string;

  /**
   * DOM id for the input element.
   */
  id?: string;
}
