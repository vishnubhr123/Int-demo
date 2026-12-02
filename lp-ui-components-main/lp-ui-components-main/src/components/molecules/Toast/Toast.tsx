import React, { useEffect, useRef, useCallback } from 'react';
import type { ToastInstance, ToastTone } from './types';
import { removeToast, pauseToast } from './toastStore';
import { Icon } from '../../atoms/Icon';
import type { IconName } from '../../atoms/Icon';

const TONE_TOKENS: Record<ToastTone, { iconName: IconName }> = {
  info: { iconName: 'circle-info' },
  success: { iconName: 'circle-check' },
  warning: { iconName: 'triangle-exclamation' },
  danger: { iconName: 'circle-exclamation' },
};

const TOAST_STYLES = `
.lp-toast {
  display: flex;
  flex-direction: column;
  border-radius: var(--lp-radius, 6px);
  border: 1px solid var(--lp-toast-border);
  background-color: var(--lp-color-surface, #ffffff);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  color: var(--lp-color-text, #31374a);
  width: 340px;
  max-width: calc(100vw - 32px);
  overflow: hidden;
  transition: opacity 200ms ease, transform 200ms ease;
}
.lp-toast--info { --lp-toast-border: #005390; --lp-toast-accent: #005390; }
.lp-toast--success { --lp-toast-border: #23890b; --lp-toast-accent: #23890b; }
.lp-toast--warning { --lp-toast-border: #f79352; --lp-toast-accent: #f79352; }
.lp-toast--danger { --lp-toast-border: var(--lp-color-danger, #b42318); --lp-toast-accent: var(--lp-color-danger, #b42318); }
.lp-toast--entering { animation: lp-toast-in 200ms ease-out; }
.lp-toast--dismissing { animation: lp-toast-out 200ms ease-in forwards; }
.lp-toast--interactive { cursor: pointer; }

.lp-toast__header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: var(--lp-color-primary-hover, #032843);
  color: var(--lp-color-text-inverse, #ffffff);
  border-radius: 5px 5px 0 0;
}
.lp-toast__header-icon { flex-shrink: 0; }
.lp-toast__title { flex: 1; min-width: 0; font-size: 13px; font-weight: 600; line-height: 1.4; }
.lp-toast__dismiss {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--lp-color-text-inverse, #ffffff);
  font-size: 14px;
  cursor: pointer;
  flex-shrink: 0;
  padding: 0;
  opacity: 0.8;
}
.lp-toast__dismiss:hover { opacity: 1; }
.lp-toast__body {
  padding: 10px 12px;
  font-size: 13px;
  color: var(--lp-color-text-muted, #525b75);
  line-height: 1.4;
}

@keyframes lp-toast-in {
  from { opacity: 0; transform: translateY(-8px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes lp-toast-out {
  from { opacity: 1; transform: translateY(0); }
  to { opacity: 0; transform: translateY(-8px); }
}

`;

interface ToastItemProps {
  toast: ToastInstance;
  dismissOnClick?: boolean;
  showDismissButton?: boolean;
}

/**
 * Individual toast notification item.
 * @since 0.5.0
 */
export const ToastItem: React.FC<ToastItemProps> = ({ toast: t, dismissOnClick = false, showDismissButton = true }) => {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remainingRef = useRef(t.duration);
  const startRef = useRef(Date.now());

  const tone = TONE_TOKENS[t.tone];

  const startTimer = useCallback(() => {
    if (t.duration <= 0) return;
    startRef.current = Date.now();
    timerRef.current = setTimeout(() => {
      removeToast(t.id);
    }, remainingRef.current);
  }, [t.duration, t.id]);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      remainingRef.current -= Date.now() - startRef.current;
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!t.paused && t.duration > 0) {
      startTimer();
    }
    return clearTimer;
  }, [t.paused, startTimer, clearTimer, t.duration]);

  const handleMouseEnter = () => {
    if (t.duration > 0) {
      clearTimer();
      pauseToast(t.id, true);
    }
  };

  const handleMouseLeave = () => {
    if (t.duration > 0) {
      pauseToast(t.id, false);
    }
  };

  const isDanger = t.tone === 'danger';
  const isInteractive = dismissOnClick && t.dismissible;

  const classes = [
    'lp-toast',
    `lp-toast--${t.tone}`,
    t.dismissing ? 'lp-toast--dismissing' : 'lp-toast--entering',
    isInteractive ? 'lp-toast--interactive' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const ContainerTag = isDanger ? 'div' : 'output';

  let containerRole: string | undefined;
  if (isInteractive) containerRole = 'button';
  else if (isDanger) containerRole = 'alert';

  return (
    <>
      <style>{TOAST_STYLES}</style>
      <ContainerTag
        aria-live={isDanger ? 'assertive' : 'polite'}
        aria-atomic="true"
        data-testid={`toast-${t.id}`}
        role={containerRole}
        tabIndex={isInteractive ? 0 : undefined}
        className={classes}
        onClick={isInteractive ? () => removeToast(t.id) : undefined}
        onKeyDown={(e: React.KeyboardEvent) => {
          if (e.key === 'Escape' && t.dismissible) removeToast(t.id);
          if (isInteractive && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            removeToast(t.id);
          }
        }}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={handleMouseEnter}
        onBlur={handleMouseLeave}
      >
        <div className="lp-toast__header">
          <span className="lp-toast__header-icon">
            <Icon name={tone.iconName} size="md" color="var(--lp-color-text-inverse, #ffffff)" />
          </span>
          <span className="lp-toast__title">{t.title}</span>
          {t.dismissible && showDismissButton && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); removeToast(t.id); }}
              aria-label={`Dismiss: ${t.title}`}
              className="lp-toast__dismiss"
            >
              <Icon name="xmark" size="sm" />
            </button>
          )}
        </div>
        {t.body && <div className="lp-toast__body">{t.body}</div>}
      </ContainerTag>
    </>
  );
};

ToastItem.displayName = 'ToastItem';
