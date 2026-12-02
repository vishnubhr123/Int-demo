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
  createdAt: string;
}

const orderData: OrderRow[] = [
  { id: 1, product: 'Widget A', category: 'Hardware', status: 'Shipped', amount: 250, createdAt: '2026-01-05' },
  { id: 2, product: 'Gadget B', category: 'Electronics', status: 'Pending', amount: 890, createdAt: '2026-02-18' },
  { id: 3, product: 'Widget C', category: 'Hardware', status: 'Shipped', amount: 125, createdAt: '2026-03-02' },
  { id: 4, product: 'Service X', category: 'Services', status: 'Cancelled', amount: 3200, createdAt: '2026-03-21' },
  { id: 5, product: 'Gadget D', category: 'Electronics', status: 'Shipped', amount: 670, createdAt: '2026-04-11' },
  { id: 6, product: 'Widget E', category: 'Hardware', status: 'Pending', amount: 440, createdAt: '2026-05-07' },
  { id: 7, product: 'Service Y', category: 'Services', status: 'Shipped', amount: 1500, createdAt: '2026-06-14' },
  { id: 8, product: 'Gadget F', category: 'Electronics', status: 'Cancelled', amount: 320, createdAt: '2026-07-29' },
  { id: 9, product: 'Widget G', category: 'Hardware', status: 'Shipped', amount: 780, createdAt: '2026-08-03' },
  { id: 10, product: 'Service Z', category: 'Services', status: 'Pending', amount: 2100, createdAt: '2026-09-22' },
  { id: 11, product: 'Widget H', category: 'Hardware', status: 'Shipped', amount: 95, createdAt: '2026-10-01' },
  { id: 12, product: 'Gadget I', category: 'Electronics', status: 'Pending', amount: 1340, createdAt: '2026-10-19' },
];

const meta: Meta<DataGridProps<OrderRow>> = {
  title: 'Molecules/DataGrid/Filters AND-OR',
  component: DataGrid,
  parameters: {
    docs: {
      description: {
        component: `
These stories demonstrate **two-condition column filters joined by an AND / OR operator** —
AG Grid's standard multi-condition filter UI.

By default every column filter has a **single condition**. Set the per-column
\`textFilterMaxConditions\` or \`dateFilterMaxConditions\` to \`2\` to unlock a
**second condition** and the **AND / OR radio toggle** between them.

**How to open it:** click the floating filter input (or the header filter button) to open the
filter popup. Fill the first condition, then a second condition input appears with an
**AND / OR** selector above it.

- **AND** — a row matches only when it satisfies *both* conditions.
- **OR** — a row matches when it satisfies *either* condition.

\`\`\`tsx
<DataGrid
  columnDefs={[
    // Text column with an AND/OR two-condition filter
    { field: 'product', columnFilterType: 'text', textFilterMaxConditions: 2,
      textFilterOptions: ['contains', 'startsWith', 'endsWith', 'equals'] },

    // Date column with an AND/OR two-condition filter
    { field: 'createdAt', columnFilterType: 'date', dateFilterMaxConditions: 2,
      dateFilterOptions: ['lessThan', 'greaterThan', 'equals', 'inRange'] },
  ]}
  enableHeaderFilters
/>
\`\`\`

The resulting filter model is a combined condition: AG Grid emits
\`{ operator: 'AND' | 'OR', conditions: [ … ] }\`. See the **With onFilterChanged
Callback** story to inspect the live model.
        `,
      },
    },
  },
};

export default meta;
type Story = StoryObj<DataGridProps<OrderRow>>;

/**
 * **Text filter with AND / OR** — the Product column allows two text conditions.
 *
 * Open the Product filter and enter a first condition (e.g. `contains "Widget"`),
 * then a second condition input with an AND / OR toggle appears
 * (e.g. OR `contains "Gadget"`). Choose OR to match rows satisfying *either*.
 */
export const TextAndOr: Story = {
  name: 'Text Filter (AND / OR)',
  args: {
    rowData: orderData,
    columnDefs: [
      { field: 'id', headerName: 'Order #', width: 90, columnFilterType: 'number' },
      {
        field: 'product',
        headerName: 'Product',
        minWidth: 160,
        columnFilterType: 'text',
        textFilterMaxConditions: 2,
        textFilterOptions: ['contains', 'startsWith', 'endsWith', 'equals'],
      },
      { field: 'category', headerName: 'Category', minWidth: 130 },
      { field: 'status', headerName: 'Status', width: 120 },
      { field: 'amount', headerName: 'Amount', width: 110, columnFilterType: 'number' },
    ] as LPColDef<OrderRow>[],
    height: 500,
    enableHeaderFilters: true,
  },
};

/**
 * **Date filter with AND / OR** — the Created column allows two date conditions.
 *
 * Open the Created filter and set `greaterThan 2026-03-01` AND `lessThan 2026-08-01`
 * to keep rows inside that window, or switch to OR to keep rows outside either bound.
 */
export const DateAndOr: Story = {
  name: 'Date Filter (AND / OR)',
  args: {
    rowData: orderData,
    columnDefs: [
      { field: 'id', headerName: 'Order #', width: 90, columnFilterType: 'number' },
      { field: 'product', headerName: 'Product', minWidth: 160 },
      {
        field: 'createdAt',
        headerName: 'Created',
        minWidth: 150,
        columnFilterType: 'date',
        dateFilterMaxConditions: 2,
        dateFilterOptions: ['lessThan', 'greaterThan', 'equals', 'inRange'],
      },
      { field: 'status', headerName: 'Status', width: 120 },
      { field: 'amount', headerName: 'Amount', width: 110, columnFilterType: 'number' },
    ] as LPColDef<OrderRow>[],
    height: 500,
    enableHeaderFilters: true,
  },
};

/**
 * **Mixed AND / OR filters** — both the Product (text) and Created (date) columns
 * expose two-condition AND / OR filters in the same grid.
 */
export const MixedAndOr: Story = {
  name: 'Text + Date (AND / OR)',
  args: {
    rowData: orderData,
    columnDefs: [
      { field: 'id', headerName: 'Order #', width: 90, columnFilterType: 'number' },
      {
        field: 'product',
        headerName: 'Product',
        minWidth: 160,
        columnFilterType: 'text',
        textFilterMaxConditions: 2,
        textFilterOptions: ['contains', 'startsWith', 'endsWith', 'equals'],
      },
      { field: 'category', headerName: 'Category', minWidth: 130 },
      {
        field: 'createdAt',
        headerName: 'Created',
        minWidth: 150,
        columnFilterType: 'date',
        dateFilterMaxConditions: 2,
        dateFilterOptions: ['lessThan', 'greaterThan', 'equals', 'inRange'],
      },
      { field: 'amount', headerName: 'Amount', width: 110, columnFilterType: 'number' },
    ] as LPColDef<OrderRow>[],
    height: 500,
    enableHeaderFilters: true,
  },
};

/**
 * **AND / OR with Apply & Clear buttons** — the two-condition text filter popup
 * shows native Clear/Apply buttons, so the AND / OR combination is composed first
 * and committed on Apply. Useful for server-side filtering.
 */
export const AndOrWithButtons: Story = {
  name: 'AND / OR with Apply & Clear Buttons',
  args: {
    rowData: orderData,
    columnDefs: [
      { field: 'id', headerName: 'Order #', width: 90, columnFilterType: 'number' },
      {
        field: 'product',
        headerName: 'Product',
        minWidth: 160,
        columnFilterType: 'text',
        textFilterMaxConditions: 2,
        textFilterOptions: ['contains', 'startsWith', 'endsWith', 'equals'],
        filterButtons: ['clear', 'apply'],
      },
      { field: 'category', headerName: 'Category', minWidth: 130 },
      { field: 'status', headerName: 'Status', width: 120 },
      { field: 'amount', headerName: 'Amount', width: 110, columnFilterType: 'number' },
    ] as LPColDef<OrderRow>[],
    height: 500,
    enableHeaderFilters: true,
  },
};

/**
 * **With onFilterChanged Callback** — inspect the combined filter model.
 *
 * Apply a two-condition filter on Product (text) or Created (date). AG Grid emits a
 * combined condition of the shape `{ operator: 'AND' | 'OR', conditions: [ … ] }`,
 * shown live below the grid.
 */
export const AndOrWithCallback: Story = {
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
              {
                field: 'product',
                headerName: 'Product',
                minWidth: 160,
                columnFilterType: 'text',
                textFilterMaxConditions: 2,
                textFilterOptions: ['contains', 'startsWith', 'endsWith', 'equals'],
              },
              {
                field: 'createdAt',
                headerName: 'Created',
                minWidth: 150,
                columnFilterType: 'date',
                dateFilterMaxConditions: 2,
                dateFilterOptions: ['lessThan', 'greaterThan', 'equals', 'inRange'],
              },
              { field: 'amount', headerName: 'Amount', width: 110, columnFilterType: 'number' },
            ] as LPColDef<OrderRow>[]}
            height={400}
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
              : 'Apply a two-condition AND/OR filter on Product or Created to see the combined model here…'}
          </pre>
        </div>
      );
    };
    return <Demo />;
  },
};
