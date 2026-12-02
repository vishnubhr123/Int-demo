import type { GridApi, GridOptions, LocaleText, PaginationPanel, PostProcessPopupParams } from 'ag-grid-community';
import type { DataGridPaginationLabels } from './types';

/**
 * Design-system alignment of AG Grid's NATIVE pagination footer.
 *
 * The design system does not build its own pager for AG Grid. It keeps AG Grid's footer — AG
 * Grid owns paging state, keyboard handling and the rows-per-page popup — and only restyles it
 * with CSS, sets a few layout/copy defaults, and tags the rows-per-page list from
 * `postProcessPopup` (`design-system/src/ui/grid/LeapfrogDataGrid.tsx`). This module holds the
 * non-CSS parts of that; the CSS lives in `DataGrid.styles.ts`.
 *
 * Every default here yields to the consumer: a supplied `paginationPanels`, any `localeText` key,
 * a `getLocaleText` callback and `suppressPaginationPanel` always win.
 *
 * @since 0.3.0
 */

/**
 * Footer panel order of the design system: result range at inline start, then the page-size
 * selector and the page controls at inline end. AG Grid's own default is
 * `['pageSize', 'rowSummary', 'pageSummary']`.
 *
 * Module-level so the reference never changes: AG Grid rebuilds every footer panel whenever
 * `paginationPanels` changes identity. Never mutated.
 *
 * @since 0.3.0
 */
export const LP_DEFAULT_PAGINATION_PANELS: PaginationPanel[] = ['rowSummary', 'pageSize', 'pageSummary'];

/**
 * Footer copy defaults of the design system, applied only for keys the consumer leaves unset:
 * `Rows per page:` for the page-size label (and its accessible name), and an en dash between the
 * range bounds (`Showing 1 – 50 of 122`).
 *
 * @since 0.3.0
 */
export const LP_PAGINATION_LOCALE_DEFAULTS: Readonly<LocaleText> = Object.freeze({
  pageSizeSelectorLabel: 'Rows per page:',
  ariaPageSizeSelectorLabel: 'Rows per page',
  to: '–',
});

/**
 * Class added to AG Grid's rows-per-page list so the footer list styling applies to it alone.
 * @since 0.3.0
 */
export const LP_PAGE_SIZE_LIST_CLASS = 'lp-datagrid-page-size-list';

/**
 * Attribute set to `"true"` on a grid's own `.ag-paging-panel` while the grid has zero rows.
 * The footer CSS then shows `0 / 0` instead of AG Grid's `1 / 0`.
 * @since 0.3.0
 */
export const LP_PAGINATION_EMPTY_ATTR = 'data-lp-pagination-empty';

/**
 * CSS custom property holding the range prefix (`"Showing "`), read by the footer CSS.
 * @since 0.3.0
 */
export const LP_PAGINATION_RANGE_PREFIX_VAR = '--lp-datagrid-pagination-range-prefix';

/**
 * CSS custom property holding the page divider (`" / "`), read by the footer CSS.
 * @since 0.3.0
 */
export const LP_PAGINATION_PAGE_DIVIDER_VAR = '--lp-datagrid-pagination-page-divider';

/** Space kept between the rows-per-page list and the edges of the area it must stay inside. */
const LIST_EDGE_INSET = 8;

/** Space between the rows-per-page list and its trigger. */
const LIST_TRIGGER_GAP = 4;

/** Sub-pixel tolerance for "already fits". */
const FIT_EPSILON = 0.5;

/**
 * Footer options handed to AG Grid.
 * @since 0.3.0
 */
export interface PaginationFooterOptions {
  /** The consumer's `paginationPanels` (same reference), else {@link LP_DEFAULT_PAGINATION_PANELS}. */
  paginationPanels: PaginationPanel[];
  /**
   * The consumer's `localeText` over {@link LP_PAGINATION_LOCALE_DEFAULTS}. When the consumer
   * supplies `getLocaleText`, AG Grid never reads `localeText`, so it is returned untouched.
   */
  localeText: LocaleText | undefined;
}

/**
 * Resolves the footer layout and copy defaults against the consumer's grid options.
 *
 * Pure: never mutates its input and returns the consumer's own references where they win.
 *
 * @param options - The consumer's `paginationPanels`, `localeText` and `getLocaleText`
 * @returns The options to pass to AG Grid
 * @since 0.3.0
 */
export function resolvePaginationFooterOptions(
  options: Pick<GridOptions, 'paginationPanels' | 'localeText' | 'getLocaleText'>,
): PaginationFooterOptions {
  const paginationPanels = options.paginationPanels ?? LP_DEFAULT_PAGINATION_PANELS;
  if (typeof options.getLocaleText === 'function') {
    return { paginationPanels, localeText: options.localeText };
  }
  return { paginationPanels, localeText: { ...LP_PAGINATION_LOCALE_DEFAULTS, ...options.localeText } };
}

/**
 * Value equality for flat string maps such as `localeText`.
 *
 * `localeText` is an initial-only AG Grid option compared by reference; a consumer passing
 * `gridOptions` as an inline literal creates a new object every render, so the merged result is
 * compared by value to keep handing AG Grid the same reference.
 *
 * @since 0.3.0
 */
export function shallowEqualStringRecord(
  a: Readonly<Record<string, string>> | undefined,
  b: Readonly<Record<string, string>> | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const aKeys = Object.keys(a);
  if (aKeys.length !== Object.keys(b).length) return false;
  return aKeys.every((key) => Object.hasOwn(b, key) && a[key] === b[key]);
}

/**
 * Serialises text as a CSS string token for a custom property used in `content`.
 *
 * Escapes `\` and `"`, and writes control characters as hex escapes (a trailing space ends each
 * escape), so any consumer text yields a valid declaration.
 *
 * @since 0.3.0
 */
export function toCssString(value: string): string {
  let out = '"';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (char === '\\' || char === '"') out += `\\${char}`;
    else if (code < 0x20 || code === 0x7f) out += `\\${code.toString(16)} `;
    else out += char;
  }
  return `${out}"`;
}

/**
 * CSS custom properties for the footer copy that AG Grid's `localeText` does not cover.
 *
 * Only supplied fields produce a property; omitted ones fall back to the defaults written in the
 * footer CSS, so grids that never set `paginationLabels` get no extra inline style.
 *
 * @param labels - The consumer's `paginationLabels`
 * @returns Custom-property assignments for the grid container's `style`
 * @since 0.3.0
 */
export function paginationLabelVars(labels?: DataGridPaginationLabels): Record<string, string> {
  const vars: Record<string, string> = {};
  const rangePrefix = labels?.rangePrefix;
  const pageDivider = labels?.pageDivider;
  if (rangePrefix != null) {
    vars[LP_PAGINATION_RANGE_PREFIX_VAR] = toCssString(rangePrefix ? `${rangePrefix} ` : '');
  }
  if (pageDivider != null) {
    vars[LP_PAGINATION_PAGE_DIVIDER_VAR] = toCssString(pageDivider ? ` ${pageDivider} ` : ' ');
  }
  return vars;
}

/**
 * Finds the pagination panel that belongs to THIS grid only — never another grid's on the page,
 * and never one of a nested detail grid rendered inside this grid.
 *
 * @since 0.3.0
 */
export function findOwnPagingPanel(container: HTMLElement | null): HTMLElement | null {
  if (!container) return null;
  for (const panel of container.querySelectorAll<HTMLElement>('.ag-paging-panel')) {
    if (panel.closest('.lp-datagrid-container') !== container) continue;
    const detailRow = panel.closest('.ag-details-row');
    if (detailRow && container.contains(detailRow)) continue;
    return panel;
  }
  return null;
}

/**
 * Marks this grid's footer as empty (zero rows, row count known) so the CSS shows `0 / 0`.
 *
 * AG Grid 36 renders the current page as `1` even when there are no pages, which reads `1 / 0`;
 * the design system requires `0 / 0` with navigation disabled (AG Grid already disables it).
 * Call after every `paginationChanged` and once the grid is ready.
 *
 * @since 0.3.0
 */
export function syncPaginationEmptyState(
  api: Pick<GridApi, 'paginationIsLastPageFound' | 'paginationGetTotalPages'>,
  container: HTMLElement | null,
): void {
  const panel = findOwnPagingPanel(container);
  if (!panel) return;
  let empty = false;
  try {
    empty = api.paginationIsLastPageFound() && api.paginationGetTotalPages() === 0;
  } catch {
    // Presentation only, like the pagination baseline in onGridReady: without the pagination
    // module there is no footer state to reconcile, so the footer is left as AG Grid drew it.
  }
  if (empty) panel.setAttribute(LP_PAGINATION_EMPTY_ATTR, 'true');
  else panel.removeAttribute(LP_PAGINATION_EMPTY_ATTR);
}

/**
 * Tags AG Grid's rows-per-page list so the footer list styling applies to it alone.
 *
 * Acts only on lists opened from a pagination footer's page-size selector; every other popup
 * (filter selects, column menus, consumer popups) is left untouched. Safe to call repeatedly —
 * AG Grid re-runs `postProcessPopup` while it settles the popup position. The highlighted option
 * is AG Grid's own (`.ag-active-item` / `aria-selected`), styled by the footer CSS as in the
 * design system.
 *
 * @returns The tagged list, or `null` when the popup is not a rows-per-page list
 * @since 0.3.0
 */
export function tagPageSizeList(params: Pick<PostProcessPopupParams, 'ePopup' | 'eventSource'>): HTMLElement | null {
  if (!params.eventSource?.closest('.ag-paging-page-size')) return null;
  const { ePopup } = params;
  const list = ePopup.matches('.ag-select-list') ? ePopup : ePopup.querySelector<HTMLElement>('.ag-select-list');
  if (!list) return null;
  list.classList.add(LP_PAGE_SIZE_LIST_CLASS);
  return list;
}

interface VerticalBounds {
  top: number;
  bottom: number;
}

/** The parent element, crossing a shadow root to its host. */
function parentAcrossShadow(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/** The part of the viewport where `el` can be seen: the viewport ∩ every clipping ancestor. */
function visibleBounds(el: HTMLElement, view: Window): VerticalBounds {
  let top = 0;
  let bottom = view.innerHeight;
  for (let node = parentAcrossShadow(el); node; node = parentAcrossShadow(node)) {
    if (node === el.ownerDocument.documentElement || node === el.ownerDocument.body) continue;
    const style = view.getComputedStyle(node);
    if (style.display === 'contents' || style.overflowY === 'visible') continue;
    const rect = node.getBoundingClientRect();
    const innerTop = rect.top + node.clientTop;
    top = Math.max(top, innerTop);
    bottom = Math.min(bottom, innerTop + node.clientHeight);
  }
  return { top: top + LIST_EDGE_INSET, bottom: bottom - LIST_EDGE_INSET };
}

/**
 * Keeps an open rows-per-page list in view, attached to its trigger, without scrolling anything.
 *
 * AG Grid places the list under its trigger and flips it above when its popup parent has no room
 * below — which already covers the default popup parent (the grid root). It measures against the
 * popup parent only, though, so it can open the list off-screen (a `document.body` popup parent
 * on a page that continues below the viewport) or cover the footer (a grid too short for the
 * list). Only then is the list moved: to the side of the trigger with room — above for a
 * bottom-edge footer — with its height capped to that space so it scrolls internally. Only
 * inline `top` and `max-height` change; AG Grid keeps the horizontal placement.
 *
 * @param list - The tagged rows-per-page list
 * @param trigger - The page-size selector it was opened from
 * @since 0.3.0
 */
export function fitPageSizeList(list: HTMLElement, trigger: HTMLElement): void {
  const view = list.ownerDocument.defaultView;
  if (!view) return;
  const bounds = visibleBounds(list, view);
  const rect = list.getBoundingClientRect();
  const source = trigger.getBoundingClientRect();
  const coversTrigger = rect.top < source.bottom - FIT_EPSILON && rect.bottom > source.top + FIT_EPSILON;
  const inView = rect.top >= bounds.top - FIT_EPSILON && rect.bottom <= bounds.bottom + FIT_EPSILON;
  if (inView && !coversTrigger) return;

  const above = source.top - bounds.top - LIST_TRIGGER_GAP;
  const below = bounds.bottom - source.bottom - LIST_TRIGGER_GAP;
  const naturalHeight = list.scrollHeight + list.offsetHeight - list.clientHeight;
  const useBelow = naturalHeight <= below || below >= above;
  const available = Math.floor(useBelow ? below : above);
  if (available <= 0) return;

  list.style.maxHeight = `${available}px`;
  const fitted = list.getBoundingClientRect();
  const targetTop = useBelow ? source.bottom + LIST_TRIGGER_GAP : source.top - LIST_TRIGGER_GAP - fitted.height;
  // Convert the viewport correction into AG Grid's own coordinates (relative to its popup parent).
  list.style.top = `${(Number.parseFloat(list.style.top) || 0) + targetTop - fitted.top}px`;
}
