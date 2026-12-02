import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import type { GridOptions } from 'ag-grid-community';
import { DataGrid } from './DataGrid';
import type { LPColDef } from './types';

interface SampleRow {
  id: number;
  name: string;
  category: string;
  status: string;
  amount: number;
}

const CATEGORIES = ['Hardware', 'Software', 'Services', 'Supplies'];
const STATUSES = ['Active', 'Pending', 'Draft', 'Closed'];

/** 122 deterministic rows: three pages at the 50-row page size used by these stories. */
const ROWS: SampleRow[] = Array.from({ length: 122 }, (_, i) => ({
  id: i + 1,
  name: `Item ${String(i + 1).padStart(3, '0')}`,
  category: CATEGORIES[i % CATEGORIES.length],
  status: STATUSES[i % STATUSES.length],
  amount: ((i * 7919) % 10000) + 100,
}));

const EMPTY_ROWS: SampleRow[] = [];

const COLUMNS: LPColDef<SampleRow>[] = [
  { field: 'id', headerName: 'ID', maxWidth: 90, columnFilterType: 'number' },
  { field: 'name', headerName: 'Name', minWidth: 160 },
  { field: 'category', headerName: 'Category', minWidth: 140 },
  { field: 'status', headerName: 'Status', minWidth: 120 },
  { field: 'amount', headerName: 'Amount', columnFilterType: 'number', minWidth: 120 },
];

/**
 * Paging behaviour is always set explicitly by the consumer. The footer styling never changes
 * the page size, the page-size choices, or whether a grid is paginated.
 */
const PAGINATION: Partial<GridOptions<SampleRow>> = {
  pagination: true,
  paginationPageSize: 50,
  paginationPageSizeSelector: [25, 50, 100],
};

/**
 * # DataGrid — Pagination Footer
 *
 * AG Grid's native pagination footer, styled to the design-system pagination pattern: a white,
 * full-width band with a top divider; the result range on the left; `Rows per page:`, the
 * size selector, previous/next buttons and a `current / total` indicator on the right.
 *
 * AG Grid still owns paging state, keyboard handling and the rows-per-page list. Consumer
 * `gridOptions.localeText`, `gridOptions.paginationPanels` and `suppressPaginationPanel` always
 * win over the defaults.
 */
const meta: Meta<typeof DataGrid<SampleRow>> = {
  title: 'Molecules/DataGrid/Pagination Footer',
  component: DataGrid,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
};

export default meta;
type Story = StoryObj<typeof DataGrid<SampleRow>>;

/** 122 rows, 50 per page: `Showing 1 – 50 of 122`, `1 / 3`. */
export const Default: Story = {
  render: () => (
    <div style={{ padding: 20 }}>
      <DataGrid<SampleRow> rowData={ROWS} columnDefs={COLUMNS} height={400} gridOptions={PAGINATION} />
    </div>
  ),
};

function EmptyResultsDemo() {
  const [rows, setRows] = useState<SampleRow[]>(EMPTY_ROWS);
  const empty = rows.length === 0;
  return (
    <div style={{ padding: 20 }}>
      <div style={{ marginBottom: 12, fontFamily: 'sans-serif', fontSize: 13 }}>
        <button type="button" data-testid="toggle-rows" onClick={() => setRows(empty ? ROWS : EMPTY_ROWS)}>
          {empty ? 'Load 122 rows' : 'Clear rows'}
        </button>
      </div>
      <DataGrid<SampleRow> rowData={rows} columnDefs={COLUMNS} height={400} gridOptions={PAGINATION} />
    </div>
  );
}

/** Zero results: the indicator reads `0 / 0` (never `1 / 0`) and navigation is disabled. */
export const EmptyResults: Story = {
  render: () => <EmptyResultsDemo />,
};

/** A 320px-wide grid: the controls wrap onto their own lines; the count stays visible. */
export const NarrowWidth: Story = {
  render: () => (
    <div style={{ padding: 20 }}>
      <div data-testid="narrow-host" style={{ width: 320 }}>
        <DataGrid<SampleRow> rowData={ROWS} columnDefs={COLUMNS} height={400} gridOptions={PAGINATION} />
      </div>
    </div>
  ),
};

/**
 * The footer sits on the bottom edge of the viewport. The rows-per-page list opens above its
 * trigger, without adding page height or scrolling anything.
 */
export const BottomEdge: Story = {
  render: () => (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
      <div style={{ flex: '1 1 auto', padding: 20, fontFamily: 'sans-serif', fontSize: 13, color: '#525b75' }}>
        Content above the grid. The grid footer is flush with the bottom of the viewport.
      </div>
      <div style={{ flex: '0 0 auto' }}>
        <DataGrid<SampleRow> rowData={ROWS} columnDefs={COLUMNS} height={360} gridOptions={PAGINATION} />
      </div>
    </div>
  ),
};

const BODY_PORTAL_PAGINATION: Partial<GridOptions<SampleRow>> = {
  ...PAGINATION,
  popupParent: typeof document === 'undefined' ? undefined : document.body,
};

/**
 * Same bottom-edge footer, with `popupParent: document.body` and more page content below the
 * fold. AG Grid measures a body popup against the whole document, so on its own it would open
 * the list below the visible viewport; the list still opens above the trigger.
 */
export const BottomEdgeBodyPortal: Story = {
  render: () => (
    <div>
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
        <div style={{ flex: '1 1 auto', padding: 20, fontFamily: 'sans-serif', fontSize: 13, color: '#525b75' }}>
          Content above the grid. The grid footer is flush with the bottom of the viewport; the page continues below it.
        </div>
        <div style={{ flex: '0 0 auto' }}>
          <DataGrid<SampleRow> rowData={ROWS} columnDefs={COLUMNS} height={360} gridOptions={BODY_PORTAL_PAGINATION} />
        </div>
      </div>
      <div
        data-testid="below-fold"
        style={{ height: 480, padding: 20, fontFamily: 'sans-serif', fontSize: 13, color: '#525b75' }}
      >
        Content below the grid.
      </div>
    </div>
  ),
};

const SHORT_REGION_PAGINATION: Partial<GridOptions<SampleRow>> = {
  pagination: true,
  paginationPageSize: 10,
  paginationPageSizeSelector: [10, 25, 50, 100, 250, 500],
};

/**
 * A short grid with six page-size choices. The list is bounded to the space above its trigger
 * and scrolls instead of covering the footer.
 */
export const ShortRegion: Story = {
  render: () => (
    <div style={{ padding: 20 }}>
      <DataGrid<SampleRow> rowData={ROWS} columnDefs={COLUMNS} height={220} gridOptions={SHORT_REGION_PAGINATION} />
    </div>
  ),
};

const STATIC_INDICATOR_PAGINATION: Partial<GridOptions<SampleRow>> = {
  ...PAGINATION,
  paginationPanels: ['rowSummary', 'pageSize', { type: 'pageSummary', suppressPageInput: true }],
};

/**
 * A consumer `paginationPanels` wins over the default order. Here it keeps the design-system
 * order but asks AG Grid for a read-only page indicator instead of the page-jump input.
 */
export const StaticPageIndicator: Story = {
  render: () => (
    <div style={{ padding: 20 }}>
      <DataGrid<SampleRow> rowData={ROWS} columnDefs={COLUMNS} height={400} gridOptions={STATIC_INDICATOR_PAGINATION} />
    </div>
  ),
};

const RTL_PAGINATION: Partial<GridOptions<SampleRow>> = {
  ...PAGINATION,
  enableRtl: true,
};

/**
 * Right-to-left (`gridOptions.enableRtl: true`): the footer mirrors. The range sits at the inline
 * start (right), the controls at the inline end (left), and the chevrons point along the reading
 * direction, so Next still goes to page 2.
 */
export const RightToLeft: Story = {
  render: () => (
    <div style={{ padding: 20 }}>
      <DataGrid<SampleRow> rowData={ROWS} columnDefs={COLUMNS} height={400} gridOptions={RTL_PAGINATION} />
    </div>
  ),
};

const LOCALIZED_PAGINATION: Partial<GridOptions<SampleRow>> = {
  ...PAGINATION,
  localeText: {
    to: 'a',
    of: 'de',
    page: 'Página',
    pageSizeSelectorLabel: 'Filas por página:',
    ariaPageSizeSelectorLabel: 'Filas por página',
  },
};

/**
 * Localized footer: AG Grid's own words come from `gridOptions.localeText`; the range prefix and
 * page divider come from `paginationLabels`. Translate both together.
 */
export const CustomLabels: Story = {
  render: () => (
    <div style={{ padding: 20 }}>
      <DataGrid<SampleRow>
        rowData={ROWS}
        columnDefs={COLUMNS}
        height={400}
        paginationLabels={{ rangePrefix: 'Mostrando', pageDivider: 'de' }}
        gridOptions={LOCALIZED_PAGINATION}
      />
    </div>
  ),
};
