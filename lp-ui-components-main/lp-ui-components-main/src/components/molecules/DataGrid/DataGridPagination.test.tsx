import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';
import { DataGrid } from './DataGrid';
import type { LPColDef } from './types';
import type { IServerSideGetRowsParams, GridApi } from 'ag-grid-community';

/**
 * Pagination block-size sync.
 *
 * These tests assert **how many requests** a page view costs, because that is what the reported
 * defects were about. A mismatched block size does not throw or render differently — it just
 * quietly multiplies fetches, so counting them is the only assertion that proves the fix.
 *
 * Reference behaviour before the fix, with `paginationPageSize: 20` and `cacheBlockSize: 10`:
 * page 1 issued two calls, `0-10` and `10-20`, which the server logged as "page 1 size 10" and
 * "page 2 size 10".
 */

interface Row {
  id: number;
}

const columns: LPColDef<Row>[] = [{ field: 'id', headerName: 'ID' }];

const TOTAL_ROWS = 100;

/** Datasource that honours the requested range, so request counts are deterministic. */
function makeDatasource() {
  return vi.fn((params: IServerSideGetRowsParams) => {
    const startRow = params.request.startRow ?? 0;
    const endRow = params.request.endRow ?? 0;
    const rowData = Array.from({ length: Math.max(0, endRow - startRow) }, (_, i) => ({
      id: startRow + i,
    }));
    params.success({ rowData, rowCount: TOTAL_ROWS });
  });
}

type Datasource = ReturnType<typeof makeDatasource>;

/** Requested ranges as `start-end` strings, which read far better than raw call arrays on failure. */
const requestedRanges = (getRows: Datasource): string[] =>
  getRows.mock.calls.map((call) => `${call[0].request.startRow}-${call[0].request.endRow}`);

/** Lets AG Grid finish its asynchronous block loading before assertions run. */
const settle = (ms = 300) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

/**
 * Only DataGrid's own warnings.
 *
 * AG Grid emits its own console warnings in these scenarios (for example, a `paginationPageSize`
 * that is absent from the page-size selector), so asserting on the raw spy would couple these
 * tests to AG Grid's diagnostics rather than ours.
 */
const ownWarnings = (spy: { mock: { calls: unknown[][] } }): string[] =>
  spy.mock.calls
    .map((call): string => String(call[0]))
    .filter((message: string) => message.includes('[LPDataGrid]'));

describe('DataGrid pagination block-size sync', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  it('D1: a restored page size of 20 costs exactly one request, not two', async () => {
    // Arrange — a consumer restoring a persisted page size, and still passing the stale
    // hardcoded block size that every screen passes today
    const getRows = makeDatasource();

    // Act
    render(
      <DataGrid<Row>
        columnDefs={columns}
        height={400}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 20,
          cacheBlockSize: 10,
          serverSideDatasource: { getRows },
        }}
      />,
    );
    await waitFor(() => expect(getRows).toHaveBeenCalled());
    await settle();

    // Assert — one fetch covering the whole page, instead of two 10-row fetches
    expect(requestedRanges(getRows)).toEqual(['0-20']);
  });

  it('D1: honours a page size restored through initialState alone', async () => {
    // Arrange
    const getRows = makeDatasource();

    // Act
    render(
      <DataGrid<Row>
        columnDefs={columns}
        height={400}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          cacheBlockSize: 10,
          initialState: { pagination: { page: 0, pageSize: 50 } },
          serverSideDatasource: { getRows },
        }}
      />,
    );
    await waitFor(() => expect(getRows).toHaveBeenCalled());
    await settle();

    // Assert
    expect(requestedRanges(getRows)).toEqual(['0-50']);
  });

  it('D3: changing the page size costs exactly one request and never calls refreshServerSide', async () => {
    // Arrange
    const getRows = makeDatasource();
    let api: GridApi | null = null;
    render(
      <DataGrid<Row>
        columnDefs={columns}
        height={400}
        onGridReady={(a) => {
          api = a as GridApi;
        }}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 20,
          paginationPageSizeSelector: [20, 50],
          serverSideDatasource: { getRows },
        }}
      />,
    );
    await waitFor(() => expect(api).not.toBeNull());
    await settle();
    const gridApi = api as unknown as GridApi;
    const refreshSpy = vi.spyOn(gridApi, 'refreshServerSide');
    const before = getRows.mock.calls.length;

    // Act
    await act(async () => {
      gridApi.setGridOption('paginationPageSize', 50);
      await new Promise((resolve) => setTimeout(resolve, 400));
    });

    // Assert — one new fetch at the new size, and no redundant refresh on top of it
    expect(getRows.mock.calls.length - before).toBe(1);
    expect(requestedRanges(getRows).at(-1)).toBe('0-50');
    expect(refreshSpy).not.toHaveBeenCalled();
  });

  it('D2: page 2 at size 50 is a single block, so it is fetched once', async () => {
    // Arrange
    const getRows = makeDatasource();
    let api: GridApi | null = null;
    render(
      <DataGrid<Row>
        columnDefs={columns}
        height={400}
        onGridReady={(a) => {
          api = a as GridApi;
        }}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 50,
          cacheBlockSize: 10,
          serverSideDatasource: { getRows },
        }}
      />,
    );
    await waitFor(() => expect(api).not.toBeNull());
    await settle();

    // Act
    await act(async () => {
      (api as unknown as GridApi).paginationGoToPage(1);
      await new Promise((resolve) => setTimeout(resolve, 400));
    });

    // Assert — one block per page. With the old 10-row block, page 2 spanned five blocks and
    // `maxBlocksInCache: 1` meant scrolling within it purged and refetched.
    expect(requestedRanges(getRows)).toEqual(['0-50', '50-100']);
  });

  it('BR-30: a consumer onPaginationChanged still runs, and does not disable the sync', async () => {
    // Arrange — this is the regression guard for the spread-order hazard. `gridOptions` is
    // spread after DataGrid's own props, so a consumer handler left in the spread would replace
    // the internal one and silently kill the alignment.
    const getRows = makeDatasource();
    const consumerHandler = vi.fn();

    // Act
    render(
      <DataGrid<Row>
        columnDefs={columns}
        height={400}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 20,
          cacheBlockSize: 10,
          serverSideDatasource: { getRows },
          onPaginationChanged: consumerHandler,
        }}
      />,
    );
    await waitFor(() => expect(getRows).toHaveBeenCalled());
    await settle();

    // Assert — both the consumer's handler and our alignment survived
    expect(consumerHandler).toHaveBeenCalled();
    expect(requestedRanges(getRows)).toEqual(['0-20']);
  });

  it('BR-24: works with no pagination callbacks supplied', async () => {
    // Arrange
    const getRows = makeDatasource();

    // Act
    render(
      <DataGrid<Row>
        columnDefs={columns}
        height={400}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 25,
          serverSideDatasource: { getRows },
        }}
      />,
    );
    await waitFor(() => expect(getRows).toHaveBeenCalled());
    await settle();

    // Assert
    expect(requestedRanges(getRows)).toEqual(['0-25']);
  });

  it('FR-08: leaves a client-side grid alone and warns about nothing', async () => {
    // Arrange
    const rowData: Row[] = Array.from({ length: 30 }, (_, i) => ({ id: i }));

    // Act
    const { container } = render(
      <DataGrid<Row>
        rowData={rowData}
        columnDefs={columns}
        height={400}
        gridOptions={{ pagination: true, paginationPageSize: 10, cacheBlockSize: 5 }}
      />,
    );
    await settle(100);

    // Assert — no datasource involved, so the block size is none of our business.
    // Only our own warnings are checked; AG Grid emits unrelated ones of its own.
    expect(container.querySelector('.lp-datagrid-container')).toBeTruthy();
    expect(ownWarnings(warnSpy)).toEqual([]);
  });

  it('BR-25: warns once when a supplied cacheBlockSize is overridden', async () => {
    // Arrange
    const getRows = makeDatasource();

    // Act
    render(
      <DataGrid<Row>
        columnDefs={columns}
        height={400}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 20,
          cacheBlockSize: 10,
          maxBlocksInCache: 1,
          serverSideDatasource: { getRows },
        }}
      />,
    );
    await waitFor(() => expect(getRows).toHaveBeenCalled());
    await settle();

    // Assert — exactly one warning, naming the option and both values
    const mine = ownWarnings(warnSpy);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toContain('cacheBlockSize: 10');
    expect(mine[0]).toContain('20');
  });

  it('BR-25: says nothing when the consumer supplied nothing to override', async () => {
    // Arrange
    const getRows = makeDatasource();

    // Act
    render(
      <DataGrid<Row>
        columnDefs={columns}
        height={400}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 20,
          serverSideDatasource: { getRows },
        }}
      />,
    );
    await waitFor(() => expect(getRows).toHaveBeenCalled());
    await settle();

    // Assert
    expect(ownWarnings(warnSpy)).toEqual([]);
  });

  it('BR-26: warns when paginationAutoPageSize is on, and leaves the block size alone', async () => {
    // Arrange
    const getRows = makeDatasource();

    // Act
    render(
      <DataGrid<Row>
        columnDefs={columns}
        height={400}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationAutoPageSize: true,
          cacheBlockSize: 33,
          serverSideDatasource: { getRows },
        }}
      />,
    );
    await settle();

    // Assert — the consumer's block size survives untouched, and they are told why
    const mine = ownWarnings(warnSpy);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toContain('paginationAutoPageSize');
    if (getRows.mock.calls.length > 0) {
      expect(requestedRanges(getRows)[0]).toBe('0-33');
    }
  });
});

describe('DataGrid pagination callbacks', () => {
  it('BR-19 / BR-22: onPageSizeChanged stays silent on restore and fires on a real change', async () => {
    // Arrange — restored at 50, which AG Grid reports with the same flag as a user change
    const getRows = makeDatasource();
    const onPageSizeChanged = vi.fn();
    let api: GridApi | null = null;
    render(
      <DataGrid<Row>
        columnDefs={columns}
        height={400}
        onPageSizeChanged={onPageSizeChanged}
        onGridReady={(a) => {
          api = a as GridApi;
        }}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 50,
          paginationPageSizeSelector: [20, 50],
          serverSideDatasource: { getRows },
        }}
      />,
    );
    await waitFor(() => expect(api).not.toBeNull());
    await settle();

    // Assert — the restore was not reported back to the consumer
    expect(onPageSizeChanged).not.toHaveBeenCalled();

    // Act
    await act(async () => {
      (api as unknown as GridApi).setGridOption('paginationPageSize', 20);
      await new Promise((resolve) => setTimeout(resolve, 300));
    });

    // Assert
    expect(onPageSizeChanged).toHaveBeenCalledTimes(1);
    expect(onPageSizeChanged).toHaveBeenCalledWith(20);
  });

  it('BR-20 / BR-21: onPageChanged reports a 0-based index and stays silent on restore', async () => {
    // Arrange — restored onto page index 2
    const getRows = makeDatasource();
    const onPageChanged = vi.fn();
    let api: GridApi | null = null;
    render(
      <DataGrid<Row>
        columnDefs={columns}
        height={400}
        onPageChanged={onPageChanged}
        onGridReady={(a) => {
          api = a as GridApi;
        }}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 20,
          initialState: { pagination: { page: 2, pageSize: 20 } },
          serverSideDatasource: { getRows },
        }}
      />,
    );
    await waitFor(() => expect(api).not.toBeNull());
    await settle();

    // Assert — restoring to page 2 is not a user navigation
    expect(onPageChanged).not.toHaveBeenCalled();

    // Act
    await act(async () => {
      (api as unknown as GridApi).paginationGoToPage(3);
      await new Promise((resolve) => setTimeout(resolve, 300));
    });

    // Assert — 0-based, so the fourth page is 3
    expect(onPageChanged).toHaveBeenCalledWith(3);
  });

  it('BR-23: a size change from a later page reports both the size and the reset to page 0', async () => {
    // Arrange
    const getRows = makeDatasource();
    const onPageSizeChanged = vi.fn();
    const onPageChanged = vi.fn();
    let api: GridApi | null = null;
    render(
      <DataGrid<Row>
        columnDefs={columns}
        height={400}
        onPageSizeChanged={onPageSizeChanged}
        onPageChanged={onPageChanged}
        onGridReady={(a) => {
          api = a as GridApi;
        }}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 20,
          paginationPageSizeSelector: [20, 50],
          serverSideDatasource: { getRows },
        }}
      />,
    );
    await waitFor(() => expect(api).not.toBeNull());
    await settle();
    const gridApi = api as unknown as GridApi;

    await act(async () => {
      gridApi.paginationGoToPage(2);
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    onPageChanged.mockClear();

    // Act
    await act(async () => {
      gridApi.setGridOption('paginationPageSize', 50);
      await new Promise((resolve) => setTimeout(resolve, 400));
    });

    // Assert — a consumer persisting only the size would keep a stale page number
    expect(onPageSizeChanged).toHaveBeenCalledWith(50);
    expect(onPageChanged).toHaveBeenCalledWith(0);
  });

});

// BR-12 (no `refreshServerSide` call) is proven in the D3 test above, which spies on the real
// grid API rather than a synthetic one. A handler-level test with a fake api was written and
// deleted: it asserted against its own mock and would have passed regardless of the component.
