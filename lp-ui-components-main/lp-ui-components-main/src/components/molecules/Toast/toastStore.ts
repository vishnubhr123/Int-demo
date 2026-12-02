import type { ToastConfig, ToastInstance } from './types';

type Listener = () => void;

let toasts: ToastInstance[] = [];
const listeners: Set<Listener> = new Set();
let maxToasts = 5;

function notify() {
  listeners.forEach((fn) => fn());
}

let counter = 0;

/**
 * Set the maximum number of toasts kept in the store.
 * When exceeded, the oldest toast is removed.
 */
export function setMaxToasts(max: number): void {
  maxToasts = max;
}

/**
 * Add a toast to the stack.
 * If `id` matches an existing toast, it updates instead of stacking.
 */
export function addToast(config: ToastConfig): string {
  const id = config.id ?? `toast-${++counter}`;
  const tone = config.tone ?? 'info';

  // Default duration: 5000 for all tones (including danger), 7000 if body present.
  // Pass `duration: 0` / `duration: false` explicitly for manual-dismiss-required toasts.
  let duration: number;
  if (config.duration === false || config.duration === 0) {
    duration = 0;
  } else if (config.duration != null) {
    duration = config.duration;
  } else {
    duration = config.body ? 7000 : 5000;
  }

  const instance: ToastInstance = {
    id,
    title: config.title,
    body: config.body,
    tone,
    duration,
    dismissible: config.dismissible ?? true,
    createdAt: Date.now(),
    paused: false,
    dismissing: false,
  };

  // Deduplicate: update existing toast with same ID
  const existingIndex = toasts.findIndex((t) => t.id === id);
  if (existingIndex >= 0) {
    toasts = [...toasts];
    toasts[existingIndex] = instance;
  } else {
    toasts = [...toasts, instance];
    // Evict oldest when max is exceeded
    while (toasts.length > maxToasts) {
      toasts.shift();
    }
  }

  notify();
  return id;
}

/**
 * Remove a toast by ID (with exit animation).
 * Sets `dismissing: true` first, then removes after 200ms for the exit animation.
 */
export function removeToast(id: string): void {
  // Mark as dismissing
  toasts = toasts.map((t) => (t.id === id ? { ...t, dismissing: true } : t));
  notify();

  // Actually remove after exit animation
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    notify();
  }, 200);
}

/**
 * Pause/resume a toast's auto-dismiss timer.
 */
export function pauseToast(id: string, paused: boolean): void {
  toasts = toasts.map((t) => (t.id === id ? { ...t, paused } : t));
  notify();
}

/**
 * Get current toast list (snapshot).
 */
export function getToasts(): ToastInstance[] {
  return toasts;
}

/**
 * Subscribe to toast state changes.
 */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Remove all toasts immediately.
 */
export function dismissAll(): void {
  toasts = [];
  notify();
}

/**
 * Convenience methods for creating toasts by tone.
 */
export const toast = {
  info: (title: string, opts?: Omit<ToastConfig, 'title' | 'tone'>) => addToast({ title, tone: 'info', ...opts }),
  success: (title: string, opts?: Omit<ToastConfig, 'title' | 'tone'>) => addToast({ title, tone: 'success', ...opts }),
  warning: (title: string, opts?: Omit<ToastConfig, 'title' | 'tone'>) => addToast({ title, tone: 'warning', ...opts }),
  danger: (title: string, opts?: Omit<ToastConfig, 'title' | 'tone'>) => addToast({ title, tone: 'danger', ...opts }),
  dismiss: removeToast,
  dismissAll,
};
