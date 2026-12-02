import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { RadioField } from '../../../atoms/RadioField';
import { Icon } from '../../../atoms/Icon';
import { ROW_SIZE_PANEL_STYLES } from '../DataGrid.styles';
import type { DensityTier } from '../theme';

type PanelPosition = { x: number; y: number };

/** Which side of the trigger the panel opened on. */
export type RowSizePlacement = 'bottom' | 'top';

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Distance kept between the panel and the viewport edges. */
const VIEWPORT_GUTTER = 16;
/** Gap between the trigger and the panel. */
const ANCHOR_OFFSET = 8;

/** Viewport-relative anchor used to place the Row Size panel near its trigger. */
export interface RowSizeAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PanelSize {
  width: number;
  height: number;
}

interface Viewport {
  width: number;
  height: number;
}

/** Clamp a position so the panel stays fully inside the viewport gutter. */
function clampToViewport(position: PanelPosition, size: PanelSize, viewport: Viewport): PanelPosition {
  return {
    x: Math.min(
      Math.max(VIEWPORT_GUTTER, position.x),
      Math.max(VIEWPORT_GUTTER, viewport.width - size.width - VIEWPORT_GUTTER),
    ),
    y: Math.min(
      Math.max(VIEWPORT_GUTTER, position.y),
      Math.max(VIEWPORT_GUTTER, viewport.height - size.height - VIEWPORT_GUTTER),
    ),
  };
}

/**
 * Collision-aware placement of the panel against its trigger, in viewport
 * coordinates. Prefers directly below the trigger (left edges aligned); flips
 * above when there is not enough room below but there is above; then clamps
 * into the viewport gutter on both axes.
 *
 * Exported for unit tests.
 */
export function computeRowSizePanelPosition(
  anchor: RowSizeAnchor,
  size: PanelSize,
  viewport: Viewport,
): PanelPosition & { placement: RowSizePlacement } {
  const below = anchor.y + anchor.height + ANCHOR_OFFSET;
  const above = anchor.y - ANCHOR_OFFSET - size.height;
  const fitsBelow = below + size.height <= viewport.height - VIEWPORT_GUTTER;
  const fitsAbove = above >= VIEWPORT_GUTTER;
  const placement: RowSizePlacement = !fitsBelow && fitsAbove ? 'top' : 'bottom';
  const clamped = clampToViewport(
    { x: anchor.x, y: placement === 'top' ? above : below },
    size,
    viewport,
  );
  return { ...clamped, placement };
}

function readViewport(): Viewport {
  return { width: window.innerWidth, height: window.innerHeight };
}

function readSize(surface: HTMLElement): PanelSize {
  const rect = surface.getBoundingClientRect();
  return { width: rect.width, height: rect.height };
}

function rectToAnchor(rect: DOMRect): RowSizeAnchor {
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

/**
 * Row-size options presented in the panel, mapped to DataGrid density tiers.
 * Labels mirror the design-system row-size offer (design-system grid-row-size.ts):
 * Relaxed / Standard / Compact / Dense.
 */
export const ROW_SIZE_OPTIONS: { value: DensityTier; label: string }[] = [
  { value: 'comfortable', label: 'Relaxed' },
  { value: 'standard', label: 'Standard' },
  { value: 'compact', label: 'Compact' },
  { value: 'ultra-compact', label: 'Dense' },
];

/**
 * The recommended/default row size, restored by "Reset to recommended".
 * Matches the design-system canonical default (Compact, 32px body rows —
 * design-system grid-row-size.ts `leapfrogGridRecommendedRowSize`).
 */
export const RECOMMENDED_ROW_SIZE: DensityTier = 'compact';

export interface RowSizePanelProps {
  /** Whether the panel is open. */
  open: boolean;
  /** Current selected density. */
  density: DensityTier;
  /** Fired when the user picks a different row size. */
  onChange: (density: DensityTier) => void;
  /** Fired when the panel should close (Escape or the close button). */
  onClose: () => void;
  /** Viewport-relative trigger geometry used to place the panel. */
  anchor: RowSizeAnchor | null;
  /**
   * Live trigger element. When supplied (and still connected), its current
   * bounding rect is used instead of `anchor`, so the panel follows the
   * trigger on scroll and resize until the user drags it.
   * @since 0.2.11
   */
  anchorElement?: HTMLElement | null;
  /** Accessible name describing which grid this panel controls. */
  ariaLabel: string;
  /** Element to restore focus to when the panel closes (the menu trigger). */
  restoreFocusTo?: HTMLElement | null;
  /**
   * Node the panel is portaled into. Defaults to `document.body`, which keeps
   * the panel in viewport space: a `transform`, `filter`, `contain` or
   * `overflow` on any grid ancestor cannot re-base its fixed positioning or
   * clip it. Pass `null` to render inline (no portal).
   * @default document.body
   * @since 0.2.11
   */
  portalContainer?: HTMLElement | null;
}

/**
 * Floating "Row Size" panel for the governed column menu, aligned with the
 * design-system Grid Settings experience (design-system use-grid-settings.tsx):
 * a small non-modal popover with a density radio group and a reset-to-recommended
 * action. Opens anchored beneath the column header menu button.
 *
 * The panel is portaled to `document.body` and positioned `fixed` in viewport
 * coordinates, flipping above the trigger when there is no room below and
 * clamping into the viewport. It carries its own `<style>` block
 * (`ROW_SIZE_PANEL_STYLES`), so it is styled identically whether the grid is in
 * the light DOM or inside the `<lp-data-grid>` shadow root.
 *
 * @since 0.2.0
 */
export function RowSizePanel({
  open,
  density,
  onChange,
  onClose,
  anchor,
  anchorElement,
  ariaLabel,
  restoreFocusTo,
  portalContainer,
}: RowSizePanelProps) {
  const id = useId();
  const titleId = `${id}-row-size-title`;
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<PanelPosition>({ x: VIEWPORT_GUTTER, y: 96 });
  const [placement, setPlacement] = useState<RowSizePlacement>('bottom');
  const dragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number } | null>(null);
  // Once the user drags the panel it stops following the trigger.
  const draggedRef = useRef(false);

  const target =
    portalContainer === undefined
      ? typeof document === 'undefined'
        ? null
        : document.body
      : portalContainer;

  // Close on Escape only — matching the design-system Grid Settings panel
  // (design-system GridFloatingToolPanel + useModalSurfaceInteractions), which
  // dismisses via the close button or Escape and never on an outside pointer.
  // The panel is non-modal and must survive data refreshes and other outside
  // interaction. (An outside-click listener here caused the panel to flash
  // closed on refresh: a Refresh click is a pointer-down outside the panel, so
  // it dismissed an open panel ~25-40ms after refresh. See
  // .agents/tasks/datagrid-column-menu/rowsize-fix-notes.md.) Restore focus to
  // the trigger when it closes so keyboard users are not stranded.
  const close = useCallback(() => {
    onClose();
    // The native menu teardown restores its header after the opening action;
    // finish focus restoration after that teardown.
    requestAnimationFrame(() => restoreFocusTo?.focus());
  }, [onClose, restoreFocusTo]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        close();
      }
    };
    const doc = surfaceRef.current?.ownerDocument ?? document;
    doc.addEventListener('keydown', onKeyDown, true);
    return () => {
      doc.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, close]);

  // Move initial focus into the panel when it opens.
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      const surface = surfaceRef.current;
      if (surface && !surface.contains(surface.ownerDocument.activeElement)) {
        surface.querySelector<HTMLElement>('input[type="radio"]:checked, input[type="radio"]')?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  /** Resolve the current trigger geometry: live element first, then the snapshot. */
  const resolveAnchor = useCallback((): RowSizeAnchor | null => {
    if (anchorElement && anchorElement.isConnected) {
      return rectToAnchor(anchorElement.getBoundingClientRect());
    }
    return anchor;
  }, [anchor, anchorElement]);

  /** Place the panel against the trigger (or top-right fallback), viewport-clamped. */
  const placeAgainstAnchor = useCallback(() => {
    const surface = surfaceRef.current;
    if (!surface) return;
    const size = readSize(surface);
    const viewport = readViewport();
    const current = resolveAnchor();
    if (current) {
      const next = computeRowSizePanelPosition(current, size, viewport);
      setPosition({ x: next.x, y: next.y });
      setPlacement(next.placement);
    } else {
      setPosition(clampToViewport({ x: viewport.width - size.width - 24, y: 96 }, size, viewport));
      setPlacement('bottom');
    }
  }, [resolveAnchor]);

  // Initial placement each time the panel opens or the anchor changes.
  useBrowserLayoutEffect(() => {
    if (!open || typeof window === 'undefined') return;
    draggedRef.current = false;
    placeAgainstAnchor();
  }, [open, placeAgainstAnchor]);

  // Follow the trigger on scroll (any scroll container — capture phase) and on
  // resize. After a drag the panel only re-clamps into the viewport.
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    let frame = 0;
    const reposition = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const surface = surfaceRef.current;
        if (!surface) return;
        if (draggedRef.current) {
          setPosition((current) => clampToViewport(current, readSize(surface), readViewport()));
        } else {
          placeAgainstAnchor();
        }
      });
    };
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open, placeAgainstAnchor]);

  // A density change resizes the grid header, which moves the trigger without
  // any scroll/resize event. Re-anchor once the grid has re-laid out (AG Grid
  // applies the new header height on the next frame, so wait two).
  const lastDensityRef = useRef(density);
  useEffect(() => {
    if (!open || typeof window === 'undefined' || lastDensityRef.current === density) return;
    lastDensityRef.current = density;
    if (draggedRef.current) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(placeAgainstAnchor);
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [open, density, placeAgainstAnchor]);

  // Drag the panel by its header. Leapfrog owns the pointer drag; the position
  // stays clamped to the viewport. Pointerdowns on buttons are ignored.
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onWindowPointerMove = (event: globalThis.PointerEvent) => {
      const drag = dragRef.current;
      const surface = surfaceRef.current;
      if (!drag || drag.pointerId !== event.pointerId || !surface) return;
      draggedRef.current = true;
      setPosition(
        clampToViewport(
          { x: event.clientX - drag.offsetX, y: event.clientY - drag.offsetY },
          readSize(surface),
          readViewport(),
        ),
      );
    };
    const endDrag = (event: globalThis.PointerEvent) => {
      if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
    };
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, [open]);

  const onHeaderPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    // Only start a drag on the primary button and not when pressing a control.
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    const surface = surfaceRef.current;
    if (!surface) return;
    const rect = surface.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
    };
  }, []);

  if (!open) return null;

  const panel = (
    <>
      {/* Styles travel with the portal so they apply outside any shadow root. */}
      <style>{ROW_SIZE_PANEL_STYLES}</style>
      <div
        ref={surfaceRef}
        className="lp-datagrid-row-size-panel"
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        data-placement={placement}
        // Computed viewport positioning (runtime measurement) — the allowed
        // inline-style exception; all visual styling lives in the CSS above.
        style={{ left: position.x, top: position.y }}
      >
        <header className="lp-datagrid-row-size-panel__header" onPointerDown={onHeaderPointerDown}>
          <div className="lp-datagrid-row-size-panel__title-block">
            <h4 id={titleId} className="lp-datagrid-row-size-panel__title">
              Row Size
            </h4>
          </div>
          <div className="lp-datagrid-row-size-panel__actions">
            <button
              type="button"
              className="lp-datagrid-row-size-panel__close"
              aria-label="Close row size"
              onClick={close}
            >
              <Icon name="xmark" size="sm" />
            </button>
          </div>
        </header>
        <div
          className="lp-datagrid-row-size-panel__body"
          role="region"
          aria-label={`${ariaLabel} row size`}
        >
          {/* Density control mirroring the design-system grid-density-control:
              visually-hidden legend (the panel title is the heading) and a
              borderless 40px option row per tier. */}
          <fieldset className="lp-datagrid-row-size-panel__control">
            <legend className="lp-datagrid-row-size-panel__legend">Row size</legend>
            <div className="lp-datagrid-row-size-panel__options" role="radiogroup" aria-label="Row size">
              {ROW_SIZE_OPTIONS.map((option) => (
                <div className="lp-datagrid-row-size-panel__option" key={option.value}>
                  <RadioField
                    name={`${id}-row-size`}
                    value={option.value}
                    label={option.label}
                    checked={option.value === density}
                    onChange={(value) => onChange(value as DensityTier)}
                  />
                </div>
              ))}
            </div>
          </fieldset>
          <button
            type="button"
            className="lp-datagrid-row-size-panel__reset"
            onClick={() => onChange(RECOMMENDED_ROW_SIZE)}
          >
            Reset to recommended
          </button>
        </div>
      </div>
    </>
  );

  return target ? createPortal(panel, target) : panel;
}
