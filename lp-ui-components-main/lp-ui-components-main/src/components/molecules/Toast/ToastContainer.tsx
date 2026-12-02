import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { ToastContainerProps, ToastPosition } from './types';
import { getToasts, subscribe, setMaxToasts } from './toastStore';
import { ToastItem } from './Toast';

const POSITION_STYLES: Record<ToastPosition, React.CSSProperties> = {
  'top-right': { top: '16px', right: '16px', alignItems: 'flex-end' },
  'top-left': { top: '16px', left: '16px', alignItems: 'flex-start' },
  'bottom-right': { bottom: '16px', right: '16px', alignItems: 'flex-end' },
  'bottom-left': { bottom: '16px', left: '16px', alignItems: 'flex-start' },
  'top-center': { top: '16px', left: '50%', transform: 'translateX(-50%)', alignItems: 'center' },
  'bottom-center': { bottom: '16px', left: '50%', transform: 'translateX(-50%)', alignItems: 'center' },
};

const TOAST_CONTAINER_STYLES = `
@keyframes lp-toast-in {
  from { opacity: 0; transform: translateY(-8px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes lp-toast-out {
  from { opacity: 1; transform: translateY(0); }
  to { opacity: 0; transform: translateY(-8px) scale(0.95); }
}
.lp-toast-container > * {
  pointer-events: auto;
}
`;

/**
 * ToastContainer — Renders the toast notification stack.
 *
 * Place ONE instance at the app root. Toasts are created via the `toast` API.
 *
 * Design-system alignment:
 * - Stack at viewport edge (top-right default)
 * - Fixed positioning, portaled to document.body
 * - Newer toasts appear at top of stack (closest to viewport edge)
 * - Preserves DOM order matching visual reading order
 * - One stable notification region per application shell
 *
 * @example
 * ```tsx
 * // In your app root:
 * import { ToastContainer } from '@procurementpartners/lp-ui-components';
 * <ToastContainer position="top-right" />
 *
 * // Anywhere in your app:
 * import { toast } from '@procurementpartners/lp-ui-components';
 * toast.success('Invoice saved');
 * toast.danger('Upload failed', { body: 'Try again or choose a different file.' });
 * ```
 *
 * @since 0.5.0
 */
export const ToastContainer: React.FC<ToastContainerProps> = ({
  position = 'top-right',
  maxVisible = 5,
  dismissOnClick = false,
  showDismissButton = true,
  className = '',
}) => {
  const [toasts, setToasts] = useState(getToasts);

  useEffect(() => {
    setMaxToasts(maxVisible);
  }, [maxVisible]);

  useEffect(() => {
    return subscribe(() => setToasts(getToasts()));
  }, []);

  const visibleToasts = toasts;

  const containerStyle: React.CSSProperties = {
    position: 'fixed',
    zIndex: 1000, // elevation.toast band
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    pointerEvents: 'none',
    ...POSITION_STYLES[position],
  };

  const content = (
    <div className={`lp-toast-container ${className}`.trim()} aria-label="Notifications" style={containerStyle}>
      <style>{TOAST_CONTAINER_STYLES}</style>
      {visibleToasts.map((t) => (
        <ToastItem key={t.id} toast={t} dismissOnClick={dismissOnClick} showDismissButton={showDismissButton} />
      ))}
    </div>
  );

  return createPortal(content, document.body);
};

ToastContainer.displayName = 'ToastContainer';
