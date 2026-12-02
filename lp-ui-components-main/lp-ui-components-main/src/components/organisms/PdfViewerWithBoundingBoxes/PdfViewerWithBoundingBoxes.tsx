/**
 * PdfViewerWithBoundingBoxes — document-review PDF viewer with clickable,
 * confidence-tinted bounding boxes, matching the design-system contract
 * (components/molecules/pdf-viewer-with-bounding-boxes.yaml).
 *
 * DOM/interaction contract mirrors the design-system reference: a viewer region
 * with a sticky toolbar (document selector, "Page:" selector, zoom in/out,
 * reset/rotation, overflow), a scrollable page list, and a bounding-box overlay
 * of real `<button>` controls carrying page/field/confidence data attributes and
 * a per-box tooltip. Unlike the DS mock, this renders real PDF pages via pdf.js
 * when a `url` is supplied; otherwise it renders placeholder page frames.
 *
 * Geometry: `boxes` use percentage coordinates (0–100) with a 1-based `page`.
 *
 * Interaction note: unlike the design-system mock (whose toolbar controls are
 * purely callback stubs), this component renders real pdf.js pages, so zoom,
 * rotation, and current-page tracking are implemented with internal state AND
 * still fire the design-system callbacks (`onZoomIn`/`onZoomOut`/`onResetRotation`/
 * `onPageSelect`). This is a superset of the DS contract — consumers that only
 * listen to callbacks keep working, and consumers that want live behavior get it
 * for free.
 *
 * @since 0.3.0
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../atoms/Button';
import { SingleSelect } from '../../atoms/SingleSelect';
import { PopoverDropdownMenu } from '../../molecules/PopoverDropdownMenu';
// Shared pdf.js page rendering: <Document>/<Page>, text-layer CSS, worker setup and
// visible-page tracking live in one module used by this viewer and the file previewer.
import { PdfPages, PdfPageFrame, usePdfPageTracking } from '../../molecules/FilePreview/PdfPages';
// Shared "NN%" chip + slider popover (same zoom control as the file previewer).
import { ZoomControl } from '../../molecules/FilePreview/ZoomControl';
import type {
  PdfBoundingBox,
  PdfViewerState,
  PdfViewerWithBoundingBoxesProps,
  ToolbarAction,
} from './types';

/**
 * Strip the FA family prefix from an icon class so PopoverDropdownMenu (which
 * wants the bare glyph name, e.g. `'download'`) can consume a consumer-supplied
 * toolbar-action icon like `'fa-classic fa-solid fa-download'`.
 */
const bareIcon = (icon: string): string =>
  icon.replace(/^fa-classic\s+fa-(solid|regular|light|thin)\s+fa-/, '').replace(/^fa-/, '');


/** Rotation in degrees, clockwise, always normalized to {0,90,180,270}. */
type Rotation = 0 | 90 | 180 | 270;

/**
 * Control ids for the responsive toolbar, in COLLAPSE PRIORITY order (last entry
 * is the first to leave the bar when space runs out; earliest entries are kept
 * longest). The document selector and the ⋮ menu are never collapsed.
 */
const TOOLBAR_CONTROL_ORDER = ['page', 'zoom', 'rotate', 'open', 'fit', 'boxes', 'extras'] as const;
type ToolbarControlId = (typeof TOOLBAR_CONTROL_ORDER)[number];
/** Width (px) reserved for the always-present overflow (⋮) trigger. */
const OVERFLOW_TRIGGER_WIDTH = 40;
/** Gap (px) between toolbar controls — matches the actions row `gap`. */
const TOOLBAR_GAP = 6;

/** Browser-style zoom state: fit presets, or a free (custom) absolute scale. */
type FitMode = 'width' | 'page' | 'custom';
/** Absolute zoom bounds for custom mode (vs. native page size). Matches the
 *  zoom slider range (50%–200%). */
const SCALE_MIN = 0.5;
const SCALE_MAX = 2;
const SCALE_STEP = 0.1;
const clampScale = (s: number) => Math.min(SCALE_MAX, Math.max(SCALE_MIN, Math.round(s * 100) / 100));

/** A collapsible toolbar item that can live inline or as an overflow-menu row. */
interface CollapsedItem {
  id: string;
  label: string;
  icon?: string;
  disabled?: boolean;
  run: () => void;
}

/**
 * Greedy content-aware fit: given the present controls (in priority order), the
 * available width, and each control's measured width, return the set of controls
 * that stay inline. Lower-priority (later) controls collapse first. Pure — no
 * component state — so it keeps the component body's complexity low.
 */
function computeInlineSet(
  present: ToolbarControlId[],
  actionsWidth: number,
  widths: Map<string, number>,
): Set<ToolbarControlId> {
  // No measurement yet / unbounded width → show everything (first paint).
  if (!Number.isFinite(actionsWidth)) return new Set(present);
  // Before every control has been measured once, keep them all inline so they
  // mount and report their widths; the resulting layout triggers a re-measure.
  if (!present.every((id) => widths.has(id))) return new Set(present);

  const widthOf = (id: ToolbarControlId) => widths.get(id) ?? 0;
  const totalInline =
    present.reduce((sum, id) => sum + widthOf(id), 0) + Math.max(0, present.length - 1) * TOOLBAR_GAP;
  if (totalInline <= actionsWidth) return new Set(present);

  // Reserve space for the ⋮ trigger, then keep high-priority controls that fit.
  const budget = actionsWidth - OVERFLOW_TRIGGER_WIDTH - TOOLBAR_GAP;
  const kept = new Set<ToolbarControlId>();
  let used = 0;
  for (const id of present) {
    const next = used + (kept.size > 0 ? TOOLBAR_GAP : 0) + widthOf(id);
    if (next > budget) break; // once one doesn't fit, lower-priority ones collapse too
    kept.add(id);
    used = next;
  }
  return kept;
}

/** A collapsible toolbar item that can live inline or as an overflow-menu row. */
interface CollapsedItem {
  id: string;
  label: string;
  icon?: string;
  disabled?: boolean;
  run: () => void;
}

/** Inputs for {@link buildCollapsedItems}. */
interface CollapsedConfig {
  inline: {
    page: boolean; zoom: boolean; rotate: boolean; open: boolean; fit: boolean; boxes: boolean; extras: boolean;
  };
  has: { open: boolean; fit: boolean; boxes: boolean };
  labels: { page: string; fit: string; fitIcon: string; boxes: string; boxesIcon: string };
  zoom: { atMax: boolean; atMin: boolean };
  extras: ToolbarAction[];
  handlers: {
    page: () => void; zoomIn: () => void; zoomOut: () => void; rotate: () => void;
    open: () => void; fit: () => void; boxes: () => void;
  };
}

/**
 * Build the overflow-menu rows for every control that is NOT currently inline,
 * in priority order. Pure — keeps the component body's complexity low.
 */
function buildCollapsedItems(c: CollapsedConfig): CollapsedItem[] {
  const items: CollapsedItem[] = [];
  if (!c.inline.page) items.push({ id: '__page', label: c.labels.page, icon: 'file-lines', run: c.handlers.page });
  if (!c.inline.zoom) {
    items.push(
      { id: '__zoom-in', label: 'Zoom in', icon: 'magnifying-glass-plus', disabled: c.zoom.atMax, run: c.handlers.zoomIn },
      { id: '__zoom-out', label: 'Zoom out', icon: 'magnifying-glass-minus', disabled: c.zoom.atMin, run: c.handlers.zoomOut },
    );
  }
  if (!c.inline.rotate) items.push({ id: '__rotate', label: 'Rotate', icon: 'rotate-right', run: c.handlers.rotate });
  if (c.has.open && !c.inline.open) items.push({ id: '__open', label: 'Open in new window', icon: 'arrow-up-right-from-square', run: c.handlers.open });
  if (c.has.fit && !c.inline.fit) items.push({ id: '__fit', label: c.labels.fit, icon: c.labels.fitIcon, run: c.handlers.fit });
  if (c.has.boxes && !c.inline.boxes) items.push({ id: '__boxes', label: c.labels.boxes, icon: c.labels.boxesIcon, run: c.handlers.boxes });
  if (!c.inline.extras) {
    for (const a of c.extras) items.push({ id: `__extra:${a.id}`, label: a.label, icon: bareIcon(a.icon), run: a.onClick });
  }
  return items;
}

/** Derived toolbar-control availability, labels, and icons. */
interface DerivedToolbarControls {
  has: { open: boolean; fit: boolean; boxes: boolean };
  labels: { fit: string; boxes: string };
  icons: { fit: string; fitMenu: string; boxes: string; boxesMenu: string };
  controlExists: Record<ToolbarControlId, boolean>;
}

/**
 * Pure derivation of which toolbar controls exist and their current labels/icons,
 * from the consumer's show-flags + the viewer's fit/box state. Extracted to keep
 * the component body's cognitive complexity low (Sonar S3776).
 */
function deriveToolbarControls(input: {
  showOpenInNewWindow: boolean;
  showFitToggle: boolean;
  showBoundingBoxToggle: boolean;
  url?: string | null;
  hasOpenHandler: boolean;
  boxesCount: number;
  extrasCount: number;
  effectiveTotal: number;
  /** True when the active fit preset is "page" (vs. "width"). */
  fitIsPage: boolean;
  boxesVisible: boolean;
}): DerivedToolbarControls {
  const hasOpen = input.showOpenInNewWindow && (Boolean(input.url) || input.hasOpenHandler);
  const hasFit = input.showFitToggle;
  const hasBoxesToggle = input.showBoundingBoxToggle && input.boxesCount > 0;
  const fill = input.fitIsPage;
  const boxesOn = input.boxesVisible;
  return {
    has: { open: hasOpen, fit: hasFit, boxes: hasBoxesToggle },
    labels: {
      // The fit button offers the OTHER mode (DS .pdf-toolbar-icon / ap-prototype): label and icon
      // name what a click does, not the current state.
      fit: fill ? 'Fit to width' : 'Fit to page',
      boxes: boxesOn ? 'Hide bounding boxes' : 'Show bounding boxes',
    },
    icons: {
      fit: fill ? 'fa-arrows-left-right' : 'fa-expand',
      fitMenu: fill ? 'arrows-left-right' : 'expand',
      // Matches the label: while boxes are shown the button hides them (eye-slash).
      boxes: boxesOn ? 'fa-eye-slash' : 'fa-eye',
      boxesMenu: boxesOn ? 'eye-slash' : 'eye',
    },
    controlExists: {
      page: input.effectiveTotal > 0,
      zoom: true,
      rotate: true,
      open: hasOpen,
      fit: hasFit,
      boxes: hasBoxesToggle,
      extras: input.extrasCount > 0,
    },
  };
}

/**
 * Transform a box's percentage geometry for the current page rotation.
 * Boxes are stored for the un-rotated page; pdf.js rotates the rendered page
 * clockwise, so the overlay coordinates must rotate to match. All values are
 * percentages (0–100).
 */
const rotateBox = (
  box: Pick<PdfBoundingBox, 'x' | 'y' | 'width' | 'height'>,
  rotation: Rotation,
): { x: number; y: number; width: number; height: number } => {
  // Work in 0–1 space for the standard rotation formulas, then scale back.
  const x = box.x / 100;
  const y = box.y / 100;
  const w = box.width / 100;
  const h = box.height / 100;
  let r: { x: number; y: number; width: number; height: number };
  switch (rotation) {
    case 90:
      r = { x: 1 - y - h, y: x, width: h, height: w };
      break;
    case 180:
      r = { x: 1 - x - w, y: 1 - y - h, width: w, height: h };
      break;
    case 270:
      r = { x: y, y: 1 - x - w, width: h, height: w };
      break;
    default:
      r = { x, y, width: w, height: h };
  }
  return { x: r.x * 100, y: r.y * 100, width: r.width * 100, height: r.height * 100 };
};

const VIEWER_STYLES = `
.lp-pdfv {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  min-height: 0;
  box-sizing: border-box;
  background: var(--lp-color-surface, #ffffff);
  color: var(--lp-color-text, #31374a);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}

/* ─── Toolbar ─── */
.lp-pdfv__toolbar {
  /* DS .pdf-viewer-toolbar (ap-prototype): a 60px bar that shares one baseline with the split
     view's rail and the work-surface tabs bar, 20px side padding, a soft bottom shadow. */
  display: flex;
  align-items: center;
  justify-content: flex-start; /* actions group pushes right via margin-left:auto */
  gap: 8px;
  height: 60px;
  padding: 0 20px;
  border-bottom: 1px solid var(--lp-color-border, #e3e6ed);
  box-shadow: 0 2px 2px rgba(49, 55, 74, 0.1);
  flex-shrink: 0;
  font-size: 13px;
}
.lp-pdfv__doc-selector {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  /* DS .pdf-viewer-title: clamp(220px, 45%, 360px) wide, 40px tall, body-small regular. Shrinks
     (ellipsizes) so the actions keep their space and collapse into the overflow first; keeps a
     readable floor rather than vanishing. */
  width: clamp(220px, 45%, 360px);
  max-width: 360px;
  flex: 0 1 auto;
  min-width: 120px;
  height: 40px;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 400;
  padding: 0 10px;
  border: 1px solid var(--lp-color-border-field, #cbd0dd);
  border-radius: var(--lp-radius, 6px);
  background: var(--lp-color-surface, #ffffff);
  color: var(--lp-color-text, #31374a);
  /* Family only: a font shorthand here would reset the font-size above. */
  font-family: inherit;
  cursor: pointer;
}
.lp-pdfv__doc-selector:hover { background: var(--lp-color-hover, #f3f8fc); }
.lp-pdfv__doc-selector:focus-visible {
  outline: none;
  box-shadow: 0 0 0 var(--lp-focus-ring-width, 4px) var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}
.lp-pdfv__doc-selector > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lp-pdfv__doc-selector .lp-pdfv__chev { color: var(--lp-color-text-muted, #525b75); font-size: 11px; }
/* Multi-document selector: our SingleSelect sits in the toolbar and shrinks
   (ellipsizing its value) the same way the single-document label button does, so a
   long file name never pushes the action controls out. The atom already truncates
   its trigger text; here we just bound and allow-shrink its width in the flex row. */
.lp-pdfv__doc-menu { flex: 0 1 auto; min-width: 120px; max-width: 360px; width: clamp(220px, 45%, 360px); }
.lp-pdfv__actions { display: flex; align-items: center; gap: 8px; margin-left: auto; flex-shrink: 0; min-width: 0; }
/* Each toolbar control group is wrapped so the responsive-overflow logic can
   measure its natural width. inline-flex keeps the group's own controls on one
   line; the 2px internal gap matches the prior per-button spacing. */
.lp-pdfv__ctl { display: inline-flex; align-items: center; gap: 2px; flex: 0 0 auto; white-space: nowrap; }
.lp-pdfv__page-selector {
  /* DS .pdf-page-selector: 56px x 40px, current page only (aria-label carries "of N"). */
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  width: 56px;
  height: 40px;
  padding: 0 10px;
  font-size: 14px;
  border: 1px solid var(--lp-color-border-field, #cbd0dd);
  border-radius: var(--lp-radius, 6px);
  background: var(--lp-color-surface, #ffffff);
  color: var(--lp-color-text, #31374a);
  /* Family only: a font shorthand here would reset the font-size above. */
  font-family: inherit;
  font-weight: 600;
  cursor: pointer;
}
.lp-pdfv__page-selector:hover { background: var(--lp-color-hover, #f3f8fc); }
.lp-pdfv__page-selector:focus-visible {
  outline: none;
  box-shadow: 0 0 0 var(--lp-focus-ring-width, 4px) var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}
.lp-pdfv__page-selector .lp-pdfv__chev { color: var(--lp-color-text-muted, #525b75); font-size: 11px; }
/* ─── Scroll area ─── */
.lp-pdfv__scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;              /* scrolls vertically, and horizontally when zoomed */
  background: var(--lp-color-subtle, #f8fafc);
  padding: 16px;
  box-sizing: border-box;
}

/* ─── Page ─── */
.lp-pdfv__page {
  position: relative;
  /* Shrink-wrap the rendered canvas (its width is measured/zoom-driven in JS).
     No max-width cap: a zoomed page wider than the pane overflows and the scroll
     container scrolls horizontally instead of clipping it. margin:0 auto centers
     it when it's narrower than the pane. */
  width: fit-content;
  margin: 0 auto 16px;
  background: var(--lp-color-surface, #ffffff);
  box-shadow: 0 1px 6px rgba(49, 55, 74, 0.14);
  display: flex;
  justify-content: center;
}
.lp-pdfv__page:last-child { margin-bottom: 0; }
/* Placeholder frames (no real PDF) span the pane width, with a page-like cap. */
.lp-pdfv__page--placeholder { width: 100%; max-width: 820px; }
.lp-pdfv__page-placeholder { width: 100%; }

/* Placeholder page frame (no url) */
.lp-pdfv__page-placeholder {
  width: 100%;
  aspect-ratio: 1 / 1.3;
  padding: 8%;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-sizing: border-box;
}
.lp-pdfv__page-placeholder > span {
  display: block;
  height: 10px;
  border-radius: 3px;
  background: var(--lp-color-subtle, #f8fafc);
  border: 1px solid var(--lp-color-border, #e3e6ed);
}
.lp-pdfv__page-placeholder > span:nth-child(1) { width: 40%; height: 26px; background: #0b2942; border: none; }
.lp-pdfv__page-placeholder > span:nth-child(2) { width: 70%; }
.lp-pdfv__page-placeholder > span:nth-child(3) { width: 55%; }
.lp-pdfv__page-placeholder > span:nth-child(4) { width: 85%; margin-top: 18px; }
.lp-pdfv__page-placeholder > span:nth-child(5) { width: 80%; }
.lp-pdfv__page-placeholder > span:nth-child(6) { width: 60%; }
.lp-pdfv__page-placeholder > span:nth-child(7) { width: 35%; align-self: flex-end; margin-top: 18px; }

/* ─── Box overlay ─── */
.lp-pdfv__box-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.lp-pdfv__box {
  position: absolute;
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  pointer-events: auto;
  outline: none;
}
/* The visible box (0.2.40), Veryfi-style. OCR regions fit the glyphs exactly, so a frame on the region itself sits on
   the letters. The frame is drawn OUTSIDE the region with clear space around the text (3px above and below, 4px to
   each side), a thin 1.5px border in the box's tone, a 4px radius and a light 12% tint, so the text stays readable
   inside the box. The button keeps the exact region as its hit area. Each tone sets --lp-pdfv-box-tone once, so
   border, fill and the card title always match. */
.lp-pdfv__box::before {
  content: "";
  position: absolute;
  inset: -3px -4px;
  box-sizing: border-box;
  border: 1.5px solid var(--lp-pdfv-box-tone, var(--lp-color-primary, #005390));
  border-radius: 4px;
  background: color-mix(in srgb, var(--lp-pdfv-box-tone, var(--lp-color-primary, #005390)) 12%, transparent);
  pointer-events: none;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.lp-pdfv__box.high { --lp-pdfv-box-tone: var(--lp-color-success, #0f7b4f); }
.lp-pdfv__box.medium,
.lp-pdfv__box.warning { --lp-pdfv-box-tone: var(--lp-color-warning, #b54708); }
.lp-pdfv__box.low { --lp-pdfv-box-tone: var(--lp-color-danger, #b42318); }
/* Neutral (confidence hidden): the brand blue, the one colour that cannot be read as good or bad. */
.lp-pdfv__box.neutral { --lp-pdfv-box-tone: var(--lp-color-primary, #005390); }
/* Selected (linked to the focused data field): the box keeps its tone with a stronger 32% fill so it stands out from
   boxes of the same tone. No glow (removed at product request). */
.lp-pdfv__box.selected {
  z-index: 1;
}
.lp-pdfv__box.selected::before {
  background: color-mix(in srgb, var(--lp-pdfv-box-tone, var(--lp-color-primary, #005390)) 32%, transparent);
}
/* Keyboard focus: the brand border, no glow. */
.lp-pdfv__box:focus-visible::before {
  border-color: var(--lp-color-primary, #005390);
}
/* A neutral box's border is already the brand blue, so the rule above changes nothing for it. Give a focused
   neutral box a visible focus ring instead (scoped to neutral, so the confidence tones are unchanged). */
.lp-pdfv__box.neutral:focus-visible::before {
  box-shadow: 0 0 0 var(--lp-focus-ring-width, 4px) var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}
/* Box tooltip */
.lp-pdfv__box-tooltip {
  position: absolute;
  left: 0;
  top: calc(100% + 6px);
  z-index: 2;
  display: none;
  flex-direction: column;
  gap: 2px;
  min-width: 160px;
  padding: 8px 10px;
  border-radius: var(--lp-radius, 6px);
  /* Design system .pdf-box-tooltip: a light card with a border. */
  border: 1px solid var(--lp-color-border, #e3e6ed);
  background: var(--lp-color-surface, #ffffff);
  color: var(--lp-color-text, #31374a);
  font-size: 12px;
  line-height: 1.3;
  box-shadow: 0 8px 22px rgba(49, 55, 74, 0.14);
  pointer-events: none;
}
.lp-pdfv__box:hover .lp-pdfv__box-tooltip,
.lp-pdfv__box:focus-visible .lp-pdfv__box-tooltip { display: flex; }
.lp-pdfv__box-tooltip strong { font-weight: 700; }
/* The selected box keeps its card visible while the reviewer works in the linked field (design system
   .pdf-box.selected .pdf-box-tooltip); the title takes the box's tone (deployed prototype). */
.lp-pdfv__box.selected .lp-pdfv__box-tooltip { display: flex; }
.lp-pdfv__box.selected .lp-pdfv__box-tooltip strong { color: var(--lp-pdfv-box-tone); }
/* One card at a time: while the pointer or keyboard focus is on a box other than the selected one, that box's card
   takes over from the selected box's persistent card (the viewer root carries data-other-box-active, set by
   useOtherBoxActive). The selected card returns when the other box is left. */
.lp-pdfv[data-other-box-active] .lp-pdfv__box.selected .lp-pdfv__box-tooltip { display: none; }
.lp-pdfv__box-tooltip span:empty { display: none; }

/* ─── State regions ─── */
.lp-pdfv__state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 100%;
  min-height: 160px;
  font-size: 13px;
  color: var(--lp-color-text-muted, #525b75);
}
.lp-pdfv__state--error { color: var(--lp-color-danger, #b42318); font-weight: 600; }
.lp-pdfv__state-dot {
  width: 10px; height: 10px; border-radius: 50%;
  background: var(--lp-color-danger, #b42318);
}
.lp-pdfv__spinner {
  width: 28px; height: 28px;
  border: 2px solid var(--lp-color-primary, #005390);
  border-top-color: transparent;
  border-radius: 50%;
  animation: lp-pdfv-spin 0.7s linear infinite;
}
@keyframes lp-pdfv-spin { to { transform: rotate(360deg); } }
`;

const BOX_SELECTOR = '.lp-pdfv__box';
/** `:focus-visible` where the engine supports it; a plain focus counts as visible where it does not. */
function isFocusVisible(el: Element): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return true;
  }
}
/**
 * One tooltip card at a time. The selected box keeps its card open, so while the pointer is over, or keyboard focus is
 * on, a different box the viewer root carries `data-other-box-active` and the CSS hides the selected card. Selection is
 * not touched: it stays with the host, so a card opened by a click is not closed by an outside click, and it returns
 * as soon as the other box is left. Hover and focus are tracked in refs and written to the DOM, so no render happens.
 * @returns A ref for the viewer root and the event handlers to spread on it.
 */
function useOtherBoxActive(selectedId: string | undefined, resyncKeys: ReadonlyArray<unknown>) {
  const rootRef = useRef<HTMLElement | null>(null);
  const hovered = useRef<Element | null>(null);
  const focused = useRef<Element | null>(null);
  const active = useRef(false);
  const sync = useCallback(() => {
    const other = [hovered.current, focused.current].some(
      (el) => Boolean(el?.isConnected) && !el?.classList.contains('selected'),
    );
    // mouseover bubbles from every element (the pdf.js text layer has many), so write only when the state flips.
    if (other === active.current) return;
    active.current = other;
    if (other) rootRef.current?.setAttribute('data-other-box-active', 'true');
    else rootRef.current?.removeAttribute('data-other-box-active');
  }, []);
  // Re-evaluate before paint when the selection moves (a click, or the host selecting another field) so the box that
  // just became selected never shows a hidden card for a frame, and when the boxes change or are toggled off so a
  // removed hovered box cannot leave the selected card hidden.
  useLayoutEffect(sync, [selectedId, sync, ...resyncKeys]);
  const handlers = useMemo(
    () => ({
      onMouseOver: (event: React.MouseEvent) => {
        hovered.current = (event.target as Element).closest?.(BOX_SELECTOR) ?? null;
        sync();
      },
      onMouseLeave: () => {
        hovered.current = null;
        sync();
      },
      onFocus: (event: React.FocusEvent) => {
        const box = (event.target as Element).closest?.(BOX_SELECTOR) ?? null;
        focused.current = box && isFocusVisible(box) ? box : null;
        sync();
      },
      onBlur: () => {
        focused.current = null;
        sync();
      },
    }),
    [sync],
  );
  return { rootRef, handlers };
}
/** A single bounding-box button with its tooltip. */
const BoxButton: React.FC<{
  box: PdfBoundingBox;
  rotation: Rotation;
  onActivate?: (box: PdfBoundingBox) => void;
  buttonRef?: (el: HTMLButtonElement | null) => void;
}> = ({ box, rotation, onActivate, buttonRef }) => {
  const geom = rotateBox(box, rotation);
  // Link the box to its descriptive tooltip so the supplemental field/value/
  // confidence text is announced (DS markup_contract: aria-describedby on boxes).
  const tooltipId = `lp-pdfv-box-tip-${box.id}`;
  // A neutral box (confidence hidden) arrives with an empty confidence string: say nothing about confidence.
  // `?? ''` guards hosts that omit the field at runtime (plain JS, a score-less OCR field).
  const hasConfidence = (box.confidence ?? '').trim() !== '';
  const ariaParts = [`Page ${box.page}`, box.field, `extracted text ${box.text}`];
  if (hasConfidence) ariaParts.push(`confidence ${box.confidence}`);
  const ariaLabel = ariaParts.join(', ');
  return (
    <button
      ref={buttonRef}
      type="button"
      className={['lp-pdfv__box', box.tone, box.selected && 'selected'].filter(Boolean).join(' ')}
      style={{ left: `${geom.x}%`, top: `${geom.y}%`, width: `${geom.width}%`, height: `${geom.height}%` }}
      aria-label={ariaLabel}
      aria-describedby={tooltipId}
      aria-pressed={box.selected ?? false}
      data-page={box.page}
      data-field={box.field}
      data-confidence={box.tone}
      onClick={() => onActivate?.(box)}
    >
      <span className="lp-pdfv__box-tooltip" role="tooltip" id={tooltipId}>
        <strong>{box.field}</strong>
        <span>{box.text}</span>
        {hasConfidence && <span>{box.confidence}</span>}
      </span>
    </button>
  );
};

/** Centered loading indicator (live region via native `<output>`). */
const LoadingState: React.FC = () => (
  <output className="lp-pdfv__state">
    <span className="lp-pdfv__spinner" aria-hidden="true" />
    <span>Loading document preview</span>
  </output>
);

/** Centered error alert. */
const ErrorState: React.FC = () => (
  <div className="lp-pdfv__state lp-pdfv__state--error" role="alert">
    <span className="lp-pdfv__state-dot" aria-hidden="true" />
    <span>Unable to preview document.</span>
  </div>
);

/** The scrollable page area: error/loading states, real pdf.js pages, or placeholders. */
const ViewerScrollBody: React.FC<{
  state: PdfViewerState;
  url?: string | null;
  pages: number;
  /** Measured render width (px) for each page; undefined before the pane is measured. */
  pageWidth?: number;
  zoom: number;
  rotation: Rotation;
  /** URL that failed to load (bad file, not a PDF, password-protected), if any. */
  failedUrl: string | null;
  onLoadSuccess: (n: number) => void;
  onLoadError: (url: string) => void;
  onPageLoad: (page: { width: number; height: number }) => void;
  registerPage: (n: number, el: HTMLElement | null) => void;
  renderBoxLayer: (pageNumber: number) => React.ReactNode;
}> = ({ state, url, pages, pageWidth, zoom, rotation, failedUrl, onLoadSuccess, onLoadError, onPageLoad, registerPage, renderBoxLayer }) => {
  if (state === 'error' || (url && failedUrl === url)) return <ErrorState />;
  if (state === 'loading') return <LoadingState />;
  if (url) {
    return (
      <PdfPages
        url={url}
        // Size the page to the measured pane (× zoom). When unmeasured, react-pdf
        // falls back to native width so the first paint isn't blank.
        pageWidth={pageWidth}
        rotation={rotation}
        registerPage={registerPage}
        pageClassName="lp-pdfv__page"
        loading={<LoadingState />}
        onLoadSuccess={onLoadSuccess}
        onLoadError={() => onLoadError(url)}
        onPasswordProtected={() => onLoadError(url)}
        onFirstPageLoad={onPageLoad}
        renderPageOverlay={renderBoxLayer}
      />
    );
  }
  // Placeholder page frames (design/review demo without a real PDF).
  return (
    <>
      {Array.from({ length: pages }, (_, i) => i + 1).map((pageNumber) => (
        <PdfPageFrame
          key={pageNumber}
          pageNumber={pageNumber}
          registerPage={registerPage}
          className="lp-pdfv__page lp-pdfv__page--placeholder"
          style={{ transform: `scale(${zoom}) rotate(${rotation}deg)`, transformOrigin: 'top center' }}
        >
          <div className="lp-pdfv__page-placeholder" aria-hidden="true">
            <span /><span /><span /><span /><span /><span /><span />
          </div>
          {renderBoxLayer(pageNumber)}
        </PdfPageFrame>
      ))}
    </>
  );
};

export const PdfViewerWithBoundingBoxes: React.FC<PdfViewerWithBoundingBoxesProps> = ({
  title,
  url,
  pages = 2,
  boxes,
  state = 'ready',
  documents = [{ id: 'document', label: title }],
  selectedDocumentId,
  currentPage = 1,
  totalPages,
  // `zoomLabel` is retained for API compat but no longer used — the zoom chip
  // always shows the true rendered scale. Intentionally not destructured.
  pageFit = 'contain',
  showOpenInNewWindow = true,
  showFitToggle = true,
  showBoundingBoxToggle = true,
  extraActions,
  overflowActions,
  className = '',
  onDocumentSelect,
  onPageSelect,
  onZoomIn,
  onZoomOut,
  onResetRotation,
  onOpenInNewWindow,
  onToggleFit,
  onToggleBoundingBoxes,
  onMoreActions,
  onBoundingBoxActivate,
}) => {
  const selectedDocument = documents.find((d) => d.id === selectedDocumentId) ?? documents[0];
  const [numPages, setNumPages] = useState<number>(pages);
  // URL that failed to load (bad file / not a PDF / password-protected); shows the
  // error panel instead of the raw react-pdf message. Keyed by URL so a new document resets it.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const effectiveTotal = totalPages ?? (url ? numPages : pages);

  // Internal, live toolbar state (rendered behavior, not just callbacks).
  const [rotation, setRotation] = useState<Rotation>(0);
  const [visiblePage, setVisiblePage] = useState<number>(currentPage);
  // Browser-style zoom model: `fitMode` is a preset (fit to width / page) OR
  // `custom` once the user zooms. In custom mode `customScale` is the ABSOLUTE
  // scale vs. the page's native size (1 = 100%), exactly like a browser.
  const [fitMode, setFitMode] = useState<FitMode>(pageFit === 'fill' ? 'page' : 'width');
  const [customScale, setCustomScale] = useState<number>(1);
  // Bounding-box overlay visibility (toggled by the show/hide control).
  const [boxesVisible, setBoxesVisible] = useState<boolean>(true);
  // The page's native (unscaled) width in px, from the first page's load.
  const [pageNativeW, setPageNativeW] = useState<number>(0);

  // Keep the displayed page in sync when the consumer drives `currentPage`.
  useEffect(() => {
    setVisiblePage(currentPage);
  }, [currentPage]);

  // DS labels this "Reset rotation"; team confirmed behavior is rotate 90° CW
  // per click. Callback still fires for consumers.
  const handleRotate = useCallback(() => {
    setRotation((r) => (((r + 90) % 360) as Rotation));
    onResetRotation?.();
  }, [onResetRotation]);

  // Keep internal fit in sync if the consumer drives `pageFit`.
  useEffect(() => {
    setFitMode(pageFit === 'fill' ? 'page' : 'width');
  }, [pageFit]);

  // Open the document in a new browser tab. Consumer override wins (e.g. a
  // presigned URL); otherwise open the rendered `url`.
  const handleOpenInNewWindow = useCallback(() => {
    if (onOpenInNewWindow) {
      onOpenInNewWindow();
    } else if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }, [onOpenInNewWindow, url]);

  // Fit toggle cycles the fit presets: page ⇄ width. From a custom zoom it
  // re-fits to width (the first preset), like a browser's fit control.
  const handleToggleFit = useCallback(() => {
    setFitMode((m) => {
      const next: FitMode = m === 'page' ? 'width' : 'page';
      onToggleFit?.(next === 'page' ? 'fill' : 'contain');
      return next;
    });
  }, [onToggleFit]);

  // Show/hide the bounding-box overlay.
  const handleToggleBoxes = useCallback(() => {
    setBoxesVisible((v) => {
      const next = !v;
      onToggleBoundingBoxes?.(next);
      return next;
    });
  }, [onToggleBoundingBoxes]);

  // Box refs for scroll-into-view when a box becomes selected.
  const boxRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const selectedId = boxes.find((b) => b.selected)?.id;
  const { rootRef: viewerRootRef, handlers: boxActiveHandlers } = useOtherBoxActive(selectedId, [boxes, boxesVisible]);
  useEffect(() => {
    if (!selectedId) return;
    boxRefs.current.get(selectedId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [selectedId]);

  // Responsive toolbar (content-aware overflow): rather than fixed width
  // breakpoints, we measure the actions area's available width and each control's
  // natural width, then greedily keep the highest-priority controls that fit and
  // push the rest into the overflow (⋮) menu. This adapts to the variable
  // document-selector width, the number of extra actions, font, and zoom label.
  const toolbarRef = useRef<HTMLDivElement>(null);
  // Natural width (px) of each control, cached the first time it renders inline.
  // Icon buttons are fixed width, so one measurement is stable for the session.
  const ctlWidths = useRef<Map<string, number>>(new Map());
  // Outer toolbar width; the available actions width is derived from it minus the
  // (variable) document-selector width, so the fit adapts to the title length.
  const [toolbarWidth, setToolbarWidth] = useState<number>(Number.POSITIVE_INFINITY);
  // Bumped once when a new control width is cached, to re-run the fit `useMemo`
  // (ref writes alone don't trigger a render).
  const [measureTick, setMeasureTick] = useState(0);

  // Cache a control's natural width the first time it mounts inline.
  const measureCtl = useCallback((id: string, el: HTMLElement | null) => {
    if (el && !ctlWidths.current.has(id)) {
      const w = el.getBoundingClientRect().width;
      if (w > 0) {
        ctlWidths.current.set(id, w);
        setMeasureTick((t) => t + 1);
      }
    }
  }, []);

  useEffect(() => {
    const el = toolbarRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (typeof w === 'number') setToolbarWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Available width for the actions row = toolbar content width − the space we
  // RESERVE for the document selector − the space-between gap. We reserve the
  // selector's minimum readable width (not its current, possibly-shrunk width) so
  // the actions collapse into the overflow BEFORE the selector is squeezed. This
  // is what makes icons move right-to-left into the ⋮ as the bar narrows, instead
  // of the dropdown shrinking first.
  const TOOLBAR_SIDE_GAP = 8;
  const DOC_SELECTOR_RESERVE = 160; // ~min-width + chevron + padding
  const actionsWidth = Number.isFinite(toolbarWidth)
    ? toolbarWidth - DOC_SELECTOR_RESERVE - TOOLBAR_SIDE_GAP
    : Number.POSITIVE_INFINITY;

  // Track the currently-visible page via IntersectionObserver over page frames
  // (each frame is observed as it mounts, so page count / load timing don't matter).
  const { scrollRef, scrollEl, registerPage } = usePdfPageTracking(setVisiblePage);

  // Measure the scroll area so fit-to-width / fit-to-page size the page to the
  // ACTUAL pane, not a hardcoded width (the cause of pages being clipped).
  const [viewerSize, setViewerSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  useEffect(() => {
    const el = scrollEl;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box) setViewerSize({ w: box.width, h: box.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [scrollEl]);

  // First-page native size (px, at scale 1), captured on load. Native width lets
  // us express every mode as an ABSOLUTE scale (rendered / native) like a browser;
  // the aspect ratio lets fit-to-page also honor the viewport height.
  const [pageAspect, setPageAspect] = useState<number>(1.3); // US-Letter default ~11/8.5
  const handlePageLoad = useCallback((page: { width: number; height: number }) => {
    if (page.width > 0) {
      setPageAspect(page.height / page.width);
      setPageNativeW(page.width);
    }
  }, []);

  // The absolute scale (vs. native) each fit preset would produce at the current
  // pane size. SCROLL_PADDING matches the .lp-pdfv__scroll horizontal padding.
  const SCROLL_PADDING = 32;
  const fitScale = useMemo(() => {
    const availW = Math.max(0, viewerSize.w - SCROLL_PADDING);
    if (availW === 0 || pageNativeW === 0) return 1; // unmeasured → native
    if (fitMode === 'page') {
      const availH = Math.max(0, viewerSize.h - SCROLL_PADDING);
      const widthForHeight = availH > 0 ? availH / pageAspect : availW;
      return Math.min(availW, widthForHeight) / pageNativeW;
    }
    // 'width' (and the seed for 'custom' before any manual zoom): span the pane.
    return availW / pageNativeW;
  }, [viewerSize.w, viewerSize.h, fitMode, pageAspect, pageNativeW]);

  // Effective scale = the custom absolute scale when the user has zoomed, else
  // whatever the active fit preset computes. This is the true on-screen scale.
  const effectiveScale = fitMode === 'custom' ? customScale : fitScale;

  // Render width (px) passed to <Page>. Falls back to pane-width before the page's
  // native size is known, so the first paint isn't blank.
  const pageRenderWidth = useMemo(() => {
    if (pageNativeW === 0) {
      const availW = Math.max(0, viewerSize.w - SCROLL_PADDING);
      return availW > 0 ? availW : undefined;
    }
    return Math.max(1, pageNativeW * effectiveScale);
  }, [pageNativeW, effectiveScale, viewerSize.w]);

  // Zoom in/out: browser-style. Snap to the current true scale, step by an
  // absolute 10%, clamp, and switch to the free (custom) mode.
  const handleZoomIn = useCallback(() => {
    setCustomScale(clampScale(effectiveScale + SCALE_STEP));
    setFitMode('custom');
    onZoomIn?.();
  }, [effectiveScale, onZoomIn]);

  const handleZoomOut = useCallback(() => {
    setCustomScale(clampScale(effectiveScale - SCALE_STEP));
    setFitMode('custom');
    onZoomOut?.();
  }, [effectiveScale, onZoomOut]);

  // Slider sets an absolute target scale and switches to custom (free) zoom.
  // Fires onZoomIn/onZoomOut by direction so existing telemetry still sees it.
  const handleSetScale = useCallback((next: number) => {
    const clamped = clampScale(next);
    if (clamped > effectiveScale) onZoomIn?.();
    else if (clamped < effectiveScale) onZoomOut?.();
    setCustomScale(clamped);
    setFitMode('custom');
  }, [effectiveScale, onZoomIn, onZoomOut]);


  const renderBoxLayer = useCallback(
    (pageNumber: number) => {
      if (!boxesVisible) return null; // overlay toggled off
      const pageBoxes = boxes.filter((b) => b.page === pageNumber);
      if (pageBoxes.length === 0) return null;
      return (
        <div className="lp-pdfv__box-layer">
          {pageBoxes.map((box) => (
            <BoxButton
              key={box.id}
              box={box}
              rotation={rotation}
              onActivate={onBoundingBoxActivate}
              buttonRef={(el) => {
                if (el) boxRefs.current.set(box.id, el);
                else boxRefs.current.delete(box.id);
              }}
            />
          ))}
        </div>
      );
    },
    [boxes, onBoundingBoxActivate, rotation, boxesVisible],
  );

  const containerClass = ['lp-pdfv', fitMode === 'page' && 'page-fit-fill', className]
    .filter(Boolean)
    .join(' ');

  // ── Responsive toolbar: decide what stays on the bar at the current width ──
  const extras = extraActions ?? [];
  // Pure derivation of control availability + labels/icons (see helper).
  const { has, labels, icons, controlExists } = deriveToolbarControls({
    showOpenInNewWindow, showFitToggle, showBoundingBoxToggle,
    url, hasOpenHandler: Boolean(onOpenInNewWindow),
    boxesCount: boxes.length, extrasCount: extras.length,
    effectiveTotal, fitIsPage: fitMode === 'page', boxesVisible,
  });
  const hasOpen = has.open;
  const hasFit = has.fit;
  const hasBoxesToggle = has.boxes;
  const fitLabel = labels.fit;
  const fitIcon = icons.fit;
  const fitMenuIcon = icons.fitMenu;
  const boxesLabel = labels.boxes;
  const boxesIcon = icons.boxes;
  const boxesMenuIcon = icons.boxesMenu;

  // Greedy content-aware fit (see computeInlineSet). Until a control's width is
  // measured we optimistically show it so it mounts once and reports its width;
  // the next layout pass settles the fit.
  const inlineSet = useMemo(
    () => computeInlineSet(TOOLBAR_CONTROL_ORDER.filter((id) => controlExists[id]), actionsWidth, ctlWidths.current),
    // measureTick re-runs the fit after widths are cached; controlExists.* deps
    // re-run it when the consumer toggles a control's availability.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actionsWidth, measureTick, controlExists.page, controlExists.open, controlExists.fit, controlExists.boxes, controlExists.extras],
  );

  const showPageInline = controlExists.page && inlineSet.has('page');
  const showZoomInline = inlineSet.has('zoom');
  const showRotateInline = inlineSet.has('rotate');
  const showOpenInline = hasOpen && inlineSet.has('open');
  const showFitInline = hasFit && inlineSet.has('fit');
  const showBoxesToggleInline = hasBoxesToggle && inlineSet.has('boxes');
  const showExtrasInline = extras.length > 0 && inlineSet.has('extras');

  // Build the overflow menu from the collapsed controls, the consumer's extra
  // actions (when collapsed), and the consumer's own overflowActions.
  const collapsedItems = buildCollapsedItems({
    inline: {
      page: showPageInline, zoom: showZoomInline, rotate: showRotateInline,
      open: showOpenInline, fit: showFitInline, boxes: showBoxesToggleInline, extras: showExtrasInline,
    },
    has: { open: hasOpen, fit: hasFit, boxes: hasBoxesToggle },
    labels: { page: `Page ${visiblePage} of ${effectiveTotal}`, fit: fitLabel, fitIcon: fitMenuIcon, boxes: boxesLabel, boxesIcon: boxesMenuIcon },
    zoom: { atMax: effectiveScale >= SCALE_MAX, atMin: effectiveScale <= SCALE_MIN },
    extras,
    handlers: {
      page: () => onPageSelect?.(visiblePage), zoomIn: handleZoomIn, zoomOut: handleZoomOut, rotate: handleRotate,
      open: handleOpenInNewWindow, fit: handleToggleFit, boxes: handleToggleBoxes,
    },
  });
  const consumerOverflow = overflowActions ?? [];

  // The overflow trigger is a real menu whenever there's anything collapsed or
  // any consumer overflow action; otherwise it's the simple onMoreActions button.
  const hasOverflowMenu = collapsedItems.length > 0 || consumerOverflow.length > 0;
  const overflowMenuItems = [
    ...collapsedItems.map((i) => ({ id: i.id, label: i.label, icon: i.icon, disabled: i.disabled })),
    ...consumerOverflow.map((a) => ({ id: `__ovf:${a.id}`, label: a.label, icon: bareIcon(a.icon) })),
  ];
  const handleOverflowSelect = (id: string) => {
    const collapsed = collapsedItems.find((i) => i.id === id);
    if (collapsed) { collapsed.run(); return; }
    if (id.startsWith('__ovf:')) {
      const actionId = id.slice('__ovf:'.length);
      consumerOverflow.find((a) => a.id === actionId)?.onClick();
    }
    onMoreActions?.();
  };

  return (
    <section
      ref={viewerRootRef}
      {...boxActiveHandlers}
      className={containerClass}
      aria-label={title}
      aria-busy={state === 'loading' || undefined}
      data-page-fit={fitMode}
    >
      <style>{VIEWER_STYLES}</style>

      {/* Toolbar */}
      <div className="lp-pdfv__toolbar" role="toolbar" aria-label="Document controls" ref={toolbarRef}>
        {documents.length > 1 ? (
          // Multiple documents: our SingleSelect lists the options (selected one shows
          // a check). Picking one fires onDocumentSelect with THAT option, so the
          // consumer can switch the shown document (url/boxes/selectedDocumentId).
          <SingleSelect
            className="lp-pdfv__doc-menu"
            ariaLabel="Select document"
            size="sm"
            value={selectedDocument?.id}
            options={documents.map((d) => ({ value: d.id, label: d.label }))}
            onChange={(value) => {
              const picked = documents.find((d) => d.id === value);
              if (picked) onDocumentSelect?.(picked);
            }}
          />
        ) : (
          // Single (or zero) document: a plain label button. Clicking re-reports the
          // current document via onDocumentSelect (backward compatible; no option list
          // to show).
          <button
            type="button"
            className="lp-pdfv__doc-selector"
            aria-label="Select document"
            onClick={() => { if (selectedDocument) onDocumentSelect?.(selectedDocument); }}
          >
            <span>{selectedDocument?.label ?? title}</span>
            <span className="lp-pdfv__chev fa-classic fa-solid fa-chevron-down" aria-hidden="true" />
          </button>
        )}

        <div className="lp-pdfv__actions">
          {showPageInline && (
            <span className="lp-pdfv__ctl" ref={(el) => measureCtl('page', el)}>
              <button
                type="button"
                className="lp-pdfv__page-selector"
                aria-haspopup="listbox"
                aria-label={`Current page ${visiblePage} of ${effectiveTotal}`}
                onClick={() => onPageSelect?.(visiblePage)}
              >
                <span>{visiblePage}</span>
                <span className="lp-pdfv__chev fa-classic fa-solid fa-chevron-down" aria-hidden="true" />
              </button>
            </span>
          )}
          {showZoomInline && (
            <span className="lp-pdfv__ctl" ref={(el) => measureCtl('zoom', el)}>
              <ZoomControl scale={effectiveScale} min={SCALE_MIN} max={SCALE_MAX} onScaleChange={handleSetScale} />
            </span>
          )}
          {showRotateInline && (
            <span className="lp-pdfv__ctl" ref={(el) => measureCtl('rotate', el)}>
              <Button variant="ghost" size="md" iconOnly icon="fa-classic fa-solid fa-arrow-rotate-right" ariaLabel="Rotate" onClick={handleRotate} />
            </span>
          )}
          {showOpenInline && (
            <span className="lp-pdfv__ctl" ref={(el) => measureCtl('open', el)}>
              <Button variant="ghost" size="md" iconOnly icon="fa-classic fa-solid fa-arrow-up-right-from-square" ariaLabel="Open in new window" onClick={handleOpenInNewWindow} />
            </span>
          )}
          {showFitInline && (
            <span className="lp-pdfv__ctl" ref={(el) => measureCtl('fit', el)}>
              <Button variant="ghost" size="md" iconOnly icon={`fa-classic fa-solid ${fitIcon}`} ariaLabel={fitLabel} onClick={handleToggleFit} />
            </span>
          )}
          {showBoxesToggleInline && (
            <span className="lp-pdfv__ctl" ref={(el) => measureCtl('boxes', el)}>
              <Button variant="ghost" size="md" iconOnly icon={`fa-classic fa-solid ${boxesIcon}`} ariaLabel={boxesLabel} ariaPressed={!boxesVisible} onClick={handleToggleBoxes} />
            </span>
          )}

          {/* Consumer-injected extra icon actions — inline until the bar narrows. */}
          {showExtrasInline && (
            <span className="lp-pdfv__ctl" ref={(el) => measureCtl('extras', el)}>
              {extras.map((action) => (
                <Button
                  key={action.id}
                  variant="ghost"
                  size="md"
                  iconOnly
                  icon={action.icon}
                  ariaLabel={action.label}
                  onClick={action.onClick}
                />
              ))}
            </span>
          )}

          {/* Overflow: a real dropdown menu whenever controls are collapsed or the
              consumer supplied overflowActions; otherwise the simple callback
              button (backward compatible). */}
          {hasOverflowMenu ? (
            <PopoverDropdownMenu
              triggerType="icon"
              ariaLabel="More document actions"
              align="bottom-end"
              items={overflowMenuItems}
              onSelect={handleOverflowSelect}
            />
          ) : (
            // DS / ap-prototype: the kebab exists only when it has something to do.
            onMoreActions && (
              <Button variant="ghost" size="md" iconOnly icon="fa-classic fa-solid fa-ellipsis-vertical" ariaLabel="More document actions" onClick={onMoreActions} />
            )
          )}
        </div>
      </div>

      {/* Scroll area */}
      <div className="lp-pdfv__scroll" ref={scrollRef}>
        <ViewerScrollBody
          state={state}
          url={url}
          failedUrl={failedUrl}
          pages={pages}
          pageWidth={pageRenderWidth}
          zoom={effectiveScale}
          rotation={rotation}
          onLoadSuccess={setNumPages}
          onLoadError={setFailedUrl}
          onPageLoad={handlePageLoad}
          registerPage={registerPage}
          renderBoxLayer={renderBoxLayer}
        />
      </div>
    </section>
  );
};

PdfViewerWithBoundingBoxes.displayName = 'LPPdfViewerWithBoundingBoxes';

export default PdfViewerWithBoundingBoxes;
