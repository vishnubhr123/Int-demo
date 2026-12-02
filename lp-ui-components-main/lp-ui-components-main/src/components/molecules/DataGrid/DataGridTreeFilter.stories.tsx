import type { Meta, StoryObj } from '@storybook/react';
import { DataGrid } from './DataGrid';
import { flattenTreeData } from './treeFilterUtils';
import type { DataGridProps, LPColDef, TreeFilterNode } from './types';

interface InventoryRow {
  id: number;
  item: string;
  inventory: string;
  qoh: number;
  vendor: string;
  facility: string;
}

// ─── Sample data — items stored in a hierarchical inventory structure ────

const inventoryData: InventoryRow[] = [
  { id: 1, item: 'Surgical Gloves (Box)', inventory: 'Shelf A', qoh: 120, vendor: 'MedSupply Co', facility: 'Main Hospital' },
  { id: 2, item: 'IV Tubing Set', inventory: 'Shelf B', qoh: 45, vendor: 'TechMed Inc', facility: 'Main Hospital' },
  { id: 3, item: 'Gauze Pads 4x4', inventory: 'Shelf A', qoh: 200, vendor: 'MedSupply Co', facility: 'Main Hospital' },
  { id: 4, item: 'Syringes 10mL', inventory: 'Bay 1', qoh: 500, vendor: 'NeedlePro', facility: 'West Clinic' },
  { id: 5, item: 'Bandage Rolls', inventory: 'Bay 2', qoh: 80, vendor: 'MedSupply Co', facility: 'West Clinic' },
  { id: 6, item: 'Catheter Kit', inventory: 'Bay 1', qoh: 30, vendor: 'TechMed Inc', facility: 'West Clinic' },
  { id: 7, item: 'Alcohol Swabs', inventory: 'Bin 1', qoh: 1000, vendor: 'CleanCare Ltd', facility: 'Main Hospital' },
  { id: 8, item: 'Sterile Drapes', inventory: 'Bin 2', qoh: 60, vendor: 'MedSupply Co', facility: 'Main Hospital' },
  { id: 9, item: 'Suture Kit 3-0', inventory: 'Cold Storage', qoh: 25, vendor: 'SurgEquip', facility: 'East Wing' },
  { id: 10, item: 'Saline 500mL', inventory: 'Cold Storage', qoh: 150, vendor: 'FluidTech', facility: 'East Wing' },
  { id: 11, item: 'Oxygen Mask', inventory: 'Emergency Cart', qoh: 40, vendor: 'AirMed', facility: 'East Wing' },
  { id: 12, item: 'Defibrillator Pads', inventory: 'Emergency Cart', qoh: 10, vendor: 'CardioTech', facility: 'East Wing' },
];

// ─── Tree filter nodes — inventory locations with hierarchy paths ────────

/**
 * Tree structure:
 * Main Store
 *   ├── Shelf A
 *   ├── Shelf B
 *   └── Supply Room
 *       ├── Bin 1
 *       └── Bin 2
 * Warehouse
 *   ├── Bay 1
 *   └── Bay 2
 * Specialty
 *   ├── Cold Storage
 *   └── Emergency Cart
 */
const INVENTORY_TREE_NODES: TreeFilterNode[] = [
  { value: 'Shelf A', path: ['Main Store', 'Shelf A'] },
  { value: 'Shelf B', path: ['Main Store', 'Shelf B'] },
  { value: 'Bin 1', path: ['Main Store', 'Supply Room', 'Bin 1'] },
  { value: 'Bin 2', path: ['Main Store', 'Supply Room', 'Bin 2'] },
  { value: 'Bay 1', path: ['Warehouse', 'Bay 1'] },
  { value: 'Bay 2', path: ['Warehouse', 'Bay 2'] },
  { value: 'Cold Storage', path: ['Specialty', 'Cold Storage'] },
  { value: 'Emergency Cart', path: ['Specialty', 'Emergency Cart'] },
];

// ─── Column definitions ──────────────────────────────────────────────────

const colId: LPColDef<InventoryRow> = { field: 'id', headerName: 'ID', width: 80, columnFilterType: 'number' };
const colItem: LPColDef<InventoryRow> = { field: 'item', headerName: 'Item Description', minWidth: 180 };
const colQoh: LPColDef<InventoryRow> = { field: 'qoh', headerName: 'QOH', width: 90, columnFilterType: 'number' };
const colVendor: LPColDef<InventoryRow> = { field: 'vendor', headerName: 'Vendor', minWidth: 140 };
const colFacility: LPColDef<InventoryRow> = { field: 'facility', headerName: 'Facility', minWidth: 130 };

const colInventory = (overrides?: Partial<LPColDef<InventoryRow>>): LPColDef<InventoryRow> => ({
  field: 'inventory',
  headerName: 'Inventory Location',
  minWidth: 160,
  columnFilterType: 'tree',
  treeFilterConfig: {
    nodes: INVENTORY_TREE_NODES,
    searchPlaceholder: 'Search locations…',
    showSelectAll: true,
    buttons: ['apply', 'reset'],
  },
  ...overrides,
});

// ─── Meta ────────────────────────────────────────────────────────────────

const meta: Meta<DataGridProps<InventoryRow>> = {
  title: 'Molecules/DataGrid/Tree Filter (Hierarchy)',
  component: DataGrid,
  parameters: {
    docs: {
      description: {
        component: `
Tree Filter uses AG Grid Enterprise's Set Filter with \`treeList: true\` to render
a hierarchical, collapsible tree structure in the filter dropdown.

**How to use:**
1. Set \`columnFilterType: 'tree'\` on the column
2. Provide \`treeFilterConfig.nodes\` — each node has a \`value\` (matching cell data)
   and a \`path\` array representing its position in the tree hierarchy
3. Users expand/collapse tree branches and check nodes to filter

**Tree path format:**
Each node's \`path\` is an array of strings from root to leaf:
\`\`\`ts
{ value: 'Shelf A', path: ['Main Store', 'Shelf A'] }
{ value: 'Bin 1', path: ['Main Store', 'Supply Room', 'Bin 1'] }
\`\`\`

The filter follows the **inclusion model**: checked values are kept, unchecked values are hidden.
Parent nodes act as group headers — checking a parent selects all children.
        `,
      },
    },
  },
};

export default meta;
type Story = StoryObj<DataGridProps<InventoryRow>>;

/**
 * Basic Tree Filter — the Inventory Location column shows a hierarchical tree
 * in its filter dropdown. Click the filter icon to expand the tree and select locations.
 */
export const BasicTreeFilter: Story = {
  args: {
    rowData: inventoryData,
    columnDefs: [
      colId,
      colItem,
      colInventory(),
      colQoh,
      colVendor,
      colFacility,
    ] as LPColDef<InventoryRow>[],
    height: 500,
    enableHeaderFilters: true,
  },
};

/**
 * Tree Filter with mixed column types — demonstrates tree filter alongside
 * text, number, and set filters on the same grid.
 */
export const MixedWithTreeFilter: Story = {
  args: {
    rowData: inventoryData,
    columnDefs: [
      colId,
      { ...colItem, columnFilterType: 'text', filterPlaceholder: 'Search items…' },
      colInventory(),
      colQoh,
      {
        field: 'vendor',
        headerName: 'Vendor',
        minWidth: 140,
        columnFilterType: 'set',
        setFilterConfig: {
          options: [
            { value: 'MedSupply Co' },
            { value: 'TechMed Inc' },
            { value: 'NeedlePro' },
            { value: 'CleanCare Ltd' },
            { value: 'SurgEquip' },
            { value: 'FluidTech' },
            { value: 'AirMed' },
            { value: 'CardioTech' },
          ],
          showSelectAll: true,
        },
      } as LPColDef<InventoryRow>,
      {
        field: 'facility',
        headerName: 'Facility',
        minWidth: 130,
        columnFilterType: 'set',
        setFilterConfig: {
          options: [
            { value: 'Main Hospital' },
            { value: 'West Clinic' },
            { value: 'East Wing' },
          ],
        },
      } as LPColDef<InventoryRow>,
    ] as LPColDef<InventoryRow>[],
    height: 500,
    enableHeaderFilters: true,
  },
};

/**
 * Deep nesting (3 levels) — demonstrates tree hierarchy with multiple depth levels.
 * The Supply Room branch has 3 levels: Main Store → Supply Room → Bin 1/Bin 2.
 */
export const DeepNesting: Story = {
  args: {
    rowData: inventoryData,
    columnDefs: [
      colId,
      colItem,
      colInventory({
        treeFilterConfig: {
          nodes: [
            // 3-level nesting
            { value: 'Shelf A', path: ['Building A', 'Floor 1', 'Shelf A'] },
            { value: 'Shelf B', path: ['Building A', 'Floor 1', 'Shelf B'] },
            { value: 'Bin 1', path: ['Building A', 'Floor 2', 'Bin 1'] },
            { value: 'Bin 2', path: ['Building A', 'Floor 2', 'Bin 2'] },
            { value: 'Bay 1', path: ['Building B', 'Ground', 'Bay 1'] },
            { value: 'Bay 2', path: ['Building B', 'Ground', 'Bay 2'] },
            { value: 'Cold Storage', path: ['Building B', 'Basement', 'Cold Storage'] },
            { value: 'Emergency Cart', path: ['Building B', 'Basement', 'Emergency Cart'] },
          ],
          searchPlaceholder: 'Search by location name…',
          showSelectAll: true,
          buttons: ['apply', 'reset'],
        },
      }),
      colQoh,
      colVendor,
    ] as LPColDef<InventoryRow>[],
    height: 500,
    enableHeaderFilters: true,
  },
};

/**
 * Server-side usage — tree filter fires `onFilterChanged` with the selected values.
 * In SSRM mode, the filter model is passed to your API to filter server-side.
 * Open the console to see the filter model logged when you apply a selection.
 */
export const ServerSideTreeFilter: Story = {
  args: {
    rowData: inventoryData,
    columnDefs: [
      colId,
      colItem,
      colInventory(),
      colQoh,
      colVendor,
      colFacility,
    ] as LPColDef<InventoryRow>[],
    height: 500,
    enableHeaderFilters: true,
    onFilterChanged: (filterModel) => {
      console.log('Tree filter model (send to API):', filterModel);
    },
  },
};

// ─── flattenTreeData utility demo ────────────────────────────────────────

/**
 * Simulates nested API response — inventories with subInventories.
 * This is the shape you'd get from `GET /api/inventories?group_by=1`.
 */
const nestedInventoryApiData = [
  {
    id: '1', name: 'Main Store', subInventories: [
      { id: '2', name: 'Shelf A', subInventories: [] },
      { id: '3', name: 'Shelf B', subInventories: [
        { id: '7', name: 'Bin 1', subInventories: [] },
        { id: '8', name: 'Bin 2', subInventories: [] },
      ]},
    ],
  },
  {
    id: '5', name: 'Warehouse', subInventories: [
      { id: '9', name: 'Bay 1', subInventories: [] },
      { id: '10', name: 'Bay 2', subInventories: [] },
    ],
  },
  {
    id: '6', name: 'Specialty', subInventories: [
      { id: '11', name: 'Cold Storage', subInventories: [] },
      { id: '12', name: 'Emergency Cart', subInventories: [] },
    ],
  },
];

/**
 * Uses `flattenTreeData` to convert nested API data into tree filter nodes.
 *
 * Value = name (matches the cell data in the grid).
 * The hierarchy paths are computed automatically from the nesting.
 */
const flattenedNodes: TreeFilterNode[] = flattenTreeData(
  nestedInventoryApiData as any,
  { childrenKey: 'subInventories', labelKey: 'name' },
);

/**
 * FlattenTreeData utility — demonstrates converting nested API data
 * (with `subInventories` children arrays) into tree filter nodes automatically.
 *
 * ```ts
 * import { flattenTreeData } from '@procurementpartners/lp-ui-components';
 *
 * const nodes = flattenTreeData(apiResponse.data.rows, {
 *   childrenKey: 'subInventories',
 *   labelKey: 'name',
 * });
 * ```
 *
 * You can also use `valueKey` when cell data contains IDs instead of names:
 * ```ts
 * const nodes = flattenTreeData(data, {
 *   childrenKey: 'subProjects',
 *   labelKey: 'name',
 *   valueKey: 'id',
 * });
 * ```
 */
export const WithFlattenTreeData: Story = {
  args: {
    rowData: inventoryData,
    columnDefs: [
      colId,
      colItem,
      {
        field: 'inventory',
        headerName: 'Inventory Location',
        minWidth: 160,
        columnFilterType: 'tree',
        treeFilterConfig: {
          nodes: flattenedNodes,
          searchPlaceholder: 'Search locations…',
          showSelectAll: true,
          buttons: ['apply', 'reset'],
        },
      } as LPColDef<InventoryRow>,
      colQoh,
      colVendor,
      colFacility,
    ] as LPColDef<InventoryRow>[],
    height: 500,
    enableHeaderFilters: true,
  },
};
