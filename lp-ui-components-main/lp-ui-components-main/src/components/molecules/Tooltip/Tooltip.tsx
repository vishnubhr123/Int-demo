import React, { useState, useRef, useCallback, useEffect, useLayoutEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import type { TooltipProps } from './types';

const TOOLTIP_STYLES = `
.lp-tooltip {
  position: fixed;
  z-index: 1100;
  max-width: 240px;
  padding: 6px 10px;
  border-radius: var(--lp-radius, 6px);
  background-color: var(--lp-tooltip-bg, #31374a);
  color: var(--lp-tooltip-text, #ffffff);
  font-size: 12px;
  font-weight: 500;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  line-height: 1.4;
  pointer-events: none;
  transition: opacity 100ms ease;
  white-space: normal;
  word-wrap: break-word;
}
.lp-tooltip__trigger {
  display: inline-flex;
  width: fit-content;
}
.lp-tooltip__arrow {
  position: absolute;
  width: 0;
  height: 0;
  border-style: solid;
}
.lp-tooltip__arrow--top {
  bottom: -6px;
  left: 50%;
  transform: translateX(-50%);
  border-width: 6px 6px 0 6px;
  border-color: var(--lp-tooltip-bg, #31374a) transparent transparent transparent;
}
.lp-tooltip__arrow--bottom {
  top: -6px;
  left: 50%;
  transform: translateX(-50%);
  border-width: 0 6px 6px 6px;
  border-color: transparent transparent var(--lp-tooltip-bg, #31374a) transparent;
}
.lp-tooltip__arrow--left {
  right: -6px;
  top: 50%;
  transform: translateY(-50%);
  border-width: 6px 0 6px 6px;
  border-color: transparent transparent transparent var(--lp-tooltip-bg, #31374a);
}
.lp-tooltip__arrow--right {
  left: -6px;
  top: 50%;
  transform: translateY(-50%);
  border-width: 6px 6px 6px 0;
  border-color: transparent var(--lp-tooltip-bg, #31374a) transparent transparent;
}

`;

interface Position {
  top: number;
  left: number;
  actualPlacement: 'top' | 'right' | 'bottom' | 'left';
}

type Placement = 'top' | 'right' | 'bottom' | 'left';

function computeCoords(placement: Placement, triggerRect: DOMRect, tooltipRect: DOMRect, gap: number) {
  switch (placement) {
    case 'top':
      return {
        top: triggerRect.top - tooltipRect.height - gap,
        left: triggerRect.left + (triggerRect.width - tooltipRect.width) / 2,
      };
    case 'bottom':
      return { top: triggerRect.bottom + gap, left: triggerRect.left + (triggerRect.width - tooltipRect.width) / 2 };
    case 'left':
      return {
        top: triggerRect.top + (triggerRect.height - tooltipRect.height) / 2,
        left: triggerRect.left - tooltipRect.width - gap,
      };
    case 'right':
      return { top: triggerRect.top + (triggerRect.height - tooltipRect.height) / 2, left: triggerRect.right + gap };
  }
}

function getFallbackOrder(preferred: Placement): Placement[] {
  switch (preferred) {
    case 'top':
      return [preferred, 'bottom', 'right', 'left'];
    case 'bottom':
      return [preferred, 'top', 'right', 'left'];
    case 'left':
      return [preferred, 'right', 'top', 'bottom'];
    case 'right':
      return [preferred, 'left', 'top', 'bottom'];
  }
}

function calculatePosition(triggerRect: DOMRect, tooltipRect: DOMRect, preferred: Placement, gap = 8): Position {
  for (const p of getFallbackOrder(preferred)) {
    const { top, left } = computeCoords(p, triggerRect, tooltipRect, gap);
    if (
      top >= 0 &&
      left >= 0 &&
      top + tooltipRect.height <= window.innerHeight &&
      left + tooltipRect.width <= window.innerWidth
    ) {
      return { top, left, actualPlacement: p };
    }
  }
  const { top: rawTop, left: rawLeft } = computeCoords(preferred, triggerRect, tooltipRect, gap);
  return {
    top: Math.max(0, Math.min(rawTop, window.innerHeight - tooltipRect.height)),
    left: Math.max(0, Math.min(rawLeft, window.innerWidth - tooltipRect.width)),
    actualPlacement: preferred,
  };
}

function useTooltipTimers(showDelay: number, hideDelay: number, disabled: boolean) {
  const [visible, setVisible] = useState(false);
  const [position, setPosition] = useState<Position | null>(null);
  const showTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (showTimerRef.current) clearTimeout(showTimerRef.current);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
  }, []);

  const show = useCallback(() => {
    if (disabled) return;
    clearTimers();
    showTimerRef.current = setTimeout(() => setVisible(true), showDelay);
  }, [disabled, showDelay, clearTimers]);

  const hide = useCallback(() => {
    clearTimers();
    hideTimerRef.current = setTimeout(() => {
      setVisible(false);
      setPosition(null);
    }, hideDelay);
  }, [hideDelay, clearTimers]);

  const hideImmediate = useCallback(() => {
    clearTimers();
    setVisible(false);
    setPosition(null);
  }, [clearTimers]);

  const toggle = useCallback(() => {
    if (disabled) return;
    if (visible) hideImmediate();
    else {
      clearTimers();
      setVisible(true);
    }
  }, [disabled, visible, hideImmediate, clearTimers]);

  useEffect(() => clearTimers, [clearTimers]);

  return { visible, setVisible, position, setPosition, show, hide, hideImmediate, toggle, clearTimers };
}

function useTooltipDismissListeners(
  visible: boolean,
  triggerMode: string,
  hideImmediate: () => void,
  triggerRef: React.RefObject<HTMLElement | null>,
  tooltipRef: React.RefObject<HTMLDivElement | null>,
) {
  useEffect(() => {
    if (!visible) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hideImmediate();
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [visible, hideImmediate]);

  useEffect(() => {
    if (!visible) return;
    const d = () => hideImmediate();
    window.addEventListener('scroll', d, true);
    window.addEventListener('resize', d);
    return () => {
      window.removeEventListener('scroll', d, true);
      window.removeEventListener('resize', d);
    };
  }, [visible, hideImmediate]);

  useEffect(() => {
    if (!visible || triggerMode !== 'click') return;
    const h = (e: MouseEvent) => {
      if (
        triggerRef.current &&
        !triggerRef.current.contains(e.target as Node) &&
        tooltipRef.current &&
        !tooltipRef.current.contains(e.target as Node)
      )
        hideImmediate();
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [visible, triggerMode, hideImmediate, triggerRef, tooltipRef]);
}

function resolvePortalTarget(container: boolean | HTMLElement | undefined): HTMLElement | null {
  if (container === false) return null;
  if (container === true || container === undefined) return document.body;
  return container;
}

/**
 * Tooltip – Short explanatory text for compact controls.
 * @since 0.5.0
 */
export const Tooltip: React.FC<TooltipProps> = ({
  content,
  children,
  placement = 'top',
  showDelay = 200,
  hideDelay = 100,
  disabled = false,
  trigger: triggerMode = 'hover',
  container,
  className = '',
  id,
}) => {
  const generatedId = useId();
  const tooltipId = id ?? `tooltip-${generatedId}`;
  const triggerRef = useRef<HTMLElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  const { visible, position, setPosition, show, hide, hideImmediate, toggle } = useTooltipTimers(
    showDelay,
    hideDelay,
    disabled,
  );
  useTooltipDismissListeners(visible, triggerMode, hideImmediate, triggerRef, tooltipRef);

  useLayoutEffect(() => {
    if (!visible || !triggerRef.current || !tooltipRef.current) return;
    const triggerRect = triggerRef.current.getBoundingClientRect();
    const tooltipRect = tooltipRef.current.getBoundingClientRect();
    setPosition(calculatePosition(triggerRect, tooltipRect, placement));
  }, [visible, placement, setPosition]);

  const shouldHover = triggerMode === 'hover' || triggerMode === 'hover-focus';
  const shouldFocus = triggerMode === 'focus' || triggerMode === 'hover-focus' || triggerMode === 'hover';
  const isClickTrigger = triggerMode === 'click';

  // Only positional inline styles (runtime-computed from DOM)
  const positionStyle: React.CSSProperties = {
    top: position ? position.top : -9999,
    left: position ? position.left : -9999,
    opacity: position ? 1 : 0,
  };

  const actualPlacement = position?.actualPlacement ?? placement;
  const portalTarget = resolvePortalTarget(container);

  const tooltipElement = visible ? (
    <div
      ref={tooltipRef}
      id={tooltipId}
      role="tooltip"
      className={`lp-tooltip ${className}`.trim()}
      data-placement={actualPlacement}
      style={positionStyle}
    >
      {content}
      <span className={`lp-tooltip__arrow lp-tooltip__arrow--${actualPlacement}`} aria-hidden="true" />
    </div>
  ) : null;

  return (
    <>
      <style>{TOOLTIP_STYLES}</style>
      <span
        ref={triggerRef}
        role={isClickTrigger ? 'button' : undefined}
        tabIndex={isClickTrigger ? 0 : undefined}
        aria-describedby={disabled ? undefined : tooltipId}
        onMouseEnter={shouldHover ? show : undefined}
        onMouseLeave={shouldHover ? hide : undefined}
        onFocus={shouldFocus ? show : undefined}
        onBlur={shouldFocus ? hide : undefined}
        onClick={isClickTrigger ? toggle : undefined}
        onKeyDown={
          isClickTrigger
            ? (e: React.KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggle();
                }
              }
            : undefined
        }
        className="lp-tooltip__trigger"
      >
        {children}
      </span>
      {portalTarget ? createPortal(tooltipElement, portalTarget) : tooltipElement}
    </>
  );
};

Tooltip.displayName = 'LPTooltip';
