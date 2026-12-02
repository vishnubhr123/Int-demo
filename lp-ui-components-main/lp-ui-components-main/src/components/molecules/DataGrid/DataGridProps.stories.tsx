import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { DataGrid } from './DataGrid';
import type { LPColDef } from './types';
import type { DensityTier } from './theme';
import { Button } from '../../atoms/Button';
import { Icon } from '../../atoms/Icon';
import type { ICellRendererParams } from 'ag-grid-community';

interface SampleRow {
  id: number;
  name: string;
  email: string;
  status: string;
  amount: number;
}

const sampleData: SampleRow[] = [
  { id: 1, name: 'Project Alpha', email: 'alice@acme.com', status: 'Active', amount: 12500 },
  { id: 2, name: 'Project Beta', email: 'bob@acme.com', status: 'Pending', amount: 8200 },
  { id: 3, name: 'Project Gamma', email: 'charlie@acme.com', status: 'Draft', amount: 3400 },
  { id: 4, name: 'Project Delta', email: 'diana@acme.com', status: 'Active', amount: 19800 },
  { id: 5, name: 'Project Epsilon', email: 'eve@acme.com', status: 'Rejected', amount: 500 },
  { id: 6, name: 'Project Zeta', email: 'frank@acme.com', status: 'Pending', amount: 6700 },
];

const baseColumns: LPColDef<SampleRow>[] = [
  { field: 'id', headerName: 'ID', maxWidth: 70, columnFilterType: 'none' },
  { field: 'name', headerName: 'Name', minWidth: 150 },
  { field: 'email', headerName: 'Email', minWidth: 180 },
  { field: 'status', headerName: 'Status', minWidth: 120 },
  { field: 'amount', headerName: 'Amount', columnFilterType: 'number', minWidth: 120 },
];

/**
 * # DataGrid — Props Reference
 *
 * Thin design-system wrapper around AG Grid. For server-side features,
 * use AG Grid's native props via `gridOptions`.
 */
const meta: Meta<typeof DataGrid<SampleRow>> = {
  title: 'Molecules/DataGrid/Props Reference',
  component: DataGrid,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
};

export default meta;
type Story = StoryObj<typeof DataGrid<SampleRow>>;

// ─── Basic ────────────────────────────────────────────────────────────────

export const BasicMinimal: Story = {
  name: '1. Basic — Minimal',
  args: { rowData: sampleData, columnDefs: baseColumns, height: 300 },
};

// ─── Density ──────────────────────────────────────────────────────────────

export const DensityTiers: Story = {
  name: '2. Density — All Tiers',
  render: () => {
    const Demo = () => {
      const [density, setDensity] = useState<DensityTier>('standard');
      return (
        <div style={{ padding: 20 }}>
          <div style={{ marginBottom: 12, fontFamily: 'sans-serif', fontSize: 13 }}>
            {(['comfortable', 'standard', 'compact', 'ultra-compact'] as const).map((d) => (
              <button key={d} onClick={() => setDensity(d)} style={{ marginRight: 8, fontWeight: density === d ? 700 : 400 }}>
                {d}
              </button>
            ))}
          </div>
          <DataGrid<SampleRow> rowData={sampleData} columnDefs={baseColumns} height={350} density={density} />
        </div>
      );
    };
    return <Demo />;
  },
};

// ─── Client-Side Pagination ───────────────────────────────────────────────

export const ClientSidePagination: Story = {
  name: '3. Client-Side Pagination',
  render: () => (
    <div style={{ padding: 20 }}>
      <DataGrid<SampleRow>
        rowData={sampleData}
        columnDefs={baseColumns}
        height={400}
        gridOptions={{
          pagination: true,
          paginationPageSize: 3,
          paginationPageSizeSelector: [3, 5, 10],
        }}
      />
    </div>
  ),
};

// ─── Filters ──────────────────────────────────────────────────────────────

export const FloatingFilters: Story = {
  name: '4. Floating Filters',
  args: {
    rowData: sampleData,
    columnDefs: [
      { field: 'id', headerName: 'ID', maxWidth: 70, columnFilterType: 'none' },
      { field: 'name', headerName: 'Name', filterPlaceholder: 'Filter name…' },
      { field: 'email', headerName: 'Email' },
      { field: 'status', headerName: 'Status' },
      { field: 'amount', headerName: 'Amount', columnFilterType: 'number' },
    ] as LPColDef<SampleRow>[],
    height: 350,
  },
};

// ─── Sorting ──────────────────────────────────────────────────────────────

export const Sorting: Story = {
  name: '5. Sorting',
  args: {
    rowData: sampleData,
    columnDefs: [
      { field: 'id', headerName: 'ID', maxWidth: 70 },
      { field: 'name', headerName: 'Name', sortable: true, minWidth: 150 },
      { field: 'email', headerName: 'Email', sortable: true },
      { field: 'status', headerName: 'Status', sortable: true },
      { field: 'amount', headerName: 'Amount', sortable: true, columnFilterType: 'number' },
    ] as LPColDef<SampleRow>[],
    height: 300,
    enableHeaderFilters: false,
    onSortChanged: (sortModel) => console.log('Sort:', sortModel),
  },
};

// ─── Row Selection ────────────────────────────────────────────────────────

export const RowSelection: Story = {
  name: '6. Row Selection',
  args: {
    rowData: sampleData,
    columnDefs: baseColumns,
    height: 300,
    rowSelection: 'multiple',
    onRowSelected: (rows) => console.log('Selected:', rows.length),
    enableHeaderFilters: false,
  },
};

// ─── Custom Renderer ──────────────────────────────────────────────────────

const ActionsCellRenderer = (params: ICellRendererParams<SampleRow>) => {
  if (!params.data) return null;
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <Button size="sm" variant="secondary" onClick={() => alert(`Edit ${params.data!.name}`)}>Edit</Button>
    </span>
  );
};

export const CustomRenderer: Story = {
  name: '7. Custom Cell Renderer',
  render: () => (
    <DataGrid<SampleRow>
      rowData={sampleData}
      columnDefs={[
        { field: 'id', headerName: 'ID', maxWidth: 70 },
        { field: 'name', headerName: 'Name', minWidth: 150 },
        { field: 'status', headerName: 'Status' },
        { headerName: 'Actions', width: 120, columnFilterType: 'none', cellRenderer: ActionsCellRenderer },
      ] as LPColDef<SampleRow>[]}
      height={300}
      enableHeaderFilters={false}
    />
  ),
};

// ─── Link Column ──────────────────────────────────────────────────────────
interface LinkRow {
  id: number;
  name: string;
  website: string | null;
  email: string;
}

const linkData: LinkRow[] = [
  { id: 1, name: 'Project Alpha', website: 'https://example.com/alpha', email: 'alice@acme.com' },
  { id: 2, name: 'Project Beta', website: 'https://example.com/beta', email: 'bob@acme.com' },
  { id: 3, name: 'Project Gamma', website: null, email: 'charlie@acme.com' },
  { id: 4, name: 'Project Delta', website: 'javascript:alert(1)', email: 'diana@acme.com' },
];

/**
 * `type: 'link'` renders cells as links. It is a regular AG Grid column type (`colDef.type`),
 * so sorting, filtering, the floating filter, export and copy all work on the cell value just
 * like the other columns, and it combines with other types (`type: ['link', 'rightAligned']`).
 *
 * - **Name** — URL from a template (`/projects/{id}`), SPA-style `onClick` with `preventDefault()`
 * - **Website** — the cell value is the URL; opens in a new tab. Gamma (empty) and Delta (unsafe
 *   `javascript:` URL) render as plain text.
 * - **Email** — `mailto:` link built with an `href` function
 * - **Details** — static label with a URL from another field
 * - **Custom Content** — `linkConfig.renderContent` puts an icon + text inside the link; URL, target
 *   and click handling are unchanged
 *
 * The column header menu is the governed LP menu (`enableColumnMenu` + `columnMenuActions`):
 * Choose columns, pinning, auto-size, Row Size and the reset commands.
 *
 * Clicking a link does not trigger row click or row selection. Links are reachable with Tab;
 * on grids with cell keyboard navigation, press Enter on a focused link cell instead.
 */
export const LinkColumn: Story = {
  name: '7b. Link Column',
  render: () => {
    const [lastClicked, setLastClicked] = useState<string>('—');
    const [lastRow, setLastRow] = useState<string>('—');
    const columns: LPColDef<LinkRow>[] = [
      { field: 'id', headerName: 'ID', maxWidth: 70, columnFilterType: 'none' },
      {
        field: 'name',
        headerName: 'Name',
        minWidth: 160,
        type: 'link',
        linkConfig: {
          href: '/projects/{id}',
          onClick: ({ data, event }) => {
            event.preventDefault();
            setLastClicked(data?.name ?? '');
          },
        },
      },
      { field: 'website', headerName: 'Website', minWidth: 220, type: 'link', linkConfig: { target: '_blank' } },
      {
        field: 'email',
        headerName: 'Email',
        minWidth: 180,
        type: 'link',
        linkConfig: { href: ({ value }) => (value ? `mailto:${String(value)}` : undefined) },
      },
      {
        colId: 'details',
        headerName: 'Details',
        width: 110,
        columnFilterType: 'none',
        sortable: false,
        type: 'link',
        linkConfig: { hrefField: 'website', label: 'View', target: '_blank' },
      },
      {
        colId: 'open',
        headerName: 'Custom Content',
        width: 170,
        columnFilterType: 'none',
        sortable: false,
        type: 'link',
        valueGetter: ({ data }) => data?.name,
        linkConfig: {
          hrefField: 'website',
          target: '_blank',
          renderContent: ({ label }) => (
            <span>
              <Icon name="link" size="sm" /> {label}
            </span>
          ),
        },
      },
    ];
    return (
      <div>
        <p style={{ fontFamily: 'sans-serif', fontSize: 13 }} data-testid="link-last-clicked">
          Last Name link clicked: {lastClicked} · Last row clicked: {lastRow}
        </p>
        <DataGrid<LinkRow>
          rowData={linkData}
          columnDefs={columns}
          height={260}
          rowSelection="multiple"
          onRowClicked={(row) => setLastRow(row.name)}
          enableColumnMenu
          columnMenuActions
        />
      </div>
    );
  },
};

// ─── Border Radius ────────────────────────────────────────────────────────

export const CardStyle: Story = {
  name: '8. Card Style (border radius)',
  args: {
    rowData: sampleData.slice(0, 4),
    columnDefs: baseColumns,
    height: 250,
    borderRadius: 6,
    enableHeaderFilters: false,
  },
};

// ─── Row Styling ──────────────────────────────────────────────────────────

export const RowStyling: Story = {
  name: '9. Row Styling — getRowStyle',
  args: {
    rowData: sampleData,
    columnDefs: baseColumns,
    height: 300,
    enableHeaderFilters: false,
    getRowStyle: (params) => {
      if (!params.data) return undefined;
      if ((params.data as SampleRow).amount > 10000) {
        return { backgroundColor: '#ecfdf3', borderLeft: '3px solid #16a34a' };
      }
      if ((params.data as SampleRow).status === 'Rejected') {
        return { backgroundColor: '#fef3f2', borderLeft: '3px solid #dc2626' };
      }
      return undefined;
    },
  },
};

// ─── Events ───────────────────────────────────────────────────────────────

export const EventCallbacks: Story = {
  name: '10. Events — All Callbacks',
  render: () => {
    const Demo = () => {
      const [log, setLog] = useState<string[]>([]);
      const addLog = (msg: string) => setLog((prev) => [...prev.slice(-4), msg]);
      return (
        <div style={{ padding: 20 }}>
          <DataGrid<SampleRow>
            rowData={sampleData}
            columnDefs={baseColumns}
            height={280}
            rowSelection="single"
            onRowClicked={(row) => addLog(`Row clicked: ${row.name}`)}
            onCellClicked={(field, value) => addLog(`Cell [${field}]: ${value}`)}
            onRowSelected={(rows) => addLog(`Selected: ${rows.length} row(s)`)}
            enableHeaderFilters={false}
          />
          <pre style={{ marginTop: 12, fontSize: 11, fontFamily: 'monospace', background: '#f8fafc', padding: 8, borderRadius: 4 }}>
            {log.join('\n') || 'Click rows or cells to see events…'}
          </pre>
        </div>
      );
    };
    return <Demo />;
  },
};
