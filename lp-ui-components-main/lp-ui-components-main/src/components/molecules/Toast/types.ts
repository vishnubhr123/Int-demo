/**
 * Toast notification types.
 *
 * Communicates transient system or workflow feedback without
 * taking over the page or shifting layout.
 *
 * Design-system alignment:
 * - Floating surface with 6px radius, 1px semantic border
 * - Placement: top-right (configurable)
 * - Tones: info (primary), success (green), warning (orange), danger (red)
 * - Auto-dismiss: 4-6s for short, 6-8s with body text (all tones, including danger)
 * - Opt into manual-dismiss-required with `duration: 0`
 * - Pause timer on hover/focus
 * - `role="status"` for info/success/warning, `role="alert"` for danger
 *
 * @see design-system/components/molecules/toast-notification.yaml
 * @since 0.5.0
 */

/**
 * Toast tone/variant determines color, icon, and ARIA semantics.
 */
export type ToastTone = 'info' | 'success' | 'warning' | 'danger';

/**
 * Position of the toast stack on the viewport.
 */
export type ToastPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'top-center' | 'bottom-center';

/**
 * Configuration for creating a toast notification.
 */
export interface ToastConfig {
  /**
   * Short message title (required).
   * Keep concise enough to scan quickly.
   */
  title: string;

  /**
   * Optional supporting copy.
   * Use for additional context on the action or failure.
   */
  body?: string;

  /**
   * Visual tone and semantic role of the toast.
   * - `'info'` — neutral system feedback (role="status")
   * - `'success'` — completed action confirmation (role="status")
   * - `'warning'` — temporary caution (role="status")
   * - `'danger'` — failed action or error (role="alert")
   * @default 'info'
   */
  tone?: ToastTone;

  /**
   * Auto-dismiss duration in milliseconds.
   * - Set to `0` or `false` for manual-dismiss-required (e.g. work-affecting errors).
   * - Default: 5000ms for every tone (including `danger`), 7000ms when `body` is present.
   * - Per spec: 4000-6000 for short, 6000-8000 with body.
   */
  duration?: number | false;

  /**
   * Whether the toast can be dismissed by the user.
   * @default true
   */
  dismissible?: boolean;

  /**
   * Unique ID for deduplication.
   * If a toast with the same ID exists, it will be updated rather than stacked.
   */
  id?: string;
}

/**
 * Internal toast instance (with runtime state).
 */
export interface ToastInstance extends Required<Pick<ToastConfig, 'title' | 'tone' | 'dismissible'>> {
  id: string;
  body?: string;
  duration: number;
  createdAt: number;
  paused: boolean;
  /** Whether the toast is animating out before removal. */
  dismissing: boolean;
}

/**
 * Props for the ToastContainer component.
 */
export interface ToastContainerProps {
  /**
   * Position of the toast stack on the viewport.
   * @default 'top-right'
   */
  position?: ToastPosition;

  /**
   * Maximum number of visible toasts before collapsing.
   * @default 5
   */
  maxVisible?: number;

  /**
   * Whether clicking anywhere on a toast dismisses it (not just the × button).
   * @default false
   */
  dismissOnClick?: boolean;

  /**
   * Whether to show the × dismiss button on toasts.
   * Set to `false` to hide the button (useful with `dismissOnClick: true`).
   * Individual toast `dismissible` setting still controls whether dismiss is possible.
   * @default true
   */
  showDismissButton?: boolean;

  /**
   * Additional CSS class for the container.
   */
  className?: string;
}
