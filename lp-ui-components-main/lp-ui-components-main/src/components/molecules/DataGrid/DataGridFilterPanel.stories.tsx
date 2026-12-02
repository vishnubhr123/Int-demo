import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { DataGrid } from './DataGrid';
import type { DataGridProps, LPColDef } from './types';

interface OrderRow {
  id: number;
  product: string;
  category: string;
  status: string;
  amount: number;
  region: string;
}

const orderData: OrderRow[] = [
  { id: 1, product: 'Widget A', category: 'Hardware', status: 'Shipped', amount: 250, region: 'North' },
  { id: 2, product: 'Gadget B', category: 'Electronics', status: 'Pending', amount: 890, region: 'South' },
  { id: 3, product: 'Widget C', category: 'Hardware', status: 'Shipped', amount: 125, region: 'East' },
  { id: 4, product: 'Service X', category: 'Services', status: 'Cancelled', amount: 3200, region: 'West' },
  { id: 5, product: 'Gadget D', category: 'Electronics', status: 'Shipped', amount: 670, region: 'North' },
  { id: 6, product: 'Widget E', category: 'Hardware', status: 'Pending', amount: 440, region: 'South' },
  { id: 7, product: 'Service Y', category: 'Services', status: 'Shipped', amount: 1500, region: 'East' },
  { id: 8, product: 'Gadget F', category: 'Electronics', status: 'Cancelled', amount: 320, region: 'West' },
  { id: 9, product: 'Widget G', category: 'Hardware', status: 'Shipped', amount: 780, region: 'North' },
  { id: 10, product: 'Service Z', category: 'Services', status: 'Pending', amount: 2100, region: 'South' },
];

const columns: LPColDef<OrderRow>[] = [
  { field: 'id', headerName: 'Order #', width: 90, columnFilterType: 'number' },
  { field: 'product', headerName: 'Product', minWidth: 140 },
  { field: 'category', headerName: 'Category', minWidth: 120, columnFilterType: 'set', setFilterConfig: { options: [{ value: 'Hardware' }, { value: 'Electronics' }, { value: 'Services' }] } },
  { field: 'status', headerName: 'Status', width: 110, columnFilterType: 'set', setFilterConfig: { options: [{ value: 'Shipped' }, { value: 'Pending' }, { value: 'Cancelled' }] } },
  { field: 'amount', headerName: 'Amount', width: 100, columnFilterType: 'number' },
];

const meta: Meta<DataGridProps<OrderRow>> = {
  title: 'Molecules/DataGrid/Filter Panel (Sidebar)',
  component: DataGrid,
  parameters: {
    docs: {
      description: {
        component: `
The **Filter Panel** adds AG Grid's Filters Tool Panel to the sidebar, giving users a
dedicated panel to view, expand, and manage all column filters in one place.

**Key features:**
- Shows all filterable columns in a collapsible sidebar panel
- Supports "virtual filters" — filters for fields that have NO visible column in the grid
- Works standalone or alongside the Column Panel (both appear as sidebar tabs)

**Virtual Filters** are useful for:
- Date range filters (e.g., "Created After") not shown as a column
- Global/tenant-scoped filters
- Any external filter that doesn't map to a visible column

**How to use:**
\`\`\`tsx
<DataGrid
  filterPanel={true}  // Basic — shows sidebar with all column filters
  filterPanel={{       // Configured — with virtual filters
    virtualFilters: [
      { colId: 'region', headerName: 'Region', columnFilterType: 'set',
        setFilterConfig: { options: [{ value: 'North' }, { value: 'South' }] } }
    ]
  }}
/>
\`\`\`
        `,
      },
    },
  },
};

export default meta;
type Story = StoryObj<DataGridProps<OrderRow>>;

/**
 * Basic Filter Panel — all filterable columns appear in the sidebar.
 * Click the "Filters" tab in the sidebar to expand individual column filters.
 */
export const BasicFilterPanel: Story = {
  args: {
    rowData: orderData,
    columnDefs: columns,
    height: 500,
    filterPanel: true,
    enableHeaderFilters: true,
  },
};

/**
 * Filter Panel + Column Panel — both tabs appear in the sidebar.
 * Users can switch between "Columns" (show/hide) and "Filters" (manage filters).
 */
export const WithColumnPanel: Story = {
  args: {
    rowData: orderData,
    columnDefs: columns,
    height: 500,
    filterPanel: true,
    columnPanel: true,
    enableHeaderFilters: true,
  },
};

/**
 * Virtual Filters — filters for fields that don't have a visible column.
 *
 * The "Region" field is NOT a visible column in the grid, but it appears in the
 * Filters Tool Panel as a set filter. This is useful for external/global filters.
 */
export const VirtualFilters: Story = {
  name: 'Virtual Filters (No Column)',
  args: {
    rowData: orderData,
    columnDefs: [
      { field: 'id', headerName: 'Order #', width: 90, columnFilterType: 'number' },
      { field: 'product', headerName: 'Product', minWidth: 140 },
      { field: 'category', headerName: 'Category', minWidth: 120, columnFilterType: 'set', setFilterConfig: { options: [{ value: 'Hardware' }, { value: 'Electronics' }, { value: 'Services' }] } },
      { field: 'status', headerName: 'Status', width: 110, columnFilterType: 'set', setFilterConfig: { options: [{ value: 'Shipped' }, { value: 'Pending' }, { value: 'Cancelled' }] } },
      { field: 'amount', headerName: 'Amount', width: 100, columnFilterType: 'number' },
    ] as LPColDef<OrderRow>[],
    height: 500,
    filterPanel: {
      hiddenByDefault: false,
      virtualFilters: [
        {
          colId: 'region',
          headerName: 'Region',
          columnFilterType: 'set',
          setFilterConfig: {
            options: [
              { value: 'North' },
              { value: 'South' },
              { value: 'East' },
              { value: 'West' },
            ],
          },
        },
      ],
    },
    enableHeaderFilters: true,
  },
};

/**
 * Multiple Virtual Filters — several external filters that don't correspond
 * to visible columns. Demonstrates date, text, and set filter types in the sidebar.
 */
export const MultipleVirtualFilters: Story = {
  name: 'Multiple Virtual Filters',
  args: {
    rowData: orderData,
    columnDefs: [
      { field: 'id', headerName: 'Order #', width: 90, columnFilterType: 'number' },
      { field: 'product', headerName: 'Product', minWidth: 140 },
      { field: 'amount', headerName: 'Amount', width: 100, columnFilterType: 'number' },
    ] as LPColDef<OrderRow>[],
    height: 500,
    filterPanel: {
      hiddenByDefault: false,
      virtualFilters: [
        {
          colId: 'region',
          headerName: 'Region',
          columnFilterType: 'set',
          setFilterConfig: {
            options: [
              { value: 'North' },
              { value: 'South' },
              { value: 'East' },
              { value: 'West' },
            ],
          },
        },
        {
          colId: 'createdAfter',
          headerName: 'Created After',
          columnFilterType: 'date',
        },
        {
          colId: 'globalSearch',
          headerName: 'Global Search',
          columnFilterType: 'text',
          filterPlaceholder: 'Search all fields…',
        },
      ],
    },
    enableHeaderFilters: true,
  },
};

/**
 * Filter Panel with onFilterChanged — demonstrates how virtual filter values
 * are included in the filter model callback.
 */
export const FilterPanelWithCallback: Story = {
  name: 'With onFilterChanged Callback',
  render: () => {
    const Demo = () => {
      const [filterModel, setFilterModel] = useState<Record<string, unknown>>({});

      return (
        <div style={{ padding: 20 }}>
          <DataGrid<OrderRow>
            rowData={orderData}
            columnDefs={[
              { field: 'id', headerName: 'Order #', width: 90, columnFilterType: 'number' },
              { field: 'product', headerName: 'Product', minWidth: 140 },
              { field: 'category', headerName: 'Category', minWidth: 120, columnFilterType: 'set', setFilterConfig: { options: [{ value: 'Hardware' }, { value: 'Electronics' }, { value: 'Services' }] } },
              { field: 'amount', headerName: 'Amount', width: 100, columnFilterType: 'number' },
            ] as LPColDef<OrderRow>[]}
            height={400}
            filterPanel={{
              hiddenByDefault: false,
              virtualFilters: [
                {
                  colId: 'region',
                  headerName: 'Region',
                  columnFilterType: 'set',
                  setFilterConfig: {
                    options: [
                      { value: 'North' },
                      { value: 'South' },
                      { value: 'East' },
                      { value: 'West' },
                    ],
                  },
                },
              ],
            }}
            enableHeaderFilters={true}
            onFilterChanged={(model) => setFilterModel(model)}
          />
          <pre
            style={{
              marginTop: 12,
              fontSize: 11,
              fontFamily: 'monospace',
              background: '#f8fafc',
              padding: 12,
              borderRadius: 4,
              minHeight: 60,
              overflow: 'auto',
            }}
          >
            {Object.keys(filterModel).length > 0
              ? JSON.stringify(filterModel, null, 2)
              : 'Apply a filter (including the virtual "Region" filter in the sidebar) to see the model here…'}
          </pre>
        </div>
      );
    };
    return <Demo />;
  },
};

/**
 * Filter Panel standalone (no Column Panel) — only the Filters tab in the sidebar.
 */
export const FilterPanelStandalone: Story = {
  args: {
    rowData: orderData,
    columnDefs: columns,
    height: 500,
    filterPanel: {
      position: 'left',
      hiddenByDefault: false,
      panelWidth: 280,
    },
    enableHeaderFilters: true,
  },
};

/**
 * Filter Panel with Apply & Reset buttons — filters are deferred until
 * the user clicks "Apply". The "Reset" button clears all filters at once.
 *
 * This is useful for server-side filtering where you want the user to
 * compose multiple filter conditions before hitting the server.
 */
export const WithApplyResetButtons: Story = {
  name: 'With Apply & Reset Buttons',
  args: {
    rowData: orderData,
    columnDefs: columns,
    height: 500,
    filterPanel: {
      hiddenByDefault: false,
      buttons: ['apply', 'reset'],
    },
    enableHeaderFilters: true,
  },
};

/**
 * Filter Panel with Apply, Reset & Cancel buttons — full deferred-apply workflow.
 *
 * - **Apply** — commits pending filter changes to the grid
 * - **Reset** — clears all filter UIs and removes all active filters
 * - **Cancel** — discards uncommitted changes, restoring filters to their last applied state
 */
export const WithApplyResetCancelButtons: Story = {
  name: 'With Apply, Reset & Cancel Buttons',
  args: {
    rowData: orderData,
    columnDefs: columns,
    height: 500,
    filterPanel: {
      hiddenByDefault: false,
      buttons: ['apply', 'reset', 'cancel'],
    },
    enableHeaderFilters: true,
  },
};

/**
 * Buttons + Virtual Filters — deferred apply with virtual filters that
 * don't have visible columns. All filters (visible and virtual) respect
 * the Apply/Reset/Cancel workflow.
 */
export const ButtonsWithVirtualFilters: Story = {
  name: 'Buttons + Virtual Filters',
  args: {
    rowData: orderData,
    columnDefs: [
      { field: 'id', headerName: 'Order #', width: 90, columnFilterType: 'number' },
      { field: 'product', headerName: 'Product', minWidth: 140 },
      { field: 'category', headerName: 'Category', minWidth: 120, columnFilterType: 'set', setFilterConfig: { options: [{ value: 'Hardware' }, { value: 'Electronics' }, { value: 'Services' }] } },
      { field: 'amount', headerName: 'Amount', width: 100, columnFilterType: 'number' },
    ] as LPColDef<OrderRow>[],
    height: 500,
    filterPanel: {
      hiddenByDefault: false,
      buttons: ['apply', 'reset'],
      virtualFilters: [
        {
          colId: 'region',
          headerName: 'Region',
          columnFilterType: 'set',
          setFilterConfig: {
            options: [
              { value: 'North' },
              { value: 'South' },
              { value: 'East' },
              { value: 'West' },
            ],
          },
        },
        {
          colId: 'createdAfter',
          headerName: 'Created After',
          columnFilterType: 'date',
        },
      ],
    },
    enableHeaderFilters: true,
    onFilterChanged: (filterModel) => {
      console.log('Filter applied:', filterModel);
    },
  },
};


/**
 * Toggle Filter — a simple on/off switch in the sidebar.
 *
 * The "Show Shipped Only" toggle filters rows to show only those with
 * `status === 'Shipped'`. The toggle doesn't have a visible grid column.
 */
export const ToggleFilter: Story = {
  name: 'Toggle Filter (Virtual)',
  args: {
    rowData: orderData,
    columnDefs: [
      { field: 'id', headerName: 'Order #', width: 90, columnFilterType: 'number' },
      { field: 'product', headerName: 'Product', minWidth: 140 },
      { field: 'category', headerName: 'Category', minWidth: 120 },
      { field: 'amount', headerName: 'Amount', width: 100, columnFilterType: 'number' },
    ] as LPColDef<OrderRow>[],
    height: 500,
    filterPanel: {
      hiddenByDefault: false,
      virtualFilters: [
        {
          colId: 'status',
          headerName: 'Show Shipped Only',
          columnFilterType: 'toggle',
          toggleFilterConfig: {
            trueValue: 'Shipped',
            label: 'Shipped orders only',
          },
        },
      ],
    },
    enableHeaderFilters: true,
  },
};

/**
 * Single-Select Filter — a dropdown with one active value at a time.
 *
 * The "Region" single-select filter lets the user pick one region at a time
 * (vs. set filter which allows multiple). No visible column for Region.
 */
export const SingleSelectFilterStory: Story = {
  name: 'Single-Select Filter (Virtual)',
  args: {
    rowData: orderData,
    columnDefs: [
      { field: 'id', headerName: 'Order #', width: 90, columnFilterType: 'number' },
      { field: 'product', headerName: 'Product', minWidth: 140 },
      { field: 'category', headerName: 'Category', minWidth: 120 },
      { field: 'amount', headerName: 'Amount', width: 100, columnFilterType: 'number' },
    ] as LPColDef<OrderRow>[],
    height: 500,
    filterPanel: {
      hiddenByDefault: false,
      virtualFilters: [
        {
          colId: 'region',
          headerName: 'Region',
          columnFilterType: 'singleSelect',
          singleSelectFilterConfig: {
            options: [
              { value: 'North', label: 'North Region' },
              { value: 'South', label: 'South Region' },
              { value: 'East', label: 'East Region' },
              { value: 'West', label: 'West Region' },
            ],
            placeholder: 'Pick a region…',
          },
        },
      ],
    },
    enableHeaderFilters: true,
  },
};

/**
 * Mixed Custom Filters — toggle + single-select + set filter in the same sidebar.
 * Demonstrates all custom filter types working together alongside standard AG Grid filters.
 */
export const MixedCustomFilters: Story = {
  name: 'Toggle + SingleSelect + Set (Mixed)',
  args: {
    rowData: orderData,
    columnDefs: [
      { field: 'id', headerName: 'Order #', width: 90, columnFilterType: 'number' },
      { field: 'product', headerName: 'Product', minWidth: 140 },
      { field: 'category', headerName: 'Category', minWidth: 120, columnFilterType: 'set', setFilterConfig: { options: [{ value: 'Hardware' }, { value: 'Electronics' }, { value: 'Services' }] } },
      { field: 'amount', headerName: 'Amount', width: 100, columnFilterType: 'number' },
    ] as LPColDef<OrderRow>[],
    height: 500,
    filterPanel: {
      hiddenByDefault: false,
      virtualFilters: [
        {
          colId: 'status',
          headerName: 'Show Shipped Only',
          columnFilterType: 'toggle',
          toggleFilterConfig: {
            trueValue: 'Shipped',
            label: 'Shipped orders only',
          },
        },
        {
          colId: 'region',
          headerName: 'Region',
          columnFilterType: 'singleSelect',
          singleSelectFilterConfig: {
            options: [
              { value: 'North' },
              { value: 'South' },
              { value: 'East' },
              { value: 'West' },
            ],
            placeholder: 'All regions',
            allOptionLabel: 'All regions',
          },
        },
      ],
    },
    enableHeaderFilters: true,
    onFilterChanged: (filterModel) => {
      console.log('Filter model:', filterModel);
    },
  },
};

/**
 * Single-Select Filter with a Floating Filter — the dropdown lives on a visible
 * `Region` column as an always-visible floating row beneath the header.
 *
 * The **Region** column shows an inline single-select dropdown directly in the
 * floating-filter row (no need to open the header menu). Selecting a region
 * filters the rows; picking "All regions" clears it. The floating control stays
 * in sync with the parent filter — clearing from the header menu resets the
 * inline dropdown too. Uses `columnFilterType: 'singleSelect'` on a visible
 * column with `enableHeaderFilters: true`.
 */
export const SingleSelectColumnHeader: Story = {
  name: 'Single-Select Floating Filter (Column Header)',
  args: {
    rowData: orderData,
    columnDefs: [
      { field: 'id', headerName: 'Order #', width: 90, columnFilterType: 'number' },
      { field: 'product', headerName: 'Product', minWidth: 140 },
      { field: 'category', headerName: 'Category', minWidth: 120 },
      {
        field: 'region',
        headerName: 'Region',
        minWidth: 140,
        columnFilterType: 'singleSelect',
        singleSelectFilterConfig: {
          options: [
            { value: 'North', label: 'North Region' },
            { value: 'South', label: 'South Region' },
            { value: 'East', label: 'East Region' },
            { value: 'West', label: 'West Region' },
          ],
          placeholder: 'Pick a region…',
          allOptionLabel: 'All regions',
        },
      },
      { field: 'amount', headerName: 'Amount', width: 100, columnFilterType: 'number' },
    ] as LPColDef<OrderRow>[],
    height: 500,
    enableHeaderFilters: true,
    onFilterChanged: (filterModel) => {
      console.log('Filter model:', filterModel);
    },
  },
};

/**
 * Floating Filters dialog (design-system parity, `presentation: 'floating'`). The launcher (funnel,
 * filled while filters are active, plus "Clear all filters") is rendered into `launcherHost`,
 * typically the `Tabs` `activeCompanion`. Filters apply immediately; there is no staged Apply.
 */
export const FloatingFilterPanelStory: Story = {
  name: 'Floating (Launcher + Dialog)',
  render: (args) => {
    const FloatingStory = () => {
      const [host, setHost] = useState<HTMLElement | null>(null);
      return (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <strong>Orders</strong>
            <span ref={setHost} />
          </div>
          <DataGrid<OrderRow>
            {...args}
            columnPanel={{ position: 'right', hiddenByDefault: false }}
            filterPanel={{ presentation: 'floating', launcherHost: host, launcherLabel: 'Orders' }}
          />
        </div>
      );
    };
    return <FloatingStory />;
  },
  args: {
    rowData: orderData,
    columnDefs: columns,
    height: 420,
    enableHeaderFilters: true,
  },
};
