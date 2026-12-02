import type { Meta, StoryObj } from '@storybook/react';
import { fn } from 'storybook/test';
import type { GridOptions, ValueFormatterParams } from 'ag-grid-community';
import { DataGrid } from './DataGrid';
import type { DataGridEmptyStateConfig, LPColDef } from './types';

interface SampleRow {
  id: number;
  record: string;
  status: string;
  owner: string;
  amount: number;
}

/** Same rows and columns as the design-system runtime AG Grid region scenario. */
const ROWS: SampleRow[] = [
  { id: 1, record: 'Operations', status: 'Ready', owner: 'Team A', amount: 4280 },
  { id: 2, record: 'Facilities', status: 'Review', owner: 'Team B', amount: 950.25 },
  { id: 3, record: 'Supplies', status: 'Exception', owner: 'Team C', amount: 12 },
];
const EMPTY_ROWS: SampleRow[] = [];

const formatCurrency = ({ value }: ValueFormatterParams<SampleRow, number>) =>
  typeof value === 'number'
    ? value.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 })
    : '';

const COLUMNS: LPColDef<SampleRow>[] = [
  { field: 'record', headerName: 'Record', width: 150 },
  { field: 'status', headerName: 'Status', width: 130 },
  { field: 'owner', headerName: 'Owner', width: 120 },
  {
    field: 'amount',
    headerName: 'Amount',
    width: 108,
    columnFilterType: 'number',
    type: 'rightAligned',
    valueFormatter: formatCurrency,
  },
];

/** A Record filter that matches none of the rows, applied on first render. */
const NO_MATCH_OPTIONS: Partial<GridOptions<SampleRow>> = {
  initialState: {
    filter: { filterModel: { record: { filterType: 'text', type: 'contains', filter: 'zzz' } } },
  },
};

const GRID_HEIGHT = 246;
const FRAME_STYLE = { padding: 20, width: 554 };

/**
 * # DataGrid — Empty States
 *
 * Design-system grid region states (`grid-region-state`) shown in the grid body. Typography,
 * icon box, action label and panel geometry match the design-system runtime AG Grid region:
 *
 * - **No data** — the dataset has no rows: `box-open` icon, "No records yet".
 * - **No results** — filters removed every row: `magnifying-glass` icon, "No matching results"
 *   and a **Clear Filters** action that clears every column filter.
 * - **Error** — data could not be loaded (`error` prop): a `triangle-exclamation` icon, red
 *   "Unable to load data" title and red border on the white panel, `role="alert"`, and a
 *   text-link-style **Try Again** retry. It takes precedence over the no-data / no-results panels.
 *
 * The header and floating filters stay visible above the panel, and a paginated grid keeps its
 * footer at zero rows (`0 – 0 of 0`, `0 / 0`, pager buttons disabled).
 *
 * Both work with no configuration. Use `emptyState` to override the icon, title, body or action
 * per state (`null` hides a part) and `onEmptyStateAction` to observe actions. Panels use
 * `role="status"` with `aria-live="polite"` and never take focus when they appear.
 */
const meta: Meta<typeof DataGrid<SampleRow>> = {
  title: 'Molecules/DataGrid/Empty State',
  component: DataGrid,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
};

export default meta;
type Story = StoryObj<typeof DataGrid<SampleRow>>;

/** Empty dataset with the design-system defaults (no action). */
export const NoData: Story = {
  render: () => (
    <div style={FRAME_STYLE}>
      <DataGrid<SampleRow> rowData={EMPTY_ROWS} columnDefs={COLUMNS} rowSelection="multiple" height={GRID_HEIGHT} />
    </div>
  ),
};

const createAction = fn();

/** Empty dataset with a creation-guidance action. */
export const NoDataWithAction: Story = {
  render: () => (
    <div style={FRAME_STYLE}>
      <DataGrid<SampleRow>
        rowData={EMPTY_ROWS}
        columnDefs={COLUMNS}
        rowSelection="multiple"
        height={GRID_HEIGHT}
        emptyState={{
          noData: { action: { label: 'Create Record', icon: 'fa-classic fa-solid fa-plus', onClick: createAction } },
        }}
      />
    </div>
  ),
};

const emptyStateAction = fn();

/**
 * A Record filter that matches nothing. The floating filters stay visible; **Clear Filters**
 * clears them and the rows come back.
 */
export const NoResultsClearFilters: Story = {
  render: () => (
    <div style={FRAME_STYLE}>
      <DataGrid<SampleRow>
        rowData={ROWS}
        columnDefs={COLUMNS}
        rowSelection="multiple"
        height={GRID_HEIGHT}
        gridOptions={NO_MATCH_OPTIONS}
        onEmptyStateAction={emptyStateAction}
      />
    </div>
  ),
};

const CUSTOM_EMPTY_STATE: DataGridEmptyStateConfig<SampleRow> = {
  noData: {
    icon: 'inbox',
    title: 'No records to show',
    body: 'Records you create or import appear here.',
    action: { label: 'Import Records', onClick: fn() },
  },
  noResults: {
    icon: 'filter-circle-xmark',
    title: 'Nothing matches these filters',
    body: 'Try a broader search or reset the filters.',
    action: { label: 'Reset Filters', onClick: (api) => api.setFilterModel(null) },
  },
};

/** Every part overridden, for both states (no data on the left, no results on the right). */
export const CustomOverrides: Story = {
  render: () => (
    <div style={{ padding: 20, display: 'grid', gridTemplateColumns: '554px 554px', gap: 20 }}>
      <DataGrid<SampleRow>
        rowData={EMPTY_ROWS}
        columnDefs={COLUMNS}
        rowSelection="multiple"
        height={GRID_HEIGHT}
        emptyState={CUSTOM_EMPTY_STATE}
      />
      <DataGrid<SampleRow>
        rowData={ROWS}
        columnDefs={COLUMNS}
        rowSelection="multiple"
        height={GRID_HEIGHT}
        gridOptions={NO_MATCH_OPTIONS}
        emptyState={CUSTOM_EMPTY_STATE}
      />
    </div>
  ),
};

/** Two flexible columns, as in the design-system native pagination scenario. */
const PAGINATION_COLUMNS: LPColDef<SampleRow>[] = [
  { field: 'record', headerName: 'Record', flex: 1 },
  { field: 'owner', headerName: 'Owner', flex: 1 },
];

const PAGINATION: Partial<GridOptions<SampleRow>> = {
  pagination: true,
  paginationPageSize: 50,
};

/** Empty and paginated: the no-data panel above the zero-row `0 / 0` pagination footer. */
export const WithPagination: Story = {
  render: () => (
    <div style={FRAME_STYLE}>
      <DataGrid<SampleRow> rowData={EMPTY_ROWS} columnDefs={PAGINATION_COLUMNS} height={480} gridOptions={PAGINATION} />
    </div>
  ),
};

/**
 * Data could not be loaded (`error`): the design-system error panel — white surface, red
 * `triangle-exclamation` icon, red "Unable to load data" title and red border, `role="alert"`,
 * and a text-link-style **Try Again** retry. The header and filters stay visible above it.
 */
export const ErrorState: Story = {
  render: () => (
    <div style={FRAME_STYLE}>
      <DataGrid<SampleRow> rowData={ROWS} columnDefs={COLUMNS} rowSelection="multiple" height={GRID_HEIGHT} error />
    </div>
  ),
};

/** The error state with overridden copy and a retry handler. */
export const ErrorStateCustom: Story = {
  render: () => (
    <div style={FRAME_STYLE}>
      <DataGrid<SampleRow>
        rowData={ROWS}
        columnDefs={COLUMNS}
        rowSelection="multiple"
        height={GRID_HEIGHT}
        error={{
          title: 'Unable to load facilities',
          body: 'Check your connection and try again.',
          retry: { label: 'Retry', icon: 'fa-classic fa-solid fa-rotate-right', onClick: fn() },
        }}
      />
    </div>
  ),
};
