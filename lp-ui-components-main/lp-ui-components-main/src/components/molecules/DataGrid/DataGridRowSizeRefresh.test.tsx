import { describe, it, expect, afterEach } from 'vitest';
import { render, waitFor, screen, cleanup, act } from '@testing-library/react';
import { useState } from 'react';
import { DataGrid } from './DataGrid';
import type { LPColDef } from './types';
import type { GridApi } from 'ag-grid-community';

interface Row {
  id: number;
  name: string;
  vendor: string;
}

const makeRows = (seed: number): Row[] => [
  { id: seed, name: `Name ${seed}`, vendor: `Vendor ${seed}` },
  { id: seed + 1, name: `Name ${seed + 1}`, vendor: `Vendor ${seed + 1}` },
];

const cols: LPColDef<Row>[] = [
  { field: 'id', headerName: 'ID' },
  { field: 'name', headerName: 'Name' },
  { field: 'vendor', headerName: 'Vendor' },
];

afterEach(() => {
  cleanup();
});

/**
 * Regression test for the "Row Size popover auto-opens then closes on refresh"
 * bug. Root cause: passing `columnMenuActions` as an inline object literal made
 * `resolvedMenuActions` (and therefore getMainMenuItems/postProcessPopup) churn
 * identity on every parent re-render, forcing AG Grid to re-process the column
 * menu on a data refresh and flashing the governed Row Size panel.
 * See .agents/tasks/datagrid-column-menu/rowsize-autoopen-on-refresh.md.
 *
 * The fix reads consumer actions from a ref so those grid-option identities stay
 * stable across refresh; the panel must NOT appear unless the user activates it.
 */
describe('DataGrid — Row Size popover stability across refresh', () => {
  it('does not auto-open the Row Size dialog when rowData refreshes (inline columnMenuActions)', async () => {
    let api: GridApi | null = null;
    let refresh: (() => void) | null = null;

    const Harness = () => {
      const [seed, setSeed] = useState(0);
      refresh = () => setSeed((s) => s + 10);
      return (
        <DataGrid<Row>
          rowData={makeRows(seed)}
          columnDefs={cols}
          height={300}
          enableColumnMenu
          // Inline object literal on purpose: a NEW identity every render, which
          // is the exact consumer pattern that triggered the bug.
          columnMenuActions={{ onResetColumns: ({ api: a }) => a.resetColumnState() }}
          onGridReady={(a) => {
            api = a as GridApi;
          }}
        />
      );
    };

    render(<Harness />);
    await waitFor(() => expect(api).toBeTruthy());

    // No dialog before any interaction.
    expect(screen.queryByRole('dialog', { name: 'Row Size' })).toBeNull();

    // Simulate several data refreshes (each re-renders with a fresh inline object).
    for (let i = 0; i < 3; i++) {
      act(() => {
        refresh!();
      });
      // Let effects and a couple of frames settle.
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
      // The Row Size popover must never appear from a refresh alone.
      expect(screen.queryByRole('dialog', { name: 'Row Size' })).toBeNull();
    }
  });
});
