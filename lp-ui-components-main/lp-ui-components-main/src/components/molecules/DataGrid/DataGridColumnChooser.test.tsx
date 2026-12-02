import { describe, it, expect, afterEach } from 'vitest';
import { render, waitFor, cleanup } from '@testing-library/react';
import { DataGrid } from './DataGrid';
import { LP_COLUMN_CHOOSER_POPUP_CLASS } from './columnMenu';
import type { LPColDef } from './types';
import type { GridApi } from 'ag-grid-community';

interface Row {
  id: number;
  name: string;
  vendor: string;
}

const rows: Row[] = [
  { id: 1, name: 'Acme', vendor: 'North' },
  { id: 2, name: 'Globex', vendor: 'South' },
  { id: 3, name: 'Initech', vendor: 'East' },
];

const cols: LPColDef<Row>[] = [
  { field: 'id', headerName: 'ID' },
  { field: 'name', headerName: 'Name' },
  { field: 'vendor', headerName: 'Vendor' },
];

afterEach(() => {
  cleanup();
});

describe('DataGrid — governed column chooser styling (Manage Columns)', () => {
  // Seam: the native column chooser popup ("Manage Columns" / "Choose columns")
  // is rendered by AG Grid at document.body, OUTSIDE the component. The governed
  // design-system styling reaches it because postProcessPopup tags the popup with
  // LP_COLUMN_CHOOSER_POPUP_CLASS and the CSS in DATA_GRID_POPUP_STYLES targets
  // that exact class.
  //
  // UNVERIFIED (jsdom): `api.showColumnChooser()` cannot fully mount here —
  // AG Grid's chooser Dialog calls into layout APIs (`offsetParent.clientHeight`)
  // that jsdom does not implement, throwing before postProcessPopup fires. The
  // real end-to-end mount + class tagging is verified in Storybook
  // (DataGridColumnChooser.stories.tsx, GovernedColumnChooser). Here we assert
  // the seam deterministically: the grid mounts with the governed menu enabled
  // and exposes the chooser API, and the class string the CSS targets is the
  // exact string the labeler emits (asserted in columnMenu.test.ts). The grid
  // itself must render without error with enableColumnMenu set.
  it('mounts with the governed menu enabled and exposes the native chooser API', async () => {
    let api: GridApi | null = null;

    render(
      <DataGrid<Row>
        rowData={rows}
        columnDefs={cols}
        height={300}
        enableColumnMenu
        onGridReady={(a) => {
          api = a as GridApi;
        }}
      />,
    );

    await waitFor(() => expect(api).toBeTruthy());
    // The native chooser entry point exists (the governed menu's "Manage
    // Columns" defaults to this). No governed popup is tagged until it opens.
    expect(typeof api!.showColumnChooser).toBe('function');
    expect(document.body.querySelector(`.${LP_COLUMN_CHOOSER_POPUP_CLASS}`)).toBeNull();
  });

  it('does not break grids that leave the column menu disabled (no popup tagging path)', async () => {
    let api: GridApi | null = null;

    render(
      <DataGrid<Row>
        rowData={rows}
        columnDefs={cols}
        height={300}
        onGridReady={(a) => {
          api = a as GridApi;
        }}
      />,
    );

    await waitFor(() => expect(api).toBeTruthy());
    // Grid is operable; no governed chooser popup exists yet.
    expect(document.body.querySelector(`.${LP_COLUMN_CHOOSER_POPUP_CLASS}`)).toBeNull();
  });
});
