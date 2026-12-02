import { describe, it, expect } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';
import { useState } from 'react';
import { DataGrid } from './DataGrid';
import type { LPColDef, ColumnStateEntry } from './types';
import type { GridApi } from 'ag-grid-community';

interface Row {
  id: number;
  name: string;
  vendor: string;
}

const rows: Row[] = [{ id: 1, name: 'A', vendor: 'V' }];

const cols: LPColDef<Row>[] = [
  { field: 'id', headerName: 'ID' },
  { field: 'name', headerName: 'Name' },
  { field: 'vendor', headerName: 'Vendor' },
];

describe('DataGrid — column tool panel stability', () => {
  it('stays open when the parent re-renders with an inline columnPanel object', async () => {
    let api: GridApi | null = null;
    let bump: (() => void) | null = null;

    const Harness = () => {
      const [, setTick] = useState(0);
      bump = () => setTick((t) => t + 1);
      return (
        <DataGrid<Row>
          rowData={rows}
          columnDefs={cols}
          height={300}
          // Inline literal — a new reference every render, which is the common pattern
          columnPanel={{ position: 'right', hiddenByDefault: false }}
          onGridReady={(a) => {
            api = a as GridApi;
          }}
        />
      );
    };

    render(<Harness />);
    await waitFor(() => expect(api).toBeTruthy());

    act(() => {
      api!.openToolPanel('columns');
    });
    await waitFor(() => expect(api!.isToolPanelShowing()).toBe(true));

    act(() => {
      bump!();
    });
    await new Promise((r) => setTimeout(r, 50));

    expect(api!.isToolPanelShowing()).toBe(true);
  });

  it('stays open while the user hides several columns in a row', async () => {
    let api: GridApi | null = null;

    // Mirrors a persistence hook: each user change updates state, re-rendering the grid.
    const Harness = () => {
      const [columnState, setColumnState] = useState<ColumnStateEntry[] | null>(null);
      return (
        <DataGrid<Row>
          rowData={rows}
          columnDefs={cols}
          height={300}
          columnPanel={{ position: 'right', hiddenByDefault: false }}
          columnState={columnState}
          onColumnStateChanged={(state) => {
            setColumnState(state.map((c) => ({ colId: c.colId, hide: c.hide })) as ColumnStateEntry[]);
          }}
          onGridReady={(a) => {
            api = a as GridApi;
          }}
        />
      );
    };

    render(<Harness />);
    await waitFor(() => expect(api).toBeTruthy());

    act(() => {
      api!.openToolPanel('columns');
    });
    await waitFor(() => expect(api!.isToolPanelShowing()).toBe(true));

    // First hide — the panel must survive the resulting state update
    act(() => {
      api!.setColumnsVisible(['vendor'], false);
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(api!.isToolPanelShowing()).toBe(true);

    // Second hide — the user can keep going without reopening the panel
    act(() => {
      api!.setColumnsVisible(['name'], false);
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(api!.isToolPanelShowing()).toBe(true);

    const hidden = api!.getColumnState().filter((c) => c.hide).map((c) => c.colId);
    expect(hidden).toEqual(expect.arrayContaining(['vendor', 'name']));
  });

  it('still rebuilds the sidebar when the panel config actually changes', async () => {
    let api: GridApi | null = null;
    let setPosition: ((p: 'left' | 'right') => void) | null = null;

    const Harness = () => {
      const [position, _setPosition] = useState<'left' | 'right'>('right');
      setPosition = _setPosition;
      return (
        <DataGrid<Row>
          rowData={rows}
          columnDefs={cols}
          height={300}
          columnPanel={{ position, hiddenByDefault: false }}
          onGridReady={(a) => {
            api = a as GridApi;
          }}
        />
      );
    };

    render(<Harness />);
    await waitFor(() => expect(api).toBeTruthy());

    expect(api!.getSideBar()?.position).toBe('right');

    act(() => {
      setPosition!('left');
    });

    await waitFor(() => expect(api!.getSideBar()?.position).toBe('left'));
  });
});
