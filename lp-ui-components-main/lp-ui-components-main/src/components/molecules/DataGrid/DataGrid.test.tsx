import { describe, it, expect, vi } from 'vitest';
import { render, waitFor, fireEvent, within } from '@testing-library/react';
import { DataGrid } from './DataGrid';
import type { GridApi } from 'ag-grid-community';
import type { LPColDef } from './types';

interface TestRow {
  id: number;
  name: string;
  status: string;
}

const testData: TestRow[] = [
  { id: 1, name: 'Item A', status: 'Active' },
  { id: 2, name: 'Item B', status: 'Pending' },
  { id: 3, name: 'Item C', status: 'Draft' },
];

const testColumns: LPColDef<TestRow>[] = [
  { field: 'id', headerName: 'ID' },
  { field: 'name', headerName: 'Name' },
  { field: 'status', headerName: 'Status' },
];

/** The subset of an applied AG Grid column def these filter-wiring tests read. */
interface AppliedColDef {
  filter?: unknown;
  dateComponent?: unknown;
  floatingFilterComponent?: unknown;
  cellDataType?: unknown;
  filterParams: Record<string, unknown>;
  floatingFilterComponentParams: Record<string, unknown>;
}

/**
 * Renders a DataGrid with the given columns and returns the APPLIED AG Grid
 * column def (read back through the grid API) for `colId`. Shared by the text,
 * number and date filter-wiring tests so each asserts the real wrapper output
 * without repeating the render-and-wait scaffold.
 */
async function getAppliedColDef(
  columns: LPColDef<TestRow>[],
  colId: string,
): Promise<AppliedColDef> {
  let api: { getColumnDef: (id: string) => Record<string, unknown> | null } | null = null;
  render(
    <DataGrid<TestRow>
      rowData={testData}
      columnDefs={columns}
      height={300}
      enableHeaderFilters
      onGridReady={(a) => {
        api = a as typeof api;
      }}
    />,
  );
  await waitFor(() => {
    if (!api) throw new Error('grid API not ready');
  });
  const def = api!.getColumnDef(colId) ?? {};
  return {
    filter: def.filter,
    dateComponent: def.dateComponent,
    floatingFilterComponent: def.floatingFilterComponent,
    cellDataType: def.cellDataType,
    filterParams: (def.filterParams ?? {}) as Record<string, unknown>,
    floatingFilterComponentParams: (def.floatingFilterComponentParams ?? {}) as Record<
      string,
      unknown
    >,
  };
}

describe('DataGrid', () => {
  it('renders the grid container with id', () => {
    const { container } = render(
      <DataGrid<TestRow> rowData={testData} columnDefs={testColumns} height={300} id="test-grid" />,
    );
    const el = container.querySelector('#test-grid');
    expect(el).toBeTruthy();
    expect(el?.classList.contains('lp-datagrid-container')).toBe(true);
  });

  it('applies density attribute', () => {
    const { container } = render(
      <DataGrid<TestRow> rowData={testData} columnDefs={testColumns} height={300} density="compact" />,
    );
    const el = container.querySelector('.lp-datagrid-container');
    expect(el?.getAttribute('data-density')).toBe('compact');
  });

  it('defaults to compact density', () => {
    const { container } = render(
      <DataGrid<TestRow> rowData={testData} columnDefs={testColumns} height={300} />,
    );
    const el = container.querySelector('.lp-datagrid-container');
    expect(el?.getAttribute('data-density')).toBe('compact');
  });

  it('applies custom className', () => {
    const { container } = render(
      <DataGrid<TestRow> rowData={testData} columnDefs={testColumns} height={300} className="my-class" />,
    );
    expect(container.querySelector('.my-class')).toBeTruthy();
  });

  it('renders with server-side row model via gridOptions', () => {
    const { container } = render(
      <DataGrid<TestRow>
        columnDefs={testColumns}
        height={400}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 10,
        }}
      />,
    );
    expect(container.querySelector('.lp-datagrid-container')).toBeTruthy();
  });

  it('renders with infinite row model via gridOptions', () => {
    const { container } = render(
      <DataGrid<TestRow>
        columnDefs={testColumns}
        height={400}
        gridOptions={{
          rowModelType: 'infinite',
          cacheBlockSize: 50,
        }}
      />,
    );
    expect(container.querySelector('.lp-datagrid-container')).toBeTruthy();
  });

  it('renders with client-side pagination via gridOptions', () => {
    const { container } = render(
      <DataGrid<TestRow>
        rowData={testData}
        columnDefs={testColumns}
        height={300}
        gridOptions={{
          pagination: true,
          paginationPageSize: 2,
        }}
      />,
    );
    expect(container.querySelector('.lp-datagrid-container')).toBeTruthy();
  });

  it('passes onGridReady and receives the API', async () => {
    const onGridReady = vi.fn();
    render(
      <DataGrid<TestRow>
        rowData={testData}
        columnDefs={testColumns}
        height={300}
        onGridReady={onGridReady}
      />,
    );
    await waitFor(() => {
      expect(onGridReady).toHaveBeenCalled();
    });
  });

  describe('single-select floating filter', () => {
    interface OrderRow {
      id: number;
      region: string;
    }
    const orderData: OrderRow[] = [
      { id: 1, region: 'North' },
      { id: 2, region: 'South' },
      { id: 3, region: 'East' },
      { id: 4, region: 'West' },
    ];
    const singleSelectColumns: LPColDef<OrderRow>[] = [
      { field: 'id', headerName: 'Order #' },
      {
        field: 'region',
        headerName: 'Region',
        columnFilterType: 'singleSelect',
        singleSelectFilterConfig: {
          options: [
            { value: 'North', label: 'North Region' },
            { value: 'South', label: 'South Region' },
            { value: 'East', label: 'East Region' },
            { value: 'West', label: 'West Region' },
          ],
          allOptionLabel: 'All regions',
        },
      },
    ];

    it('renders a floating filter combobox for the single-select column', async () => {
      const { container } = render(
        <DataGrid<OrderRow>
          rowData={orderData}
          columnDefs={singleSelectColumns}
          height={400}
          enableHeaderFilters
        />,
      );
      await waitFor(() => {
        const combobox = container.querySelector(
          '.ag-floating-filter [role="combobox"]',
        );
        expect(combobox).toBeTruthy();
      });
    });

    it('opens the floating filter dropdown and shows all options plus the All option', async () => {
      const { container } = render(
        <DataGrid<OrderRow>
          rowData={orderData}
          columnDefs={singleSelectColumns}
          height={400}
          enableHeaderFilters
        />,
      );

      const combobox = await waitFor(() => {
        const el = container.querySelector<HTMLElement>(
          '.ag-floating-filter [role="combobox"]',
        );
        if (!el) throw new Error('floating filter combobox not found');
        return el;
      });

      fireEvent.click(combobox);

      // Listbox is portaled to document.body; query the whole document.
      const listbox = await waitFor(() => {
        const el = document.querySelector<HTMLElement>('[role="listbox"]');
        if (!el) throw new Error('listbox did not open');
        return el;
      });

      const optionEls = within(listbox).getAllByRole('option');
      // Read the visible option label span (excludes injected <style>/icon text).
      const optionLabels = optionEls.map((o) =>
        o.querySelector('.lp-single-select__option-label')?.textContent?.trim(),
      );

      // All 4 regions + the "All regions" clear option must all render.
      expect(optionEls).toHaveLength(5);
      expect(optionLabels).toEqual(
        expect.arrayContaining([
          'All regions',
          'North Region',
          'South Region',
          'East Region',
          'West Region',
        ]),
      );
    });

  });

  describe('text filter conditions', () => {
    // Reads the applied AG Grid column def through the grid API, so these assert the real
    // filterParams the wrapper produced (not just the input props).
    const columnsWithTextFilter = (
      maxConditions?: number,
    ): LPColDef<TestRow>[] => [
      { field: 'id', headerName: 'ID' },
      {
        field: 'name',
        headerName: 'Name',
        columnFilterType: 'text',
        textFilterOptions: ['contains', 'startsWith', 'equals'],
        ...(maxConditions !== undefined
          ? { textFilterMaxConditions: maxConditions }
          : {}),
      },
    ];

    const getNameFilterParams = async (
      columns: LPColDef<TestRow>[],
    ): Promise<Record<string, unknown>> =>
      (await getAppliedColDef(columns, 'name')).filterParams;

    it('defaults a text column to a single condition (no AND/OR)', async () => {
      const params = await getNameFilterParams(columnsWithTextFilter());
      expect(params.maxNumConditions).toBe(1);
      // Operator options still flow through regardless of condition count.
      expect(params.filterOptions).toEqual(['contains', 'startsWith', 'equals']);
    });

    it('allows two conditions when textFilterMaxConditions is 2 (enables AND/OR)', async () => {
      const params = await getNameFilterParams(columnsWithTextFilter(2));
      expect(params.maxNumConditions).toBe(2);
      expect(params.filterOptions).toEqual(['contains', 'startsWith', 'equals']);
    });
  });

  describe('number filter wiring', () => {
    // A numeric column (columnFilterType: 'number') must get the same filter
    // popup/floating wiring as a text column: opt-in action buttons
    // (filterButtons) and a floating-filter placeholder. Previously the wrapper
    // had no 'number' branch, so a number column got the native filter but
    // neither the Clear button nor the "Search…" placeholder.
    const getIdColumnDef = (column: LPColDef<TestRow>): Promise<AppliedColDef> =>
      getAppliedColDef([column, { field: 'name', headerName: 'Name' }], 'id');

    it('applies filterButtons to the number filter popup (Clear button)', async () => {
      const { filterParams } = await getIdColumnDef({
        field: 'id',
        headerName: 'ID',
        columnFilterType: 'number',
        filterButtons: ['clear'],
      });
      expect(filterParams.buttons).toEqual(['clear']);
    });

    it('uses "Value..." in the popup but keeps "Search…" in the header floating input', async () => {
      const { floatingFilterComponentParams, filterParams } = await getIdColumnDef({
        field: 'id',
        headerName: 'ID',
        columnFilterType: 'number',
      });
      // Popup condition input: "Value..."; header floating input: "Search…".
      expect(filterParams.filterPlaceholder).toBe('Value...');
      expect(floatingFilterComponentParams.filterPlaceholder).toBe('Search…');
    });

    it('honours a per-column filterPlaceholder on the number floating filter', async () => {
      const { floatingFilterComponentParams } = await getIdColumnDef({
        field: 'id',
        headerName: 'ID',
        columnFilterType: 'number',
        filterPlaceholder: 'Qty...',
      });
      expect(floatingFilterComponentParams.filterPlaceholder).toBe('Qty...');
    });

    it('defaults the number filter to two conditions (AND/OR enabled)', async () => {
      const { filterParams } = await getIdColumnDef({
        field: 'id',
        headerName: 'ID',
        columnFilterType: 'number',
      });
      expect(filterParams.maxNumConditions).toBe(2);
    });

    it('allows disabling AND/OR via numberFilterMaxConditions: 1', async () => {
      const { filterParams } = await getIdColumnDef({
        field: 'id',
        headerName: 'ID',
        columnFilterType: 'number',
        numberFilterMaxConditions: 1,
      });
      expect(filterParams.maxNumConditions).toBe(1);
    });
  });

  describe('date filter wiring', () => {
    // A date column (columnFilterType: 'date') uses AG Grid's native
    // agDateColumnFilter with a custom date input (DateFilterInput), matching
    // how text/number are wired. These assert the applied colDef the wrapper
    // produced, read back through the grid API.
    const getDateColumnDef = (column: LPColDef<TestRow>): Promise<AppliedColDef> =>
      getAppliedColDef([column, { field: 'name', headerName: 'Name' }], 'id');

    const dateColumn = (overrides?: Partial<LPColDef<TestRow>>): LPColDef<TestRow> => ({
      field: 'id',
      headerName: 'Received',
      columnFilterType: 'date',
      ...overrides,
    });

    it('uses the native date filter and swaps in the custom date component on the colDef', async () => {
      const { filter, dateComponent, floatingFilterComponent, cellDataType } =
        await getDateColumnDef(dateColumn());
      expect(filter).toBe('agDateColumnFilter');
      // The custom Month/Day/Year input is wired on the colDef (NOT filterParams,
      // where AG Grid would ignore it and fall back to the browser date input).
      expect(dateComponent).toBeTypeOf('function');
      // A summary floating filter opens the popup instead of rendering the date
      // input inline in the header row.
      expect(floatingFilterComponent).toBeTypeOf('function');
      expect(cellDataType).toBe('dateString');
    });

    it('labels the operators "Single Day" / "Date Range" on the standard equals / inRange keys', async () => {
      const { filterParams } = await getDateColumnDef(dateColumn());
      const options = filterParams.filterOptions as Array<{ displayKey: string; displayName: string }>;
      expect(options.map((o) => o.displayKey)).toEqual(['equals', 'inRange']);
      expect(options.map((o) => o.displayName)).toEqual(['Single Day', 'Date Range']);
      expect(filterParams.maxNumConditions).toBe(1);
      expect(filterParams.browserDatePicker).toBe(false);
    });

    it('honours per-column dateFilterOptions and dateFilterMaxConditions', async () => {
      const { filterParams } = await getDateColumnDef(
        dateColumn({ dateFilterOptions: ['equals'], dateFilterMaxConditions: 2 }),
      );
      const options = filterParams.filterOptions as Array<{ displayKey: string }>;
      expect(options.map((o) => o.displayKey)).toEqual(['equals']);
      expect(filterParams.maxNumConditions).toBe(2);
    });

    it('closes the date filter popup when Apply is clicked', async () => {
      const { filterParams } = await getDateColumnDef(dateColumn({}));
      expect(filterParams.closeOnApply).toBe(true);
    });

    it('applies filterButtons to the date filter popup (Clear button)', async () => {
      const { filterParams } = await getDateColumnDef(dateColumn({ filterButtons: ['clear'] }));
      expect(filterParams.buttons).toEqual(['clear']);
    });

    it('keeps the Date Range operator selected after Clear (real AG Grid filter popup)', async () => {
      type OperatorSelect = { getValue: () => unknown; setValue: (value: unknown) => void };
      let api: GridApi | null = null;
      render(
        <DataGrid<TestRow>
          rowData={testData}
          columnDefs={[dateColumn({ filterButtons: ['clear', 'apply'] }), { field: 'name', headerName: 'Name' }]}
          height={300}
          enableHeaderFilters
          // jsdom has no layout (offsetParent is always null), which crashes AG Grid's
          // popup positioning before postProcessPopup runs. Anchoring popups to
          // <body> takes AG Grid's no-offsetParent path. Test-only setting.
          gridOptions={{ popupParent: document.body }}
          onGridReady={(a) => {
            api = a as GridApi;
          }}
        />,
      );
      await waitFor(() => {
        if (!api) throw new Error('grid API not ready');
      });

      // Guard for AG Grid upgrades: the fix reads the filter's operator dropdowns
      // (`eTypes`). If AG Grid renames it, this fails instead of silently regressing.
      const filter = (await api!.getColumnFilterInstance('id')) as { eTypes?: OperatorSelect[] } | null;
      const operator = filter?.eTypes?.[0];
      expect(operator).toBeDefined();
      expect(operator!.getValue()).toBe('equals');

      // Open the popup the way a user does (header summary button), so AG Grid has an
      // anchor and runs postProcessPopup, which wires the Clear handling.
      const opener = await waitFor(() => {
        const button = document.querySelector<HTMLButtonElement>('.ag-runtime-date-filter');
        if (!button) throw new Error('date floating filter button not rendered');
        return button;
      });
      fireEvent.click(opener);
      const clear = await waitFor(() => {
        const button = document.querySelector<HTMLButtonElement>(
          '.ag-filter-menu .ag-filter-apply-panel [data-ref="clearFilterButton"]',
        );
        if (!button) throw new Error('Clear button not rendered');
        // Proves postProcessPopup ran (it also injects the Close button).
        if (!document.querySelector('.ag-filter-menu .lp-datagrid-column-filter-close')) {
          throw new Error('popup not post-processed yet');
        }
        return button;
      });

      operator!.setValue('inRange');
      clear.disabled = false;
      fireEvent.click(clear);

      await waitFor(() => expect(operator!.getValue()).toBe('inRange'));
    });

    it('removes an applied Date Range on Clear right away and keeps Date Range selected', async () => {
      type OperatorSelect = { getValue: () => unknown };
      let api: GridApi | null = null;
      const onFilterChanged = vi.fn();
      render(
        <DataGrid<TestRow>
          rowData={testData}
          columnDefs={[dateColumn({ filterButtons: ['clear', 'apply'] }), { field: 'name', headerName: 'Name' }]}
          height={300}
          enableHeaderFilters
          // Test-only: see the previous test (jsdom has no layout for popup positioning).
          gridOptions={{ popupParent: document.body, onFilterChanged }}
          onGridReady={(a) => {
            api = a as GridApi;
          }}
        />,
      );
      await waitFor(() => {
        if (!api) throw new Error('grid API not ready');
      });
      await api!.setColumnFilterModel('id', {
        filterType: 'date',
        type: 'inRange',
        dateFrom: '2026-11-12 00:00:00',
        dateTo: '2026-11-19 00:00:00',
      });
      api!.onFilterChanged();
      expect(api!.getColumnFilterModel('id')).not.toBeNull();
      onFilterChanged.mockClear();

      fireEvent.click(
        await waitFor(() => {
          const button = document.querySelector<HTMLButtonElement>('.ag-runtime-date-filter');
          if (!button) throw new Error('date floating filter button not rendered');
          return button;
        }),
      );
      const clear = await waitFor(() => {
        const button = document.querySelector<HTMLButtonElement>(
          '.ag-filter-menu .ag-filter-apply-panel [data-ref="clearFilterButton"]',
        );
        if (!button || !document.querySelector('.ag-filter-menu .lp-datagrid-column-filter-close')) {
          throw new Error('filter popup not ready');
        }
        return button;
      });
      const filter = (await api!.getColumnFilterInstance('id')) as { eTypes?: OperatorSelect[] } | null;
      await waitFor(() => expect(filter?.eTypes?.[0]?.getValue()).toBe('inRange'));

      clear.disabled = false;
      fireEvent.click(clear);

      // The applied filter is removed without pressing Apply, and the grid re-filters.
      await waitFor(() => expect(api!.getColumnFilterModel('id')).toBeNull());
      await waitFor(() =>
        expect(onFilterChanged).toHaveBeenCalledWith(expect.objectContaining({ source: 'columnFilter' })),
      );
      // The popup stays on Date Range.
      await waitFor(() => expect(filter?.eTypes?.[0]?.getValue()).toBe('inRange'));
    });

    it('uses a summary floating filter (not an inline date input) with the column label', async () => {
      const { floatingFilterComponentParams } = await getDateColumnDef(dateColumn());
      // The floating cell shows a summary button, so it carries the label for
      // its accessible name — not a text placeholder.
      expect(floatingFilterComponentParams.label).toBe('Received');
    });
  });
});
