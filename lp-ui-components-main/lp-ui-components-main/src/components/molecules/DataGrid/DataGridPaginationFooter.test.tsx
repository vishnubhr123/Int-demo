import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import fc from 'fast-check';
import type { GridApi, PaginationPanel, PostProcessPopupParams } from 'ag-grid-community';
import { DataGrid } from './DataGrid';
import type { DataGridProps, LPColDef } from './types';
import { DATA_GRID_STYLES, DATA_GRID_POPUP_STYLES } from './DataGrid.styles';
import {
  LP_DEFAULT_PAGINATION_PANELS,
  LP_PAGINATION_LOCALE_DEFAULTS,
  LP_PAGE_SIZE_LIST_CLASS,
  LP_PAGINATION_EMPTY_ATTR,
  LP_PAGINATION_RANGE_PREFIX_VAR,
  LP_PAGINATION_PAGE_DIVIDER_VAR,
} from './paginationFooter';

/**
 * Pagination footer: design-system defaults are applied only when the consumer sets nothing,
 * consumer values always win, and the rows-per-page list is tagged before the consumer's own
 * postProcessPopup runs. Visual output is verified in a real browser (see
 * .agents/tasks/datagrid-pagination-style/verification.md); jsdom has no layout.
 */

interface Row {
  id: number;
  name: string;
}

const columns: LPColDef<Row>[] = [
  { field: 'id', headerName: 'ID' },
  { field: 'name', headerName: 'Name' },
];
const rows: Row[] = Array.from({ length: 122 }, (_, i) => ({ id: i + 1, name: `Item ${i + 1}` }));
const NO_ROWS: Row[] = [];

/** Paging behaviour is always explicit here; the footer styling must not depend on it. */
const PAGINATION = { pagination: true, paginationPageSize: 50, paginationPageSizeSelector: [25, 50, 100] };

/** Generous timeout: grid creation is slow when the whole suite runs. */
const WAIT = { timeout: 10_000 };

const PANEL_CLASS: Record<string, string> = {
  rowSummary: 'ag-paging-row-summary-panel',
  pageSize: 'ag-paging-page-size',
  pageSummary: 'ag-paging-page-summary-panel',
};

function renderGrid(props: Partial<DataGridProps<Row>> = {}) {
  const apiRef: { current: GridApi<Row> | null } = { current: null };
  const element = (extra: Partial<DataGridProps<Row>>) => (
    <DataGrid<Row>
      rowData={rows}
      columnDefs={columns}
      height={400}
      {...extra}
      gridOptions={{ ...PAGINATION, ...extra.gridOptions }}
      onGridReady={(api) => {
        apiRef.current = api as GridApi<Row>;
      }}
    />
  );
  const utils = render(element(props));
  return { ...utils, apiRef, rerenderWith: (next: Partial<DataGridProps<Row>>) => utils.rerender(element(next)) };
}

const pagingContent = (root: ParentNode) => root.querySelector<HTMLElement>('.ag-paging-panel-content');
const panelOrder = (root: ParentNode) => [...(pagingContent(root)?.children ?? [])].map((child) => child.classList[0]);
const combobox = (root: ParentNode) => root.querySelector<HTMLElement>('.ag-paging-page-size .ag-picker-field-wrapper');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DataGrid pagination footer — defaults', () => {
  it('applies the design-system panel order and copy when the consumer sets none', async () => {
    const { container, apiRef } = renderGrid();

    await waitFor(() => expect(apiRef.current).not.toBeNull(), WAIT);
    await waitFor(() => expect(panelOrder(container)).toHaveLength(3), WAIT);

    expect(panelOrder(container)).toEqual([PANEL_CLASS.rowSummary, PANEL_CLASS.pageSize, PANEL_CLASS.pageSummary]);
    expect(combobox(container)?.getAttribute('aria-label')).toBe('Rows per page');
    expect(container.querySelector('.ag-paging-row-summary-panel [id$="-to"]')?.textContent).toBe('–');
    expect(apiRef.current?.getGridOption('localeText')).toEqual(LP_PAGINATION_LOCALE_DEFAULTS);
    expect(apiRef.current?.getGridOption('paginationPanels')).toBe(LP_DEFAULT_PAGINATION_PANELS);
  });

  it('property: consumer localeText keys and paginationPanels always win over the defaults', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom('to', 'bis', 'a', 'até'),
        fc.option(fc.constantFrom('Page size', 'Filas por página'), { nil: undefined }),
        fc.option(
          fc.shuffledSubarray<'rowSummary' | 'pageSize' | 'pageSummary'>(['rowSummary', 'pageSize', 'pageSummary'], {
            minLength: 1,
          }),
          { nil: undefined },
        ),
        async (to, ariaLabel, panels) => {
          const localeText = { to, ...(ariaLabel ? { ariaPageSizeSelectorLabel: ariaLabel } : {}) };
          const paginationPanels: PaginationPanel[] | undefined = panels ? [...panels] : undefined;
          const { container, apiRef, unmount } = renderGrid({
            gridOptions: { localeText, ...(paginationPanels ? { paginationPanels } : {}) },
          });
          try {
            const expected = (paginationPanels ?? LP_DEFAULT_PAGINATION_PANELS).map((p) => PANEL_CLASS[p as string]);
            await waitFor(() => expect(apiRef.current).not.toBeNull(), WAIT);
            await waitFor(() => expect(panelOrder(container)).toEqual(expected), WAIT);

            expect(apiRef.current?.getGridOption('localeText')).toEqual({
              ...LP_PAGINATION_LOCALE_DEFAULTS,
              ...localeText,
            });
            if (expected.includes(PANEL_CLASS.rowSummary)) {
              expect(container.querySelector('[id$="-to"]')?.textContent).toBe(to);
            }
            if (expected.includes(PANEL_CLASS.pageSize)) {
              expect(combobox(container)?.getAttribute('aria-label')).toBe(ariaLabel ?? 'Rows per page');
            }
          } finally {
            unmount();
          }
        },
      ),
      { numRuns: 6 },
    );
  });

  it('injects no copy defaults when the consumer supplies getLocaleText (it owns all copy)', async () => {
    const { container, apiRef } = renderGrid({
      gridOptions: { getLocaleText: ({ key, defaultValue }) => (key === 'to' ? 'bis' : defaultValue) },
    });

    await waitFor(() => expect(apiRef.current).not.toBeNull(), WAIT);
    await waitFor(() => expect(panelOrder(container)).toHaveLength(3), WAIT);

    expect(container.querySelector('[id$="-to"]')?.textContent).toBe('bis');
    expect(combobox(container)?.getAttribute('aria-label')).toBe('Page Size');
    expect(apiRef.current?.getGridOption('localeText')).toBeUndefined();
  });

  it('keeps suppressPaginationPanel authoritative: the only footer stays hidden', async () => {
    const { container, apiRef } = renderGrid({ gridOptions: { suppressPaginationPanel: true } });

    await waitFor(() => expect(apiRef.current).not.toBeNull(), WAIT);

    const panels = container.querySelectorAll('.ag-paging-panel');
    expect(panels.length).toBeLessThanOrEqual(1);
    for (const panel of panels) expect(panel.classList.contains('ag-hidden')).toBe(true);
  });
});

describe('DataGrid pagination footer — paginationLabels', () => {
  const containerVars = (root: HTMLElement) => {
    const el = root.querySelector<HTMLElement>('.lp-datagrid-container')!;
    return [
      el.style.getPropertyValue(LP_PAGINATION_RANGE_PREFIX_VAR),
      el.style.getPropertyValue(LP_PAGINATION_PAGE_DIVIDER_VAR),
    ];
  };

  it('sets the footer copy as CSS custom properties only when supplied, and follows changes', async () => {
    const { container, apiRef, rerenderWith } = renderGrid();
    await waitFor(() => expect(apiRef.current).not.toBeNull(), WAIT);
    expect(containerVars(container)).toEqual(['', '']);

    rerenderWith({ paginationLabels: { rangePrefix: 'Mostrando', pageDivider: 'de' } });
    expect(containerVars(container)).toEqual(['"Mostrando "', '" de "']);

    rerenderWith({ paginationLabels: { rangePrefix: '' } });
    expect(containerVars(container)).toEqual(['""', '']);
  });
});

describe('DataGrid pagination footer — rows-per-page list', () => {
  it('tags the list before the consumer postProcessPopup runs; AG Grid highlights the current size', async () => {
    const seenByConsumer: Array<{ type: string; tagged: boolean }> = [];
    const consumerPostProcessPopup = vi.fn((params: PostProcessPopupParams<Row>) => {
      seenByConsumer.push({ type: params.type, tagged: params.ePopup.classList.contains(LP_PAGE_SIZE_LIST_CLASS) });
    });
    // jsdom has no offsetParent, so AG Grid's default popup parent (the grid root) cannot be
    // measured there; document.body is the popup parent jsdom can position against.
    const { container } = renderGrid({
      gridOptions: { popupParent: document.body, postProcessPopup: consumerPostProcessPopup },
    });
    await waitFor(() => expect(combobox(container)).not.toBeNull(), WAIT);

    fireEvent.mouseDown(combobox(container)!);

    const list = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.ag-select-list');
      expect(el).not.toBeNull();
      return el!;
    }, WAIT);
    expect(list.classList.contains(LP_PAGE_SIZE_LIST_CLASS)).toBe(true);
    // Options are AG Grid's own; its single highlight (which opens on the current size) is
    // styled by the footer CSS and needs layout, so it is verified in a real browser.
    expect([...list.querySelectorAll('.ag-select-list-item')].map((item) => item.textContent?.trim())).toEqual([
      '25',
      '50',
      '100',
    ]);
    expect(consumerPostProcessPopup).toHaveBeenCalledWith(expect.objectContaining({ type: 'ag-list', ePopup: list }));
    expect(seenByConsumer[0]).toEqual({ type: 'ag-list', tagged: true });
  });
});

describe('DataGrid pagination footer — empty results', () => {
  it('marks its own footer while there are no rows, so it reads 0 / 0', async () => {
    const { container, rerenderWith } = renderGrid({ rowData: NO_ROWS });
    const panel = () => container.querySelector<HTMLElement>('.ag-paging-panel');

    await waitFor(() => expect(panel()?.getAttribute(LP_PAGINATION_EMPTY_ATTR)).toBe('true'), WAIT);
    expect(container.querySelector('[data-ref="lbTotal"]')?.textContent).toBe('0');

    rerenderWith({ rowData: rows });
    await waitFor(() => expect(panel()?.hasAttribute(LP_PAGINATION_EMPTY_ATTR)).toBe(false), WAIT);

    rerenderWith({ rowData: NO_ROWS });
    await waitFor(() => expect(panel()?.getAttribute(LP_PAGINATION_EMPTY_ATTR)).toBe('true'), WAIT);
  });
});

// ─── CSS contract (TS names ↔ CSS, scoping, governed values) ─────────────────

const FOOTER_MARKER = '/* ─── Pagination Footer (design-system alignment)';
const LIST_MARKER = '/* ─── Rows-per-page list (pagination footer)';
const SET_FILTER_MARKER = '/* ─── Set Filter Popup';
const MASTER_DETAIL_MARKER = '/* ─── Master/Detail (Row Expandable)';

const section = (css: string, start: string, end: string) => {
  const from = css.indexOf(start);
  const to = css.indexOf(end, from);
  expect(from).toBeGreaterThanOrEqual(0);
  expect(to).toBeGreaterThan(from);
  return css.slice(from, to);
};
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
/** The declaration block of the first rule whose selector list is exactly `selector`. */
const ruleBody = (css: string, selector: string) => {
  const at = stripComments(css).indexOf(`${selector} {`);
  expect(at).toBeGreaterThanOrEqual(0);
  const rest = stripComments(css).slice(at);
  return rest.slice(rest.indexOf('{') + 1, rest.indexOf('}'));
};

describe('DataGrid pagination footer — CSS contract', () => {
  const footer = section(DATA_GRID_STYLES, FOOTER_MARKER, SET_FILTER_MARKER);
  const list = section(DATA_GRID_STYLES, LIST_MARKER, MASTER_DETAIL_MARKER);

  it('scopes every footer rule to the grid and keeps it out of the document-level popup CSS', () => {
    const selectors = [...stripComments(footer).matchAll(/([^{}]+)\{/g)]
      .map((match) => match[1].trim())
      .filter((selector) => !selector.startsWith('@'));
    expect(selectors.length).toBeGreaterThan(10);
    for (const selector of selectors) {
      for (const part of selector.split(',')) expect(part.trim().startsWith('.lp-datagrid-container ')).toBe(true);
    }
    expect(DATA_GRID_POPUP_STYLES).not.toContain(FOOTER_MARKER);
    expect(DATA_GRID_POPUP_STYLES).toContain(LIST_MARKER);
  });

  it('carries the governed footer values', () => {
    expect(ruleBody(footer, '.lp-datagrid-container .ag-paging-panel')).toContain('min-height: 61px;');
    expect(ruleBody(footer, '.lp-datagrid-container .ag-paging-row-summary-panel')).toContain(
      'margin-inline-end: auto;',
    );
    const button = ruleBody(footer, '.lp-datagrid-container .ag-paging-button');
    expect(button).toContain('height: var(--lp-control-height-md, 40px);');
    expect(button).toContain('border-radius: var(--lp-datagrid-pagination-radius, 8px);');
    expect(button).toContain('color: var(--lp-color-primary, #005390);');
    const select = ruleBody(footer, '.lp-datagrid-container .ag-paging-page-size .ag-picker-field-wrapper');
    expect(select).toContain('border-radius: var(--lp-datagrid-pagination-radius, 8px);');
    expect(select).toContain('color: var(--lp-color-text-muted, #525b75);');
    const indicator = ruleBody(footer, '.lp-datagrid-container .ag-paging-description');
    expect(indicator).toContain('border-radius: var(--lp-datagrid-pagination-radius, 8px);');
    expect(indicator).toContain('gap: 4px;');
    expect(ruleBody(footer, '.lp-datagrid-container .ag-paging-description .ag-paging-number')).toContain(
      'font-weight: 500;',
    );
    const buttonFocus = ruleBody(footer, '.lp-datagrid-container .ag-paging-button:focus-visible');
    expect(buttonFocus).toContain('outline: 2px solid var(--lp-color-primary, #005390);');
    expect(buttonFocus).toContain('outline-offset: 2px;');
    expect(footer).toContain('@container lp-datagrid-paging (max-width: 560px)');
    expect(footer).not.toMatch(/\.ag-paging-panel\s*\{[^}]*display\s*:/);
  });

  it('carries the governed rows-per-page list values', () => {
    expect(ruleBody(list, '.lp-datagrid-page-size-list .ag-select-list-item')).toContain(
      'min-height: var(--lp-control-height-md, 40px);',
    );
    const highlighted = ruleBody(
      list,
      ".lp-datagrid-page-size-list .ag-select-list-item.ag-active-item,\n.lp-datagrid-page-size-list .ag-select-list-item[aria-selected='true']",
    );
    expect(highlighted).toContain('background: var(--lp-color-hover, #f3f8fc);');
    expect(highlighted).toContain('color: var(--lp-color-primary, #005390);');
    expect(highlighted).toContain('font-weight: 700;');
    expect(stripComments(list)).not.toContain('box-shadow');
  });

  it('uses the same class, attribute and custom-property names as the TypeScript side', () => {
    expect(list).toContain(`.${LP_PAGE_SIZE_LIST_CLASS} `);
    expect(footer).toContain(`[${LP_PAGINATION_EMPTY_ATTR}='true']`);
    expect(footer).toContain(`var(${LP_PAGINATION_RANGE_PREFIX_VAR}, 'Showing ')`);
    expect(footer).toContain(`var(${LP_PAGINATION_PAGE_DIVIDER_VAR}, ' / ')`);
  });

  it('uses raw colours only as var() fallbacks', () => {
    for (const css of [footer, list]) {
      const withoutFallbacks = stripComments(css)
        .replace(/var\(--lp-[a-z0-9-]+,\s*#[0-9a-fA-F]{3,8}\)/g, '')
        .replace(/var\(--lp-[a-z0-9-]+,\s*rgba?\([^)]*\)\)/g, '');
      expect(withoutFallbacks).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(withoutFallbacks).not.toMatch(/rgba?\(/);
    }
  });
});
