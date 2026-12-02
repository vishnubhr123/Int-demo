/**
 * An option in a CheckboxGroup.
 *
 * @since 0.5.0
 */
export interface CheckboxGroupOption {
  /** Unique value submitted when checked. */
  value: string;
  /** Visible label for this option. */
  label: string;
  /** Optional explainer text below the label. */
  explainer?: string;
  /** Whether this option is disabled. */
  disabled?: boolean;
}

/**
 * CheckboxGroup component props.
 *
 * Groups multiple independent checkboxes under a shared legend.
 *
 * Design-system alignment:
 * - Uses `<fieldset>` + `<legend>` for grouped accessibility
 * - 8px vertical gap between options
 * - 12px bold legend label matching form field patterns
 * - Each option renders a CheckboxField atom
 *
 * @see design-system/components/molecules/checkbox-group.yaml
 * @since 0.5.0
 */
export interface CheckboxGroupProps {
  /**
   * Group legend/label.
   */
  label: string;

  /**
   * Available options.
   */
  options: CheckboxGroupOption[];

  /**
   * Currently selected values.
   */
  value?: string[];

  /**
   * Callback fired when any checkbox is toggled.
   * @param values - The new set of selected values
   */
  onChange?: (values: string[]) => void;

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
