import { useState, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { DataGrid } from './DataGrid';
import type { DataGridProps, LPColDef, ColumnStateAction, ColumnStateEntry } from './types';
import type { GridApi } from 'ag-grid-community';

interface SampleRow {
  id: number;
  name: string;
  email: string;
  department: string;
  status: string;
  salary: number;
}

const sampleData: SampleRow[] = [
  { id: 1, name: 'Alice Johnson', email: 'alice@example.com', department: 'Engineering', status: 'Active', salary: 95000 },
  { id: 2, name: 'Bob Smith', email: 'bob@example.com', department: 'Marketing', status: 'Active', salary: 78000 },
  { id: 3, name: 'Carol White', email: 'carol@example.com', department: 'Engineering', status: 'Inactive', salary: 102000 },
  { id: 4, name: 'David Brown', email: 'david@example.com', department: 'Sales', status: 'Active', salary: 67000 },
  { id: 5, name: 'Eve Davis', email: 'eve@example.com', department: 'HR', status: 'Active', salary: 85000 },
];

const columns: LPColDef<SampleRow>[] = [
  { field: 'id', headerName: 'ID', width: 80 },
  { field: 'name', headerName: 'Name', minWidth: 150 },
  { field: 'email', headerName: 'Email', minWidth: 200 },
  { field: 'department', headerName: 'Department', minWidth: 130 },
  { field: 'status', headerName: 'Status', width: 100 },
  { field: 'salary', headerName: 'Salary', width: 110 },
];

const meta: Meta<DataGridProps<SampleRow>> = {
  title: 'Molecules/DataGrid/Column Management',
  component: DataGrid,
  parameters: {
    docs: {
      description: {
        component:
          'Enterprise column management features: Column Tool Panel (side panel) and Column Menu (header menu with Columns tab).',
      },
    },
  },
};

export default meta;
type Story = StoryObj<DataGridProps<SampleRow>>;

/**
 * Column Tool Panel — side panel with checkboxes to show/hide columns.
 * The panel is part of AG Grid's enterprise Side Bar.
 */
export const ColumnToolPanel: Story = {
  args: {
    rowData: sampleData,
    columnDefs: columns,
    height: 400,
    columnPanel: true,
  },
};

/**
 * Column Tool Panel with custom configuration.
 * Panel opens on the left, with search suppressed.
 */
export const ColumnToolPanelConfigured: Story = {
  args: {
    rowData: sampleData,
    columnDefs: columns,
    height: 400,
    columnPanel: {
      position: 'left',
      suppressColumnFilter: true,
      hiddenByDefault: false,
      panelWidth: 200,
    },
  },
};

/**
 * Column Menu — enterprise tabbed menu in column headers.
 * Click the hamburger icon in any column header to see General, Filter, Columns tabs.
 */
export const ColumnMenu: Story = {
  args: {
    rowData: sampleData,
    columnDefs: columns,
    height: 400,
    enableColumnMenu: true,
  },
};

/**
 * Both features enabled — Column Tool Panel + Column Menu.
 * Users can toggle columns from either the side panel or the header menu.
 */
export const BothFeatures: Story = {
  args: {
    rowData: sampleData,
    columnDefs: columns,
    height: 400,
    columnPanel: true,
    enableColumnMenu: true,
  },
};

/**
 * Programmatic applyColumnState — demonstrates the `'api'` action.
 *
 * Click "Hide Email & Salary" to call `gridApi.applyColumnState()` programmatically.
 * The `onColumnStateChanged` callback fires with `action = 'api'`, allowing consumers
 * to distinguish programmatic changes from user interactions and skip persistence.
 *
 * Then toggle a column via the Column Panel to see `action = 'visibility'`.
 */
export const ProgrammaticColumnState: Story = {
  name: 'Programmatic applyColumnState (api action)',
  render: () => {
    const Demo = () => {
      const gridApiRef = useRef<GridApi | null>(null);
      const [log, setLog] = useState<string[]>([]);

      const addLog = (msg: string) =>
        setLog((prev) => [...prev.slice(-6), `[${new Date().toLocaleTimeString()}] ${msg}`]);

      const handleColumnStateChanged = (
        state: Array<{ colId?: string; hide?: boolean | null }>,
        action: ColumnStateAction,
      ) => {
        const visible = state.filter((c) => !c.hide).map((c) => c.colId);
        addLog(`action="${action}" — visible: [${visible.join(', ')}]`);
      };

      const hideColumns = () => {
        if (!gridApiRef.current) return;
        addLog('▶ Calling applyColumnState() programmatically…');
        gridApiRef.current.applyColumnState({
          state: [
            { colId: 'email', hide: true },
            { colId: 'salary', hide: true },
          ],
          defaultState: { hide: false },
        });
      };

      const showAll = () => {
        if (!gridApiRef.current) return;
        addLog('▶ Calling applyColumnState() to show all…');
        gridApiRef.current.applyColumnState({
          defaultState: { hide: false },
        });
      };

      return (
        <div style={{ padding: 20 }}>
          <div style={{ marginBottom: 12, fontFamily: 'sans-serif', fontSize: 13, display: 'flex', gap: 8 }}>
            <button onClick={hideColumns} style={{ padding: '4px 12px' }}>
              Hide Email &amp; Salary (programmatic)
            </button>
            <button onClick={showAll} style={{ padding: '4px 12px' }}>
              Show All (programmatic)
            </button>
          </div>
          <p style={{ fontFamily: 'sans-serif', fontSize: 12, color: '#6b7280', margin: '0 0 12px' }}>
            Programmatic calls produce <code>action=&quot;api&quot;</code>. Toggle columns in the panel
            to see <code>action=&quot;visibility&quot;</code>.
          </p>
          <DataGrid<SampleRow>
            rowData={sampleData}
            columnDefs={columns}
            height={350}
            columnPanel={true}
            enableColumnMenu={true}
            onGridReady={(api) => { gridApiRef.current = api as GridApi; }}
            onColumnStateChanged={handleColumnStateChanged}
          />
          <pre
            style={{
              marginTop: 12,
              fontSize: 11,
              fontFamily: 'monospace',
              background: '#f8fafc',
              padding: 8,
              borderRadius: 4,
              minHeight: 80,
            }}
          >
            {log.join('\n') || 'Click buttons or toggle columns in the panel to see events…'}
          </pre>
        </div>
      );
    };
    return <Demo />;
  },
};

/**
 * Persisted column state — the recommended pattern for saving user preferences.
 *
 * `columnState` is declarative: hand the grid the desired state and it stays applied,
 * including after `columnDefs` are replaced. `onColumnStateChanged` only fires for real
 * user actions, so it can be wired straight to a save call without loop guards.
 *
 * Try it: hide a column via the Columns panel (a save is logged), then click
 * "Simulate async filter options" to replace `columnDefs`. Your layout survives and no
 * save is triggered. Reload the story and the state is restored from localStorage.
 */
export const PersistedColumnState: Story = {
  name: 'Persisted Column State (round-trip)',
  render: () => {
    const STORAGE_KEY = 'lp-datagrid-story-column-state';

    const Demo = () => {
      const [log, setLog] = useState<string[]>([]);
      const [filterOptions, setFilterOptions] = useState<string[]>([]);

      // Stands in for a GET of saved preferences
      const [saved, setSaved] = useState<ColumnStateEntry[] | null>(() => {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          return raw ? (JSON.parse(raw) as ColumnStateEntry[]) : null;
        } catch {
          return null;
        }
      });

      const addLog = (msg: string) => setLog((prev) => [...prev.slice(-6), msg]);

      // Stands in for a debounced PUT
      const handleColumnStateChanged = (
        state: ColumnStateEntry[],
        action: ColumnStateAction,
      ) => {
        const persistable = state.map((c) => ({ colId: c.colId, hide: c.hide, pinned: c.pinned }));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
        const visible = state.filter((c) => !c.hide).map((c) => c.colId);
        addLog(`SAVE (action="${action}") → [${visible.join(', ')}]`);
      };

      // Columns rebuilt whenever async filter options arrive — the case that used to
      // silently reset visibility and order.
      const columnsWithFilter: LPColDef<SampleRow>[] = columns.map((col) =>
        col.field === 'department'
          ? {
              ...col,
              columnFilterType: 'set',
              setFilterConfig: { options: filterOptions.map((v) => ({ value: v })) },
            }
          : col,
      );

      return (
        <div style={{ padding: 20 }}>
          <div style={{ marginBottom: 12, display: 'flex', gap: 8, fontFamily: 'sans-serif', fontSize: 13 }}>
            <button onClick={() => setFilterOptions(['Engineering', 'Sales', 'HR'])} style={{ padding: '4px 12px' }}>
              Simulate async filter options (rebuild columnDefs)
            </button>
            <button
              onClick={() => {
                localStorage.removeItem(STORAGE_KEY);
                setSaved(null);
                addLog('Cleared saved preferences (reload to see defaults)');
              }}
              style={{ padding: '4px 12px' }}
            >
              Clear saved
            </button>
          </div>

          <DataGrid<SampleRow>
            rowData={sampleData}
            columnDefs={columnsWithFilter}
            height={350}
            columnPanel={true}
            enableColumnMenu={true}
            columnState={saved}
            onColumnStateChanged={handleColumnStateChanged}
          />

          <pre
            style={{
              marginTop: 12,
              fontSize: 11,
              fontFamily: 'monospace',
              background: '#f8fafc',
              padding: 8,
              borderRadius: 4,
              minHeight: 90,
            }}
          >
            {log.join('\n') || 'Toggle a column to trigger a save. Rebuilding columnDefs should not save.'}
          </pre>
        </div>
      );
    };
    return <Demo />;
  },
};
