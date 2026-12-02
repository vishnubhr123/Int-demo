import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerDataGridElement, LPDataGridElement } from './DataGridWebComponent';
import type { DataGridProps } from './types';
import {
  sampleColumns,
  sampleData,
  WebComponentHorizontalScrubberDemo,
} from './DataGridWebComponent.stories.fixtures';

// Register the custom element
registerDataGridElement();

// ============================================================
// Helper component that demonstrates the Web Component usage
// ============================================================
function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // Create the custom element programmatically (simulates plain HTML usage)
    const gridEl = document.createElement('lp-data-grid') as LPDataGridElement;
    containerRef.current.appendChild(gridEl);

    // Set config via property
    gridEl.config = {
      rowData: sampleData,
      columnDefs: sampleColumns,
      height: 400,
      enableHeaderFilters: true,
      gridOptions: {
        pagination: true,
        paginationPageSize: 25,
        paginationPageSizeSelector: [10, 25, 50],
      },
    } as unknown as DataGridProps<unknown>;

    return () => {
      containerRef.current?.removeChild(gridEl);
    };
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ marginBottom: '12px', fontFamily: 'sans-serif' }}>{'<lp-data-grid>'} Web Component</h3>
      <p style={{ marginBottom: '16px', color: '#6b7280', fontFamily: 'sans-serif', fontSize: '14px' }}>
        This grid is rendered as a Custom Element (Web Component). It can be used in any framework or plain HTML.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

// ============================================================
// Storybook Meta
// ============================================================
const meta: Meta = {
  title: 'Molecules/DataGrid/Web Component',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

The DataGrid is also available as a Custom Element \`<lp-data-grid>\`.

### Plain HTML
\`\`\`html
<script src="path/to/lp-ui-common.js"></script>
<lp-data-grid id="my-grid" height="500" density="standard"></lp-data-grid>
<script>
  const grid = document.getElementById('my-grid');
  grid.config = {
    rowData: [...],
    columnDefs: [...],
    gridOptions: { pagination: true, paginationPageSize: 25 },
  };
</script>
\`\`\`

### Register the element
\`\`\`ts
import { registerDataGridElement } from 'lp-ui-components';
registerDataGridElement(); // registers <lp-data-grid>
\`\`\`

### Properties
| Property | Type | Description |
|----------|------|-------------|
| \`config\` | \`DataGridProps\` | Full grid configuration |
| \`rowData\` | \`unknown[]\` | Update row data only |
| \`columnDefs\` | \`LPColDef[]\` | Update columns only |

### Attributes
| Attribute | Values | Description |
|-----------|--------|-------------|
| \`height\` | number or CSS string | Grid height |
| \`density\` | comfortable, standard, compact, ultra-compact | Density tier |
| \`border-radius\` | number | Grid wrapper border radius |
| \`enable-header-filters\` | true/false | Toggle filters |
| \`horizontal-scrubber\` | true/false | \`"false"\` turns the horizontal scrubber off (v0.2.18+) |
        `,
      },
    },
  },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => <WebComponentDemo />,
};

const chartRows = [
  { region: 'North', bedCount: 120, staff: 64 },
  { region: 'South', bedCount: 95, staff: 51 },
  { region: 'East', bedCount: 143, staff: 70 },
  { region: 'West', bedCount: 78, staff: 39 },
  { region: 'Central', bedCount: 110, staff: 58 },
];

function WebComponentChartsDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    const gridEl = document.createElement('lp-data-grid') as LPDataGridElement;
    host.appendChild(gridEl);
    gridEl.config = {
      rowData: chartRows,
      columnDefs: [
        { field: 'region', headerName: 'Region' },
        { field: 'bedCount', headerName: 'Bed Count' },
        { field: 'staff', headerName: 'Staff' },
      ],
      height: 600, // tall enough for the full Chart Range submenu
      charts: true,
      enableColumnMenu: true,
      gridOptions: { defaultColDef: { sortable: true } },
    } as unknown as DataGridProps<unknown>;
    return () => {
      gridEl.remove();
    };
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ marginBottom: '12px', fontFamily: 'sans-serif' }}>{'<lp-data-grid>'} with charts</h3>
      <p style={{ marginBottom: '16px', color: '#6b7280', fontFamily: 'sans-serif', fontSize: '14px' }}>
        Select cells → right-click → Chart Range. The chart window renders inside the Shadow DOM (gate G-1).
      </p>
      <div ref={containerRef} />
    </div>
  );
}

/** `config.charts = true` on the Web Component — all 12 chart groups under Chart Range (FR-14). */
export const WithCharts: Story = {
  render: () => <WebComponentChartsDemo />,
};

function WebComponentRowSizeDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    const gridEl = document.createElement('lp-data-grid') as LPDataGridElement;
    host.appendChild(gridEl);
    gridEl.config = {
      rowData: chartRows,
      columnDefs: [
        { field: 'region', headerName: 'Region' },
        { field: 'bedCount', headerName: 'Bed Count' },
        { field: 'staff', headerName: 'Staff' },
      ],
      height: 320,
      enableColumnMenu: true,
      columnMenuActions: true,
    } as unknown as DataGridProps<unknown>;
    return () => {
      gridEl.remove();
    };
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ marginBottom: '12px', fontFamily: 'sans-serif' }}>{'<lp-data-grid>'} Row Size</h3>
      <p style={{ marginBottom: '16px', color: '#6b7280', fontFamily: 'sans-serif', fontSize: '14px' }}>
        Open a column menu → Row Size. The panel is portaled out of the shadow root and a
        transformed, scroll-clipping host, yet stays styled and anchored under the menu button.
      </p>
      <div
        ref={containerRef}
        data-testid="wc-transformed-host"
        style={{ transform: 'translateZ(0)', overflow: 'auto', height: 240 }}
      />
    </div>
  );
}

/** Governed column menu Row Size panel on the Web Component, inside a transformed host. */
export const WithRowSize: Story = {
  render: () => <WebComponentRowSizeDemo />,
};

const paginationRows = Array.from({ length: 122 }, (_, i) => ({
  id: i + 1,
  name: `Item ${String(i + 1).padStart(3, '0')}`,
  amount: ((i * 7919) % 10000) + 100,
}));

const paginationColumns = [
  { field: 'id', headerName: 'ID', maxWidth: 90 },
  { field: 'name', headerName: 'Name', minWidth: 160 },
  { field: 'amount', headerName: 'Amount', minWidth: 120 },
];

function WebComponentPaginationDemo({ extraConfig }: Readonly<{ extraConfig?: Partial<DataGridProps<unknown>> }>) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    const gridEl = document.createElement('lp-data-grid') as LPDataGridElement;
    host.appendChild(gridEl);
    gridEl.config = {
      rowData: paginationRows,
      columnDefs: paginationColumns,
      height: 400,
      ...extraConfig,
      gridOptions: {
        pagination: true,
        paginationPageSize: 50,
        paginationPageSizeSelector: [25, 50, 100],
        ...extraConfig?.gridOptions,
      },
    } as unknown as DataGridProps<unknown>;
    return () => {
      gridEl.remove();
    };
  }, [extraConfig]);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ marginBottom: '12px', fontFamily: 'sans-serif' }}>{'<lp-data-grid>'} pagination footer</h3>
      <p style={{ marginBottom: '16px', color: '#6b7280', fontFamily: 'sans-serif', fontSize: '14px' }}>
        AG Grid&apos;s native footer inside the shadow root, styled like the React DataGrid. The rows-per-page
        list renders inside the shadow root too.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

/** Native pagination footer on the Web Component: 122 rows, 50 per page. */
export const PaginationFooter: Story = {
  render: () => <WebComponentPaginationDemo />,
};

const localizedPaginationConfig: Partial<DataGridProps<unknown>> = {
  paginationLabels: { rangePrefix: 'Mostrando', pageDivider: 'de' },
  gridOptions: {
    localeText: {
      to: 'a',
      of: 'de',
      page: 'Página',
      pageSizeSelectorLabel: 'Filas por página:',
      ariaPageSizeSelectorLabel: 'Filas por página',
    },
  },
};

/** Footer copy through `config.paginationLabels` plus `config.gridOptions.localeText`. */
export const PaginationFooterCustomLabels: Story = {
  render: () => <WebComponentPaginationDemo extraConfig={localizedPaginationConfig} />,
};

function WebComponentEmptyStateDemo() {
  const containerRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLOutputElement>(null);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    const noData = document.createElement('lp-data-grid') as LPDataGridElement;
    const noResults = document.createElement('lp-data-grid') as LPDataGridElement;
    host.append(noData, noResults);
    const onAction = (event: Event) => {
      const { state } = (event as CustomEvent<{ state: string }>).detail;
      if (logRef.current) logRef.current.textContent = `empty-state-action: ${state}`;
    };
    noData.addEventListener('empty-state-action', onAction);
    noResults.addEventListener('empty-state-action', onAction);
    noData.config = {
      rowData: [],
      columnDefs: paginationColumns,
      height: 320,
      emptyState: { noData: { title: 'No items yet', action: { label: 'Create Record' } } },
    } as unknown as DataGridProps<unknown>;
    noResults.config = {
      rowData: paginationRows,
      columnDefs: paginationColumns,
      height: 320,
      gridOptions: {
        initialState: { filter: { filterModel: { name: { filterType: 'text', type: 'contains', filter: 'zzz' } } } },
      },
    } as unknown as DataGridProps<unknown>;
    return () => {
      noData.remove();
      noResults.remove();
    };
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ marginBottom: '12px', fontFamily: 'sans-serif' }}>{'<lp-data-grid>'} empty states</h3>
      <p
        style={{
          marginBottom: '16px',
          color: 'var(--lp-color-text-muted, #525b75)',
          fontFamily: 'sans-serif',
          fontSize: '14px',
        }}
      >
        No data (with a <code>config.emptyState</code> override) and no results (Clear Filters). Actions dispatch{' '}
        <code>empty-state-action</code>: <output ref={logRef}>none yet</output>
      </p>
      <div ref={containerRef} style={{ display: 'grid', gap: 20 }} />
    </div>
  );
}

/** Empty states on the Web Component: `config.emptyState` and the `empty-state-action` event. */
export const EmptyState: Story = {
  render: () => <WebComponentEmptyStateDemo />,
};

function WebComponentErrorStateDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    const defaultError = document.createElement('lp-data-grid') as LPDataGridElement;
    const customError = document.createElement('lp-data-grid') as LPDataGridElement;
    host.append(defaultError, customError);
    defaultError.config = {
      rowData: [],
      columnDefs: paginationColumns,
      height: 320,
      error: true,
    } as unknown as DataGridProps<unknown>;
    customError.config = {
      rowData: paginationRows,
      columnDefs: paginationColumns,
      height: 320,
      error: {
        title: 'Unable to load facilities',
        body: 'Check your connection and try again.',
        retry: { label: 'Retry', icon: 'fa-classic fa-solid fa-rotate-right', onClick: () => {} },
      },
    } as unknown as DataGridProps<unknown>;
    return () => {
      defaultError.remove();
      customError.remove();
    };
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ marginBottom: '12px', fontFamily: 'sans-serif' }}>{'<lp-data-grid>'} error state</h3>
      <p
        style={{
          marginBottom: '16px',
          color: 'var(--lp-color-text-muted, #525b75)',
          fontFamily: 'sans-serif',
          fontSize: '14px',
        }}
      >
        The grid error panel via <code>config.error</code> — default copy on the left, overridden
        copy with a custom <code>retry</code> on the right. White surface, red icon/title/border,{' '}
        <code>role=&quot;alert&quot;</code>, text-link-style <strong>Try Again</strong> retry.
      </p>
      <div ref={containerRef} style={{ display: 'grid', gap: 20 }} />
    </div>
  );
}

/** Error state on the Web Component: `config.error` with default and overridden copy. */
export const ErrorState: Story = {
  render: () => <WebComponentErrorStateDemo />,
};

/**
 * The horizontal scrubber inside the shadow root, and `horizontal-scrubber="false"` on a second grid.
 * Opening it does not drive the grid; the interaction test lives in
 * Molecules/DataGrid/Horizontal Scroll Interaction Tests → Web Component Scrubber.
 */
export const HorizontalScrubber: Story = {
  render: () => <WebComponentHorizontalScrubberDemo />,
};
