import React, { useEffect, useRef, useId, useCallback } from 'react';
import type { ModalProps } from './types';
import { Icon } from '../../atoms/Icon';


const MODAL_STYLES = `
.lp-modal-scrim {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(49, 55, 74, 0.4);
}
.lp-modal-wrapper {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  pointer-events: none;
}
.lp-modal {
  position: relative;
  width: var(--lp-modal-width, 480px);
  max-width: 90vw;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--lp-color-border-input, #9fa6bc);
  border-radius: var(--lp-radius, 6px);
  background: var(--lp-color-surface, #ffffff);
  box-shadow: 0 10px 24px rgba(49, 55, 74, 0.18);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  color: var(--lp-color-text, #31374a);
  outline: none;
  pointer-events: auto;
}
.lp-modal__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 80px;
  padding: 0 20px;
  border-bottom: 1px solid var(--lp-color-border, #e3e6ed);
  flex-shrink: 0;
}
.lp-modal__title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--lp-color-text, #31374a);
}
.lp-modal__close {
  width: 40px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--lp-color-primary, #005390);
  border-radius: var(--lp-radius, 6px);
  background: var(--lp-color-surface, #ffffff);
  color: var(--lp-color-primary, #005390);
  cursor: pointer;
  font-size: 16px;
  flex-shrink: 0;
}
.lp-modal__close:focus-visible {
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
  outline: none;
}
.lp-modal__body {
  flex: 1 1 auto;
  overflow: auto;
  padding: 20px;
  font-size: 14px;
  line-height: 1.49;
}
.lp-modal__footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px;
  border-top: 1px solid var(--lp-color-border, #e3e6ed);
  flex-shrink: 0;
}
.lp-modal__btn {
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: var(--lp-radius, 6px);
  padding: 0 14px;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  box-sizing: border-box;
  outline: none;
}
.lp-modal__btn--primary {
  border: 1px solid var(--lp-color-primary, #005390);
  color: var(--lp-color-text-inverse, #ffffff);
  background: var(--lp-color-primary, #005390);
}
.lp-modal__btn--danger {
  border: 1px solid var(--lp-color-danger, #b42318);
  color: var(--lp-color-text-inverse, #ffffff);
  background: var(--lp-color-danger, #b42318);
}
.lp-modal__btn--secondary {
  border: 1px solid var(--lp-color-border-field, #cbd0dd);
  color: var(--lp-color-primary, #005390);
  background: var(--lp-color-surface, #ffffff);
}
.lp-modal__btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.lp-modal__spinner {
  width: 12px;
  height: 12px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: lp-modal-spin 0.6s linear infinite;
  display: inline-block;
}
.lp-modal__header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
@keyframes lp-modal-spin { to { transform: rotate(360deg); } }

`;

/**
 * Modal – Focused overlay for decisions or functional tasks.
 * @since 0.3.0
 */
export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  children,
  variant = 'decision',
  primaryAction,
  onPrimaryAction,
  secondaryAction = 'Cancel',
  onSecondaryAction,
  loading = false,
  primaryDisabled = false,
  footer,
  dismissible = true,
  width = '480px',
  className = '',
  id,
}) => {
  const generatedId = useId();
  const dialogId = id ?? generatedId;
  const titleId = `${dialogId}-title`;
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const isDestructive = variant === 'destructive';
  const isFunctional = variant === 'functional';

  useEffect(() => {
    if (open) previousFocusRef.current = document.activeElement as HTMLElement;
  }, [open]);

  useEffect(() => {
    if (!open || !dialogRef.current) return;
    const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    const safeTarget = isDestructive
      ? Array.from(focusable).find((el) => !el.classList.contains('lp-modal__btn--danger'))
      : focusable[0];
    (safeTarget ?? dialogRef.current)?.focus();
  }, [open, isDestructive]);

  useEffect(() => {
    if (!open && previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (open) {
      const original = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = original;
      };
    }
  }, [open]);

  useEffect(() => {
    if (!open || !dismissible) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, dismissible, onClose]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !dialogRef.current) return;
    const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }, []);

  if (!open) return null;

  const cssVars = { '--lp-modal-width': width } as React.CSSProperties;

  const primaryBtnClass = `lp-modal__btn ${isDestructive ? 'lp-modal__btn--danger' : 'lp-modal__btn--primary'}`;

  let headerActionRow: React.ReactNode = null;
  if (isFunctional && primaryAction) {
    headerActionRow = (
      <div className="lp-modal__header-actions">
        <button
          type="button"
          className={primaryBtnClass}
          disabled={loading || primaryDisabled}
          onClick={onPrimaryAction}
          aria-busy={loading || undefined}
        >
          {loading && <span className="lp-modal__spinner" />}
          {primaryAction}
        </button>
        {dismissible && (
          <button type="button" className="lp-modal__close" onClick={onClose} aria-label="Close">
            <Icon name="xmark" size="md" />
          </button>
        )}
      </div>
    );
  } else if (dismissible) {
    headerActionRow = (
      <button type="button" className="lp-modal__close" onClick={onClose} aria-label="Close">
        <Icon name="xmark" size="md" />
      </button>
    );
  }

  const footerActions =
    footer != null ? (
      <footer className="lp-modal__footer">{footer}</footer>
    ) : !isFunctional && primaryAction ? (
      <footer className="lp-modal__footer">
        {secondaryAction && (
          <button
            type="button"
            className="lp-modal__btn lp-modal__btn--secondary"
            onClick={onSecondaryAction ?? onClose}
          >
            {secondaryAction}
          </button>
        )}
        <button
          type="button"
          className={primaryBtnClass}
          disabled={loading || primaryDisabled}
          onClick={onPrimaryAction}
          aria-busy={loading || undefined}
        >
          {loading && <span className="lp-modal__spinner" />}
          {primaryAction}
        </button>
      </footer>
    ) : null;

  return (
    <>
      <style>{MODAL_STYLES}</style>
      <div className="lp-modal-scrim" aria-hidden="true" />
      <div
        ref={dialogRef}
        id={dialogId}
        className="lp-modal-wrapper"
        role={isDestructive ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={loading || undefined}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <div className={`lp-modal ${className}`.trim()} style={cssVars}>
          <header className="lp-modal__header">
            <h2 id={titleId} className="lp-modal__title">
              {title}
            </h2>
            {headerActionRow}
          </header>
          <div className="lp-modal__body">{children}</div>
          {footerActions}
        </div>
      </div>
    </>
  );
};

Modal.displayName = 'LPModal';
