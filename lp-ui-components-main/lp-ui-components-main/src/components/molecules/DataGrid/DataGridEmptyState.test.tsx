import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, waitFor, fireEvent, cleanup } from '@testing-library/react';
import type { GridApi } from 'ag-grid-community';
import { DataGrid } from './DataGrid';
import type { DataGridProps, LPColDef } from './types';
import { DATA_GRID_STYLES, DATA_GRID_POPUP_STYLES } from './DataGrid.styles';
import {
  EMPTY_STATE_DEFAULTS,
  ERROR_STATE_DEFAULTS,
  EMPTY_STATE_HEADER_OFFSET_VAR,
  hasConsumerOverlay,
  resolveEmptyStateContent,
  resolveErrorStateContent,
} from './emptyState';
import { LP_PAGINATION_EMPTY_ATTR } from './paginationFooter';

interface Row {
  id: number;
  name: string;
}

const columns: LPColDef<Row>[] = [
  { field: 'id', headerName: 'ID' },
  { field: 'name', headerName: 'Name' },
];
const rows: Row[] = [
  { id: 1, name: 'Alpha' },
  { id: 2, name: 'Bravo' },
  { id: 3, name: 'Charlie' },
];
const NO_MATCH_FILTER = { name: { filterType: 'text', type: 'equals', filter: 'zzz' } };

/** Generous timeout: grid creation is slow when the whole suite runs. */
const WAIT = { timeout: 10_000 };

function renderGrid(props: Partial<DataGridProps<Row>> = {}) {
  const apiRef: { current: GridApi<Row> | null } = { current: null };
  const utils = render(
    <DataGrid<Row>
      rowData={rows}
      columnDefs={columns}
      height={400}
      {...props}
      onGridReady={(api) => {
        apiRef.current = api as GridApi<Row>;
      }}
    />,
  );
  return { ...utils, apiRef };
}

const panel = (root: ParentNode) => root.querySelector<HTMLElement>('[data-testid="lp-datagrid-empty-state"]');
const buttons = (root: ParentNode) => [...(panel(root)?.querySelectorAll('button') ?? [])];

async function filterToZero(apiRef: { current: GridApi<Row> | null }, container: HTMLElement) {
  await waitFor(() => expect(apiRef.current).not.toBeNull(), WAIT);
  await waitFor(() => expect(apiRef.current!.getDisplayedRowCount()).toBe(3), WAIT);
  expect(panel(container)).toBeNull();
  apiRef.current!.setFilterModel(NO_MATCH_FILTER);
  await waitFor(() => expect(panel(container)?.dataset.lpEmptyState).toBe('no-results'), WAIT);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('resolveEmptyStateContent', () => {
  it('returns the design-system defaults when nothing is configured', () => {
    expect(resolveEmptyStateContent('noData')).toEqual(EMPTY_STATE_DEFAULTS.noData);
    expect(resolveEmptyStateContent('noResults')).toEqual(EMPTY_STATE_DEFAULTS.noResults);
    expect(EMPTY_STATE_DEFAULTS.noData).toEqual({
      icon: 'box-open',
      title: 'No records yet',
      body: 'Rows will appear when data is available.',
      action: null,
    });
    expect(EMPTY_STATE_DEFAULTS.noResults).toEqual({
      icon: 'magnifying-glass',
      title: 'No matching results',
      body: 'Clear filters or adjust the search terms.',
      action: { label: 'Clear Filters' },
    });
  });

  it('applies overrides, hides parts set to null and keeps the rest', () => {
    const onClick = vi.fn();
    expect(
      resolveEmptyStateContent('noData', { noData: { title: 'Empty', icon: null, action: { label: 'Add', onClick } } }),
    ).toEqual({
      icon: null,
      title: 'Empty',
      body: EMPTY_STATE_DEFAULTS.noData.body,
      action: { label: 'Add', onClick },
    });
    expect(resolveEmptyStateContent('noResults', { noResults: { body: null, action: null } })).toEqual({
      ...EMPTY_STATE_DEFAULTS.noResults,
      body: null,
      action: null,
    });
  });

  it('uses the legacy noRowsMessage as the no-data title only', () => {
    expect(resolveEmptyStateContent('noData', undefined, 'Legacy').title).toBe('Legacy');
    expect(resolveEmptyStateContent('noData', { noData: { title: 'New' } }, 'Legacy').title).toBe('New');
    expect(resolveEmptyStateContent('noResults', undefined, 'Legacy').title).toBe('No matching results');
  });
});

describe('resolveErrorStateContent', () => {
  it('returns the design-system error defaults when error is true, with a load-failure title', () => {
    expect(ERROR_STATE_DEFAULTS).toEqual({
      icon: 'triangle-exclamation',
      title: 'Unable to load data',
      body: 'Something went wrong while loading. Try again.',
      action: { label: 'Try Again' },
    });
    expect(resolveErrorStateContent(true)).toEqual({
      icon: 'triangle-exclamation',
      title: 'Unable to load data',
      body: 'Something went wrong while loading. Try again.',
      action: { label: 'Try Again', icon: undefined },
      onRetry: null,
    });
    // The default title identifies the load failure, never the passive no-data copy.
    expect(resolveErrorStateContent(true).title).not.toBe(EMPTY_STATE_DEFAULTS.noData.title);
  });

  it('applies overrides and maps retry.onClick to onRetry', () => {
    const onClick = vi.fn();
    expect(
      resolveErrorStateContent({
        icon: 'plug-circle-xmark',
        title: 'Unable to load facilities',
        body: 'Check your connection.',
        retry: { label: 'Retry', icon: 'fa-solid fa-rotate-right', onClick },
      }),
    ).toEqual({
      icon: 'plug-circle-xmark',
      title: 'Unable to load facilities',
      body: 'Check your connection.',
      action: { label: 'Retry', icon: 'fa-solid fa-rotate-right' },
      onRetry: onClick,
    });
  });

  it('hides the icon, body and retry when set to null', () => {
    expect(resolveErrorStateContent({ icon: null, body: null, retry: null })).toEqual({
      icon: null,
      title: 'Unable to load data',
      body: null,
      action: null,
      onRetry: null,
    });
  });
});

describe('hasConsumerOverlay', () => {
  it('detects the consumer overlay options that take over the empty state', () => {
    expect(hasConsumerOverlay(undefined)).toBe(false);
    expect(hasConsumerOverlay({ pagination: true })).toBe(false);
    expect(hasConsumerOverlay({ overlayNoRowsTemplate: '<span>x</span>' })).toBe(true);
    expect(hasConsumerOverlay({ noRowsOverlayComponent: () => null })).toBe(true);
    expect(hasConsumerOverlay({ overlayComponent: () => null })).toBe(true);
    expect(hasConsumerOverlay({ overlayComponentSelector: () => undefined })).toBe(true);
  });
});

describe('DataGrid empty state — no data', () => {
  it('renders the design-system no-data panel by default', async () => {
    const { container } = renderGrid({ rowData: [] });
    await waitFor(() => expect(panel(container)).not.toBeNull(), WAIT);
    const el = panel(container)!;
    expect(el.dataset.lpEmptyState).toBe('no-data');
    expect(el.classList.contains('lp-datagrid-empty-state--no-data')).toBe(true);
    expect(el.querySelector('[role="status"]')).not.toBeNull();
    expect(el.textContent).toContain('No records yet');
    expect(el.textContent).toContain('Rows will appear when data is available.');
    expect(el.querySelector('.lp-icon.fa-box-open')).not.toBeNull();
    expect(buttons(container)).toHaveLength(0);
    expect(container.textContent).not.toContain('No Rows To Show');
  });

  it('wires the panel ARIA and does not move focus when shown', async () => {
    const { container } = renderGrid({ rowData: [] });
    await waitFor(() => expect(panel(container)).not.toBeNull(), WAIT);
    const status = panel(container)!.querySelector<HTMLElement>('[role="status"]')!;
    expect(status.getAttribute('aria-live')).toBe('polite');
    const title = container.querySelector('.lp-datagrid-empty-state__title')!;
    const body = container.querySelector('.lp-datagrid-empty-state__body')!;
    expect(status.getAttribute('aria-labelledby')).toBe(title.id);
    expect(status.getAttribute('aria-describedby')).toBe(body.id);
    expect(panel(container)!.contains(document.activeElement)).toBe(false);
  });

  it('offsets the panel below the full header when AG Grid pads the overlay short', async () => {
    // jsdom has no layout: report a 65px header (header row + floating filters).
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('ag-header') ? 65 : (original.get!.call(this) as number);
    });
    // The setup's ResizeObserver is a no-op; a browser reports every observed element once,
    // which re-measures after AG Grid attaches the overlay to its wrapper. Replay that here so
    // the test does not depend on whether the wrapper exists before the first frame.
    const callbacks: ResizeObserverCallback[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: ResizeObserverCallback) {
          callbacks.push(cb);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    try {
      const { container } = renderGrid({ rowData: [] });
      await waitFor(() => expect(panel(container)?.closest('.ag-overlay-wrapper')).toBeTruthy(), WAIT);
      act(() => callbacks.forEach((cb) => cb([], {} as ResizeObserver)));
      const wrapper = panel(container)!.closest<HTMLElement>('.ag-overlay-wrapper')!;
      const padding = Number.parseFloat(getComputedStyle(wrapper).paddingTop) || 0;
      expect(panel(container)!.style.getPropertyValue(EMPTY_STATE_HEADER_OFFSET_VAR)).toBe(`${65 - padding}px`);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the legacy noRowsMessage as the no-data title', async () => {
    const { container } = renderGrid({ rowData: [], noRowsMessage: 'Nothing here yet' });
    await waitFor(() => expect(panel(container)).not.toBeNull(), WAIT);
    expect(container.querySelector('.lp-datagrid-empty-state__title')?.textContent).toBe('Nothing here yet');
    expect(container.querySelector('.lp-datagrid-empty-state__body')?.textContent).toBe(
      'Rows will appear when data is available.',
    );
  });

  it('renders custom icon, title, body and action, and the action receives the grid API', async () => {
    const onClick = vi.fn();
    const onEmptyStateAction = vi.fn();
    const { container, apiRef } = renderGrid({
      rowData: [],
      onEmptyStateAction,
      emptyState: {
        noData: {
          icon: 'inbox',
          title: 'No facilities',
          body: 'Add the first one.',
          action: { label: 'Create Record', onClick },
        },
      },
    });
    await waitFor(() => expect(panel(container)).not.toBeNull(), WAIT);
    expect(panel(container)!.querySelector('.fa-inbox')).not.toBeNull();
    expect(panel(container)!.querySelector('.fa-box-open')).toBeNull();
    expect(container.querySelector('.lp-datagrid-empty-state__title')?.textContent).toBe('No facilities');
    expect(container.querySelector('.lp-datagrid-empty-state__body')?.textContent).toBe('Add the first one.');
    const [button] = buttons(container);
    expect(button.textContent).toBe('Create Record');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledWith(apiRef.current);
    expect(onEmptyStateAction).toHaveBeenCalledWith({ state: 'noData', api: apiRef.current });
  });

  it('hides the icon and body when set to null', async () => {
    const { container } = renderGrid({ rowData: [], emptyState: { noData: { icon: null, body: null } } });
    await waitFor(() => expect(panel(container)).not.toBeNull(), WAIT);
    expect(panel(container)!.querySelector('.lp-datagrid-empty-state__icon')).toBeNull();
    expect(panel(container)!.querySelector('.lp-datagrid-empty-state__body')).toBeNull();
    expect(panel(container)!.querySelector('[role="status"]')?.hasAttribute('aria-describedby')).toBe(false);
  });

  it('updates the visible panel when the emptyState prop changes', async () => {
    const { container, rerender } = renderGrid({ rowData: [] });
    await waitFor(() => expect(panel(container)).not.toBeNull(), WAIT);
    rerender(
      <DataGrid<Row> rowData={[]} columnDefs={columns} height={400} emptyState={{ noData: { title: 'Changed' } }} />,
    );
    await waitFor(
      () => expect(container.querySelector('.lp-datagrid-empty-state__title')?.textContent).toBe('Changed'),
      WAIT,
    );
  });

  it('is not shown while loading', async () => {
    const { container } = renderGrid({ rowData: [], loading: true });
    await waitFor(() => expect(container.querySelector('.ag-overlay-loading-wrapper')).not.toBeNull(), WAIT);
    expect(panel(container)).toBeNull();
  });

  it('keeps the 0 / 0 pagination footer working under the no-data panel', async () => {
    const { container } = renderGrid({ rowData: [], gridOptions: { pagination: true, paginationPageSize: 10 } });
    await waitFor(
      () => expect(container.querySelector('.ag-paging-panel')?.getAttribute(LP_PAGINATION_EMPTY_ATTR)).toBe('true'),
      WAIT,
    );
    await waitFor(() => expect(panel(container)?.dataset.lpEmptyState).toBe('no-data'), WAIT);
  });

  it('leaves a consumer overlayNoRowsTemplate in charge', async () => {
    const { container } = renderGrid({
      rowData: [],
      gridOptions: { overlayNoRowsTemplate: '<span class="consumer-empty">Custom</span>' },
    });
    await waitFor(() => expect(container.querySelector('.consumer-empty')).not.toBeNull(), WAIT);
    expect(container.querySelector('.lp-datagrid-empty-state')).toBeNull();
  });
});

describe('DataGrid empty state — no results', () => {
  it('shows the no-results panel (not no-data) when filters remove every row; headers and filters stay', async () => {
    const { container, apiRef } = renderGrid();
    await filterToZero(apiRef, container);
    const el = panel(container)!;
    expect(el.classList.contains('lp-datagrid-empty-state--no-results')).toBe(true);
    expect(el.textContent).toContain('No matching results');
    expect(el.textContent).toContain('Clear filters or adjust the search terms.');
    expect(el.textContent).not.toContain('No records yet');
    expect(el.querySelector('.fa-magnifying-glass')).not.toBeNull();
    expect(buttons(container).map((b) => b.textContent)).toEqual(['Clear Filters']);
    expect(container.querySelector('.ag-header')).not.toBeNull();
    expect(container.querySelectorAll('.ag-floating-filter').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('[data-testid="lp-datagrid-empty-state"]')).toHaveLength(1);
  });

  it('Clear Filters clears the filter model, restores rows and reports the action', async () => {
    const onEmptyStateAction = vi.fn();
    const { container, apiRef } = renderGrid({ onEmptyStateAction });
    await filterToZero(apiRef, container);
    const clear = buttons(container)[0];
    // The grid-scoped class carries the 13px label and the only pointer-events: auto.
    expect(clear.classList.contains('lp-datagrid-empty-state__action')).toBe(true);
    fireEvent.click(clear);
    await waitFor(() => expect(apiRef.current!.getDisplayedRowCount()).toBe(3), WAIT);
    expect(apiRef.current!.getFilterModel()).toEqual({});
    await waitFor(() => expect(panel(container)).toBeNull(), WAIT);
    expect(onEmptyStateAction).toHaveBeenCalledWith({ state: 'noResults', api: apiRef.current });
  });

  it('moves keyboard focus to the first header when the focused Clear Filters button goes away', async () => {
    const { container, apiRef } = renderGrid();
    await filterToZero(apiRef, container);
    const button = buttons(container)[0];
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    await waitFor(() => expect(panel(container)).toBeNull(), WAIT);
    await waitFor(
      () => expect(document.activeElement?.closest('.ag-header-cell')?.getAttribute('col-id')).toBe('id'),
      WAIT,
    );
  });

  it('runs a custom no-results action instead of clearing filters', async () => {
    const onClick = vi.fn();
    const { container, apiRef } = renderGrid({
      emptyState: { noResults: { title: 'Nothing matches', action: { label: 'Reset search', onClick } } },
    });
    await filterToZero(apiRef, container);
    expect(container.querySelector('.lp-datagrid-empty-state__title')?.textContent).toBe('Nothing matches');
    fireEvent.click(buttons(container)[0]);
    expect(onClick).toHaveBeenCalledWith(apiRef.current);
    expect(apiRef.current!.getFilterModel()).toEqual(NO_MATCH_FILTER);
    expect(panel(container)?.dataset.lpEmptyState).toBe('no-results');
  });

  it('hides the action and body when set to null', async () => {
    const { container, apiRef } = renderGrid({ emptyState: { noResults: { action: null, body: null } } });
    await filterToZero(apiRef, container);
    expect(buttons(container)).toHaveLength(0);
    expect(panel(container)!.querySelector('.lp-datagrid-empty-state__body')).toBeNull();
  });
});

describe('DataGrid error state', () => {
  it('renders the error panel with role="alert" and the default load-failure copy when error is set', async () => {
    const { container } = renderGrid({ error: true });
    await waitFor(() => expect(panel(container)?.dataset.lpEmptyState).toBe('error'), WAIT);
    const el = panel(container)!;
    expect(el.classList.contains('lp-datagrid-empty-state--error')).toBe(true);
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
    expect(el.querySelector('[role="status"]')).toBeNull();
    // Load-failure title, not the passive no-data copy.
    expect(el.textContent).toContain('Unable to load data');
    expect(el.textContent).not.toContain('No records yet');
    expect(el.querySelector('.lp-icon.fa-triangle-exclamation')).not.toBeNull();
    expect(buttons(container).map((b) => b.textContent)).toEqual(['Try Again']);
    // Passive on show: focus is not stolen.
    expect(el.contains(document.activeElement)).toBe(false);
  });

  it('fires retry.onClick when the Try Again button is clicked', async () => {
    const onClick = vi.fn();
    const { container } = renderGrid({ error: { retry: { label: 'Retry now', onClick } } });
    await waitFor(() => expect(panel(container)?.dataset.lpEmptyState).toBe('error'), WAIT);
    const [button] = buttons(container);
    expect(button.textContent).toBe('Retry now');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('applies overrides and hides parts set to null', async () => {
    const { container } = renderGrid({
      error: { icon: null, title: 'Unable to load facilities', body: null, retry: null },
    });
    await waitFor(() => expect(panel(container)?.dataset.lpEmptyState).toBe('error'), WAIT);
    const el = panel(container)!;
    expect(el.querySelector('.lp-datagrid-empty-state__title')?.textContent).toBe('Unable to load facilities');
    expect(el.querySelector('.lp-datagrid-empty-state__icon')).toBeNull();
    expect(el.querySelector('.lp-datagrid-empty-state__body')).toBeNull();
    expect(buttons(container)).toHaveLength(0);
    expect(el.querySelector('[role="alert"]')?.hasAttribute('aria-describedby')).toBe(false);
  });

  it('takes precedence over no-data: empty rowData + error shows the error, not no-data', async () => {
    const { container } = renderGrid({ rowData: [], error: true });
    await waitFor(() => expect(panel(container)?.dataset.lpEmptyState).toBe('error'), WAIT);
    expect(container.querySelectorAll('[data-testid="lp-datagrid-empty-state"]')).toHaveLength(1);
    expect(container.textContent).not.toContain('No records yet');
    // Header and filters stay mounted under the error panel.
    expect(container.querySelector('.ag-header')).not.toBeNull();
  });

  it('takes precedence over no-results: filtered-to-zero + error shows the error', async () => {
    const { container, apiRef } = renderGrid();
    await filterToZero(apiRef, container);
    // Now the grid is showing no-results; turning on error must override it.
    cleanup();
    const second = renderGrid({ error: true, gridOptions: { initialState: { filter: { filterModel: NO_MATCH_FILTER } } } });
    await waitFor(() => expect(panel(second.container)?.dataset.lpEmptyState).toBe('error'), WAIT);
    expect(second.container.textContent).not.toContain('No matching results');
    expect(second.container.querySelectorAll('[data-testid="lp-datagrid-empty-state"]')).toHaveLength(1);
  });

  it('shows no error panel when error is omitted or false', async () => {
    const omitted = renderGrid({});
    await waitFor(() => expect(omitted.apiRef.current).not.toBeNull(), WAIT);
    expect(omitted.container.querySelector('[data-lp-empty-state="error"]')).toBeNull();
    cleanup();
    const falsey = renderGrid({ error: false });
    await waitFor(() => expect(falsey.apiRef.current).not.toBeNull(), WAIT);
    expect(falsey.container.querySelector('[data-lp-empty-state="error"]')).toBeNull();
  });
});

describe('DataGrid empty state — CSS contract', () => {
  const start = DATA_GRID_STYLES.indexOf('/* ─── Empty States');
  const end = DATA_GRID_STYLES.indexOf('/* ─── Pagination Footer', start);
  const css = DATA_GRID_STYLES.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, '');

  it('scopes every rule to the grid, uses tokens only, and stays out of the popup CSS', () => {
    expect(start).toBeGreaterThan(0);
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim());
    expect(selectors.length).toBeGreaterThan(5);
    for (const selector of selectors) {
      for (const part of selector.split(',')) expect(part.trim().startsWith('.lp-datagrid-container ')).toBe(true);
    }
    // Every hex value is a var() fallback.
    expect(css.replace(/var\(--lp-[a-z-]+, #[0-9a-f]{6}\)/gi, '')).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    expect(DATA_GRID_POPUP_STYLES).not.toContain('lp-datagrid-empty-state');
  });

  /** Body of the first rule whose selector ends with `selectorTail`. */
  const rule = (selectorTail: string) => {
    const match = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].find((m) => m[1].trim().endsWith(selectorTail));
    expect(match, `rule ${selectorTail}`).toBeDefined();
    return match![2];
  };

  it('carries the design-system runtime panel values', () => {
    expect(css).toContain('max-width: 420px;');
    expect(css).toContain('gap: 10px;');
    const panel = rule('.lp-datagrid-empty-state__panel');
    expect(panel).toContain('min-height: 120px;');
    expect(panel).toContain('border-radius: var(--lp-radius, 6px);');
    // Design-system .empty-state-panel: white bordered surface, 20px padding, sized to
    // content (max-width: 100%, not full-bleed width: 100%).
    expect(panel).toContain('padding: 20px;');
    expect(panel).toContain('border: 1px solid var(--lp-color-border, #e3e6ed);');
    expect(panel).toContain('background: var(--lp-color-surface, #ffffff);');
    expect(panel).toContain('max-width: 100%;');
    // Not a full-bleed `width: 100%` declaration (matched as a standalone property, so
    // the `max-width: 100%;` above does not satisfy it).
    expect(panel).not.toMatch(/(^|[;\s])width:\s*100%/);
    // Design-system .empty-state-title: 16px / 700 / 1.2.
    const title = rule('.lp-datagrid-empty-state__title');
    expect(title).toContain('font-size: 16px;');
    expect(title).toContain('font-weight: 700;');
    expect(title).toContain('line-height: 1.2;');
    // Design-system .empty-state-body: 13px / normal weight / 1.49.
    const body = rule('.lp-datagrid-empty-state__body');
    expect(body).toContain('color: var(--lp-color-text-muted, #525b75);');
    expect(body).toContain('font-size: 13px;');
    expect(body).toContain('font-weight: 400;');
    expect(body).toContain('line-height: 1.49;');
    // Design-system .empty-state-icon: 32px, glyph = 1em of the wrapper.
    const icon = rule('.lp-datagrid-empty-state__icon');
    expect(icon).toContain('color: var(--lp-color-primary, #005390);');
    expect(icon).toContain('font-size: 32px;');
    expect(rule('.lp-datagrid-empty-state__icon .lp-icon')).toContain('width: 1em;');
  });

  it('sets the 13px action label in grid-scoped CSS and keeps only the action pointer-enabled', () => {
    const action = rule('.lp-datagrid-empty-state__action');
    expect(action).toContain('font-size: 13px;');
    expect(action).toContain('line-height: 1.2;');
    expect(action).toContain('pointer-events: auto;');
    expect(rule('.lp-datagrid-empty-state__action:focus-visible')).toContain('outline-width: 0;');
    expect(rule('.lp-datagrid-empty-state__content')).not.toContain('pointer-events');
    // Two occurrences: the action re-enables pointer events, and the error overlay root disables
    // them so header/filter interaction passes through (only the action is clickable).
    expect(css.match(/pointer-events/g)).toHaveLength(2);
    expect(rule('.lp-datagrid-empty-state--error')).toContain('pointer-events: none;');
  });

  it('keeps the error panel on a white surface with a red border, icon and title (not a red fill)', () => {
    const errorRoot = rule('.lp-datagrid-empty-state--error');
    expect(errorRoot).toContain('position: absolute;');
    expect(errorRoot).toContain('inset: 0;');
    const errorPanel = rule('.lp-datagrid-empty-state--error .lp-datagrid-empty-state__panel');
    // White surface retained, red border added — the background is NOT filled with the danger color.
    expect(errorPanel).toContain('background: var(--lp-color-surface, #ffffff);');
    expect(errorPanel).toContain('border: 1px solid var(--lp-color-danger, #b42318);');
    expect(errorPanel).not.toContain('background: var(--lp-color-danger');
    const errorIcon = rule('.lp-datagrid-empty-state--error .lp-datagrid-empty-state__icon');
    expect(errorIcon).toContain('color: var(--lp-color-danger, #b42318);');
    const errorTitle = rule('.lp-datagrid-empty-state--error .lp-datagrid-empty-state__title');
    expect(errorTitle).toContain('color: var(--lp-color-danger, #b42318);');
  });

  it('stretches only the overlay wrapper that hosts the empty state', () => {
    expect(css).toMatch(
      /\.ag-overlay-wrapper:has\(> \.ag-react-container > \.lp-datagrid-empty-state\) \{[^}]*align-items: stretch;[^}]*justify-content: stretch;/,
    );
  });
});
