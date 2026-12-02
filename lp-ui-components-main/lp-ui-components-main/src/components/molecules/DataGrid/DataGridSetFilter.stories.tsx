import type { Meta, StoryObj } from '@storybook/react';
import { DataGrid } from './DataGrid';
import type { DataGridProps, LPColDef } from './types';

interface InvoiceRow {
  id: number;
  vendor: string;
  category: string;
  status: string;
  amount: number;
  priority: string;
}

const invoiceData: InvoiceRow[] = [
  { id: 1001, vendor: 'Acme Corp', category: 'Materials', status: 'Approved', amount: 12500, priority: 'High' },
  { id: 1002, vendor: 'TechParts Inc', category: 'Equipment', status: 'Pending', amount: 8700, priority: 'Medium' },
  { id: 1003, vendor: 'Office Plus', category: 'Supplies', status: 'Approved', amount: 340, priority: 'Low' },
  { id: 1004, vendor: 'Acme Corp', category: 'Materials', status: 'Rejected', amount: 5600, priority: 'High' },
  { id: 1005, vendor: 'GreenEnergy Ltd', category: 'Utilities', status: 'Pending', amount: 2100, priority: 'Medium' },
  { id: 1006, vendor: 'TechParts Inc', category: 'Equipment', status: 'Approved', amount: 15300, priority: 'High' },
  { id: 1007, vendor: 'Office Plus', category: 'Supplies', status: 'Approved', amount: 890, priority: 'Low' },
  { id: 1008, vendor: 'FastShip Co', category: 'Logistics', status: 'Pending', amount: 4200, priority: 'Medium' },
  { id: 1009, vendor: 'GreenEnergy Ltd', category: 'Utilities', status: 'Approved', amount: 1800, priority: 'Low' },
  { id: 1010, vendor: 'FastShip Co', category: 'Logistics', status: 'Rejected', amount: 9400, priority: 'High' },
  { id: 1011, vendor: 'Acme Corp', category: 'Materials', status: 'Approved', amount: 7250, priority: 'Medium' },
  { id: 1012, vendor: 'Office Plus', category: 'Supplies', status: 'Pending', amount: 560, priority: 'Low' },
];

// ─── Shared column fragments (eliminates duplication across stories) ─────

const CATEGORY_OPTIONS = [
  { value: 'Materials' },
  { value: 'Equipment' },
  { value: 'Supplies' },
  { value: 'Utilities' },
  { value: 'Logistics' },
];

const STATUS_OPTIONS = [
  { value: 'Approved' },
  { value: 'Pending' },
  { value: 'Rejected' },
];

const PRIORITY_OPTIONS = [
  { value: 'High' },
  { value: 'Medium' },
  { value: 'Low' },
];

const colId: LPColDef<InvoiceRow> = { field: 'id', headerName: 'Invoice #', width: 100, columnFilterType: 'number' };
const colVendor: LPColDef<InvoiceRow> = { field: 'vendor', headerName: 'Vendor', minWidth: 150 };
const colAmount: LPColDef<InvoiceRow> = { field: 'amount', headerName: 'Amount', width: 110, columnFilterType: 'number' };

const colCategory = (overrides?: Partial<LPColDef<InvoiceRow>>): LPColDef<InvoiceRow> => ({
  field: 'category',
  headerName: 'Category',
  minWidth: 130,
  columnFilterType: 'set',
  setFilterConfig: { options: CATEGORY_OPTIONS },
  ...overrides,
});

const colStatus = (overrides?: Partial<LPColDef<InvoiceRow>>): LPColDef<InvoiceRow> => ({
  field: 'status',
  headerName: 'Status',
  width: 120,
  columnFilterType: 'set',
  setFilterConfig: { options: STATUS_OPTIONS },
  ...overrides,
});

const colPriority = (overrides?: Partial<LPColDef<InvoiceRow>>): LPColDef<InvoiceRow> => ({
  field: 'priority',
  headerName: 'Priority',
  width: 110,
  columnFilterType: 'set',
  setFilterConfig: { options: PRIORITY_OPTIONS },
  ...overrides,
});

// ─── Meta ────────────────────────────────────────────────────────────────

const meta: Meta<DataGridProps<InvoiceRow>> = {
  title: 'Molecules/DataGrid/Set Filter (Dropdown)',
  component: DataGrid,
  parameters: {
    docs: {
      description: {
        component: `
Set Filter uses AG Grid Enterprise's \`agSetColumnFilter\` to render a multi-select
checkbox dropdown in the floating filter row. Click the filter icon on any set-filter
column to open the inclusion-model popup.

**How to use:**
1. Set \`columnFilterType: 'set'\` on the column
2. Provide \`setFilterConfig.options\` with the available values
3. Users check values to include → only matching rows remain visible

The filter follows the **inclusion model**: checked values are kept, unchecked values are hidden.
        `,
      },
    },
  },
};

export default meta;
type Story = StoryObj<DataGridProps<InvoiceRow>>;

/**
 * Basic Set Filter — Status and Category columns use set filter dropdowns.
 * Click the filter icon (funnel) in the floating filter row to open the popup.
 */
export const BasicSetFilter: Story = {
  args: {
    rowData: invoiceData,
    columnDefs: [
      colId,
      colVendor,
      colCategory(),
      colStatus({
        setFilterConfig: {
          options: [
            { value: 'Approved', label: 'Approved ✓' },
            { value: 'Pending', label: 'Pending ⏳' },
            { value: 'Rejected', label: 'Rejected ✗' },
          ],
        },
      }),
      colAmount,
      colPriority(),
    ] as LPColDef<InvoiceRow>[],
    height: 450,
  },
};

/**
 * Set Filter with Select All — shows the "(Select All)" checkbox at the top of the list.
 */
export const WithSelectAll: Story = {
  args: {
    rowData: invoiceData,
    columnDefs: [
      colId,
      colVendor,
      colCategory({ setFilterConfig: { options: CATEGORY_OPTIONS, showSelectAll: true, searchPlaceholder: 'Search categories…' } }),
      colStatus({ setFilterConfig: { options: STATUS_OPTIONS, showSelectAll: true } }),
      colAmount,
      { field: 'priority', headerName: 'Priority', width: 110 },
    ] as LPColDef<InvoiceRow>[],
    height: 450,
  },
};

/**
 * Set Filter + Server-Side — filter UI renders but does NOT filter client-side.
 * The `onFilterChanged` callback fires with the set filter model so you can
 * send it to your API.
 */
export const SetFilterServerSide: Story = {
  args: {
    rowData: invoiceData,
    columnDefs: [
      colId,
      colVendor,
      colCategory(),
      colStatus(),
      colAmount,
      { field: 'priority', headerName: 'Priority', width: 110 },
    ] as LPColDef<InvoiceRow>[],
    height: 450,
    onFilterChanged: (filterModel) => {
      console.log('Server-side filter model:', filterModel);
    },
  },
};

/**
 * Mixed filter types — text, number, date, and set filters on the same grid.
 * Demonstrates that set filter columns render the dropdown popup while text
 * columns render the free-text floating filter input.
 */
export const MixedFilterTypes: Story = {
  args: {
    rowData: invoiceData,
    columnDefs: [
      colId,
      { ...colVendor, columnFilterType: 'text', filterPlaceholder: 'Search vendor…', textFilterOptions: ['contains', 'startsWith'] },
      colCategory({ setFilterConfig: { options: CATEGORY_OPTIONS, showSelectAll: true } }),
      colStatus(),
      { field: 'amount', headerName: 'Amount ($)', width: 120, columnFilterType: 'number' },
      colPriority({
        setFilterConfig: {
          options: [
            { value: 'High', label: '🔴 High' },
            { value: 'Medium', label: '🟡 Medium' },
            { value: 'Low', label: '🟢 Low' },
          ],
        },
      }),
    ] as LPColDef<InvoiceRow>[],
    height: 450,
  },
};
