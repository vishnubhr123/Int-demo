import { useState, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { DataGrid } from './DataGrid';
import type { LPColDef } from './types';
import type { IServerSideGetRowsParams } from 'ag-grid-community';

// ─── Data ─────────────────────────────────────────────────────────────────

interface InvoiceRow {
  id: number;
  vendor: string;
  status: string;
  amount: number;
  category: string;
  date: string;
  assignee: string;
}

const STATUSES = ['Active', 'Pending', 'Draft', 'Rejected', 'Approved'];
const VENDORS = ['Acme Corp', 'TechParts Inc', 'Office Plus', 'GreenEnergy Ltd', 'FastShip Co', 'DataServ', 'LogiFlow', 'BuildRight'];
const CATEGORIES = ['Materials', 'Equipment', 'Supplies', 'Utilities', 'Logistics', 'Services', 'Software'];
const ASSIGNEES = ['Alice', 'Bob', 'Charlie', 'Diana', 'Eve', 'Frank', 'Grace', 'Henry', null];

/** 1000 simulated server records. */
const SERVER_DATA: InvoiceRow[] = Array.from({ length: 1000 }, (_, i) => ({
  id: 10001 + i,
  vendor: VENDORS[i % VENDORS.length],
  status: STATUSES[i % STATUSES.length],
  amount: Math.round(((i + 1) * 1337) % 99000 + 500),
  category: CATEGORIES[i % CATEGORIES.length],
  date: `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
  assignee: ASSIGNEES[i % ASSIGNEES.length] ?? 'Unassigned',
}));

const columns: LPColDef<InvoiceRow>[] = [
  { field: 'id', headerName: 'Invoice #', width: 110, columnFilterType: 'number', sortable: true },
  { field: 'vendor', headerName: 'Vendor', minWidth: 150, sortable: true, filterPlaceholder: 'Filter vendor…' },
  { field: 'status', headerName: 'Status', width: 120, sortable: true },
  { field: 'amount', headerName: 'Amount', width: 120, columnFilterType: 'number', sortable: true },
  { field: 'category', headerName: 'Category', minWidth: 130, sortable: true },
  { field: 'date', headerName: 'Date', width: 120, sortable: true },
  { field: 'assignee', headerName: 'Assignee', minWidth: 130, sortable: true },
];

// ─── Server simulation ────────────────────────────────────────────────────

function simulateServerFetch(params: IServerSideGetRowsParams): void {
  const { startRow, endRow, sortModel, filterModel } = params.request;

  setTimeout(() => {
    let filtered = [...SERVER_DATA];

    // Apply filters
    if (filterModel) {
      Object.entries(filterModel).forEach(([field, condition]) => {
        const cond = condition as { filter?: string; type?: string };
        if (!cond?.filter) return;
        const query = String(cond.filter).toLowerCase();
        filtered = filtered.filter((row) => {
          const val = String(row[field as keyof InvoiceRow] ?? '').toLowerCase();
          if (cond.type === 'equals') return val === query;
          if (cond.type === 'startsWith') return val.startsWith(query);
          if (cond.type === 'greaterThan') return Number(val) > Number(query);
          if (cond.type === 'lessThan') return Number(val) < Number(query);
          return val.includes(query); // default: contains
        });
      });
    }

    // Apply sort
    if (sortModel && sortModel.length > 0) {
      const { colId, sort } = sortModel[0];
      filtered.sort((a, b) => {
        const aVal = a[colId as keyof InvoiceRow];
        const bVal = b[colId as keyof InvoiceRow];
        if (aVal == null || bVal == null) return 0;
        const cmp = aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
        return sort === 'asc' ? cmp : -cmp;
      });
    }

    const rows = filtered.slice(startRow!, endRow!);
    params.success({ rowData: rows, rowCount: filtered.length });
  }, 250);
}

// ─── Meta ─────────────────────────────────────────────────────────────────

const meta: Meta = {
  title: 'Molecules/DataGrid/Server-Side Pagination',
  parameters: { layout: 'fullscreen' },
};

export default meta;
type Story = StoryObj;

// ─── Stories ──────────────────────────────────────────────────────────────

/**
 * **1000 records, 25 per page.** Sort any column, type in floating filters.
 * AG Grid passes sort/filter natively to `getRows`.
 */
export const ThousandRecords: Story = {
  name: '1. 1000 Records — 25/page',
  render: () => (
    <div style={{ padding: 20 }}>
      <p style={{ fontFamily: 'sans-serif', fontSize: 13, marginBottom: 12, color: '#525b75' }}>
        1000 server rows, 25 per page. Sort columns, use floating filters — all
        handled natively by AG Grid SSRM.
      </p>
      <DataGrid<InvoiceRow>
        columnDefs={columns}
        height={550}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 25,
          paginationPageSizeSelector: [10, 25, 50, 100],
          cacheBlockSize: 25,
          serverSideDatasource: { getRows: simulateServerFetch },
        }}
      />
    </div>
  ),
};

/**
 * **Initial Page 5** — Grid opens directly on page 5 (0-based: page=4).
 * Requires `serverSideInitialRowCount` so AG Grid knows the total and can
 * calculate the correct startRow for the target page.
 */
export const InitialPage: Story = {
  name: '2. Initial Page (page 5)',
  render: () => (
    <div style={{ padding: 20 }}>
      <p style={{ fontFamily: 'sans-serif', fontSize: 13, marginBottom: 12, color: '#525b75' }}>
        Opens on <strong>page 5</strong> (showing rows 101–125). Requires{' '}
        <code>serverSideInitialRowCount</code> so AG Grid knows the total row count
        and can navigate to the correct page on mount.
      </p>
      <DataGrid<InvoiceRow>
        columnDefs={columns}
        height={550}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 25,
          paginationPageSizeSelector: [10, 25, 50, 100],
          cacheBlockSize: 25,
          maxBlocksInCache: 1,
          serverSideInitialRowCount: 1000,
          serverSideDatasource: { getRows: simulateServerFetch },
          initialState: {
            pagination: { page: 4 },
          },
        }}
      />
    </div>
  ),
};

/**
 * **Initial Filter** — Grid opens with status filtered to "Approved".
 */
export const InitialFilter: Story = {
  name: '3. Initial Filter (status = Approved)',
  render: () => (
    <div style={{ padding: 20 }}>
      <p style={{ fontFamily: 'sans-serif', fontSize: 13, marginBottom: 12, color: '#525b75' }}>
        Opens with Status column pre-filtered to <strong>"Approved"</strong>. The
        floating filter input shows the value and <code>getRows</code> receives the
        filterModel on first call.
      </p>
      <DataGrid<InvoiceRow>
        columnDefs={columns}
        height={550}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 25,
          paginationPageSizeSelector: [10, 25, 50],
          cacheBlockSize: 25,
          serverSideDatasource: { getRows: simulateServerFetch },
          initialState: {
            filter: {
              filterModel: {
                status: { filterType: 'text', type: 'contains', filter: 'Approved' },
              },
            },
          },
        }}
      />
    </div>
  ),
};

/**
 * **Initial Sort** — Grid opens sorted by Amount descending.
 */
export const InitialSort: Story = {
  name: '4. Initial Sort (amount desc)',
  render: () => (
    <div style={{ padding: 20 }}>
      <p style={{ fontFamily: 'sans-serif', fontSize: 13, marginBottom: 12, color: '#525b75' }}>
        Opens sorted by <strong>Amount descending</strong>. The sort indicator shows
        on the Amount header and <code>getRows</code> receives the sortModel.
      </p>
      <DataGrid<InvoiceRow>
        columnDefs={columns}
        height={550}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 25,
          paginationPageSizeSelector: [10, 25, 50],
          cacheBlockSize: 25,
          serverSideDatasource: { getRows: simulateServerFetch },
          initialState: {
            sort: {
              sortModel: [{ colId: 'amount', sort: 'desc' }],
            },
          },
        }}
      />
    </div>
  ),
};

/**
 * **All Combined** — Initial page 3 + filter (vendor contains "Tech") + sort (id asc).
 * Uses `serverSideInitialRowCount` for page restoration.
 */
export const AllCombined: Story = {
  name: '5. Page + Filter + Sort Combined',
  render: () => (
    <div style={{ padding: 20 }}>
      <p style={{ fontFamily: 'sans-serif', fontSize: 13, marginBottom: 12, color: '#525b75' }}>
        Opens on <strong>page 3</strong>, filtered to <strong>vendor contains "Tech"</strong>,
        sorted by <strong>Invoice # ascending</strong>. Uses <code>serverSideInitialRowCount</code>{' '}
        + <code>initialState</code> for full state restoration.
      </p>
      <DataGrid<InvoiceRow>
        columnDefs={columns}
        height={550}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 10,
          paginationPageSizeSelector: [10, 25, 50],
          cacheBlockSize: 10,
          maxBlocksInCache: 1,
          serverSideInitialRowCount: 1000,
          serverSideDatasource: { getRows: simulateServerFetch },
          initialState: {
            pagination: { page: 2 },
            filter: {
              filterModel: {
                vendor: { filterType: 'text', type: 'contains', filter: 'Tech' },
              },
            },
            sort: {
              sortModel: [{ colId: 'id', sort: 'asc' }],
            },
          },
        }}
      />
    </div>
  ),
};

/**
 * **Multiple Filters** — Two columns filtered at once.
 */
export const MultipleFilters: Story = {
  name: '6. Multiple Filters (status + category)',
  render: () => (
    <div style={{ padding: 20 }}>
      <p style={{ fontFamily: 'sans-serif', fontSize: 13, marginBottom: 12, color: '#525b75' }}>
        Opens with <strong>status = "Pending"</strong> AND <strong>category contains "Software"</strong>.
      </p>
      <DataGrid<InvoiceRow>
        columnDefs={columns}
        height={550}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 25,
          paginationPageSizeSelector: [10, 25, 50],
          cacheBlockSize: 25,
          serverSideDatasource: { getRows: simulateServerFetch },
          initialState: {
            filter: {
              filterModel: {
                status: { filterType: 'text', type: 'contains', filter: 'Pending' },
                category: { filterType: 'text', type: 'contains', filter: 'Software' },
              },
            },
          },
        }}
      />
    </div>
  ),
};

/**
 * **Small Page Size (5)** — Shows more pages for navigation testing.
 */
export const SmallPageSize: Story = {
  name: '7. Small Page Size (5/page, 200 pages)',
  render: () => (
    <div style={{ padding: 20 }}>
      <p style={{ fontFamily: 'sans-serif', fontSize: 13, marginBottom: 12, color: '#525b75' }}>
        5 rows per page = 200 pages. Tests pagination bar behavior with many pages.
      </p>
      <DataGrid<InvoiceRow>
        columnDefs={columns}
        height={400}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 5,
          paginationPageSizeSelector: [5, 10, 25],
          cacheBlockSize: 5,
          serverSideDatasource: { getRows: simulateServerFetch },
        }}
      />
    </div>
  ),
};

/**
 * **Refresh via API** — Use `onGridReady` to get the API, then call
 * `api.refreshServerSide({ purge: true })` to re-fetch the current page.
 */
export const RefreshViaApi: Story = {
  name: '8. Refresh via API',
  render: () => {
    const Demo = () => {
      const apiRef = useRef<unknown>(null);
      const [fetchLog, setFetchLog] = useState<string[]>([]);

      return (
        <div style={{ padding: 20 }}>
          <div style={{ marginBottom: 12, fontFamily: 'sans-serif', fontSize: 13, display: 'flex', gap: 12, alignItems: 'center' }}>
            <button onClick={() => (apiRef.current as any)?.refreshServerSide({ purge: true })}>
              🔄 Refresh Grid
            </button>
            <span style={{ color: '#525b75' }}>Fetches: <strong>{fetchLog.length}</strong></span>
          </div>
          <DataGrid<InvoiceRow>
            columnDefs={columns}
            height={400}
            onGridReady={(api) => { apiRef.current = api; }}
            gridOptions={{
              rowModelType: 'serverSide',
              pagination: true,
              paginationPageSize: 10,
              cacheBlockSize: 10,
              serverSideDatasource: {
                getRows: (params: IServerSideGetRowsParams) => {
                  const { startRow, endRow } = params.request;
                  setFetchLog((prev) => [...prev, `rows ${startRow}-${endRow} @ ${new Date().toLocaleTimeString()}`]);
                  simulateServerFetch(params);
                },
              },
            }}
          />
          <pre style={{ marginTop: 8, fontSize: 11, fontFamily: 'monospace', background: '#f8fafc', padding: 8, borderRadius: 4, maxHeight: 100, overflow: 'auto' }}>
            {fetchLog.join('\n') || 'Waiting for fetches…'}
          </pre>
        </div>
      );
    };
    return <Demo />;
  },
};

/**
 * **Initial Page + Large Page Size** — Page 10 with 50 rows/page (rows 451–500).
 */
export const LargePageInitialPage: Story = {
  name: '9. Page 10 + 50/page',
  render: () => (
    <div style={{ padding: 20 }}>
      <p style={{ fontFamily: 'sans-serif', fontSize: 13, marginBottom: 12, color: '#525b75' }}>
        50 rows/page, opening on page 10 (rows 451–500). Uses{' '}
        <code>serverSideInitialRowCount: 1000</code> for deep pagination state restoration.
      </p>
      <DataGrid<InvoiceRow>
        columnDefs={columns}
        height={550}
        gridOptions={{
          rowModelType: 'serverSide',
          pagination: true,
          paginationPageSize: 50,
          paginationPageSizeSelector: [25, 50, 100],
          cacheBlockSize: 50,
          maxBlocksInCache: 1,
          serverSideInitialRowCount: 1000,
          serverSideDatasource: { getRows: simulateServerFetch },
          initialState: {
            pagination: { page: 9 },
          },
        }}
      />
    </div>
  ),
};

/**
 * **Request log — one page, one fetch.**
 *
 * Every `getRows` call is logged with its row range. Change the page size and page through the
 * data: the log gets exactly one entry per page view, whatever size is selected.
 *
 * The grid is deliberately given a mismatched `cacheBlockSize: 10` and a restored page size of
 * 20 — the configuration that used to split page 1 into two fetches, logged by the server as
 * "page 1 size 10" and "page 2 size 10". DataGrid now overrides the block size to match the
 * page size, so a single entry appears.
 *
 * `onPageSizeChanged` and `onPageChanged` are wired to the log too, showing that neither fires
 * for the initial restored state.
 */
export const RequestLog: Story = {
  name: '8. Request Log — one page, one fetch',
  render: () => {
    const RequestLogStory = () => {
      const [log, setLog] = useState<string[]>([]);
      const startedAt = useRef(Date.now());

      const append = (entry: string) =>
        setLog((prev) => [...prev, `+${String(Date.now() - startedAt.current).padStart(5, ' ')}ms  ${entry}`]);

      const getRows = (params: IServerSideGetRowsParams) => {
        const start = params.request.startRow ?? 0;
        const end = params.request.endRow ?? 0;
        const size = end - start;
        append(`FETCH  rows ${start}–${end}  (size ${size}, page ${Math.floor(start / (size || 1)) + 1})`);
        simulateServerFetch(params);
      };

      return (
        <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ fontFamily: 'sans-serif', fontSize: 13, margin: 0, color: '#525b75' }}>
            Page through the grid and change the page size. Each page view should add exactly{' '}
            <strong>one</strong> FETCH line. This story passes a deliberately wrong{' '}
            <code>cacheBlockSize: 10</code> alongside a page size of 20 — the old defect
            configuration — to show the override at work.
          </p>

          <DataGrid<InvoiceRow>
            columnDefs={columns}
            height={420}
            onPageSizeChanged={(pageSize) => append(`EVENT  onPageSizeChanged(${pageSize})`)}
            onPageChanged={(page) => append(`EVENT  onPageChanged(${page})  // 0-based`)}
            gridOptions={{
              rowModelType: 'serverSide',
              pagination: true,
              paginationPageSize: 20,
              paginationPageSizeSelector: [10, 20, 50, 100],
              cacheBlockSize: 10,
              serverSideDatasource: { getRows },
            }}
          />

          <div
            data-testid="pagination-request-log"
            style={{
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 12,
              background: '#f5f7fa',
              border: '1px solid #cbd0dd',
              borderRadius: 4,
              padding: 12,
              maxHeight: 220,
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <strong>Request log ({log.filter((l) => l.includes('FETCH')).length} fetches)</strong>
              <button
                type="button"
                data-testid="pagination-request-log-clear"
                onClick={() => setLog([])}
                style={{ fontSize: 12, cursor: 'pointer' }}
              >
                Clear
              </button>
            </div>
            {log.length === 0 ? (
              <div style={{ color: '#8a94ad' }}>No requests yet.</div>
            ) : (
              log.map((entry, i) => (
                <div key={`${entry}-${i}`} data-testid="pagination-request-log-entry">
                  {entry}
                </div>
              ))
            )}
          </div>
        </div>
      );
    };

    return <RequestLogStory />;
  },
};
