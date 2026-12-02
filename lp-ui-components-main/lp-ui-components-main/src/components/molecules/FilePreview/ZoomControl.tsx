/**
 * ZoomControl — a "NN%" chip that opens a popover with a zoom slider.
 *
 * Shared by the file previewer toolbar and the PDF viewer toolbar so both zoom the
 * same way: the chip shows the current zoom, clicking it opens a non-modal popover
 * with a 50%–200% slider (10% steps). Closes on outside click or Escape.
 *
 * Self-contained: it renders its own `<style>` block (no consumer stylesheet), which
 * also works inside Shadow DOM.
 *
 * @since 0.3.5
 */
import React, { useEffect, useRef, useState } from 'react';

const ZOOM_CONTROL_STYLES = `
.lp-zoomctl { position: relative; display: inline-flex; }
.lp-zoomctl-trigger {
  height: 32px;
  min-width: 58px;
  padding: 0 10px;
  border: none;
  border-radius: var(--lp-radius, 6px);
  background: transparent;
  color: var(--lp-color-text, #31374a);
  font: inherit;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.lp-zoomctl-trigger:hover { background: var(--lp-color-hover, #f3f8fc); }
.lp-zoomctl-trigger:focus-visible {
  outline: none;
  box-shadow: 0 0 0 var(--lp-focus-ring-width, 4px) var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}
.lp-zoomctl-popover {
  position: absolute;
  top: calc(100% + 6px);
  left: 50%;
  /* Reset the UA <dialog> defaults (margin:auto, inset-inline-end:0, color, font)
     that would otherwise fight the absolute positioning. */
  right: auto;
  margin: 0;
  color: inherit;
  font: inherit;
  transform: translateX(-50%);
  z-index: 1000;
  width: 240px;
  padding: 16px 16px 10px;
  border: 1px solid var(--lp-color-border, #e3e6ed);
  border-radius: var(--lp-radius, 6px);
  background: var(--lp-color-surface, #ffffff);
  box-shadow: 0 4px 16px rgba(49, 55, 74, 0.16);
}
/* Range input themed to the design: green filled track + round thumb. */
.lp-zoomctl-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 6px;
  border-radius: 3px;
  background: linear-gradient(
    to right,
    var(--lp-color-success, #0f7b4f) 0%,
    var(--lp-color-success, #0f7b4f) var(--lp-zoom-fill, 0%),
    var(--lp-color-border, #e3e6ed) var(--lp-zoom-fill, 0%),
    var(--lp-color-border, #e3e6ed) 100%
  );
  cursor: pointer;
  outline: none;
}
.lp-zoomctl-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--lp-color-success, #0f7b4f);
  border: 2px solid var(--lp-color-surface, #ffffff);
  box-shadow: 0 1px 3px rgba(49, 55, 74, 0.3);
  cursor: pointer;
}
.lp-zoomctl-slider::-moz-range-thumb {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--lp-color-success, #0f7b4f);
  border: 2px solid var(--lp-color-surface, #ffffff);
  box-shadow: 0 1px 3px rgba(49, 55, 74, 0.3);
  cursor: pointer;
}
.lp-zoomctl-slider:focus-visible {
  box-shadow: 0 0 0 var(--lp-focus-ring-width, 4px) var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}
.lp-zoomctl-ends {
  display: flex;
  justify-content: space-between;
  margin-top: 8px;
  color: var(--lp-color-text-muted, #525b75);
  font-size: 12px;
  font-weight: 600;
}
`;

export interface ZoomControlProps {
  /** Current zoom as a fraction (1 = 100%). */
  scale: number;
  /** Slider minimum as a fraction (0.5 = 50%). */
  min: number;
  /** Slider maximum as a fraction (2 = 200%). */
  max: number;
  /** Called with the new zoom as a fraction while the slider moves. */
  onScaleChange: (scale: number) => void;
}

export const ZoomControl: React.FC<ZoomControlProps> = ({ scale, min, max, onScaleChange }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const percent = Math.round(scale * 100);
  const minPct = Math.round(min * 100);
  const maxPct = Math.round(max * 100);
  // Slider fill (green) as a 0–100% along the track.
  const fillPct = ((percent - minPct) / (maxPct - minPct)) * 100;

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="lp-zoomctl" ref={wrapRef}>
      <style>{ZOOM_CONTROL_STYLES}</style>
      <button
        type="button"
        className="lp-zoomctl-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Zoom, currently ${percent} percent`}
        onClick={() => setOpen((o) => !o)}
      >
        {percent}%
      </button>
      {open && (
        // Native non-modal <dialog open> (implicit dialog semantics) rather than a
        // div with an explicit ARIA role. Dismissal (outside click / Escape) is
        // handled in the effect above.
        <dialog className="lp-zoomctl-popover" open aria-label="Zoom level">
          <input
            type="range"
            className="lp-zoomctl-slider"
            min={minPct}
            max={maxPct}
            step={10}
            value={percent}
            aria-label="Zoom level"
            aria-valuetext={`${percent} percent`}
            style={{ '--lp-zoom-fill': `${fillPct}%` } as React.CSSProperties}
            onChange={(e) => onScaleChange(Number(e.target.value) / 100)}
          />
          <div className="lp-zoomctl-ends">
            <span>{minPct}%</span>
            <span>{maxPct}%</span>
          </div>
        </dialog>
      )}
    </div>
  );
};

ZoomControl.displayName = 'LPZoomControl';

export default ZoomControl;
