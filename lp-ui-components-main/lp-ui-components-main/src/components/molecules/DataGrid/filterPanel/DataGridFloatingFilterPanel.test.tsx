import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import { useState } from 'react';
import type { GridApi } from 'ag-grid-community';
import { DataGrid } from '../DataGrid';
import type { LPColDef } from '../types';

interface Row {
  id: number;
  name: string;
  vendor: string;
}

const rows: Row[] = [
  { id: 1, name: 'Alpha', vendor: 'Acme' },
  { id: 2, name: 'Beta', vendor: 'Bolt' },
];
const cols: LPColDef<Row>[] = [
  { field: 'name', headerName: 'Name', columnFilterType: 'text' },
  { field: 'vendor', headerName: 'Vendor', columnFilterType: 'text' },
];

function Harness({ onApi, withColumns = false }: { onApi: (api: GridApi) => void; withColumns?: boolean }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  return (
    <>
      <span data-testid="launcher-host" ref={setHost} />
      <DataGrid<Row>
        rowData={rows}
        columnDefs={cols}
        height={300}
        enableHeaderFilters
        {...(withColumns ? { columnPanel: { position: 'right' as const, hiddenByDefault: false } } : {})}
        filterPanel={{ presentation: 'floating', launcherHost: host, launcherLabel: 'Invoices' }}
        onGridReady={(api) => onApi(api as GridApi)}
      />
    </>
  );
}

const launcher = () => screen.getByRole('button', { name: /Manage filters for Invoices/ });

describe('DataGrid floating Filters panel', () => {
  it('renders the launcher into the host and opens a Filters dialog', async () => {
    let api: GridApi | null = null;
    render(<Harness onApi={(a) => (api = a)} />);
    await waitFor(() => expect(api).toBeTruthy());
    expect(screen.getByTestId('launcher-host').contains(launcher())).toBe(true);
    expect(launcher().getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(launcher());
    const dialog = await screen.findByRole('dialog', { name: 'Filters' });
    expect(dialog.getAttribute('aria-modal')).toBe('false');
    expect(launcher().getAttribute('aria-expanded')).toBe('true');
    await waitFor(() => expect(api!.getOpenedToolPanel()).toBe('filters'));
  });

  it('closes with the close button and with Escape', async () => {
    let api: GridApi | null = null;
    render(<Harness onApi={(a) => (api = a)} />);
    await waitFor(() => expect(api).toBeTruthy());

    fireEvent.click(launcher());
    await screen.findByRole('dialog', { name: 'Filters' });
    fireEvent.click(screen.getByRole('button', { name: 'Close filters' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Filters' })).toBeNull());

    fireEvent.click(launcher());
    const dialog = await screen.findByRole('dialog', { name: 'Filters' });
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Filters' })).toBeNull());
  });

  it('fills the funnel and offers Clear all filters while a filter is active', async () => {
    let api: GridApi | null = null;
    render(<Harness onApi={(a) => (api = a)} />);
    await waitFor(() => expect(api).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Clear all filters' })).toBeNull();

    await act(async () => {
      await api!.setColumnFilterModel('name', { filterType: 'text', type: 'contains', filter: 'al' });
      api!.onFilterChanged();
    });
    await waitFor(() => expect(launcher().getAttribute('aria-label')).toMatch(/1 active/));

    fireEvent.click(screen.getByRole('button', { name: 'Clear all filters' }));
    await waitFor(() => expect(api!.getFilterModel()).toEqual({}));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Clear all filters' })).toBeNull());
  });

  it('hides the Filters side-bar button but keeps the Columns button', async () => {
    let api: GridApi | null = null;
    const { container } = render(<Harness onApi={(a) => (api = a)} withColumns />);
    await waitFor(() => expect(api).toBeTruthy());
    await waitFor(() => {
      const buttons = Array.from(container.querySelectorAll<HTMLElement>('.ag-side-buttons .ag-side-button'));
      expect(buttons).toHaveLength(2);
      expect(buttons[0].hidden).toBe(false);
      expect(buttons[1].hidden).toBe(true);
    });
  });

  it('re-parents grid popups to document.body while the dialog is open and restores them on close', async () => {
    let api: GridApi | null = null;
    render(<Harness onApi={(a) => (api = a)} />);
    await waitFor(() => expect(api).toBeTruthy());
    const before = api!.getGridOption('popupParent');

    fireEvent.click(launcher());
    await screen.findByRole('dialog', { name: 'Filters' });
    await waitFor(() => expect(api!.getGridOption('popupParent')).toBe(document.body));

    fireEvent.click(screen.getByRole('button', { name: 'Close filters' }));
    await waitFor(() => expect(api!.getGridOption('popupParent')).toBe(before));
  });

  it("mounts the tool panel inside the grid's own theme wrappers", async () => {
    let api: GridApi | null = null;
    render(<Harness onApi={(a) => (api = a)} />);
    await waitFor(() => expect(api).toBeTruthy());

    fireEvent.click(launcher());
    const dialog = await screen.findByRole('dialog', { name: 'Filters' });
    const gridElement = document.querySelector(`[grid-id="${api!.getGridId()}"]`)!;
    const gridChain: string[] = [];
    let node = gridElement.closest('.ag-styled-root');
    while (node && gridChain.length < 3) {
      gridChain.unshift(node.className);
      node = node.parentElement?.closest('.ag-styled-root') ?? null;
    }
    const dialogChain = Array.from(
      dialog.querySelectorAll(
        '.lp-datagrid-filter-panel__host > .ag-styled-root, .lp-datagrid-filter-panel__host > .ag-styled-root > .ag-styled-root, .lp-datagrid-filter-panel__host > .ag-styled-root > .ag-styled-root > .ag-styled-root',
      ),
    ) // AG Grid tags the mount point it is given with ag-tool-panel-external.
      .map((element) => element.className.replace(' ag-tool-panel-external', ''));
    expect(gridChain).toHaveLength(3);
    expect(dialogChain).toEqual(gridChain);
    await waitFor(() =>
      expect(dialog.querySelector('.ag-styled-root .ag-styled-root .ag-styled-root .ag-filter-panel')).toBeTruthy(),
    );
  });
});
