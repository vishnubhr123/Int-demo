/**
 * Pure geometry for the DataGrid horizontal scrubber — the floating handle that sits above AG
 * Grid's native horizontal scrollbar while the columns overflow (design-system grid scroll
 * contract, `design-system/src/ui/grid/GridHorizontalScrubber.tsx`).
 *
 * Nothing here touches the DOM: every function takes measured {@link ScrubberMetrics} and returns
 * plain numbers, so the behavior can be unit- and property-tested.
 *
 * @since 0.2.18
 */

/**
 * Width of the scrubber's drag target and of its visual pill, in px.
 * @since 0.2.18
 */
export const SCRUBBER_WIDTH = 76;

/**
 * Smallest gap between the scrubber and either edge of the native scroll viewport, in px.
 * @since 0.2.18
 */
export const SCRUBBER_EDGE_INSET = 4;

/**
 * Distance one ArrowLeft / ArrowRight press scrolls, in px. Also the smallest Page Up / Page Down step.
 * @since 0.2.18
 */
export const SCRUBBER_KEYBOARD_STEP = 40;

/**
 * Share of the visible width one Page Up / Page Down press scrolls.
 * @since 0.2.18
 */
export const SCRUBBER_PAGE_RATIO = 0.8;

/**
 * The scrubber shows only while the maximum horizontal scroll offset is greater than this, in px.
 * @since 0.2.18
 */
export const SCRUBBER_OVERFLOW_THRESHOLD = 1;

/**
 * Distance from either end, in px, within which the scroll position counts as the start or the end.
 * @since 0.2.18
 */
export const SCRUBBER_EDGE_EPSILON = 0.5;

/**
 * Height used for AG Grid's native horizontal scrollbar region when it measures 0, in px.
 * @since 0.2.18
 */
export const DEFAULT_SCROLLBAR_SIZE = 16;

/**
 * One measurement of a grid's native horizontal scroll state. Every value is in CSS px.
 * @since 0.2.18
 */
export interface ScrubberMetrics {
  /** Visible width of the native horizontal scroll viewport. @since 0.2.18 */
  clientWidth: number;
  /** Scrollable width of the native horizontal scroll viewport. @since 0.2.18 */
  scrollWidth: number;
  /** `max(0, scrollWidth - clientWidth)`. @since 0.2.18 */
  maxScrollLeft: number;
  /** Current horizontal scroll offset, clamped to `[0, maxScrollLeft]`. @since 0.2.18 */
  scrollLeft: number;
  /** Left edge of the native viewport, relative to the grid container's padding box. @since 0.2.18 */
  viewportOffsetLeft: number;
  /** Height of the pinned-bottom row region; 0 when there are no pinned-bottom rows. @since 0.2.18 */
  pinnedBottomHeight: number;
  /**
   * Distance from the grid body's bottom edge to the container's padding-box bottom: whatever
   * renders below the native scrollbar (pagination footer, status bar, border).
   * @since 0.2.18
   */
  bottomInset: number;
  /** Height of the native horizontal scrollbar region. @since 0.2.18 */
  scrollbarSize: number;
}

/**
 * Metrics of a grid that has not been measured, or must not show the scrubber.
 * @since 0.2.18
 */
export const EMPTY_SCRUBBER_METRICS: Readonly<ScrubberMetrics> = Object.freeze({
  clientWidth: 0,
  scrollWidth: 0,
  maxScrollLeft: 0,
  scrollLeft: 0,
  viewportOffsetLeft: 0,
  pinnedBottomHeight: 0,
  bottomInset: 0,
  scrollbarSize: DEFAULT_SCROLLBAR_SIZE,
});

/**
 * Where the scrubber sits, in px relative to the grid container's padding box.
 * @since 0.2.18
 */
export interface ScrubberGeometry {
  /** Current left edge. @since 0.2.18 */
  left: number;
  /** Current width (76px, narrower only when the viewport cannot fit it). @since 0.2.18 */
  width: number;
  /** Horizontal distance the scrubber covers from start to end; at least 1. @since 0.2.18 */
  travel: number;
  /** Left edge at scroll offset 0. @since 0.2.18 */
  startLeft: number;
  /** Left edge at the maximum scroll offset. @since 0.2.18 */
  endLeft: number;
}

/**
 * Whether the scroll position is at either end.
 * @since 0.2.18
 */
export interface ScrubberEdgeState {
  /** At the start (offset within {@link SCRUBBER_EDGE_EPSILON} of 0). @since 0.2.18 */
  atStart: boolean;
  /** At the end (offset within {@link SCRUBBER_EDGE_EPSILON} of the maximum). @since 0.2.18 */
  atEnd: boolean;
}

/**
 * State recorded when a pointer drag starts on the scrubber.
 * @since 0.2.18
 */
export interface ScrubberDrag {
  /** The pointer that owns the drag. @since 0.2.18 */
  pointerId: number;
  /** Scroll offset when the drag started. @since 0.2.18 */
  scrollLeft: number;
  /** Scroll px per px of pointer movement: `maxScrollLeft / travel`. @since 0.2.18 */
  scrollPerPixel: number;
  /** Pointer `clientX` when the drag started. @since 0.2.18 */
  startClientX: number;
}

/**
 * Limits `value` to `[minimum, maximum]`. When `minimum > maximum`, returns `maximum`.
 * @since 0.2.18
 */
export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

/**
 * `true` when both measurements are identical, so a re-measure can keep the previous object and
 * skip a re-render.
 * @since 0.2.18
 */
export function scrubberMetricsEqual(a: Readonly<ScrubberMetrics>, b: Readonly<ScrubberMetrics>): boolean {
  return (
    a.clientWidth === b.clientWidth &&
    a.scrollWidth === b.scrollWidth &&
    a.maxScrollLeft === b.maxScrollLeft &&
    a.scrollLeft === b.scrollLeft &&
    a.viewportOffsetLeft === b.viewportOffsetLeft &&
    a.pinnedBottomHeight === b.pinnedBottomHeight &&
    a.bottomInset === b.bottomInset &&
    a.scrollbarSize === b.scrollbarSize
  );
}

/**
 * `true` while the columns overflow horizontally by more than {@link SCRUBBER_OVERFLOW_THRESHOLD}.
 * @since 0.2.18
 */
export function hasHorizontalOverflow(metrics: Readonly<ScrubberMetrics>): boolean {
  return metrics.maxScrollLeft > SCRUBBER_OVERFLOW_THRESHOLD;
}

/**
 * Scroll progress from 0 (start) to 1 (end); 0 when nothing overflows.
 * @since 0.2.18
 */
export function scrubberScrollRatio(metrics: Readonly<ScrubberMetrics>): number {
  return metrics.maxScrollLeft > 0 ? clamp(metrics.scrollLeft / metrics.maxScrollLeft, 0, 1) : 0;
}

/**
 * Scrubber position. The scrubber is centered over the position the native scrollbar's thumb
 * would have (its width proportional to the visible share of the columns), kept 4px inside the
 * viewport, and moves linearly from `startLeft` to `startLeft + travel` as the grid scrolls.
 * @since 0.2.18
 */
export function computeScrubberGeometry(metrics: Readonly<ScrubberMetrics>): ScrubberGeometry {
  const { clientWidth, scrollWidth, viewportOffsetLeft: offset } = metrics;
  const width = Math.min(SCRUBBER_WIDTH, Math.max(0, clientWidth - SCRUBBER_EDGE_INSET * 2));
  const visibleRatio = scrollWidth > 0 ? clamp(clientWidth / scrollWidth, 0, 1) : 1;
  const thumbWidth = clientWidth * visibleRatio;
  const minimumLeft = offset + SCRUBBER_EDGE_INSET;
  const maximumLeft = offset + clientWidth - SCRUBBER_EDGE_INSET - width;
  const startLeft = clamp(offset + thumbWidth / 2 - width / 2, minimumLeft, maximumLeft);
  const endLeft = clamp(offset + clientWidth - thumbWidth / 2 - width / 2, minimumLeft, maximumLeft);
  const travel = Math.max(1, endLeft - startLeft);
  return { left: startLeft + scrubberScrollRatio(metrics) * travel, width, travel, startLeft, endLeft };
}

/**
 * Whether the scroll position is at the start or the end (drives the dimmed chevrons).
 * @since 0.2.18
 */
export function scrubberEdgeState(metrics: Readonly<ScrubberMetrics>): ScrubberEdgeState {
  return {
    atStart: metrics.scrollLeft <= SCRUBBER_EDGE_EPSILON,
    atEnd: metrics.scrollLeft >= metrics.maxScrollLeft - SCRUBBER_EDGE_EPSILON,
  };
}

/**
 * Scroll offset a key press moves to, clamped to `[0, maxScrollLeft]`, or `null` for keys the
 * scrubber does not handle. ArrowLeft / ArrowRight step 40px; Page Up / Page Down step 80% of the
 * visible width (at least 40px); Home and End jump to the ends.
 * @since 0.2.18
 */
export function keyboardScrollTarget(key: string, metrics: Readonly<ScrubberMetrics>): number | null {
  const { scrollLeft, maxScrollLeft, clientWidth } = metrics;
  const pageStep = Math.max(SCRUBBER_KEYBOARD_STEP, Math.round(clientWidth * SCRUBBER_PAGE_RATIO));
  let target: number;
  switch (key) {
    case 'ArrowLeft':
      target = scrollLeft - SCRUBBER_KEYBOARD_STEP;
      break;
    case 'ArrowRight':
      target = scrollLeft + SCRUBBER_KEYBOARD_STEP;
      break;
    case 'PageUp':
      target = scrollLeft - pageStep;
      break;
    case 'PageDown':
      target = scrollLeft + pageStep;
      break;
    case 'Home':
      target = 0;
      break;
    case 'End':
      target = maxScrollLeft;
      break;
    default:
      return null;
  }
  return clamp(target, 0, maxScrollLeft);
}

/**
 * Scroll offset for a pointer at `clientX` during a drag: relative to where the drag started,
 * scaled so the scrubber's full travel covers the full scroll range, clamped to `[0, maxScrollLeft]`.
 * @since 0.2.18
 */
export function dragScrollTarget(drag: Readonly<ScrubberDrag>, clientX: number, maxScrollLeft: number): number {
  return clamp(drag.scrollLeft + (clientX - drag.startClientX) * drag.scrollPerPixel, 0, maxScrollLeft);
}

/**
 * Default `aria-valuetext`, e.g. `42% horizontally scrolled`.
 * @since 0.2.18
 */
export function defaultScrubberValueText(percent: number): string {
  return `${percent}% horizontally scrolled`;
}
