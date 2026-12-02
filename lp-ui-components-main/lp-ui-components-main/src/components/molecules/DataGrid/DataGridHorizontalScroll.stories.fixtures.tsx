/**
 * Shared fixtures for the DataGrid horizontal-scroll stories.
 *
 * Imported by `DataGridHorizontalScroll.stories.tsx` (the demo stories) and
 * `DataGridHorizontalScroll.interactions.stories.tsx` (the interaction tests), so both render the
 * exact same grids. This is not a stories file: the `.stories.fixtures.tsx` name keeps it out of the
 * Storybook stories glob and, through `tsconfig.build.json`'s `src/**\/*.stories.*` exclude, out of
 * the published type declarations.
 */
import { useState } from 'react';
import type { GridOptions, ValueFormatterParams } from 'ag-grid-community';
import { fn } from 'storybook/test';
import { DataGrid } from './DataGrid';
import type { DataGridHorizontalScrubberConfig, DataGridRowActionsConfig, LPColDef } from './types';

export interface ScrollRow {
  id: string;
  record: string;
  status: string;
  owner: string;
  amount: number;
}

/** Same rows as the design-system runtime AG Grid region (horizontal scroll contract). */
const CONTRACT_ROWS: ScrollRow[] = [
  { id: 'operations', record: 'Operations', status: 'Ready', owner: 'Team A', amount: 4280 },
  { id: 'facilities', record: 'Facilities', status: 'Review', owner: 'Team B', amount: 950.25 },
  { id: 'supplies', record: 'Supplies', status: 'Exception', owner: 'Team C', amount: 12 },
];

/** Pinned-bottom entry and summary rows of the design-system pinned-rows contract. */
const PINNED_ROWS: ScrollRow[] = [
  { id: 'entry-row', record: 'Add line item', status: 'Ready', owner: 'Unassigned', amount: 0 },
  { id: 'subtotal-row', record: 'Subtotal', status: 'Ready', owner: '', amount: 5242.25 },
];
const NO_ROWS: ScrollRow[] = [];

const STATUSES = ['Ready', 'Review', 'Exception', 'Draft'];
const OWNERS = ['Team A', 'Team B', 'Team C', 'Team D'];

/** 60 deterministic rows: three pages at 25 rows per page. */
const PAGED_ROWS: ScrollRow[] = Array.from({ length: 60 }, (_, i) => ({
  id: `record-${i + 1}`,
  record: `Record ${String(i + 1).padStart(2, '0')}`,
  status: STATUSES[i % STATUSES.length],
  owner: OWNERS[i % OWNERS.length],
  amount: ((i * 7919) % 10000) + 100,
}));

const formatCurrency = ({ value }: ValueFormatterParams<ScrollRow, number>) =>
  typeof value === 'number'
    ? value.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 })
    : '';

const amountColumn = (width: number): LPColDef<ScrollRow> => ({
  field: 'amount',
  headerName: 'Amount',
  width,
  columnFilterType: 'number',
  type: 'rightAligned',
  valueFormatter: formatCurrency,
});

/** The design-system contract columns: 150 / 130 / 120 / 108px. */
const CONTRACT_COLUMNS: LPColDef<ScrollRow>[] = [
  { field: 'record', headerName: 'Record', width: 150 },
  { field: 'status', headerName: 'Status', width: 130 },
  { field: 'owner', headerName: 'Owner', width: 120 },
  amountColumn(108),
];

/** The design-system generic pinned-rows grid columns: 240 / 200 / 200 / 160px. */
const WIDE_COLUMNS: LPColDef<ScrollRow>[] = [
  { field: 'record', headerName: 'Record', width: 240 },
  { field: 'status', headerName: 'Status', width: 200 },
  { field: 'owner', headerName: 'Owner', width: 200 },
  amountColumn(160),
];

/** Columns that share the available width, so nothing overflows. */
const FLEX_COLUMNS: LPColDef<ScrollRow>[] = [
  { field: 'record', headerName: 'Record', flex: 1 },
  { field: 'status', headerName: 'Status', flex: 1 },
  { field: 'owner', headerName: 'Owner', flex: 1 },
  {
    field: 'amount',
    headerName: 'Amount',
    flex: 1,
    columnFilterType: 'number',
    type: 'rightAligned',
    valueFormatter: formatCurrency,
  },
];

/** Wide columns ending in a set-filter column, for the popup-layering story. */
const LAYERING_COLUMNS: LPColDef<ScrollRow>[] = [
  { field: 'record', headerName: 'Record', width: 180 },
  { field: 'owner', headerName: 'Owner', width: 140 },
  amountColumn(140),
  {
    field: 'status',
    headerName: 'Status',
    width: 180,
    columnFilterType: 'set',
    setFilterConfig: { options: STATUSES.map((value) => ({ value })) },
  },
];

const PAGINATION_25: Partial<GridOptions<ScrollRow>> = {
  pagination: true,
  paginationPageSize: 25,
  paginationPageSizeSelector: [10, 25, 50],
};

const ROW_ACTIONS: DataGridRowActionsConfig<ScrollRow> = {
  items: [
    { id: 'view', label: 'View', icon: 'eye', onSelect: fn() },
    { id: 'archive', label: 'Archive', icon: 'box-archive', destructive: true, onSelect: fn() },
  ],
  getRowLabel: (row) => row.record,
};

/** Translated scrubber text used by the custom-labels stories. */
export const CUSTOM_LABELS = {
  ariaLabel: 'Desplazar la tabla horizontalmente',
  ariaValueText: (percent: number) => `${percent} % desplazado`,
} satisfies DataGridHorizontalScrubberConfig;

const getRowId = ({ data }: { data: ScrollRow }) => data.id;

// ─── Story renders ───────────────────────────────────────────────────────────

/** The design-system horizontal scroll contract grid: 390×246, compact, multi-select, governed column menu. */
export function ScrubberContractDemo() {
  return (
    <DataGrid<ScrollRow>
      rowData={CONTRACT_ROWS}
      columnDefs={CONTRACT_COLUMNS}
      getRowId={getRowId}
      width={390}
      height={246}
      minHeight={246}
      rowSelection="multiple"
      density="compact"
      enableColumnMenu
      columnMenuActions
    />
  );
}

/** A 390×246 grid with pinned-bottom entry and summary rows, plus a button that toggles them. */
export function PinnedBottomRowsDemo() {
  const [pinned, setPinned] = useState(true);
  return (
    <div style={{ display: 'grid', gap: 12, justifyItems: 'start' }}>
      <button type="button" aria-pressed={pinned} onClick={() => setPinned((current) => !current)}>
        Toggle pinned rows
      </button>
      <div data-testid="pinned-host">
        <DataGrid<ScrollRow>
          rowData={CONTRACT_ROWS}
          pinnedBottomRowData={pinned ? PINNED_ROWS : NO_ROWS}
          columnDefs={WIDE_COLUMNS}
          getRowId={getRowId}
          width={390}
          height={246}
          minHeight={246}
        />
      </div>
    </div>
  );
}

/** A narrow 320px paginated grid with a governed column menu, a set filter and row actions. */
export function NarrowGridPopupLayeringDemo() {
  return (
    <DataGrid<ScrollRow>
      rowData={PAGED_ROWS}
      columnDefs={LAYERING_COLUMNS}
      getRowId={getRowId}
      width={320}
      height={380}
      enableColumnMenu
      columnMenuActions
      rowActions={ROW_ACTIONS}
      gridOptions={PAGINATION_25}
    />
  );
}

/** Two independent overflowing grids (`scroll-grid-a`, `scroll-grid-b`) with the governed column menu. */
export function IndependentGridsDemo() {
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      {(['scroll-grid-a', 'scroll-grid-b'] as const).map((gridId) => (
        <div key={gridId} data-testid={gridId}>
          <DataGrid<ScrollRow>
            id={gridId}
            rowData={CONTRACT_ROWS}
            columnDefs={WIDE_COLUMNS}
            getRowId={getRowId}
            width={390}
            height={246}
            enableColumnMenu
            columnMenuActions
          />
        </div>
      ))}
    </div>
  );
}

/** A paginated 480×360 grid with wide columns, 25 rows per page. */
export function PaginationFooterDemo() {
  return (
    <DataGrid<ScrollRow>
      rowData={PAGED_ROWS}
      columnDefs={WIDE_COLUMNS}
      getRowId={getRowId}
      width={480}
      height={360}
      gridOptions={PAGINATION_25}
    />
  );
}

/** Flex columns that fit the available width, so nothing overflows. */
export function NoOverflowDemo() {
  return <DataGrid<ScrollRow> rowData={CONTRACT_ROWS} columnDefs={FLEX_COLUMNS} getRowId={getRowId} height={246} />;
}

/** An overflowing 390×246 grid with `horizontalScrubber={false}`. */
export function OptOutDemo() {
  return (
    <DataGrid<ScrollRow>
      rowData={CONTRACT_ROWS}
      columnDefs={WIDE_COLUMNS}
      getRowId={getRowId}
      width={390}
      height={246}
      horizontalScrubber={false}
    />
  );
}

/** An overflowing 390×246 grid with translated scrubber text (`CUSTOM_LABELS`). */
export function CustomLabelsDemo() {
  return (
    <DataGrid<ScrollRow>
      rowData={CONTRACT_ROWS}
      columnDefs={WIDE_COLUMNS}
      getRowId={getRowId}
      width={390}
      height={246}
      horizontalScrubber={CUSTOM_LABELS}
    />
  );
}
