import React, { useRef, useState, type RefObject } from 'react';
import { Icon } from '../../../atoms/Icon';
import {
  clamp,
  computeScrubberGeometry,
  defaultScrubberValueText,
  dragScrollTarget,
  hasHorizontalOverflow,
  keyboardScrollTarget,
  scrubberEdgeState,
  scrubberScrollRatio,
  type ScrubberDrag,
  type ScrubberMetrics,
} from './geometry';
import { useHorizontalScrubberSync } from './useHorizontalScrubberSync';

/**
 * Default accessible name of the scrubber (the design-system wording).
 * @since 0.2.18
 */
export const DEFAULT_SCRUBBER_LABEL = 'Scroll grid horizontally';

/**
 * Props of {@link DataGridHorizontalScrubber}. Internal to the DataGrid.
 * @since 0.2.18
 */
export interface DataGridHorizontalScrubberProps {
  /** The grid's `.lp-datagrid-container`; the scrubber renders as its direct child. @since 0.2.18 */
  containerRef: RefObject<HTMLElement | null>;
  /** Changes whenever the AG Grid instance is recreated, so the scrubber reconnects. @since 0.2.18 */
  connectKey: string;
  /**
   * Accessible name (`aria-label`).
   * @default 'Scroll grid horizontally'
   * @since 0.2.18
   */
  ariaLabel?: string;
  /**
   * Builds `aria-valuetext` from the scroll position as a whole percentage (0–100).
   * @default (percent) => `${percent}% horizontally scrolled`
   * @since 0.2.18
   */
  ariaValueText?: (percent: number) => string;
}

/**
 * Floating horizontal scrubber synced to AG Grid's native horizontal scroll viewport — the
 * design-system grid scroll helper (`GridHorizontalScrubber`), ported to lp classes.
 *
 * Renders only while the columns overflow. A 76×20px pill inside a 76×40px drag target, centered
 * over the proportional native-thumb position. Dragging anywhere on it scrolls relative to where
 * the press started (a press without movement never scrolls); ←/→, Page Up/Down, Home and End
 * scroll from the keyboard. It writes `scrollLeft` on the native viewport only — AG Grid scrolls
 * the body and the scrubber re-measures from the resulting `scroll` event.
 *
 * @since 0.2.18
 */
export const DataGridHorizontalScrubber = React.memo(function DataGridHorizontalScrubber({
  containerRef,
  connectKey,
  ariaLabel = DEFAULT_SCRUBBER_LABEL,
  ariaValueText = defaultScrubberValueText,
}: Readonly<DataGridHorizontalScrubberProps>) {
  const { metrics, viewportRef, controlsId } = useHorizontalScrubberSync(containerRef, connectKey);
  const dragRef = useRef<ScrubberDrag | null>(null);
  const [dragging, setDragging] = useState(false);

  if (!hasHorizontalOverflow(metrics)) return null;

  const geometry = computeScrubberGeometry(metrics);
  const { atStart, atEnd } = scrubberEdgeState(metrics);
  const percent = Math.round(scrubberScrollRatio(metrics) * 100);

  /**
   * The measurement with the live scroll offset: metrics trail the viewport by up to one frame,
   * and a key press or drag must start from where the grid actually is.
   */
  const liveMetrics = (): ScrubberMetrics => {
    const viewport = viewportRef.current;
    return viewport ? { ...metrics, scrollLeft: clamp(viewport.scrollLeft, 0, metrics.maxScrollLeft) } : metrics;
  };

  const scrollTo = (scrollLeft: number) => {
    const viewport = viewportRef.current;
    if (viewport) viewport.scrollLeft = scrollLeft;
  };

  const endDrag = () => {
    dragRef.current = null;
    setDragging(false);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || metrics.maxScrollLeft <= 0) return;
    dragRef.current = {
      pointerId: event.pointerId,
      scrollLeft: liveMetrics().scrollLeft,
      scrollPerPixel: metrics.maxScrollLeft / geometry.travel,
      startClientX: event.clientX,
    };
    const target = event.currentTarget;
    if (typeof target.setPointerCapture === 'function') {
      try {
        target.setPointerCapture(event.pointerId);
      } catch {
        // A synthetic pointer has no active native pointer to capture; the element-level
        // move/up handlers still complete the drag.
      }
    }
    setDragging(true);
    event.preventDefault();
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    scrollTo(dragScrollTarget(drag, event.clientX, metrics.maxScrollLeft));
    event.preventDefault();
  };

  const handlePointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    const target = event.currentTarget;
    if (typeof target.hasPointerCapture === 'function' && typeof target.releasePointerCapture === 'function') {
      try {
        if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
      } catch {
        // The capture can already be gone (element re-rendered, synthetic pointer).
      }
    }
    endDrag();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = keyboardScrollTarget(event.key, liveMetrics());
    if (target === null) return;
    event.preventDefault();
    scrollTo(target);
  };

  // Inline style carries runtime-measured CSS custom properties only (project styling rule).
  const style = {
    '--lp-datagrid-scrubber-left': `${geometry.left}px`,
    '--lp-datagrid-scrubber-width': `${geometry.width}px`,
    '--lp-datagrid-scrubber-measured-bottom-inset': `${metrics.bottomInset}px`,
    '--lp-datagrid-scrubber-measured-scrollbar-size': `${metrics.scrollbarSize}px`,
    '--lp-datagrid-scrubber-measured-pinned-bottom-offset': `${metrics.pinnedBottomHeight}px`,
  } as React.CSSProperties;

  return (
    <div
      className="lp-datagrid-scrubber"
      role="scrollbar"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-orientation="horizontal"
      aria-controls={controlsId}
      aria-valuemin={0}
      aria-valuemax={Math.round(metrics.maxScrollLeft)}
      aria-valuenow={Math.round(metrics.scrollLeft)}
      aria-valuetext={ariaValueText(percent)}
      data-dragging={dragging ? 'true' : undefined}
      data-pinned-bottom={metrics.pinnedBottomHeight > 0.5 ? 'true' : undefined}
      style={style}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={endDrag}
    >
      <span className="lp-datagrid-scrubber__visual" aria-hidden="true" />
      <span
        className="lp-datagrid-scrubber__step"
        data-direction="start"
        data-disabled={atStart ? 'true' : undefined}
        aria-hidden="true"
      >
        <Icon name="chevron-left" size="sm" />
      </span>
      <span className="lp-datagrid-scrubber__handle" aria-hidden="true">
        <span className="lp-datagrid-scrubber__grip" aria-hidden="true">
          <span className="lp-datagrid-scrubber__grip-bar" />
          <span className="lp-datagrid-scrubber__grip-bar" />
          <span className="lp-datagrid-scrubber__grip-bar" />
        </span>
      </span>
      <span
        className="lp-datagrid-scrubber__step"
        data-direction="end"
        data-disabled={atEnd ? 'true' : undefined}
        aria-hidden="true"
      >
        <Icon name="chevron-right" size="sm" />
      </span>
    </div>
  );
});
