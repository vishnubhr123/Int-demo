/**
 * Scoped DOM discovery and measurement for the DataGrid horizontal scrubber.
 *
 * Every lookup starts from the grid's own `.lp-datagrid-container` and stays inside its own AG
 * Grid root wrapper, so other grids on the page, nested detail grids and grids rendered inside
 * full-width rows never match. Nothing here queries `document`, which is also what makes the
 * scrubber work inside the `<lp-data-grid>` shadow root.
 *
 * Targets are AG Grid 36 classes. AG Grid 36 renamed the body classes the design-system scrubber
 * (AG Grid 35) used: `.ag-body-viewport` is now `.ag-grid-viewport`, the row containers are one
 * `.ag-grid-scrolling-container`, and `.ag-floating-bottom` is now `.ag-grid-pinned-bottom-rows`.
 *
 * @since 0.2.18
 */
import { DEFAULT_SCROLLBAR_SIZE, clamp, type ScrubberMetrics } from './geometry';

/**
 * Set to `"true"` on the grid container while its columns overflow horizontally.
 * @since 0.2.18
 */
export const SCRUBBER_OVERFLOW_ATTR = 'data-horizontal-overflow';

/**
 * Set to `"true"` on the grid's own `.ag-grid-scrolling-container` while the scrubber shows; the
 * CSS adds the end-of-list safe area for it. An attribute, not a class, because AG Grid's React
 * row container owns that element's `className`.
 * @since 0.2.18
 */
export const SCRUBBER_CLEARANCE_ATTR = 'data-lp-scrubber-clearance';

/**
 * Set to `"true"` on the grid container (by the DataGrid) while the governed Row Size panel is
 * open; the CSS hides the scrubber meanwhile.
 * @since 0.2.18
 */
export const SCRUBBER_PANEL_OPEN_ATTR = 'data-floating-panel-open';

const ROOT_WRAPPER_SELECTOR = '.ag-root-wrapper';

/**
 * The AG Grid elements the scrubber reads and writes, all owned by one grid.
 * @since 0.2.18
 */
export interface ScrubberGridParts {
  /** The grid's own `.ag-root-wrapper`. @since 0.2.18 */
  rootWrapper: HTMLElement;
  /** `.ag-root`: the grid body (header, rows and native scrollbars, not the footer). @since 0.2.18 */
  root: HTMLElement;
  /** `.ag-grid-viewport`: carries the grid role; the scrubber's `aria-controls` target. @since 0.2.18 */
  gridViewport: HTMLElement | null;
  /** `.ag-body-horizontal-scroll`: the native horizontal scrollbar region. @since 0.2.18 */
  hScroll: HTMLElement;
  /** `.ag-body-horizontal-scroll-viewport`: the native horizontal scroller. @since 0.2.18 */
  viewport: HTMLElement;
  /** `.ag-body-horizontal-scroll-container`: sized by AG Grid to the column width. @since 0.2.18 */
  scrollContainer: HTMLElement | null;
  /** `.ag-grid-pinned-bottom-rows`: the pinned-bottom row region. @since 0.2.18 */
  pinnedBottom: HTMLElement | null;
  /** `.ag-grid-scrolling-container`: the scrolling row container that gets the safe area. @since 0.2.18 */
  scrollingContainer: HTMLElement | null;
}

/**
 * The outermost `.ag-root-wrapper` inside `container` — the grid's own, never a nested one.
 * @since 0.2.18
 */
export function findOwnRootWrapper(container: HTMLElement | null): HTMLElement | null {
  if (!container) return null;
  for (const wrapper of container.querySelectorAll<HTMLElement>(ROOT_WRAPPER_SELECTOR)) {
    const outer = wrapper.parentElement?.closest(ROOT_WRAPPER_SELECTOR);
    if (!outer || !container.contains(outer)) return wrapper;
  }
  return null;
}

/**
 * The first element matching `selector` that belongs to `rootWrapper` itself, skipping elements
 * of grids nested inside it (detail rows, full-width rows). Mirrors `findOwnPagingPanel`.
 * @since 0.2.18
 */
export function findOwnGridElement(rootWrapper: HTMLElement, selector: string): HTMLElement | null {
  for (const element of rootWrapper.querySelectorAll<HTMLElement>(selector)) {
    if (element.closest(ROOT_WRAPPER_SELECTOR) === rootWrapper) return element;
  }
  return null;
}

/**
 * Finds this grid's scrubber targets, or `null` until AG Grid has rendered its body and native
 * horizontal scrollbar.
 * @since 0.2.18
 */
export function resolveScrubberGridParts(container: HTMLElement | null): ScrubberGridParts | null {
  const rootWrapper = findOwnRootWrapper(container);
  if (!rootWrapper) return null;
  const root = findOwnGridElement(rootWrapper, '.ag-root');
  const hScroll = findOwnGridElement(rootWrapper, '.ag-body-horizontal-scroll');
  const viewport = findOwnGridElement(rootWrapper, '.ag-body-horizontal-scroll-viewport');
  if (!root || !hScroll || !viewport) return null;
  return {
    rootWrapper,
    root,
    gridViewport: findOwnGridElement(rootWrapper, '.ag-grid-viewport'),
    hScroll,
    viewport,
    scrollContainer: findOwnGridElement(rootWrapper, '.ag-body-horizontal-scroll-container'),
    pinnedBottom: findOwnGridElement(rootWrapper, '.ag-grid-pinned-bottom-rows'),
    scrollingContainer: findOwnGridElement(rootWrapper, '.ag-grid-scrolling-container'),
  };
}

/**
 * `true` for a right-to-left grid (`gridOptions.enableRtl`). AG Grid marks the grid's styled root
 * with `.ag-rtl` / `.ag-ltr`; the nearest of the two decides, so an LTR grid nested in an RTL one
 * still counts as LTR.
 * @since 0.2.18
 */
export function isRtlGrid(parts: ScrubberGridParts): boolean {
  const view = parts.viewport.ownerDocument.defaultView;
  if (view?.getComputedStyle(parts.viewport).direction === 'rtl') return true;
  return parts.rootWrapper.closest('.ag-rtl, .ag-ltr')?.classList.contains('ag-rtl') ?? false;
}

/**
 * Measures the native horizontal scroll state. Offsets are relative to the container's padding
 * box (inside its border), so a consumer border never shifts the scrubber.
 * @since 0.2.18
 */
export function readScrubberMetrics(container: HTMLElement, parts: ScrubberGridParts): ScrubberMetrics {
  const { viewport, root, hScroll, pinnedBottom } = parts;
  const clientWidth = viewport.clientWidth;
  const scrollWidth = viewport.scrollWidth;
  const maxScrollLeft = Math.max(0, scrollWidth - clientWidth);
  const containerRect = container.getBoundingClientRect();
  const paddingBoxLeft = containerRect.left + container.clientLeft;
  const paddingBoxBottom = containerRect.top + container.clientTop + container.clientHeight;
  const scrollbarHeight = hScroll.getBoundingClientRect().height;
  const pinnedBottomHeight =
    pinnedBottom && !pinnedBottom.classList.contains('ag-hidden') ? pinnedBottom.getBoundingClientRect().height : 0;

  return {
    clientWidth,
    scrollWidth,
    maxScrollLeft,
    scrollLeft: clamp(viewport.scrollLeft, 0, maxScrollLeft),
    viewportOffsetLeft: viewport.getBoundingClientRect().left - paddingBoxLeft,
    pinnedBottomHeight: Math.max(0, pinnedBottomHeight),
    bottomInset: Math.max(0, paddingBoxBottom - root.getBoundingClientRect().bottom),
    scrollbarSize: scrollbarHeight > 0 ? scrollbarHeight : DEFAULT_SCROLLBAR_SIZE,
  };
}
