import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { EMPTY_SCRUBBER_METRICS, hasHorizontalOverflow, scrubberMetricsEqual, type ScrubberMetrics } from './geometry';
import {
  SCRUBBER_CLEARANCE_ATTR,
  SCRUBBER_OVERFLOW_ATTR,
  isRtlGrid,
  readScrubberMetrics,
  resolveScrubberGridParts,
  type ScrubberGridParts,
} from './dom';

/**
 * What {@link useHorizontalScrubberSync} returns.
 * @since 0.2.18
 */
export interface HorizontalScrubberSync {
  /** Latest measurement. The same object until a value changes, so unchanged frames never re-render. @since 0.2.18 */
  metrics: ScrubberMetrics;
  /** The grid's native horizontal scroll viewport — the element the scrubber scrolls. @since 0.2.18 */
  viewportRef: RefObject<HTMLElement | null>;
  /** Id of the grid's own `.ag-grid-viewport`, the scrubber's `aria-controls` target. @since 0.2.18 */
  controlsId: string | undefined;
}

/** Sets or removes a `"true"` flag attribute, writing only on change (no mutation per frame). */
function setFlag(element: HTMLElement, name: string, on: boolean): void {
  if (on) {
    if (element.getAttribute(name) !== 'true') element.setAttribute(name, 'true');
  } else if (element.hasAttribute(name)) {
    element.removeAttribute(name);
  }
}

/** Every found part must still be in the document; AG Grid may rebuild its body. */
function isConnected(parts: ScrubberGridParts): boolean {
  return [
    parts.viewport,
    parts.root,
    parts.hScroll,
    parts.gridViewport,
    parts.scrollContainer,
    parts.pinnedBottom,
    parts.scrollingContainer,
  ].every((element) => !element || element.isConnected);
}

/**
 * Keeps the horizontal scrubber in sync with the grid's native horizontal scroll viewport.
 *
 * - Finds the grid's own AG Grid parts inside `containerRef` (never `document`). Until AG Grid has
 *   rendered them, a MutationObserver watches the container; it disconnects as soon as they resolve.
 * - Listens to the native viewport's `scroll` (passive), one ResizeObserver on the container and
 *   the grid's body, scrollbar and pinned-bottom region, and the window `resize`. Every event
 *   schedules at most one measurement per animation frame.
 * - Marks the container `data-horizontal-overflow` and the own scrolling row container
 *   `data-lp-scrubber-clearance` while the columns overflow (the CSS adds the safe area for it).
 * - Gives the own `.ag-grid-viewport` an id when it has none, for `aria-controls`.
 * - Right-to-left grids report empty metrics, so the scrubber never shows there.
 *
 * Everything is undone on unmount or when `connectKey` changes (the DataGrid passes the key that
 * recreates its AG Grid instance). State lives in the calling component only, so scrolling never
 * re-renders the grid.
 *
 * @param containerRef - The grid's `.lp-datagrid-container`.
 * @param connectKey - Changes whenever the AG Grid instance is recreated.
 * @since 0.2.18
 */
export function useHorizontalScrubberSync(
  containerRef: RefObject<HTMLElement | null>,
  connectKey: string,
): HorizontalScrubberSync {
  // Stable for the component's lifetime; listed as an effect dependency only for completeness.
  const targetId = `lp-datagrid-scrubber-target-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const viewportRef = useRef<HTMLElement | null>(null);
  const [metrics, setMetrics] = useState<ScrubberMetrics>(EMPTY_SCRUBBER_METRICS);
  const [controlsId, setControlsId] = useState<string | undefined>(undefined);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return undefined;
    const container: HTMLElement = node;

    // A recreated grid starts unmeasured.
    setMetrics(EMPTY_SCRUBBER_METRICS);
    setControlsId(undefined);

    let parts: ScrubberGridParts | null = null;
    let rtl = false;
    let frame: number | null = null;
    let discovery: MutationObserver | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let assignedIdTarget: HTMLElement | null = null;
    let clearanceTarget: HTMLElement | null = null;

    function schedule(): void {
      if (frame === null) frame = requestAnimationFrame(measure);
    }

    function publish(next: ScrubberMetrics): void {
      const overflow = hasHorizontalOverflow(next);
      setFlag(container, SCRUBBER_OVERFLOW_ATTR, overflow);

      const target = overflow ? (parts?.scrollingContainer ?? null) : null;
      if (clearanceTarget !== target) {
        if (clearanceTarget) setFlag(clearanceTarget, SCRUBBER_CLEARANCE_ATTR, false);
        clearanceTarget = target;
      }
      if (target) setFlag(target, SCRUBBER_CLEARANCE_ATTR, true);

      setMetrics((previous) => (scrubberMetricsEqual(previous, next) ? previous : next));
    }

    function measure(): void {
      frame = null;
      if (!parts) return;
      if (!isConnected(parts)) {
        detach();
        publish(EMPTY_SCRUBBER_METRICS);
        setControlsId(undefined);
        discover();
        return;
      }
      publish(rtl ? EMPTY_SCRUBBER_METRICS : readScrubberMetrics(container, parts));
    }

    function attach(found: ScrubberGridParts): void {
      parts = found;
      viewportRef.current = found.viewport;
      rtl = isRtlGrid(found);
      found.viewport.addEventListener('scroll', schedule, { passive: true });

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(schedule);
        for (const element of [container, found.root, found.hScroll, found.viewport, found.scrollContainer, found.pinnedBottom]) {
          if (element) resizeObserver.observe(element);
        }
      }

      const { gridViewport } = found;
      if (gridViewport && !gridViewport.id) {
        gridViewport.id = targetId;
        assignedIdTarget = gridViewport;
      }
      setControlsId(gridViewport?.id || undefined);
      schedule();
    }

    function detach(): void {
      if (!parts) return;
      parts.viewport.removeEventListener('scroll', schedule);
      resizeObserver?.disconnect();
      resizeObserver = null;
      if (assignedIdTarget?.id === targetId) assignedIdTarget.removeAttribute('id');
      assignedIdTarget = null;
      clearanceTarget?.removeAttribute(SCRUBBER_CLEARANCE_ATTR);
      clearanceTarget = null;
      parts = null;
      viewportRef.current = null;
    }

    function stopDiscovery(): void {
      discovery?.disconnect();
      discovery = null;
    }

    function discover(): void {
      const found = resolveScrubberGridParts(container);
      if (found) {
        stopDiscovery();
        attach(found);
        return;
      }
      if (discovery || typeof MutationObserver === 'undefined') return;
      discovery = new MutationObserver(() => {
        const resolved = resolveScrubberGridParts(container);
        if (!resolved) return;
        stopDiscovery();
        attach(resolved);
      });
      discovery.observe(container, { childList: true, subtree: true });
    }

    discover();
    window.addEventListener('resize', schedule);

    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      stopDiscovery();
      window.removeEventListener('resize', schedule);
      detach();
      container.removeAttribute(SCRUBBER_OVERFLOW_ATTR);
    };
  }, [containerRef, connectKey, targetId]);

  return { metrics, viewportRef, controlsId };
}
