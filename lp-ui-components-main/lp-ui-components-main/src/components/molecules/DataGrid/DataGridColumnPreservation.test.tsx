import { describe, it, expect, vi } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';
import { useMemo, useState } from 'react';
import { DataGrid } from './DataGrid';
import type { LPColDef, ColumnStateEntry, ColumnStateAction } from './types';
import type { GridApi } from 'ag-grid-community';

/**
 * Column layout preservation across `columnDefs` rebuilds.
 *
 * AG Grid re-applies `hide` from each colDef whenever `columnDefs` are replaced. Pages whose
 * colDefs derive from async data — filter options, permissions — therefore lose the column
 * layout the user chose, at a moment that looks unrelated to the user (a sort, a page change).
 *
 * Mirrors the Processing Queue setup: vendor and facility are `hide: true` by default, and the
 * page rebuilds colDefs when newly-fetched rows contribute customer filter options.
 *
 * **Coverage note**: these tests drive visibility through `setColumnsVisible`, which works in
 * jsdom for hiding. Revealing a column that is `hide: true` in its colDef could not be made to
 * take effect through the grid API under jsdom — neither `setColumnsVisible` nor
 * `applyColumnState` had any effect, with no AG Grid warning emitted. The reveal direction is
 * therefore exercised through the `columnState` prop in `DataGridColumnState.test.tsx`, and it
 * shares the identical snapshot-and-restore code path as the hide direction covered here.
 * End-to-end confirmation of the reveal case needs a real browser.
 */

interface Row {
  id: number;
  vendor: string;
  facility: string;
}

const rows: Row[] = [{ id: 1, vendor: 'V', facility: 'F' }];

/** Mirrors `getProcessingQueueColumns`: vendor/facility hidden, options feed a set filter. */
function makeColumns(customerOptions: string[]): LPColDef<Row>[] {
  return [
    { field: 'id', headerName: 'ID' },
    {
      field: 'vendor',
      headerName: 'Vendor',
      hide: true,
      columnFilterType: 'set',
      setFilterConfig: { options: customerOptions.map((v) => ({ value: v })) },
    },
    { field: 'facility', headerName: 'Facility', hide: true },
  ];
}

const hiddenColumns = (api: GridApi): string[] =>
  api
    .getColumnState()
    .filter((col) => col.hide)
    .map((col) => col.colId);

interface Handles {
  api: GridApi | null;
  setCustomerOptions: (options: string[]) => void;
}

function renderHarness(options?: {
  columnState?: ColumnStateEntry[] | null;
  onColumnStateChanged?: (state: ColumnStateEntry[], action: ColumnStateAction) => void;
}) {
  const handles: Handles = { api: null, setCustomerOptions: () => {} };

  const Harness = () => {
    const [customerOptions, setCustomerOptions] = useState<string[]>([]);
    handles.setCustomerOptions = setCustomerOptions;
    // Memoized exactly as the real page does — identity changes only when options grow.
    const columnDefs = useMemo(() => makeColumns(customerOptions), [customerOptions]);

    return (
      <DataGrid<Row>
        rowData={rows}
        columnDefs={columnDefs}
        height={300}
        columnState={options?.columnState ?? null}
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

describe('DataGrid — column layout survives columnDefs rebuilds', () => {
  it('keeps a user visibility change through a colDefs rebuild, with no columnState prop', async () => {
    // Arrange — the inverse: a column the user hid must not reappear
    const { handles } = renderHarness();
    await waitFor(() => expect(handles.api).toBeTruthy());
    const api = handles.api as GridApi;

    // Act
    await act(async () => {
      api.setColumnsVisible(['id'], false);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(hiddenColumns(api)).toContain('id');

    await act(async () => {
      handles.setCustomerOptions(['CUST-1']);
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    // Assert
    expect(hiddenColumns(api)).toContain('id');
  });

  it('lets a supplied columnState stay authoritative over the live snapshot', async () => {
    // Arrange — consumer pins vendor visible declaratively
    const savedState: ColumnStateEntry[] = [
      { colId: 'id', hide: false },
      { colId: 'vendor', hide: false },
      { colId: 'facility', hide: true },
    ];
    const { handles } = renderHarness({ columnState: savedState });
    await waitFor(() => expect(handles.api).toBeTruthy());
    const api = handles.api as GridApi;
    await waitFor(() => expect(hiddenColumns(api)).toEqual(['facility']));

    // Act — rebuild colDefs
    await act(async () => {
      handles.setCustomerOptions(['CUST-1']);
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    // Assert — the consumer's state, not the live snapshot, decides
    expect(hiddenColumns(api)).toEqual(['facility']);
  });

  it('keeps an unsaved user change when colDefs rebuild and columnState is unchanged', async () => {
    // Arrange — the real Processing Queue situation: the consumer supplies saved preferences,
    // and the user then changes the layout. Persistence is debounced/filtered, so the prop has
    // not caught up yet. A colDefs rebuild must not discard what the user is looking at.
    const savedState: ColumnStateEntry[] = [
      { colId: 'id', hide: false },
      { colId: 'vendor', hide: false },
      { colId: 'facility', hide: true },
    ];
    const { handles } = renderHarness({ columnState: savedState });
    await waitFor(() => expect(handles.api).toBeTruthy());
    const api = handles.api as GridApi;
    await waitFor(() => expect(hiddenColumns(api)).toEqual(['facility']));

    // Act — user hides vendor; the prop still says vendor should be visible
    await act(async () => {
      api.setColumnsVisible(['vendor'], false);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(hiddenColumns(api)).toContain('vendor');

    // A sort brings in a new filter option, rebuilding colDefs
    await act(async () => {
      handles.setCustomerOptions(['CUST-1']);
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    // Assert — the stale prop must not resurrect vendor
    expect(hiddenColumns(api)).toContain('vendor');
  });

  it('does not report a columnDefs rebuild as a user action', async () => {
    // Arrange
    const onColumnStateChanged = vi.fn();
    const { handles } = renderHarness({ onColumnStateChanged });
    await waitFor(() => expect(handles.api).toBeTruthy());

    // Act — a rebuild with no user involvement
    await act(async () => {
      handles.setCustomerOptions(['CUST-1']);
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    // Assert — restoring our own snapshot must not look like the user changed something,
    // or consumers would persist a layout nobody asked for
    expect(onColumnStateChanged).not.toHaveBeenCalled();
  });
});
