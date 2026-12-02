/**
 * Alert tone/severity variant.
 *
 * @since 0.5.0
 */
export type AlertVariant = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

/**
 * AlertInlineMessage component props.
 *
 * Communicates page, section, or form-level feedback without
 * interrupting the workflow.
 *
 * Design-system alignment:
 * - 6px border radius, 20px padding
 * - Semantic icon (decorative, aria-hidden)
 * - Toned background + border per variant
 * - Optional title + body text
 * - Optional action (button or link)
 * - Optional dismiss icon button
 * - role="status" for info/success/warning; role="alert" for danger
 *
 * @see design-system/components/molecules/alert-inline-message.yaml
 * @since 0.5.0
 */
export interface AlertInlineMessageProps {
  /**
   * Severity/tone of the message.
   * @default 'info'
   */
  variant?: AlertVariant;

  /**
   * Short operational title.
   */
  title: string;

  /**
   * Optional supporting detail or next step.
   */
  body?: string;

  /**
   * Optional action label (renders as a text button below the body).
   */
  actionLabel?: string;

  /**
   * Callback when the action is clicked.
   */
  onAction?: () => void;

  /**
   * Whether the message can be dismissed.
   * @default false
   */
  dismissible?: boolean;

  /**
   * Callback when the dismiss button is clicked.
   */
  onDismiss?: () => void;

  /**
   * Additional CSS class name(s).
   */
  className?: string;

  /**
   * DOM id.
   */
  id?: string;
}
