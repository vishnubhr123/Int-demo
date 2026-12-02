import { describe, it, expect, vi } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';
import { useState } from 'react';
import { DataGrid } from './DataGrid';
import type { LPColDef, ColumnStateEntry, ColumnStateAction } from './types';
import type { GridApi } from 'ag-grid-community';

/**
 * Column visibility must survive an unrelated re-render.
 *
 * AG Grid's React wrapper diffs grid options by reference (`prevProps[key] !== value`) and
 * applies the result with `force: true`, so a deep-equal value still fires property listeners.
 * `defaultColDef` is registered against `recreateColumnDefs`, which rebuilds every column from
 * its colDef and re-applies `hide`. So handing AG Grid a new-but-identical `defaultColDef`
 * object silently resets column visibility, arriving as source `gridOptionsChanged`.
 *
 * DataGrid used to do exactly that on every render, for two independent reasons:
 *   - `defaultSortingOrder = ['asc','desc']` as an inline default parameter — a fresh array
 *     whenever the consumer omitted the prop, invalidating the `defaultColDef` memo.
 *   - the memo depended on `gridOptions?.defaultColDef`, which is a fresh object whenever the
 *     consumer passes `gridOptions` as an inline literal — the documented usage.
 *
 * These tests fix the `columnDefs` identity so `defaultColDef` is the only variable, and they
 * drive visibility only in the hide direction, which jsdom supports.
 */

interface Row {
  id: number;
  vendor: string;
}

const rows: Row[] = [{ id: 1, vendor: 'V' }];

/**
 * Module-level and with no `hide` flags, deliberately.
 *
 * Stable identity isolates `defaultColDef` as the only trigger, and because every column is
 * visible by default, a stray column rebuild shows up as a hidden column being *revealed* —
 * which jsdom reports reliably.
 */
const COLUMNS: LPColDef<Row>[] = [
  { field: 'id', headerName: 'ID' },
  { field: 'vendor', headerName: 'Vendor' },
];

const hiddenColumns = (api: GridApi): string[] =>
  api
    .getColumnState()
    .filter((col) => col.hide)
    .map((col) => col.colId);

interface Handles {
  api: GridApi | null;
  rerender: () => void;
  setLockPinned: (value: boolean) => void;
}

function renderHarness(options?: {
  onColumnStateChanged?: (state: ColumnStateEntry[], action: ColumnStateAction) => void;
}) {
  const handles: Handles = { api: null, rerender: () => {}, setLockPinned: () => {} };

  const Harness = () => {
    const [, setTick] = useState(0);
    const [lockPinned, setLockPinned] = useState(true);
    handles.rerender = () => setTick((tick) => tick + 1);
    handles.setLockPinned = setLockPinned;

    return (
      <DataGrid<Row>
        rowData={rows}
        columnDefs={COLUMNS}
        height={300}
        // Inline literal, mirroring ProcessingQueuePanel: a new `gridOptions` object with a
        // new nested `defaultColDef` on every single render. `defaultSortingOrder` is omitted
        // so its default parameter is exercised too.
        gridOptions={{ defaultColDef: { lockPinned } }}
        onColumnStateChanged={options?.onColumnStateChanged}
        onGridReady={(api) => {
          handles.api = api as GridApi;
        }}
      />
    );
  };

  const utils = render(<Harness />);
  return { ...utils, handles };
}

describe('DataGrid — column visibility survives re-renders that touch defaultColDef', () => {
  it('keeps a hidden column hidden across an unrelated re-render', async () => {
    // Arrange
    const { handles } = renderHarness();
    await waitFor(() => expect(handles.api).toBeTruthy());
    const api = handles.api as GridApi;

    await act(async () => {
      api.setColumnsVisible(['vendor'], false);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(hiddenColumns(api)).toEqual(['vendor']);

    // Act — a re-render that changes nothing the user cares about. This is what a loading
    // flag, a row count, or a SignalR tick does on a real page.
    await act(async () => {
      handles.rerender();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    // Assert — before the fix, the fresh `defaultColDef` reference recreated the columns and
    // `vendor` came back visible.
    expect(hiddenColumns(api)).toEqual(['vendor']);
  });

  it('survives many consecutive re-renders', async () => {
    // Arrange
    const { handles } = renderHarness();
    await waitFor(() => expect(handles.api).toBeTruthy());
    const api = handles.api as GridApi;

    await act(async () => {
      api.setColumnsVisible(['vendor'], false);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    // Act
    for (let i = 0; i < 5; i++) {
      await act(async () => {
        handles.rerender();
        await new Promise((resolve) => setTimeout(resolve, 30));
      });
    }

    // Assert
    expect(hiddenColumns(api)).toEqual(['vendor']);
  });

  it('does not report an unrelated re-render as a user action', async () => {
    // Arrange
    const onColumnStateChanged = vi.fn();
    const { handles } = renderHarness({ onColumnStateChanged });
    await waitFor(() => expect(handles.api).toBeTruthy());

    // Act
    await act(async () => {
      handles.rerender();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    // Assert — a spurious rebuild reported as a change is how consumers came to persist
    // layouts nobody asked for.
    expect(onColumnStateChanged).not.toHaveBeenCalled();
  });

  it('preserves visibility when defaultColDef genuinely changes', async () => {
    // Arrange — a real content change must still recreate columns (consumers rely on that),
    // but it must not cost the user their layout.
    const { handles } = renderHarness();
    await waitFor(() => expect(handles.api).toBeTruthy());
    const api = handles.api as GridApi;

    await act(async () => {
      api.setColumnsVisible(['vendor'], false);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(hiddenColumns(api)).toEqual(['vendor']);

    // Act — lockPinned true → false is a genuine change, so the recreate does happen and the
    // pre-recreate snapshot is what saves the layout.
    await act(async () => {
      handles.setLockPinned(false);
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    // Assert
    expect(hiddenColumns(api)).toEqual(['vendor']);
  });
});
