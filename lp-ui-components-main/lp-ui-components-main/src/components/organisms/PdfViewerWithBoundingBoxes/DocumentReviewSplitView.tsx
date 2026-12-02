/**
 * DocumentReviewSplitView — collapsible, resizable document-review split frame,
 * matching the design-system contract. `open` shows the document pane (left)
 * beside the work-surface content (right); `closed` removes it and keeps a reopen
 * affordance in the toggle rail. Focus moves to the toggle on collapse.
 *
 * When `resizable` (default), a draggable divider sits between the pane and the
 * work surface: the user drags it (or uses the keyboard) to widen/narrow the
 * document pane, clamped to [`minPaneWidth`, `maxPaneWidth`]. The chosen width is
 * kept across open/close and reported via `onPaneResize`.
 *
 * @see design-system — pdf-viewer-with-bounding-boxes.yaml (split-view)
 * @since 0.3.0
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { DocumentReviewSplitViewProps } from './types';

const SPLIT_STYLES = `
.lp-doc-split {
  display: flex;
  flex-direction: row;
  height: 100%;
  width: 100%;
  min-height: 0;
  box-sizing: border-box;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  background: var(--lp-color-surface, #ffffff);
}
.lp-doc-split__pane {
  min-width: 0;
  height: 100%;
  overflow: hidden;
  border-right: 1px solid var(--lp-color-border, #e3e6ed);
  display: flex;
  flex-direction: column;
}
/* Draggable divider between the pane and the work surface. */
/* Zero-width in the flex flow so it adds no gap between the pane and the work
   surface; the hit-area and the blue line are overlays straddling the boundary. */
.lp-doc-split__divider {
  flex: 0 0 0;
  width: 0;
  align-self: stretch;
  padding: 0;
  border: none;
  background: transparent;
  cursor: col-resize;
  position: relative;
  touch-action: none;
}
/* Thin blue vertical line, centered on the boundary, revealed on hover/focus/drag. */
.lp-doc-split__divider::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: -1px;
  width: 2px;
  background: transparent;
  transition: background-color 120ms ease;
  pointer-events: none;
  /* Paint above the floating rail cell (z-index 5, opaque) so the line keeps the
     same 2px width in the header row as below it, instead of the cell covering its
     inner half. Only the visible line is lifted; the wider ::after grab area stays
     below so it doesn't intercept clicks on the toggle button. */
  z-index: 6;
}
/* Wider invisible grab area so the col-resize cursor + drag are easy to hit. */
.lp-doc-split__divider::after {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: -5px;
  width: 11px;
  background: transparent;
}
.lp-doc-split__divider:hover::before,
.lp-doc-split__divider.dragging::before,
.lp-doc-split__divider:focus-visible::before {
  background: var(--lp-color-primary, #005390);
}
.lp-doc-split__divider:focus-visible {
  outline: none;
}
.lp-doc-split__divider:focus-visible::before {
  box-shadow: 0 0 0 var(--lp-focus-ring-width, 4px) var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}
.lp-doc-split__work {
  /* Own stacking context: the app's z-indexes (a sticky total bar at z-index 20) stay inside the work surface and
     cannot paint over the divider line, which sits above it at z-index 6. */
  isolation: isolate;
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  min-height: 0;
  /* The work area is a single column that the app's content (header row + body)
     fills edge-to-edge. The toggle floats in the top-left corner over the header
     row's reserved leading slot, so it does NOT steal a column or push the
     content down/right (which caused the vertical gap + misalignment). */
  position: relative;
  display: flex;
  flex-direction: column;
}
/* Leading toggle cell — absolutely positioned in the top-left 60px corner,
   overlaying the start of the app's header row (which leaves a leading slot for
   it). Shares the header's bottom border; flat (no shadow). */
.lp-doc-split__rail-cell {
  position: absolute;
  top: 0;
  left: 0;
  /* Sit above the app's header-row content so the toggle + its separator are not
     overpainted by the tab bar. */
  z-index: 5;
  width: 76px;                  /* DS rail: 76 x 60 leading slot; consumers reserve this
                                   much space at the start of their header row */
  height: 60px;                 /* matches the DS 60px work-surface header row */
  box-sizing: border-box;
  background: var(--lp-color-surface, #ffffff);
  border-bottom: 1px solid var(--lp-color-border, #e3e6ed);
}
/* Right-edge separator drawn as an overlay line (not a border) so the app's
   header/tab-bar border at the same seam can't overpaint it — which caused the
   divider to flicker on and then disappear. Sits above the header content. */
.lp-doc-split__rail-cell::after {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  right: 0;
  width: 1px;
  background: var(--lp-color-border, #e3e6ed);
  z-index: 6;
  pointer-events: none;
}
/* The entire leading cell is one toggle button holding both glyphs. */
.lp-doc-split__rail {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 12px;                    /* DS rail: chevron + file glyph, gap-3 */
  width: 100%;                  /* the whole 76 x 60 cell is the toggle */
  height: 100%;
  padding: 0;
  margin: 0;
  border: none;
  background: var(--lp-color-surface, #ffffff);
  color: var(--lp-color-primary, #005390);
  font: inherit;
  cursor: pointer;
  transition: background-color 120ms ease;
}
.lp-doc-split__rail:hover { background: var(--lp-color-hover, #f3f8fc); }
.lp-doc-split__rail:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 var(--lp-focus-ring-width, 4px) var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}
.lp-doc-split__rail-icon {
  /* DS rail glyphs inherit the 16px base size and are NOT fixed-width: Font Awesome 7 boxes
     every glyph in 1.25em by default, which pushed the chevron and file icon far apart. */
  --fa-width: auto;
  width: auto;
  font-size: 16px;
  line-height: 1;
  color: var(--lp-color-primary, #005390);
}
.lp-doc-split__content {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  height: 100%;
  overflow: hidden;          /* the app's work-surface body owns its own scroll */
}
/* While dragging, suppress text selection + iframe/pdf pointer capture. */
.lp-doc-split.resizing { user-select: none; cursor: col-resize; }
.lp-doc-split.resizing .lp-doc-split__pane,
.lp-doc-split.resizing .lp-doc-split__content { pointer-events: none; }
`;

const clampWidth = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const DocumentReviewSplitView: React.FC<DocumentReviewSplitViewProps> = ({
  label,
  state = 'open',
  viewer,
  children,
  className = '',
  onToggleDocumentPane,
  resizable = true,
  defaultPaneWidth = 50,
  minPaneWidth = 25,
  maxPaneWidth = 75,
  onPaneResize,
}) => {
  const isOpen = state === 'open';
  const railRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(isOpen);
  const rootRef = useRef<HTMLElement>(null);

  // Current pane width (percent). Clamped to the configured bounds.
  const [paneWidth, setPaneWidth] = useState<number>(() =>
    clampWidth(defaultPaneWidth, minPaneWidth, maxPaneWidth),
  );
  const [dragging, setDragging] = useState(false);

  // Keyboard step for the resize separator (percent per arrow press).
  const KEY_STEP = 2;

  const applyWidth = useCallback(
    (next: number) => {
      const clamped = clampWidth(next, minPaneWidth, maxPaneWidth);
      setPaneWidth(clamped);
      onPaneResize?.(clamped);
    },
    [minPaneWidth, maxPaneWidth, onPaneResize],
  );

  // Focus restoration: when the pane collapses, move focus to the rail toggle
  // button so focus never ends up stranded in the now-removed document pane.
  useEffect(() => {
    if (wasOpen.current && !isOpen) {
      railRef.current?.querySelector<HTMLButtonElement>('.lp-doc-split__rail')?.focus();
    }
    wasOpen.current = isOpen;
  }, [isOpen]);

  // Pointer-drag resize. Width = pointer-x relative to the split container, as a
  // percentage of its width. Listeners live on the window so the drag continues
  // even if the pointer briefly leaves the divider.
  const onPointerDownDivider = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!resizable) return;
      e.preventDefault();
      setDragging(true);

      const onMove = (ev: PointerEvent) => {
        const root = rootRef.current;
        if (!root) return;
        const rect = root.getBoundingClientRect();
        if (rect.width === 0) return;
        const pct = ((ev.clientX - rect.left) / rect.width) * 100;
        applyWidth(pct);
      };
      const onUp = () => {
        setDragging(false);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [resizable, applyWidth],
  );

  // Double-click (ap-prototype) or Enter resets the split to its original partition.
  const resetWidth = useCallback(() => {
    if (resizable) applyWidth(defaultPaneWidth);
  }, [resizable, applyWidth, defaultPaneWidth]);
  const onKeyDownDivider = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (!resizable) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        applyWidth(paneWidth - KEY_STEP);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        applyWidth(paneWidth + KEY_STEP);
      } else if (e.key === 'Home') {
        e.preventDefault();
        applyWidth(minPaneWidth);
      } else if (e.key === 'End') {
        e.preventDefault();
        applyWidth(maxPaneWidth);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        resetWidth();
      }
    },
    [resizable, paneWidth, minPaneWidth, maxPaneWidth, applyWidth, resetWidth],
  );

  const containerClass = ['lp-doc-split', state, dragging && 'resizing', className]
    .filter(Boolean)
    .join(' ');

  // Pane flex-basis: fixed `defaultPaneWidth` when not resizable, else live width.
  const paneBasis = resizable ? paneWidth : clampWidth(defaultPaneWidth, minPaneWidth, maxPaneWidth);

  return (
    <section className={containerClass} aria-label={label} data-state={state} ref={rootRef}>
      <style>{SPLIT_STYLES}</style>

      {isOpen && (
        <div className="lp-doc-split__pane" style={{ flex: `0 0 ${paneBasis}%` }}>
          {viewer}
        </div>
      )}

      {isOpen && resizable && (
        // Resize handle modeled as an ARIA slider: a focusable control with a
        // min/max/current value and keyboard + pointer control. (A `separator`
        // role trips the "use <hr>" a11y rule and <hr> cannot carry a value or
        // focus; `slider` is the correct interactive value-control role here.)
        <div
          className={['lp-doc-split__divider', dragging && 'dragging'].filter(Boolean).join(' ')}
          role="slider"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Resize document pane"
          aria-valuemin={minPaneWidth}
          aria-valuemax={maxPaneWidth}
          aria-valuenow={Math.round(paneWidth)}
          aria-valuetext={`Document pane ${Math.round(paneWidth)} percent`}
          title="Drag to resize · double-click to reset · ←/→ to adjust"
          onPointerDown={onPointerDownDivider}
          onDoubleClick={resetWidth}
          onKeyDown={onKeyDownDivider}
        />
      )}

      <div className="lp-doc-split__work">
        {/* The whole leading cell is one toggle button containing both glyphs:
            a directional chevron (points left to hide, right to reopen) + the
            document icon. Clicking anywhere in the cell toggles the pane. */}
        <div className="lp-doc-split__rail-cell" ref={railRef}>
          <button
            type="button"
            className="lp-doc-split__rail"
            aria-label={isOpen ? 'Hide document preview' : 'Show document preview'}
            aria-expanded={isOpen}
            onClick={() => onToggleDocumentPane?.(isOpen ? 'closed' : 'open')}
          >
            <span
              className={`lp-doc-split__rail-icon fa-classic fa-solid ${isOpen ? 'fa-chevron-left' : 'fa-chevron-right'}`}
              aria-hidden="true"
            />
            <span className="lp-doc-split__rail-icon fa-classic fa-solid fa-file" aria-hidden="true" />
          </button>
        </div>
        <div className="lp-doc-split__content">{children}</div>
      </div>
    </section>
  );
};

DocumentReviewSplitView.displayName = 'LPDocumentReviewSplitView';

export default DocumentReviewSplitView;
