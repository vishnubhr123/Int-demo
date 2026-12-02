import { describe, it, expect, vi, afterEach } from 'vitest';
import fc from 'fast-check';
import type { LocaleText, PaginationPanel, PostProcessPopupParams } from 'ag-grid-community';
import {
  LP_DEFAULT_PAGINATION_PANELS,
  LP_PAGINATION_LOCALE_DEFAULTS,
  LP_PAGE_SIZE_LIST_CLASS,
  LP_PAGINATION_EMPTY_ATTR,
  LP_PAGINATION_RANGE_PREFIX_VAR,
  LP_PAGINATION_PAGE_DIVIDER_VAR,
  resolvePaginationFooterOptions,
  shallowEqualStringRecord,
  toCssString,
  paginationLabelVars,
  findOwnPagingPanel,
  syncPaginationEmptyState,
  tagPageSizeList,
  fitPageSizeList,
} from './paginationFooter';

const PROPERTY_RUNS = { numRuns: 200 };

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

// ─── Generators ───────────────────────────────────────────────────────────────

const panelName = () =>
  fc.constantFrom<'pageSize' | 'rowSummary' | 'pageSummary'>('pageSize', 'rowSummary', 'pageSummary');

/** Any consumer `paginationPanels`, including config objects and an empty array. */
const consumerPanels = (): fc.Arbitrary<PaginationPanel[]> =>
  fc.array(
    fc.oneof(
      panelName(),
      fc.record({ type: fc.constant('pageSummary' as const), suppressPageInput: fc.boolean() }),
      fc.record({
        type: fc.constant('pageSize' as const),
        paginationPageSizeSelector: fc.constant<number[]>([10, 20]),
      }),
    ),
    { maxLength: 4 },
  );

/** Locale keys AG Grid's footer reads, plus arbitrary ones. */
const localeKey = () =>
  fc.oneof(
    fc.constantFrom(
      'to',
      'of',
      'page',
      'more',
      'pageSizeSelectorLabel',
      'ariaPageSizeSelectorLabel',
      'firstPage',
      'nextPage',
    ),
    fc.string({ minLength: 1, maxLength: 12 }).filter((key) => key !== '__proto__'),
  );

const consumerLocaleText = (): fc.Arbitrary<LocaleText> => fc.dictionary(localeKey(), fc.string({ maxLength: 20 }));

/** Decodes a CSS string token — the inverse of `toCssString`, written independently. */
function decodeCssString(token: string): string {
  let out = '';
  for (let i = 1; i < token.length - 1; i += 1) {
    const char = token[i];
    if (char !== '\\') {
      out += char;
      continue;
    }
    const hex = /^[0-9a-f]{1,6}/i.exec(token.slice(i + 1));
    if (hex) {
      out += String.fromCodePoint(Number.parseInt(hex[0], 16));
      i += hex[0].length;
      if (token[i + 1] === ' ') i += 1;
    } else {
      out += token[i + 1];
      i += 1;
    }
  }
  return out;
}

// ─── resolvePaginationFooterOptions ───────────────────────────────────────────

describe('resolvePaginationFooterOptions', () => {
  it('property: a consumer paginationPanels always wins, by reference', () => {
    fc.assert(
      fc.property(consumerPanels(), (panels) => {
        expect(resolvePaginationFooterOptions({ paginationPanels: panels }).paginationPanels).toBe(panels);
      }),
      PROPERTY_RUNS,
    );
  });

  it('defaults the panels to the design-system order with a stable reference', () => {
    const first = resolvePaginationFooterOptions({}).paginationPanels;
    const second = resolvePaginationFooterOptions({ localeText: { to: 'to' } }).paginationPanels;

    expect(first).toEqual(['rowSummary', 'pageSize', 'pageSummary']);
    expect(first).toBe(LP_DEFAULT_PAGINATION_PANELS);
    expect(second).toBe(first);
  });

  it('property: every consumer locale key wins and every omitted default is filled in', () => {
    fc.assert(
      fc.property(consumerLocaleText(), (consumer) => {
        const before = { ...consumer };
        const { localeText } = resolvePaginationFooterOptions({ localeText: consumer });

        expect(localeText).toBeDefined();
        for (const [key, value] of Object.entries(consumer)) expect(localeText![key]).toBe(value);
        for (const [key, value] of Object.entries(LP_PAGINATION_LOCALE_DEFAULTS)) {
          if (!Object.hasOwn(consumer, key)) expect(localeText![key]).toBe(value);
        }
        expect(Object.keys(localeText!).sort()).toEqual(
          [...new Set([...Object.keys(LP_PAGINATION_LOCALE_DEFAULTS), ...Object.keys(consumer)])].sort(),
        );
        expect(consumer).toEqual(before);
      }),
      PROPERTY_RUNS,
    );
  });

  it('applies the copy defaults when the consumer sets no localeText', () => {
    expect(resolvePaginationFooterOptions({}).localeText).toEqual({
      pageSizeSelectorLabel: 'Rows per page:',
      ariaPageSizeSelectorLabel: 'Rows per page',
      to: '–',
    });
  });

  it('leaves localeText untouched when the consumer supplies getLocaleText (it owns all copy)', () => {
    const getLocaleText = () => 'x';
    const consumer = { to: 'bis' };

    expect(resolvePaginationFooterOptions({ getLocaleText }).localeText).toBeUndefined();
    expect(resolvePaginationFooterOptions({ getLocaleText, localeText: consumer }).localeText).toBe(consumer);
  });
});

describe('shallowEqualStringRecord', () => {
  it('compares flat string maps by value', () => {
    expect(shallowEqualStringRecord({ a: '1', b: '2' }, { b: '2', a: '1' })).toBe(true);
    expect(shallowEqualStringRecord({ a: '1' }, { a: '2' })).toBe(false);
    expect(shallowEqualStringRecord({ a: '1' }, { a: '1', b: '2' })).toBe(false);
    expect(shallowEqualStringRecord({ a: '1', c: '3' }, { a: '1', b: '3' })).toBe(false);
    expect(shallowEqualStringRecord(undefined, undefined)).toBe(true);
    expect(shallowEqualStringRecord(undefined, {})).toBe(false);
  });
});

// ─── Copy → CSS custom properties ─────────────────────────────────────────────

describe('toCssString', () => {
  it('property: always a single valid CSS string token that decodes back to the input', () => {
    // eslint-disable-next-line no-control-regex -- asserts that control characters never appear unescaped
    const token = /^"(?:[^"\\\u0000-\u001f\u007f]|\\["\\]|\\[0-9a-f]{1,6} )*"$/u;
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 40 }), (value) => {
        const css = toCssString(value);
        expect(css).toMatch(token);
        expect(decodeCssString(css)).toBe(value);
      }),
      PROPERTY_RUNS,
    );
  });

  it('escapes quotes, backslashes and control characters', () => {
    expect(toCssString('Showing')).toBe('"Showing"');
    expect(toCssString('say "hi" \\ bye')).toBe('"say \\"hi\\" \\\\ bye"');
    expect(toCssString('a\nb')).toBe('"a\\a b"');
  });
});

describe('paginationLabelVars', () => {
  it('produces nothing when no labels are supplied', () => {
    expect(paginationLabelVars()).toEqual({});
    expect(paginationLabelVars({})).toEqual({});
  });

  it('adds the separating spaces the footer CSS expects', () => {
    expect(paginationLabelVars({ rangePrefix: 'Mostrando', pageDivider: 'de' })).toEqual({
      [LP_PAGINATION_RANGE_PREFIX_VAR]: '"Mostrando "',
      [LP_PAGINATION_PAGE_DIVIDER_VAR]: '" de "',
    });
  });

  it('supports hiding the prefix and an empty divider', () => {
    expect(paginationLabelVars({ rangePrefix: '' })).toEqual({ [LP_PAGINATION_RANGE_PREFIX_VAR]: '""' });
    expect(paginationLabelVars({ pageDivider: '' })).toEqual({ [LP_PAGINATION_PAGE_DIVIDER_VAR]: '" "' });
  });
});

// ─── Own panel + empty state ──────────────────────────────────────────────────

/** A container holding its own panel, a nested detail grid's panel, and a sibling grid. */
function buildGrids() {
  document.body.innerHTML = `
    <div class="lp-datagrid-container" id="own">
      <div class="ag-root-wrapper">
        <div class="ag-details-row"><div class="ag-paging-panel" id="detail-panel"></div></div>
        <div class="ag-paging-panel" id="own-panel"></div>
      </div>
    </div>
    <div class="lp-datagrid-container" id="other"><div class="ag-paging-panel" id="other-panel"></div></div>`;
  return {
    own: document.getElementById('own') as HTMLElement,
    ownPanel: document.getElementById('own-panel') as HTMLElement,
    detailPanel: document.getElementById('detail-panel') as HTMLElement,
    otherPanel: document.getElementById('other-panel') as HTMLElement,
  };
}

const pagingApi = (lastPageFound: boolean, totalPages: number) => ({
  paginationIsLastPageFound: () => lastPageFound,
  paginationGetTotalPages: () => totalPages,
});

describe('findOwnPagingPanel', () => {
  it('returns this grid’s panel, skipping nested detail grids and other grids', () => {
    const { own, ownPanel } = buildGrids();
    expect(findOwnPagingPanel(own)).toBe(ownPanel);
    expect(findOwnPagingPanel(null)).toBeNull();
  });
});

describe('syncPaginationEmptyState', () => {
  it('marks only this grid’s panel when the grid has zero rows', () => {
    const { own, ownPanel, detailPanel, otherPanel } = buildGrids();

    syncPaginationEmptyState(pagingApi(true, 0), own);

    expect(ownPanel.getAttribute(LP_PAGINATION_EMPTY_ATTR)).toBe('true');
    expect(detailPanel.hasAttribute(LP_PAGINATION_EMPTY_ATTR)).toBe(false);
    expect(otherPanel.hasAttribute(LP_PAGINATION_EMPTY_ATTR)).toBe(false);
  });

  it('clears the mark once there are pages, or while the row count is still unknown', () => {
    const { own, ownPanel } = buildGrids();
    syncPaginationEmptyState(pagingApi(true, 0), own);

    syncPaginationEmptyState(pagingApi(true, 3), own);
    expect(ownPanel.hasAttribute(LP_PAGINATION_EMPTY_ATTR)).toBe(false);

    syncPaginationEmptyState(pagingApi(true, 0), own);
    syncPaginationEmptyState(pagingApi(false, 0), own);
    expect(ownPanel.hasAttribute(LP_PAGINATION_EMPTY_ATTR)).toBe(false);
  });

  it('does nothing without a panel, and never throws when the pagination API is unavailable', () => {
    const throwing = {
      paginationIsLastPageFound: () => {
        throw new Error('pagination module missing');
      },
      paginationGetTotalPages: () => 0,
    };
    expect(() => syncPaginationEmptyState(pagingApi(true, 0), document.createElement('div'))).not.toThrow();
    const { own, ownPanel } = buildGrids();
    expect(() => syncPaginationEmptyState(throwing, own)).not.toThrow();
    expect(ownPanel.hasAttribute(LP_PAGINATION_EMPTY_ATTR)).toBe(false);
  });
});

// ─── Rows-per-page list ───────────────────────────────────────────────────────

/** AG Grid 36 markup: a page-size selector in a footer, and its list. */
function buildPageSizeSelector(sizes = ['25', '50', '100']) {
  document.body.innerHTML = `
    <div class="ag-paging-panel">
      <span class="ag-paging-page-size">
        <div class="ag-picker-field ag-select">
          <div class="ag-label">Rows per page:</div>
          <div class="ag-wrapper ag-picker-field-wrapper ag-picker-collapsed" role="combobox" tabindex="0"></div>
        </div>
      </span>
    </div>
    <div class="ag-popup">
      <div class="ag-list ag-select-list">
        ${sizes.map((size) => `<div class="ag-list-item ag-select-list-item" role="option"> <span class="ag-list-item-text ag-select-list-item-text">${size}</span> </div>`).join('')}
      </div>
    </div>`;
  return {
    trigger: document.querySelector<HTMLElement>('.ag-picker-field-wrapper')!,
    list: document.querySelector<HTMLElement>('.ag-select-list')!,
    popupWrapper: document.querySelector<HTMLElement>('.ag-popup')!,
  };
}

const popupParams = (ePopup: HTMLElement, eventSource: HTMLElement | null) =>
  ({ ePopup, eventSource }) as Pick<PostProcessPopupParams, 'ePopup' | 'eventSource'>;

describe('tagPageSizeList', () => {
  it('tags the rows-per-page list and leaves the options to AG Grid', () => {
    const { trigger, list } = buildPageSizeSelector();
    const optionsBefore = list.innerHTML;

    expect(tagPageSizeList(popupParams(list, trigger))).toBe(list);

    expect(list.classList.contains(LP_PAGE_SIZE_LIST_CLASS)).toBe(true);
    expect(list.innerHTML).toBe(optionsBefore);
  });

  it('finds the list inside a wrapping popup element', () => {
    const { trigger, list, popupWrapper } = buildPageSizeSelector();
    expect(tagPageSizeList(popupParams(popupWrapper, trigger))).toBe(list);
    expect(list.classList.contains(LP_PAGE_SIZE_LIST_CLASS)).toBe(true);
  });

  it('leaves every other list alone', () => {
    const { list } = buildPageSizeSelector();
    const filterSelect = document.createElement('div');
    filterSelect.className = 'ag-filter-select';
    document.body.appendChild(filterSelect);

    expect(tagPageSizeList(popupParams(list, filterSelect))).toBeNull();
    expect(tagPageSizeList(popupParams(list, null))).toBeNull();
    expect(list.classList.contains(LP_PAGE_SIZE_LIST_CLASS)).toBe(false);
  });
});

// ─── fitPageSizeList ──────────────────────────────────────────────────────────

const rect = (top: number, height: number, left = 100, width = 64): DOMRect =>
  ({
    top,
    bottom: top + height,
    left,
    right: left + width,
    width,
    height,
    x: left,
    y: top,
    toJSON: () => ({}),
  }) as DOMRect;

/**
 * Fake layout for a list AG Grid has absolutely positioned: its viewport top is the popup
 * parent's top plus `style.top`, and its height is the content height capped by `max-height`.
 */
function layoutList(list: HTMLElement, { parentTop, naturalHeight }: { parentTop: number; naturalHeight: number }) {
  const height = () => {
    const max = Number.parseFloat(list.style.maxHeight);
    return Number.isFinite(max) ? Math.min(naturalHeight, max) : naturalHeight;
  };
  Object.defineProperty(list, 'scrollHeight', { configurable: true, get: () => naturalHeight });
  Object.defineProperty(list, 'offsetHeight', { configurable: true, get: height });
  Object.defineProperty(list, 'clientHeight', { configurable: true, get: height });
  list.getBoundingClientRect = () => rect(parentTop + (Number.parseFloat(list.style.top) || 0), height());
}

const initialViewportHeight = window.innerHeight;
afterEach(() => {
  window.innerHeight = initialViewportHeight;
});

function setViewportHeight(height: number) {
  window.innerHeight = height;
}

describe('fitPageSizeList', () => {
  it('leaves a list that is in view and clear of its trigger untouched (AG Grid already flipped it)', () => {
    setViewportHeight(800);
    const { trigger, list } = buildPageSizeSelector();
    trigger.getBoundingClientRect = () => rect(749, 40);
    list.style.top = '623px';
    layoutList(list, { parentTop: 0, naturalHeight: 122 });

    fitPageSizeList(list, trigger);

    expect(list.style.top).toBe('623px');
    expect(list.style.maxHeight).toBe('');
  });

  it('flips a list opened below the viewport to just above a bottom-edge trigger', () => {
    setViewportHeight(800);
    const { trigger, list } = buildPageSizeSelector();
    trigger.getBoundingClientRect = () => rect(749, 40);
    list.style.top = '793px'; // AG Grid measured a long document and opened it underneath
    layoutList(list, { parentTop: 0, naturalHeight: 122 });

    fitPageSizeList(list, trigger);

    const placed = list.getBoundingClientRect();
    expect(placed.bottom).toBe(749 - 4);
    expect(placed.height).toBe(122);
    expect(Number.parseFloat(list.style.maxHeight)).toBeLessThanOrEqual(749 - 4 - 8);
  });

  it('bounds the list to a clipping ancestor and stops it covering the trigger', () => {
    setViewportHeight(800);
    const { trigger, list, popupWrapper } = buildPageSizeSelector();
    const grid = document.createElement('div');
    grid.style.overflowY = 'hidden';
    document.body.appendChild(grid);
    grid.appendChild(popupWrapper);
    grid.getBoundingClientRect = () => rect(20, 300);
    Object.defineProperty(grid, 'clientHeight', { configurable: true, value: 300 });
    trigger.getBoundingClientRect = () => rect(269, 40);
    list.style.top = '0px'; // AG Grid clamped a too-tall list to the top of the grid, over the trigger
    layoutList(list, { parentTop: 20, naturalHeight: 290 });

    fitPageSizeList(list, trigger);

    const placed = list.getBoundingClientRect();
    expect(placed.top).toBeGreaterThanOrEqual(20 + 8);
    expect(placed.bottom).toBe(269 - 4);
    expect(list.style.maxHeight).toBe(`${269 - 4 - (20 + 8)}px`);
  });

  it('opens below when only the space below can hold the whole list', () => {
    setViewportHeight(800);
    const { trigger, list } = buildPageSizeSelector();
    trigger.getBoundingClientRect = () => rect(10, 40);
    list.style.top = '0px'; // overlapping the trigger
    layoutList(list, { parentTop: 0, naturalHeight: 122 });

    fitPageSizeList(list, trigger);

    expect(list.getBoundingClientRect().top).toBe(10 + 40 + 4);
  });

  it('gives up without moving anything when neither side has room', () => {
    setViewportHeight(60);
    const { trigger, list } = buildPageSizeSelector();
    trigger.getBoundingClientRect = () => rect(8, 44);
    list.style.top = '52px';
    layoutList(list, { parentTop: 0, naturalHeight: 122 });

    fitPageSizeList(list, trigger);

    expect(list.style.top).toBe('52px');
    expect(list.style.maxHeight).toBe('');
  });
});
