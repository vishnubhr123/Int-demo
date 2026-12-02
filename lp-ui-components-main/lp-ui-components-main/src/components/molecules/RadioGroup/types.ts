/**
 * An option in a RadioGroup.
 *
 * @since 0.5.0
 */
export interface RadioGroupOption {
  /** Unique value for this option. */
  value: string;
  /** Visible label for this option. */
  label: string;
  /** Optional explainer text below the label. */
  explainer?: string;
  /** Whether this option is disabled. */
  disabled?: boolean;
}

/**
 * RadioGroup component props.
 *
 * Groups mutually exclusive radio options under a shared legend.
 *
 * Design-system alignment:
 * - Uses `<fieldset>` + `<legend>` for grouped accessibility
 * - 8px vertical gap between options
 * - 12px bold legend label matching form field patterns
 * - Each option renders a RadioField atom
 * - Arrow keys cycle between options (native radio group behavior)
 *
 * @see design-system/components/molecules/radio-group.yaml
 * @since 0.5.0
 */
export interface RadioGroupProps {
  /**
   * Group legend/label.
   */
  label: string;

  /**
   * Shared name for all radio inputs in this group.
   */
  name: string;

  /**
   * Available options.
   */
  options: RadioGroupOption[];

  /**
   * Currently selected value.
   */
  value?: string;

  /**
   * Callback fired when selection changes.
   * @param value - The newly selected value
   */
  onChange?: (value: string) => void;

  /**
   * Layout direction.
   * @default 'vertical'
   */
  direction?: 'vertical' | 'horizontal';

  /**
   * Whether the entire group is disabled.
   * @default false
   */
  disabled?: boolean;

  /**
   * Error message for the group.
   */
  errorText?: string;

  /**
   * Additional CSS class name(s).
   */
  className?: string;

  /**
   * DOM id.
   */
  id?: string;
}
