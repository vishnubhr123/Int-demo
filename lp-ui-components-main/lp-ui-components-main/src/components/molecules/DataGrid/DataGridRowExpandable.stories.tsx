import type { Meta, StoryObj } from '@storybook/react';
import { DataGrid } from './DataGrid';
import type { LPColDef, RowExpandableConfig } from './types';
import type { IServerSideGetRowsParams } from 'ag-grid-community';

// ─── Data Types ───────────────────────────────────────────────────────────

interface OrderRow {
  id: number;
  customer: string;
  date: string;
  status: string;
  total: number;
  itemCount: number;
  lineItems: LineItem[];
}

interface LineItem {
  sku: string;
  product: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

// ─── Sample Data ──────────────────────────────────────────────────────────

const PRODUCTS = [
  { sku: 'WDG-001', product: 'Widget A', unitPrice: 12.5 },
  { sku: 'WDG-002', product: 'Widget B', unitPrice: 24.0 },
  { sku: 'GDG-010', product: 'Gadget Pro', unitPrice: 89.99 },
  { sku: 'SPR-100', product: 'Sprocket XL', unitPrice: 5.75 },
  { sku: 'BLT-050', product: 'Bolt Pack (100)', unitPrice: 18.0 },
  { sku: 'NUT-025', product: 'Nut Assortment', unitPrice: 9.5 },
  { sku: 'FLG-003', product: 'Flange Adapter', unitPrice: 42.0 },
];

function generateLineItems(orderId: number): LineItem[] {
  const count = (orderId % 5) + 1;
  return Array.from({ length: count }, (_, i) => {
    const p = PRODUCTS[(orderId + i) % PRODUCTS.length];
    const qty = ((orderId * (i + 1)) % 8) + 1;
    return { ...p, quantity: qty, subtotal: p.unitPrice * qty };
  });
}

const orders: OrderRow[] = Array.from({ length: 20 }, (_, i) => {
  const id = 5001 + i;
  const items = generateLineItems(id);
  return {
    id,
    customer: ['Acme Corp', 'TechParts', 'Office Plus', 'GreenEnergy', 'FastShip'][i % 5],
    date: `2026-0${(i % 9) + 1}-${String((i % 28) + 1).padStart(2, '0')}`,
    status: ['Fulfilled', 'Processing', 'Shipped', 'Pending', 'Cancelled'][i % 5],
    total: items.reduce((sum, item) => sum + item.subtotal, 0),
    itemCount: items.length,
    lineItems: items,
  };
});

// ─── Column Definitions ───────────────────────────────────────────────────

const masterColumns: LPColDef<OrderRow>[] = [
  { field: 'id', headerName: 'Order #', width: 110, columnFilterType: 'number' },
  { field: 'customer', headerName: 'Customer', minWidth: 150 },
  { field: 'date', headerName: 'Date', width: 120 },
  { field: 'status', headerName: 'Status', width: 120 },
  { field: 'itemCount', headerName: 'Items', width: 80, columnFilterType: 'number' },
  {
    field: 'total',
    headerName: 'Total',
    width: 120,
    columnFilterType: 'number',
    valueFormatter: (params) => params.value != null ? `$${Number(params.value).toFixed(2)}` : '',
  },
];

const detailColumns: LPColDef<LineItem>[] = [
  { field: 'sku', headerName: 'SKU', width: 110 },
  { field: 'product', headerName: 'Product', minWidth: 160 },
  { field: 'quantity', headerName: 'Qty', width: 70 },
  {
    field: 'unitPrice',
    headerName: 'Unit Price',
    width: 110,
    valueFormatter: (params) => params.value != null ? `$${Number(params.value).toFixed(2)}` : '',
  },
  {
    field: 'subtotal',
    headerName: 'Subtotal',
    width: 110,
    valueFormatter: (params) => params.value != null ? `$${Number(params.value).toFixed(2)}` : '',
  },
];

// ─── Meta ─────────────────────────────────────────────────────────────────

const meta: Meta = {
  title: 'Molecules/DataGrid/Row Expandable',
  parameters: { layout: 'fullscreen' },
};

export default meta;
type Story = StoryObj;

// ─── Stories ──────────────────────────────────────────────────────────────

/**
 * **Client-side master/detail.** Detail data is already nested in each master row.
 * Click the expand arrow to reveal line items.
 */
export const ClientSide: Story = {
  name: '1. Client-Side — Nested Data',
  render: () => {
    const expandConfig: RowExpandableConfig<OrderRow, LineItem> = {
      detailColumnDefs: detailColumns,
      getDetailRowData: (params) => {
        params.successCallback(params.data.lineItems);
      },
    };

    return (
      <div style={{ padding: 20, height: 600 }}>
        <DataGrid<OrderRow>
          rowData={orders}
          columnDefs={masterColumns}
          rowExpandable={expandConfig}
          height={560}
          getRowId={(params) => String(params.data.id)}
        />
      </div>
    );
  },
};

/**
 * **Server-side fetch on expand.** Detail data is fetched asynchronously when a row
 * is expanded. Simulates a 500ms API call.
 */
export const ServerSide: Story = {
  name: '2. Server-Side — Fetch on Expand',
  render: () => {
    const expandConfig: RowExpandableConfig<OrderRow, LineItem> = {
      detailColumnDefs: detailColumns,
      getDetailRowData: (params) => {
        // Simulate server fetch with 500ms delay
        setTimeout(() => {
          params.successCallback(params.data.lineItems);
        }, 500);
      },
    };

    return (
      <div style={{ padding: 20, height: 600 }}>
        <DataGrid<OrderRow>
          rowData={orders}
          columnDefs={masterColumns}
          rowExpandable={expandConfig}
          height={560}
          getRowId={(params) => String(params.data.id)}
        />
      </div>
    );
  },
};

/**
 * **Conditional expansion.** Only rows with 3+ line items are expandable.
 * Uses `isRowMaster` to control which rows show the expand arrow.
 */
export const ConditionalExpand: Story = {
  name: '3. Conditional — Only Some Rows Expand',
  render: () => {
    const expandConfig: RowExpandableConfig<OrderRow, LineItem> = {
      detailColumnDefs: detailColumns,
      getDetailRowData: (params) => {
        params.successCallback(params.data.lineItems);
      },
      isRowMaster: (data) => data.itemCount >= 3,
    };

    return (
      <div style={{ padding: 20, height: 600 }}>
        <p style={{ fontFamily: 'sans-serif', fontSize: 13, marginBottom: 8, color: '#525b75' }}>
          Only orders with 3+ items are expandable (have an expand arrow).
        </p>
        <DataGrid<OrderRow>
          rowData={orders}
          columnDefs={masterColumns}
          rowExpandable={expandConfig}
          height={520}
          getRowId={(params) => String(params.data.id)}
        />
      </div>
    );
  },
};

/**
 * **Fixed detail height.** Detail panel uses a fixed 200px height instead of
 * auto-sizing to content.
 */
export const FixedHeight: Story = {
  name: '4. Fixed Detail Height',
  render: () => {
    const expandConfig: RowExpandableConfig<OrderRow, LineItem> = {
      detailColumnDefs: detailColumns,
      getDetailRowData: (params) => {
        params.successCallback(params.data.lineItems);
      },
      detailRowAutoHeight: false,
      detailRowHeight: 200,
    };

    return (
      <div style={{ padding: 20, height: 600 }}>
        <DataGrid<OrderRow>
          rowData={orders}
          columnDefs={masterColumns}
          rowExpandable={expandConfig}
          height={560}
          getRowId={(params) => String(params.data.id)}
        />
      </div>
    );
  },
};

/**
 * **Keep detail rows cached.** When rows are collapsed, the detail grid instance
 * is kept in memory so re-expanding is instant (no refetch).
 */
export const KeepDetailRows: Story = {
  name: '5. Keep Detail Rows (Cached)',
  render: () => {
    const expandConfig: RowExpandableConfig<OrderRow, LineItem> = {
      detailColumnDefs: detailColumns,
      getDetailRowData: (params) => {
        // Simulated server fetch — only called once per row due to caching
        console.log(`[Detail] Fetching items for order ${params.data.id}`);
        setTimeout(() => {
          params.successCallback(params.data.lineItems);
        }, 300);
      },
      keepDetailRows: true,
      keepDetailRowsCount: 5,
    };

    return (
      <div style={{ padding: 20, height: 600 }}>
        <p style={{ fontFamily: 'sans-serif', fontSize: 13, marginBottom: 8, color: '#525b75' }}>
          Collapse and re-expand a row — the detail grid loads instantly from cache.
          Check console to see fetch is only called once per row.
        </p>
        <DataGrid<OrderRow>
          rowData={orders}
          columnDefs={masterColumns}
          rowExpandable={expandConfig}
          height={520}
          getRowId={(params) => String(params.data.id)}
        />
      </div>
    );
  },
};

/**
 * **Custom detail renderer.** Instead of a nested grid, render any React content
 * inside the expanded detail panel.
 */
export const CustomRenderer: Story = {
  name: '6. Custom Detail Renderer',
  render: () => {
    const CustomDetail = ({ data }: { data: OrderRow }) => (
      <div style={{ padding: '16px 24px', fontFamily: 'Inter, sans-serif', fontSize: 13 }}>
        <h4 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 600 }}>
          Order #{data.id} — {data.customer}
        </h4>
        <table style={{ borderCollapse: 'collapse', width: '100%', maxWidth: 500 }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #e3e6ed' }}>
              <th style={{ textAlign: 'left', padding: '6px 8px', fontWeight: 600 }}>Product</th>
              <th style={{ textAlign: 'right', padding: '6px 8px', fontWeight: 600 }}>Qty</th>
              <th style={{ textAlign: 'right', padding: '6px 8px', fontWeight: 600 }}>Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {data.lineItems.map((item) => (
              <tr key={item.sku} style={{ borderBottom: '1px solid #f0f2f5' }}>
                <td style={{ padding: '6px 8px' }}>{item.product}</td>
                <td style={{ textAlign: 'right', padding: '6px 8px' }}>{item.quantity}</td>
                <td style={{ textAlign: 'right', padding: '6px 8px' }}>${item.subtotal.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ borderTop: '2px solid #e3e6ed' }}>
              <td style={{ padding: '8px', fontWeight: 700 }} colSpan={2}>Total</td>
              <td style={{ textAlign: 'right', padding: '8px', fontWeight: 700 }}>
                ${data.total.toFixed(2)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    );

    const expandConfig: RowExpandableConfig<OrderRow, LineItem> = {
      detailColumnDefs: detailColumns, // not used when custom renderer is provided
      getDetailRowData: (params) => params.successCallback(params.data.lineItems),
      detailCellRenderer: CustomDetail,
    };

    return (
      <div style={{ padding: 20, height: 600 }}>
        <DataGrid<OrderRow>
          rowData={orders}
          columnDefs={masterColumns}
          rowExpandable={expandConfig}
          height={560}
          getRowId={(params) => String(params.data.id)}
        />
      </div>
    );
  },
};

/**
 * **Compact density detail grid.** The detail grid uses `ultra-compact` density
 * while the master grid uses the default `comfortable` tier.
 */
export const CompactDetail: Story = {
  name: '7. Compact Detail Density',
  render: () => {
    const expandConfig: RowExpandableConfig<OrderRow, LineItem> = {
      detailColumnDefs: detailColumns,
      getDetailRowData: (params) => {
        params.successCallback(params.data.lineItems);
      },
      detailDensity: 'ultra-compact',
    };

    return (
      <div style={{ padding: 20, height: 600 }}>
        <DataGrid<OrderRow>
          rowData={orders}
          columnDefs={masterColumns}
          rowExpandable={expandConfig}
          height={560}
          density="comfortable"
          getRowId={(params) => String(params.data.id)}
        />
      </div>
    );
  },
};

/**
 * **Full server-side: master + detail both fetched from server.**
 *
 * The master grid uses `rowModelType: 'serverSide'` with a paginated datasource.
 * When a row is expanded, the detail data is fetched from a separate server endpoint.
 * This is the production pattern for large datasets where neither the master rows nor
 * the detail rows are loaded upfront.
 */
export const FullServerSide: Story = {
  name: '8. Full Server-Side — Master + Detail Fetched',
  render: () => {
    // Simulated server-side datasource for the MASTER grid
    const serverSideDatasource = {
      getRows: (params: IServerSideGetRowsParams) => {
        const { startRow, endRow, sortModel, filterModel } = params.request;

        // Simulate 300ms network latency
        setTimeout(() => {
          let filtered = [...orders];

          // Apply filters
          if (filterModel) {
            Object.entries(filterModel).forEach(([field, condition]) => {
              const cond = condition as { filter?: string; type?: string };
              if (!cond?.filter) return;
              const query = String(cond.filter).toLowerCase();
              filtered = filtered.filter((row) => {
                const raw = row[field as keyof OrderRow];
                const val = (typeof raw === 'object' && raw !== null ? '' : String(raw ?? '')).toLowerCase();
                if (cond.type === 'equals') return val === query;
                return val.includes(query);
              });
            });
          }

          // Apply sort
          if (sortModel && sortModel.length > 0) {
            const { colId, sort } = sortModel[0];
            filtered.sort((a, b) => {
              const aVal = a[colId as keyof OrderRow];
              const bVal = b[colId as keyof OrderRow];
              if (aVal == null || bVal == null) return 0;
              let cmp = 0;
              if (aVal < bVal) cmp = -1;
              else if (aVal > bVal) cmp = 1;
              return sort === 'asc' ? cmp : -cmp;
            });
          }

          const rows = filtered.slice(startRow!, endRow!);
          params.success({ rowData: rows, rowCount: filtered.length });
        }, 300);
      },
    };

    // Simulated server-side fetch for DETAIL data (called on expand)
    const expandConfig: RowExpandableConfig<OrderRow, LineItem> = {
      detailColumnDefs: detailColumns,
      getDetailRowData: (params) => {
        // Simulate fetching line items from a separate API endpoint
        // e.g. GET /api/orders/{id}/line-items
        console.log(`[Server] Fetching line items for order #${params.data.id}...`);
        setTimeout(() => {
          // In production this would be: fetch(`/api/orders/${params.data.id}/items`)
          const items = generateLineItems(params.data.id);
          console.log(`[Server] Received ${items.length} items for order #${params.data.id}`);
          params.successCallback(items);
        }, 500);
      },
      isRowMaster: (data) => data.itemCount > 0,
      keepDetailRows: true,
      keepDetailRowsCount: 5,
    };

    return (
      <div style={{ padding: 20, height: 600 }}>
        <p style={{ fontFamily: 'sans-serif', fontSize: 13, marginBottom: 8, color: '#525b75' }}>
          Master grid pages are fetched from the server (SSRM). Detail rows are fetched on expand
          via a separate API call. Check console for fetch logs.
        </p>
        <DataGrid<OrderRow>
          columnDefs={masterColumns}
          rowExpandable={expandConfig}
          height={520}
          getRowId={(params) => String(params.data.id)}
          gridOptions={{
            rowModelType: 'serverSide',
            serverSideDatasource: serverSideDatasource,
            pagination: true,
            paginationPageSize: 10,
            cacheBlockSize: 10,
          }}
        />
      </div>
    );
  },
};

/**
 * **Expandable + density set + governed column menu.** Master grid runs at the
 * `compact` density tier (32px rows) and each row expands to a nested detail
 * grid at `ultra-compact` density (28px rows), so the two levels are visually
 * distinct. The governed column menu is enabled (`enableColumnMenu` +
 * `columnMenuActions`), so each master header exposes the hamburger menu with
 * Choose columns, pinning, auto-size, Row Size, and reset — and the Row Size
 * panel drives the master density live. Demonstrates `density`, `rowExpandable`,
 * and the column menu working together.
 */
export const ExpandableWithDensity: Story = {
  name: '9. Expandable + Density + Column Menu',
  render: () => {
    const expandConfig: RowExpandableConfig<OrderRow, LineItem> = {
      detailColumnDefs: detailColumns,
      getDetailRowData: (params) => {
        params.successCallback(params.data.lineItems);
      },
      detailDensity: 'ultra-compact',
    };

    return (
      <div style={{ padding: 20, height: 600 }}>
        <p style={{ fontFamily: 'sans-serif', fontSize: 13, marginBottom: 8, color: '#525b75' }}>
          Master grid at <code>compact</code> density (32px rows); expand a row to see a nested
          detail grid at <code>ultra-compact</code> density (28px rows). Open any master-column
          header menu (hamburger) for Choose columns, pinning, auto-size, Row Size, and reset.
        </p>
        <DataGrid<OrderRow>
          rowData={orders}
          columnDefs={masterColumns}
          rowExpandable={expandConfig}
          density="compact"
          enableColumnMenu
          columnMenuActions
          height={520}
          getRowId={(params) => String(params.data.id)}
        />
      </div>
    );
  },
};
