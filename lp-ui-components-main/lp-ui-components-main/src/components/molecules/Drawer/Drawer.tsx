import React, { useEffect, useRef, useId, useCallback, useState } from 'react';
import ReactDOM from 'react-dom';
import type { DrawerProps } from './types';
import { Icon } from '../../atoms/Icon';

const DRAWER_STYLES = `
/* ─── Scrim ─── */
.lp-drawer-scrim {
  position: fixed;
  inset: 0;
  z-index: 70;
  background: rgba(49, 55, 74, 0.4);
}

/* ─── Panel container ─── */
.lp-drawer {
  position: fixed;
  top: 0;
  bottom: 0;
  z-index: 71;
  display: flex;
  flex-direction: column;
  width: var(--lp-drawer-width, 400px);
  max-width: 90vw;
  max-height: 100vh;
  background: var(--lp-color-surface, #ffffff);
  box-shadow: -4px 0 16px rgba(49, 55, 74, 0.12);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  color: var(--lp-color-text, #31374a);
  outline: none;
  box-sizing: border-box;
}

/* Right attachment (default) */
.lp-drawer--right {
  right: 0;
  border-left: 1px solid var(--lp-color-primary, #005390);
}
.lp-drawer--right .lp-drawer__resize-handle {
  left: 0;
  cursor: col-resize;
}

/* Left attachment */
.lp-drawer--left {
  left: 0;
  border-right: 1px solid var(--lp-color-primary, #005390);
  box-shadow: 4px 0 16px rgba(49, 55, 74, 0.12);
}
.lp-drawer--left .lp-drawer__resize-handle {
  right: 0;
  cursor: col-resize;
}

/* Resizable variant: full-height, 1px border, no leading accent */
.lp-drawer--resizable {
  border-left: 1px solid var(--lp-color-border, #e3e6ed);
  border-right: none;
}
.lp-drawer--resizable.lp-drawer--left {
  border-right: 1px solid var(--lp-color-border, #e3e6ed);
  border-left: none;
}

/* ─── Slide animation ─── */
.lp-drawer--right.lp-drawer--entering,
.lp-drawer--right.lp-drawer--entered {
  animation: lp-drawer-slide-in-right 250ms ease forwards;
}
.lp-drawer--right.lp-drawer--exiting {
  animation: lp-drawer-slide-out-right 200ms ease forwards;
}
.lp-drawer--left.lp-drawer--entering,
.lp-drawer--left.lp-drawer--entered {
  animation: lp-drawer-slide-in-left 250ms ease forwards;
}
.lp-drawer--left.lp-drawer--exiting {
  animation: lp-drawer-slide-out-left 200ms ease forwards;
}

@keyframes lp-drawer-slide-in-right {
  from { transform: translateX(100%); }
  to { transform: translateX(0); }
}
@keyframes lp-drawer-slide-out-right {
  from { transform: translateX(0); }
  to { transform: translateX(100%); }
}
@keyframes lp-drawer-slide-in-left {
  from { transform: translateX(-100%); }
  to { transform: translateX(0); }
}
@keyframes lp-drawer-slide-out-left {
  from { transform: translateX(0); }
  to { transform: translateX(-100%); }
}

/* Scrim fade */
.lp-drawer-scrim--entering,
.lp-drawer-scrim--entered {
  animation: lp-drawer-fade-in 250ms ease forwards;
}
.lp-drawer-scrim--exiting {
  animation: lp-drawer-fade-out 200ms ease forwards;
}
@keyframes lp-drawer-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes lp-drawer-fade-out {
  from { opacity: 1; }
  to { opacity: 0; }
}

/* ─── Header ─── */
.lp-drawer__header {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  border-bottom: 1px solid var(--lp-color-border, #e3e6ed);
  flex-shrink: 0;
}
.lp-drawer__header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.lp-drawer__title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.3;
  color: var(--lp-color-primary, #005390);
}
.lp-drawer__description {
  margin: 0;
  font-size: 14px;
  line-height: 1.5;
  color: var(--lp-color-text, #31374a);
}
.lp-drawer__close {
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: var(--lp-radius, 6px);
  background: transparent;
  color: var(--lp-color-primary, #005390);
  cursor: pointer;
  font-size: 18px;
  flex-shrink: 0;
  padding: 0;
}
.lp-drawer__close:hover {
  opacity: 0.7;
}
.lp-drawer__close:focus-visible {
  box-shadow: 0 0 0 var(--lp-focus-ring-width, 4px) var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
  outline: none;
}

/* ─── Body ─── */
.lp-drawer__body {
  flex: 1 1 auto;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 20px;
  font-size: 14px;
  line-height: 1.49;
}
.lp-drawer--resizable .lp-drawer__body {
  padding: 0;
}

/* ─── Footer ─── */
.lp-drawer__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 20px;
  border-top: 1px solid var(--lp-color-border, #e3e6ed);
  flex-shrink: 0;
}
.lp-drawer__footer-secondary {
  display: flex;
  align-items: center;
  gap: 8px;
}
.lp-drawer__footer-primary {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
.lp-drawer__btn {
  height: 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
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
.lp-drawer__btn:focus-visible {
  box-shadow: 0 0 0 var(--lp-focus-ring-width, 4px) var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}
.lp-drawer__btn--primary {
  border: 1px solid var(--lp-color-primary, #005390);
  color: var(--lp-color-text-inverse, #ffffff);
  background: var(--lp-color-primary, #005390);
}
.lp-drawer__btn--primary:hover:not(:disabled) {
  background: var(--lp-color-primary-hover, #032843);
  border-color: var(--lp-color-primary-hover, #032843);
}
.lp-drawer__btn--secondary {
  border: 1px solid var(--lp-color-border-field, #cbd0dd);
  color: var(--lp-color-primary, #005390);
  background: var(--lp-color-surface, #ffffff);
}
.lp-drawer__btn--secondary:hover:not(:disabled) {
  background: var(--lp-color-hover, #f3f8fc);
}
.lp-drawer__btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.lp-drawer__spinner {
  width: 12px;
  height: 12px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: lp-drawer-spin 0.6s linear infinite;
  display: inline-block;
}
@keyframes lp-drawer-spin { to { transform: rotate(360deg); } }

/* ─── Resize handle (resizable variant) ─── */
.lp-drawer__resize-handle {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 6px;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}
.lp-drawer__resize-handle::after {
  content: '';
  width: 3px;
  height: 32px;
  border-radius: 2px;
  background: var(--lp-color-border-field, #cbd0dd);
  transition: background 0.15s ease;
}
.lp-drawer__resize-handle:hover::after,
.lp-drawer--dragging .lp-drawer__resize-handle::after {
  background: var(--lp-color-primary, #005390);
}

/* ─── Drag capture overlay ─── */
.lp-drawer__drag-capture {
  position: fixed;
  inset: 0;
  z-index: 72;
  cursor: col-resize;
}
`;

/**
 * Drawer width presets mapped from ComponentSize.
 * @since 0.9.0
 */
const DRAWER_WIDTHS: Record<import('../../../tokens').ComponentSize, string> = {
  sm: '320px',
  md: '400px',
  lg: '480px',
};

/**
 * Drawer – Side-attached overlay for utility workflows or document previews.
 *
 * Supports two variants:
 * - `panel` (default): Compact fixed-width utility panel for filters, columns, settings.
 * - `resizable`: Full-height panel with draggable inboard edge for documents/previews.
 *
 * @see design-system/components/molecules/drawer-side-panel.yaml
 * @see design-system/components/molecules/resizable-drawer.yaml
 * @since 0.9.0
 */
export const Drawer: React.FC<DrawerProps> = ({
  open,
  onClose,
  title,
  children,
  variant = 'panel',
  side = 'right',
  modal = true,
  dismissible = true,
  closeOnBackdropClick = false,
  portal = true,
  size = 'md',
  width,
  minWidth = '240px',
  maxWidth = '90vw',
  description,
  primaryAction,
  onPrimaryAction,
  secondaryAction,
  onSecondaryAction,
  loading = false,
  primaryDisabled = false,
  footer,
  className = '',
  id,
  'aria-label': ariaLabel,
}) => {
  const generatedId = useId();
  const dialogId = id ?? generatedId;
  const titleId = `${dialogId}-title`;
  const descId = description ? `${dialogId}-desc` : undefined;
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Resolve width from size preset or custom width prop
  const resolvedWidth = width ?? DRAWER_WIDTHS[size];

  // Animation state
  const [animState, setAnimState] = useState<'entering' | 'entered' | 'exiting' | 'exited'>(
    open ? 'entered' : 'exited',
  );

  // Resize state (resizable variant)
  const [currentWidth, setCurrentWidth] = useState<string>(resolvedWidth);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; startWidth: number } | null>(null);

  // Handle open/close transitions
  useEffect(() => {
    if (open) {
      setAnimState('entering');
      const timer = setTimeout(() => setAnimState('entered'), 260);
      return () => clearTimeout(timer);
    } else if (animState !== 'exited') {
      setAnimState('exiting');
      const timer = setTimeout(() => setAnimState('exited'), 210);
      return () => clearTimeout(timer);
    }
  }, [open]);

  // Reset width when size/width prop changes
  useEffect(() => {
    setCurrentWidth(resolvedWidth);
  }, [resolvedWidth]);

  // Save previous focus on open
  useEffect(() => {
    if (open) previousFocusRef.current = document.activeElement as HTMLElement;
  }, [open]);

  // Focus management: move focus into drawer on open
  useEffect(() => {
    if (animState !== 'entering' || !panelRef.current) return;
    const focusable = panelRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    const closeBtn = panelRef.current.querySelector<HTMLElement>('.lp-drawer__close');
    (closeBtn ?? focusable[0] ?? panelRef.current)?.focus();
  }, [animState]);

  // Restore focus on close
  useEffect(() => {
    if (animState === 'exited' && previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [animState]);

  // Scroll lock
  useEffect(() => {
    if (open && modal) {
      const original = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = original;
      };
    }
  }, [open, modal]);

  // Escape key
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

  // Focus trap (Tab/Shift+Tab)
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key !== 'Tab' || !modal || !panelRef.current) return;
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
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
    },
    [modal],
  );

  // ─── Resize via pointer drag ───
  const handleResizePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (variant !== 'resizable') return;
      e.preventDefault();
      const panelEl = panelRef.current;
      if (!panelEl) return;
      const startWidth = panelEl.getBoundingClientRect().width;
      dragStartRef.current = { x: e.clientX, startWidth };
      setIsDragging(true);
    },
    [variant],
  );

  useEffect(() => {
    if (!isDragging) return;

    const handleMove = (e: PointerEvent) => {
      if (!dragStartRef.current) return;
      const { x: startX, startWidth } = dragStartRef.current;
      const delta = side === 'right' ? startX - e.clientX : e.clientX - startX;
      const newWidth = startWidth + delta;

      // Clamp between minWidth and 90vw
      const minPx = parseCssWidth(minWidth);
      const maxPx = Math.min(parseCssWidth(maxWidth), window.innerWidth * 0.9);
      const clamped = Math.max(minPx, Math.min(maxPx, newWidth));

      // Direct DOM mutation for smooth drag (no React re-render per pixel)
      if (panelRef.current) {
        panelRef.current.style.width = `${clamped}px`;
      }
    };

    const handleUp = () => {
      setIsDragging(false);
      dragStartRef.current = null;
      // Sync React state with final width
      if (panelRef.current) {
        setCurrentWidth(`${panelRef.current.getBoundingClientRect().width}px`);
      }
    };

    document.addEventListener('pointermove', handleMove);
    document.addEventListener('pointerup', handleUp);
    return () => {
      document.removeEventListener('pointermove', handleMove);
      document.removeEventListener('pointerup', handleUp);
    };
  }, [isDragging, side, minWidth, maxWidth]);

  // Don't render when fully exited
  if (animState === 'exited' && !open) return null;

  const cssVars = { '--lp-drawer-width': currentWidth } as React.CSSProperties;

  const panelClasses = [
    'lp-drawer',
    `lp-drawer--${side}`,
    `lp-drawer--${animState}`,
    variant === 'resizable' && 'lp-drawer--resizable',
    isDragging && 'lp-drawer--dragging',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const scrimClasses = `lp-drawer-scrim lp-drawer-scrim--${animState}`;

  // Footer content
  let footerContent: React.ReactNode = null;
  if (footer != null) {
    footerContent = <footer className="lp-drawer__footer">{footer}</footer>;
  } else if (primaryAction || secondaryAction) {
    footerContent = (
      <footer className="lp-drawer__footer">
        <div className="lp-drawer__footer-secondary">
          {secondaryAction && (
            <button
              type="button"
              className="lp-drawer__btn lp-drawer__btn--secondary"
              onClick={onSecondaryAction}
            >
              {secondaryAction}
            </button>
          )}
        </div>
        <div className="lp-drawer__footer-primary">
          {primaryAction && (
            <button
              type="button"
              className="lp-drawer__btn lp-drawer__btn--primary"
              disabled={loading || primaryDisabled}
              onClick={onPrimaryAction}
              aria-busy={loading || undefined}
            >
              {loading && <span className="lp-drawer__spinner" />}
              {primaryAction}
            </button>
          )}
        </div>
      </footer>
    );
  }

  const drawerContent = (
    <>
      <style>{DRAWER_STYLES}</style>

      {/* Scrim */}
      {modal && (
        <div
          className={scrimClasses}
          aria-hidden="true"
          onClick={closeOnBackdropClick ? onClose : undefined}
        />
      )}

      {/* Drag capture overlay */}
      {isDragging && <div className="lp-drawer__drag-capture" />}

      {/* Panel */}
      <div
        ref={panelRef}
        id={dialogId}
        className={panelClasses}
        style={cssVars}
        role={modal ? 'dialog' : 'complementary'}
        aria-modal={modal || undefined}
        aria-labelledby={ariaLabel ? undefined : titleId}
        aria-label={ariaLabel}
        aria-describedby={descId}
        aria-busy={loading || undefined}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        data-state={isDragging ? 'dragging' : undefined}
      >
        {/* Resize handle */}
        {variant === 'resizable' && (
          <div
            className="lp-drawer__resize-handle"
            onPointerDown={handleResizePointerDown}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize drawer"
            aria-valuemin={parseCssWidth(minWidth)}
            aria-valuemax={Math.min(parseCssWidth(maxWidth), typeof window !== 'undefined' ? window.innerWidth * 0.9 : 1440)}
            aria-valuenow={parseCssWidth(currentWidth)}
            tabIndex={0}
          />
        )}

        {/* Header */}
        <header className="lp-drawer__header">
          <div className="lp-drawer__header-row">
            <h2 id={titleId} className="lp-drawer__title">
              {title}
            </h2>
            {dismissible && (
              <button
                type="button"
                className="lp-drawer__close"
                onClick={onClose}
                aria-label="Close"
              >
                <Icon name="xmark" size="md" />
              </button>
            )}
          </div>
          {description && (
            <p id={descId} className="lp-drawer__description">
              {description}
            </p>
          )}
        </header>

        {/* Body */}
        <div className="lp-drawer__body">{children}</div>

        {/* Footer */}
        {footerContent}
      </div>
    </>
  );

  if (portal) {
    return ReactDOM.createPortal(drawerContent, document.body);
  }

  return drawerContent;
};

Drawer.displayName = 'LPDrawer';

/* ─── Helpers ─── */

function parseCssWidth(value: string): number {
  if (value.endsWith('vw')) {
    return (parseFloat(value) / 100) * window.innerWidth;
  }
  return parseFloat(value) || 302;
}
