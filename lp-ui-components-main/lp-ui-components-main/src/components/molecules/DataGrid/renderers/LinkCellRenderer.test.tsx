import { describe, it, expect, vi } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import type { ICellRendererParams } from 'ag-grid-community';
import { LinkCellRenderer, sanitizeLinkHref, resolveLinkHref } from './LinkCellRenderer';
import type { LinkColumnConfig } from '../types';
import type { GridApi } from 'ag-grid-community';
import { DataGrid } from '../DataGrid';
import type { LPColDef } from '../types';

interface Row {
  id: number;
  name: string;
  url?: string | null;
}

function renderCell(value: unknown, data: Row | undefined, linkConfig?: LinkColumnConfig<Row>, valueFormatted?: string) {
  const params = { value, data, valueFormatted, linkConfig } as unknown as ICellRendererParams<Row> & {
    linkConfig?: LinkColumnConfig<Row>;
  };
  return render(<LinkCellRenderer<Row> {...params} />);
}

describe('sanitizeLinkHref', () => {
  it.each([
    ['https://example.com/a', 'https://example.com/a'],
    ['http://example.com', 'http://example.com'],
    ['mailto:a@b.com', 'mailto:a@b.com'],
    ['tel:+15551234', 'tel:+15551234'],
    ['/users/1', '/users/1'],
    ['details?id=2', 'details?id=2'],
    ['#section', '#section'],
  ])('allows %s', (input, expected) => {
    expect(sanitizeLinkHref(input)).toBe(expected);
  });

  it.each(['javascript:alert(1)', 'JavaScript:alert(1)', ' java\tscript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///etc/passwd'])(
    'rejects %s',
    (input) => {
      expect(sanitizeLinkHref(input)).toBeUndefined();
    },
  );

  it('rejects empty, null and undefined', () => {
    expect(sanitizeLinkHref('')).toBeUndefined();
    expect(sanitizeLinkHref('   ')).toBeUndefined();
    expect(sanitizeLinkHref(null)).toBeUndefined();
    expect(sanitizeLinkHref(undefined)).toBeUndefined();
  });
});

describe('resolveLinkHref', () => {
  const data: Row = { id: 7, name: 'A & B', url: 'https://x.test/p' };

  it('defaults to the cell value', () => {
    expect(resolveLinkHref(undefined, { value: 'https://v.test', data })).toBe('https://v.test');
  });

  it('fills a string template with URI-encoded row fields', () => {
    expect(resolveLinkHref({ href: '/items/{id}?n={name}' }, { value: 'x', data })).toBe('/items/7?n=A%20%26%20B');
  });

  it('returns undefined when a template field is missing', () => {
    expect(resolveLinkHref({ href: '/items/{missing}' }, { value: 'x', data })).toBeUndefined();
  });

  it('uses hrefField as-is', () => {
    expect(resolveLinkHref({ hrefField: 'url' }, { value: 'x', data })).toBe('https://x.test/p');
  });

  it('calls an href function with the row context', () => {
    const href = vi.fn(() => '/fn');
    expect(resolveLinkHref({ href }, { value: 'x', data })).toBe('/fn');
    expect(href).toHaveBeenCalledWith({ value: 'x', data });
  });

  it('sanitizes the resolved URL', () => {
    expect(resolveLinkHref({ href: () => 'javascript:alert(1)' }, { value: 'x', data })).toBeUndefined();
  });
});

describe('LinkCellRenderer', () => {
  const row: Row = { id: 1, name: 'Alpha', url: 'https://alpha.test' };

  it('renders an anchor using the value as href and label', () => {
    const { container } = renderCell('https://alpha.test', row);
    const a = container.querySelector('a.lp-datagrid-link');
    expect(a?.getAttribute('href')).toBe('https://alpha.test');
    expect(a?.textContent).toBe('https://alpha.test');
    expect(a?.getAttribute('target')).toBeNull();
  });

  it('renders custom content inside the link and passes label, href and row context', () => {
    const renderContent = vi.fn(({ label }: { label: string }) => <strong className="custom">★ {label}</strong>);
    const onClick = vi.fn();
    const { container } = renderCell('Alpha', row, { hrefField: 'url', target: '_blank', onClick, renderContent });
    const a = container.querySelector('a.lp-datagrid-link') as HTMLAnchorElement;
    expect(a.getAttribute('href')).toBe('https://alpha.test');
    expect(a.querySelector('strong.custom')?.textContent).toBe('★ Alpha');
    expect(a.querySelector('.lp-datagrid-sr-only')).toBeTruthy();
    expect(renderContent).toHaveBeenCalledWith({ value: 'Alpha', data: row, label: 'Alpha', href: 'https://alpha.test' });
    fireEvent.click(a);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('renders custom content as plain text when no safe URL resolves', () => {
    const { container } = renderCell('javascript:alert(1)', row, {
      renderContent: ({ href }) => <em className="custom">{href ?? 'no link'}</em>,
    });
    expect(container.querySelector('a, button')).toBeNull();
    expect(container.querySelector('.lp-datagrid-link-text em.custom')?.textContent).toBe('no link');
  });

  it('is not natively draggable, so a drag starting on it selects a cell range', () => {
    const { container } = renderCell('https://alpha.test', row);
    expect(container.querySelector('a')?.getAttribute('draggable')).toBe('false');
  });

  it('uses the formatted value as label by default and a static label when given', () => {
    const formatted = renderCell('Alpha', row, { hrefField: 'url' }, 'ALPHA');
    expect(formatted.container.querySelector('a')?.textContent).toBe('ALPHA');
    formatted.unmount();

    const fixed = renderCell('Alpha', row, { hrefField: 'url', label: 'View' });
    expect(fixed.container.querySelector('a')?.textContent).toBe('View');
  });

  it('opens in a new tab safely with a screen-reader hint', () => {
    const { container } = renderCell('Alpha', row, { hrefField: 'url', target: '_blank' });
    const a = container.querySelector('a');
    expect(a?.getAttribute('target')).toBe('_blank');
    expect(a?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(a?.querySelector('.lp-datagrid-sr-only')?.textContent).toContain('(opens in new tab)');
  });

  it('renders plain text (no dead link) when the URL is missing or unsafe', () => {
    const missing = renderCell('Alpha', { ...row, url: null }, { hrefField: 'url' });
    expect(missing.container.querySelector('a, button')).toBeNull();
    expect(missing.container.textContent).toBe('Alpha');
    missing.unmount();

    const unsafe = renderCell('javascript:alert(1)', row);
    expect(unsafe.container.querySelector('a')).toBeNull();
    expect(unsafe.container.textContent).toBe('javascript:alert(1)');
  });

  it('renders nothing for an empty value', () => {
    const { container } = renderCell(null, row);
    expect(container.innerHTML).toBe('');
  });

  it('renders a button when only onClick is configured and calls it with context', () => {
    const onClick = vi.fn();
    const { container } = renderCell('Alpha', row, { href: () => undefined, onClick });
    const button = container.querySelector('button.lp-datagrid-link--button') as HTMLButtonElement;
    expect(button).toBeTruthy();
    expect(button.type).toBe('button');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0][0]).toMatchObject({ value: 'Alpha', data: row });
  });

  it('flags clicks so AG Grid ignores them as row clicks', () => {
    const { container } = renderCell('https://alpha.test', row);
    const a = container.querySelector('a') as HTMLAnchorElement;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    event.preventDefault();
    a.dispatchEvent(event);
    expect((event as unknown as Record<string, unknown>).__ag_Grid_Stop_Propagation).toBe(true);
  });
});

describe("DataGrid type: 'link' (AG Grid column type)", () => {
  const rows: Row[] = [
    { id: 1, name: 'Beta', url: null },
    { id: 2, name: 'Alpha', url: 'https://alpha.test' },
    { id: 3, name: 'Gamma', url: 'https://gamma.test' },
  ];

  /** Renders the grid and resolves with its API once the given number of rows are rendered. */
  async function renderGrid(columns: LPColDef<Row>[], extra: Partial<React.ComponentProps<typeof DataGrid<Row>>> = {}) {
    let api: GridApi<Row> | undefined;
    const utils = render(
      <DataGrid<Row>
        rowData={rows}
        columnDefs={columns}
        height={300}
        onGridReady={(gridApi) => {
          api = gridApi as GridApi<Row>;
        }}
        {...extra}
      />,
    );
    await waitFor(() => expect(api).toBeDefined());
    await waitFor(() => expect(utils.container.querySelectorAll('.ag-row').length).toBe(rows.length));
    return { ...utils, api: api as GridApi<Row> };
  }

  function nameCellText(container: HTMLElement): string[] {
    return Array.from(container.querySelectorAll<HTMLElement>('.ag-row'))
      .sort((a, b) => Number(a.getAttribute('row-index')) - Number(b.getAttribute('row-index')))
      .map((row) => row.querySelector('[col-id="name"]')?.textContent ?? '');
  }

  it('renders link cells; rows without a URL show plain text', async () => {
    const { container } = await renderGrid([
      { field: 'id' },
      { field: 'name', type: 'link', linkConfig: { hrefField: 'url' } },
    ]);
    const links = container.querySelectorAll<HTMLAnchorElement>('a.lp-datagrid-link');
    expect(Array.from(links).map((a) => a.getAttribute('href'))).toEqual(['https://alpha.test', 'https://gamma.test']);
    const betaCell = Array.from(container.querySelectorAll('[col-id="name"]')).find((c) => c.textContent === 'Beta');
    expect(betaCell?.querySelector('a')).toBeNull();
    expect(betaCell?.querySelector('.lp-datagrid-link-text')).toBeTruthy();
  });

  it('does not fire onRowClicked when the link is clicked', async () => {
    const onRowClicked = vi.fn();
    const onClick = vi.fn(({ event }: { event: React.MouseEvent }) => event.preventDefault());
    const { container } = await renderGrid(
      [{ field: 'id' }, { field: 'name', type: 'link', linkConfig: { hrefField: 'url', onClick } }],
      { onRowClicked },
    );
    const a = container.querySelector('a.lp-datagrid-link') as HTMLAnchorElement;
    fireEvent.click(a);
    expect(onClick).toHaveBeenCalledTimes(1);

    // Control: clicking the same row outside the link does fire onRowClicked (AG Grid
    // dispatches it asynchronously). Exactly one call proves the link click was ignored.
    fireEvent.click(a.closest('.ag-row')?.querySelector('[col-id="id"]') as HTMLElement);
    await waitFor(() => expect(onRowClicked).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(onRowClicked).toHaveBeenCalledTimes(1);
  });

  it('sorts on the cell value like any other column', async () => {
    const { container, api } = await renderGrid([{ field: 'name', type: 'link', linkConfig: { hrefField: 'url' } }]);
    api.applyColumnState({ state: [{ colId: 'name', sort: 'asc' }] });
    await waitFor(() => expect(nameCellText(container)).toEqual(['Alpha', 'Beta', 'Gamma']));
    api.applyColumnState({ state: [{ colId: 'name', sort: 'desc' }] });
    await waitFor(() => expect(nameCellText(container)).toEqual(['Gamma', 'Beta', 'Alpha']));
  });

  it('filters on the cell value (text filter) and keeps a floating filter', async () => {
    const { container, api } = await renderGrid([{ field: 'name', type: 'link', linkConfig: { hrefField: 'url', label: 'Open' } }]);
    expect(container.querySelector('.ag-floating-filter[aria-colindex="1"], .ag-header-cell.ag-floating-filter')).toBeTruthy();
    await api.setColumnFilterModel('name', { filterType: 'text', type: 'contains', filter: 'gam' });
    api.onFilterChanged();
    await waitFor(() => expect(api.getDisplayedRowCount()).toBe(1));
    expect(api.getDisplayedRowAtIndex(0)?.data?.name).toBe('Gamma');
  });

  it('exports the cell value, not the link markup', async () => {
    const { api } = await renderGrid([{ field: 'name', type: 'link', linkConfig: { hrefField: 'url', label: 'Open' } }]);
    const csv = api.getDataAsCsv() ?? '';
    expect(csv).toContain('"Alpha"');
    expect(csv).not.toContain('<a');
    expect(csv).not.toContain('Open');
  });

  it('combines with other AG Grid column types', async () => {
    const { container } = await renderGrid([
      { field: 'name', type: ['link', 'rightAligned'], linkConfig: { hrefField: 'url' } },
    ]);
    expect(container.querySelectorAll('a.lp-datagrid-link').length).toBe(2);
    const header = container.querySelector('.ag-header-cell[col-id="name"]');
    expect(header?.classList.contains('ag-right-aligned-header')).toBe(true);
    expect(container.querySelector('.ag-cell[col-id="name"]')?.classList.contains('ag-right-aligned-cell')).toBe(true);
  });

  it('keeps consumer gridOptions.columnTypes working alongside link', async () => {
    const { container } = await renderGrid(
      [
        { field: 'id', type: 'flagged' },
        { field: 'name', type: 'link', linkConfig: { hrefField: 'url' } },
      ],
      { gridOptions: { columnTypes: { flagged: { cellClass: 'flagged-cell' } } } },
    );
    expect(container.querySelectorAll('.flagged-cell').length).toBe(3);
    expect(container.querySelectorAll('a.lp-datagrid-link').length).toBe(2);
  });

  it('lets colDef properties override the type, as in AG Grid', async () => {
    const Custom = () => <span className="custom-cell">custom</span>;
    const { container } = await renderGrid([{ field: 'name', type: 'link', cellRenderer: Custom }]);
    expect(container.querySelectorAll('.custom-cell').length).toBe(3);
    expect(container.querySelector('a.lp-datagrid-link')).toBeNull();
  });

  it('uses the cell value as URL and label with no linkConfig', async () => {
    const urlRows = [{ id: 1, name: 'https://one.test', url: null }];
    const { container } = render(
      <DataGrid<Row> rowData={urlRows} columnDefs={[{ field: 'name', type: 'link' }]} height={200} />,
    );
    await waitFor(() => expect(container.querySelector('a.lp-datagrid-link')).toBeTruthy());
    const a = container.querySelector('a.lp-datagrid-link') as HTMLAnchorElement;
    expect(a.getAttribute('href')).toBe('https://one.test');
    expect(a.textContent).toBe('https://one.test');
  });

  it('keeps links in the tab order when cell focus is suppressed (DataGrid default)', async () => {
    const { container } = await renderGrid([{ field: 'name', type: 'link', linkConfig: { hrefField: 'url' } }]);
    const links = container.querySelectorAll('a.lp-datagrid-link');
    expect(links.length).toBe(2);
    links.forEach((a) => expect(a.hasAttribute('tabindex')).toBe(false));
  });

  it('opens the link with Enter on a focused cell when cell navigation is on', async () => {
    const onClick = vi.fn(({ event }: { event: React.MouseEvent }) => event.preventDefault());
    const { container, api } = await renderGrid(
      [{ field: 'name', type: 'link', linkConfig: { hrefField: 'url', onClick } }],
      { suppressCellFocus: false },
    );
    container.querySelectorAll('a.lp-datagrid-link').forEach((a) => expect(a.getAttribute('tabindex')).toBe('-1'));
    api.setFocusedCell(1, 'name');
    const cell = await waitFor(() => {
      const el = container.querySelector<HTMLElement>('.ag-cell-focus[col-id="name"]');
      expect(el).toBeTruthy();
      return el as HTMLElement;
    });
    fireEvent.keyDown(cell, { key: 'Enter' });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0][0]).toMatchObject({ data: rows[1] });
  });
});
