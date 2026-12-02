import type { Meta, StoryObj } from '@storybook/react';
import { DataGrid } from './DataGrid';
import type { LPColDef, DataGridRowActionsConfig } from './types';

// ─── Data ─────────────────────────────────────────────────────────────────

interface FacilityRow {
  id: number;
  name: string;
  facilityCode: string;
  portfolio: string;
  bedCount: number | null;
}

const sampleData: FacilityRow[] = [
  { id: 1, name: 'Eagle Ridge', facilityCode: 'AL-ERI-001', portfolio: 'Cypress Care Group', bedCount: 57 },
  { id: 2, name: 'Dayspring', facilityCode: 'AL-DAY-005', portfolio: 'Meridian Senior Living', bedCount: null },
  { id: 3, name: 'Renshaw', facilityCode: 'AL-REN-003', portfolio: 'Cypress Care Group', bedCount: 97 },
  { id: 4, name: 'Renshaw North', facilityCode: 'AL-REN-004', portfolio: 'Cypress Care Group', bedCount: 78 },
  { id: 5, name: 'Province', facilityCode: 'AL-PRO-006', portfolio: 'Meridian Senior Living', bedCount: 43 },
  { id: 6, name: 'Tucker', facilityCode: 'AL-TUC-007', portfolio: 'Meridian Senior Living', bedCount: 67 },
  { id: 7, name: 'Akron', facilityCode: 'AL-AKR-008', portfolio: 'Cypress Care Group', bedCount: 42 },
];

const columns: LPColDef<FacilityRow>[] = [
  { field: 'name', headerName: 'Facility', minWidth: 180 },
  { field: 'bedCount', headerName: 'Bed Count', columnFilterType: 'number', width: 130 },
  { field: 'facilityCode', headerName: 'Facility Code', minWidth: 160 },
  { field: 'portfolio', headerName: 'Portfolio', minWidth: 200 },
];

// ─── Meta ─────────────────────────────────────────────────────────────────

const meta: Meta = {
  title: 'Molecules/DataGrid/Row Actions',
  parameters: { layout: 'fullscreen' },
};

export default meta;
type Story = StoryObj;

// ─── Stories ────────────────────────────────────────────────────────────────

/**
 * **FR-08 — Edit via callback (Hybrent style).** The `rowActions` prop appends a
 * pinned-right 3-dot (⋮) menu to every row. The Edit item runs an `onSelect`
 * callback with the row's data — matching Hybrent's existing editor-open behavior.
 *
 * Check the browser console for the action log on click.
 */
export const EditViaCallback: Story = {
  name: '1. Edit via callback (Hybrent)',
  render: () => {
    const rowActions: DataGridRowActionsConfig<FacilityRow> = {
      getRowLabel: (row) => row.facilityCode,
      items: [
        {
          id: 'edit',
          label: 'Edit',
          // eslint-disable-next-line no-console
          onSelect: (row) => console.log('[Edit] open facility editor for', row.facilityCode),
        },
      ],
    };

    return (
      <div style={{ padding: 20, height: 480 }}>
        <DataGrid<FacilityRow>
          rowData={sampleData}
          columnDefs={columns}
          rowActions={rowActions}
          enableColumnMenu
          columnMenuActions
          height={440}
          getRowId={(params) => String(params.data.id)}
        />
      </div>
    );
  },
};

/**
 * **FR-08 — Edit via href (OnCare style).** The Edit item supplies `getHref`, so it
 * renders as a real anchor — right-click, open-in-new-tab, and middle-click all work.
 * The parent app owns the URL shape; the grid only renders the link.
 */
export const EditViaHref: Story = {
  name: '2. Edit via href (OnCare)',
  render: () => {
    const rowActions: DataGridRowActionsConfig<FacilityRow> = {
      getRowLabel: (row) => row.facilityCode,
      // No `icon` → label-only item. `itemHeight` makes each row taller — both are
      // controlled entirely by the parent app.
      itemHeight: 45,
      items: [
        {
          id: 'edit',
          label: 'Edit',
          getHref: (row) => `#/facilities/${row.id}/edit`,
        },
      ],
    };

    return (
      <div style={{ padding: 20, height: 480 }}>
        <DataGrid<FacilityRow>
          rowData={sampleData}
          columnDefs={columns}
          rowActions={rowActions}
          enableColumnMenu
          columnMenuActions
          height={440}
          getRowId={(params) => String(params.data.id)}
        />
      </div>
    );
  },
};

/**
 * **Multiple actions, per-row gating.** The menu can list several actions. `hidden`
 * and `disabled` predicates receive the row data, so a destructive action can be
 * withheld per row. Permission gating lives in the parent — here the Delete item is
 * hidden for facilities with no bed count as an illustration.
 */
export const MultipleActions: Story = {
  name: '3. Multiple actions + per-row gating',
  render: () => {
    const rowActions: DataGridRowActionsConfig<FacilityRow> = {
      getRowLabel: (row) => row.facilityCode,
      items: [
        { id: 'edit', label: 'Edit', icon: 'pen-to-square', getHref: (row) => `#/facilities/${row.id}/edit` },
        // eslint-disable-next-line no-console
        { id: 'view', label: 'View details', icon: 'eye', onSelect: (row) => console.log('[View]', row.facilityCode) },
        {
          id: 'delete',
          label: 'Delete',
          icon: 'trash-can',
          destructive: true,
          hidden: (row) => row.bedCount == null,
          // eslint-disable-next-line no-console
          onSelect: (row) => console.log('[Delete]', row.facilityCode),
        },
      ],
    };

    return (
      <div style={{ padding: 20, height: 480 }}>
        <DataGrid<FacilityRow>
          rowData={sampleData}
          columnDefs={columns}
          rowActions={rowActions}
          enableColumnMenu
          columnMenuActions
          height={440}
          rowSelection="multiple"
          getRowId={(params) => String(params.data.id)}
        />
      </div>
    );
  },
};

/**
 * **No row actions (default).** Without the `rowActions` prop the grid has no actions
 * column — proving the feature is strictly opt-in and leaves existing grids unchanged
 * (FR-08.2).
 */
export const NoRowActions: Story = {
  name: '4. No row actions (opt-in off)',
  render: () => (
    <div style={{ padding: 20, height: 480 }}>
      <DataGrid<FacilityRow>
        rowData={sampleData}
        columnDefs={columns}
        height={440}
        getRowId={(params) => String(params.data.id)}
      />
    </div>
  ),
};

/**
 * **Reproduces a Hybrent-like layout** — the numeric **Bed Count** column (right-aligned)
 * sits immediately before the actions column, and some rows have a `null` bed count.
 * Use this to verify the ⋮ trigger stays centered in its own column regardless of the
 * numeric column's right-alignment or empty values.
 */
export const NumberColumnBeforeActions: Story = {
  name: '5. Number column before actions (Hybrent-like)',
  render: () => {
    const hybrentColumns: LPColDef<FacilityRow>[] = [
      { field: 'name', headerName: 'Facility', minWidth: 180 },
      { field: 'facilityCode', headerName: 'Facility Code', minWidth: 160 },
      { field: 'portfolio', headerName: 'Portfolio', minWidth: 200 },
      // Numeric column right before the actions column — this is the case under test.
      { field: 'bedCount', headerName: 'Bed Count', columnFilterType: 'number', width: 130 },
    ];

    const rowActions: DataGridRowActionsConfig<FacilityRow> = {
      getRowLabel: (row) => row.facilityCode,
      items: [
        { id: 'edit', label: 'Edit', getHref: (row) => `#/facilities/${row.id}/edit` },
        // eslint-disable-next-line no-console
        { id: 'buildings', label: 'Manage Buildings', onSelect: (row) => console.log('[Buildings]', row.facilityCode) },
      ],
    };

    return (
      <div style={{ padding: 20, height: 480 }}>
        <DataGrid<FacilityRow>
          rowData={sampleData}
          columnDefs={hybrentColumns}
          rowActions={rowActions}
          enableColumnMenu
          columnMenuActions
          height={440}
          getRowId={(params) => String(params.data.id)}
        />
      </div>
    );
  },
};
