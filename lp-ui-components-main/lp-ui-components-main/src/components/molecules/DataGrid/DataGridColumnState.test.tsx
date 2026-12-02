import { describe, it, expect, vi } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';
import { useState } from 'react';
import { DataGrid } from './DataGrid';
import type { LPColDef, ColumnStateEntry, ColumnStateAction } from './types';
import type { GridApi } from 'ag-grid-community';

interface Row {
  id: number;
  name: string;
  vendor: string;
  facility: string;
}

const rows: Row[] = [{ id: 1, name: 'A', vendor: 'V', facility: 'F' }];

/**
 * Mirrors real-world column defs: some columns are hidden by default via `hide`,
 * and one column's filter options arrive asynchronously (forcing a colDef rebuild).
 */
function makeColumns(setOptions: string[]): LPColDef<Row>[] {
  return [
    { field: 'id', headerName: 'ID' },
    {
      field: 'name',
      headerName: 'Name',
      columnFilterType: 'set',
      setFilterConfig: { options: setOptions.map((v) => ({ value: v })) },
    },
    { field: 'vendor', headerName: 'Vendor', hide: true },
    { field: 'facility', headerName: 'Facility', hide: true },
  ];
}

/** Saved preference: vendor visible, facility hidden, vendor pulled to the front. */
const savedState: ColumnStateEntry[] = [
  { colId: 'vendor', hide: false },
  { colId: 'id', hide: false },
  { colId: 'name', hide: false },
  { colId: 'facility', hide: true },
];

interface HarnessHandles {
  api: GridApi | null;
  setOptions: (v: string[]) => void;
}

function renderHarness(
  onColumnStateChanged?: (state: ColumnStateEntry[], action: ColumnStateAction) => void,
  columnState: ColumnStateEntry[] | null = savedState,
) {
  const handles: HarnessHandles = { api: null, setOptions: () => {} };

  const Harness = () => {
    const [options, setOptions] = useState<string[]>([]);
    handles.setOptions = setOptions;
    return (
      <DataGrid<Row>
        rowData={rows}
        columnDefs={makeColumns(options)}
        height={300}
        columnState={columnState}
        onColumnStateChanged={onColumnStateChanged}
        onGridReady={(api) => {
          handles.api = api as GridApi;
        }}
      />
    );
  };

  const utils = render(<Harness />);
  return { ...utils, handles };
}

const visibility = (api: GridApi) =>
  api.getColumnState().map((c) => `${c.colId}:${c.hide ? 'hidden' : 'visible'}`);

const order = (api: GridApi) => api.getColumnState().map((c) => c.colId);

describe('DataGrid — declarative columnState', () => {
  it('applies columnState once the grid is ready', async () => {
    const { handles } = renderHarness();
    await waitFor(() => expect(handles.api).toBeTruthy());

    await waitFor(() => {
      expect(visibility(handles.api!)).toEqual([
        'vendor:visible',
        'id:visible',
        'name:visible',
        'facility:hidden',
      ]);
    });
  });

  it('applies columnState that arrives after the grid is ready', async () => {
    const handles: HarnessHandles = { api: null, setOptions: () => {} };
    let setState: ((s: ColumnStateEntry[] | null) => void) | null = null;

    const Harness = () => {
      const [state, _setState] = useState<ColumnStateEntry[] | null>(null);
      setState = _setState;
      return (
        <DataGrid<Row>
          rowData={rows}
          columnDefs={makeColumns([])}
          height={300}
          columnState={state}
          onGridReady={(api) => {
            handles.api = api as GridApi;
          }}
        />
      );
    };

    render(<Harness />);
    await waitFor(() => expect(handles.api).toBeTruthy());

    // Default state first: vendor/facility hidden via colDef
    expect(visibility(handles.api!)).toContain('vendor:hidden');

    // Preferences resolve from the server later
    act(() => setState!(savedState));

    await waitFor(() => {
      expect(visibility(handles.api!)).toContain('vendor:visible');
    });
  });

  it('re-applies columnState after columnDefs are replaced', async () => {
    const { handles } = renderHarness();
    await waitFor(() => expect(handles.api).toBeTruthy());
    await waitFor(() => expect(visibility(handles.api!)).toContain('vendor:visible'));

    // Async filter options arrive -> new columnDefs -> AG Grid rebuilds columns
    act(() => handles.setOptions(['customer-1']));

    await waitFor(() => {
      // `hide` from colDef must not win, and saved order must survive
      expect(visibility(handles.api!)).toEqual([
        'vendor:visible',
        'id:visible',
        'name:visible',
        'facility:hidden',
      ]);
      expect(order(handles.api!)).toEqual(['vendor', 'id', 'name', 'facility']);
    });
  });

  it('does not notify onColumnStateChanged for its own applies', async () => {
    const onColumnStateChanged = vi.fn();
    const { handles } = renderHarness(onColumnStateChanged);
    await waitFor(() => expect(handles.api).toBeTruthy());
    await waitFor(() => expect(visibility(handles.api!)).toContain('vendor:visible'));

    // Trigger a rebuild, which causes an internal re-apply
    act(() => handles.setOptions(['customer-1']));
    await waitFor(() => expect(order(handles.api!)[0]).toBe('vendor'));

    // Give any queued RAF notification a chance to fire
    await new Promise((r) => setTimeout(r, 50));

    expect(onColumnStateChanged).not.toHaveBeenCalled();
  });

  it('still reports genuine external API changes as action "api"', async () => {
    const onColumnStateChanged = vi.fn();
    const { handles } = renderHarness(onColumnStateChanged);
    await waitFor(() => expect(handles.api).toBeTruthy());
    await waitFor(() => expect(visibility(handles.api!)).toContain('vendor:visible'));

    onColumnStateChanged.mockClear();

    // Consumer calling the grid API directly is still surfaced
    act(() => {
      handles.api!.applyColumnState({ state: [{ colId: 'name', hide: true }] });
    });

    await waitFor(() => expect(onColumnStateChanged).toHaveBeenCalled());
    expect(onColumnStateChanged.mock.calls[0][1]).toBe('api');
  });

  it('leaves column state alone when columnState is not provided', async () => {
    const { handles } = renderHarness(undefined, null);
    await waitFor(() => expect(handles.api).toBeTruthy());

    // colDef defaults stand
    expect(visibility(handles.api!)).toEqual([
      'id:visible',
      'name:visible',
      'vendor:hidden',
      'facility:hidden',
    ]);
  });
});
