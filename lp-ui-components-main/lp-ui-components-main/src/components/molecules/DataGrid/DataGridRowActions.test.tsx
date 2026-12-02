import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { DataGrid } from './DataGrid';
import type { LPColDef, DataGridRowActionsConfig } from './types';

interface FacilityRow {
  id: number;
  facilityCode: string;
  bedCount: number | null;
}

const rows: FacilityRow[] = [
  { id: 1, facilityCode: 'AL-ERI-001', bedCount: 57 },
  { id: 2, facilityCode: 'AL-DAY-005', bedCount: null },
];

const columns: LPColDef<FacilityRow>[] = [
  { field: 'facilityCode', headerName: 'Facility Code' },
  { field: 'bedCount', headerName: 'Bed Count', columnFilterType: 'number' },
];

/** The generated actions column renders cells with this class. */
const ACTIONS_CELL = '.ag-cell.lp-datagrid-row-actions';

afterEach(cleanup);

describe('DataGrid rowActions (FR-08)', () => {
  it('does NOT render an actions column when rowActions is omitted (FR-08.2)', async () => {
    const { container } = render(
      <DataGrid<FacilityRow> rowData={rows} columnDefs={columns} height={300} getRowId={(p) => String(p.data.id)} />,
    );
    await waitFor(() => expect(container.querySelector('.ag-row')).toBeTruthy());
    expect(container.querySelector(ACTIONS_CELL)).toBeNull();
    // The actions colId must not exist either.
    expect(container.querySelector('[col-id="lp-row-actions"]')).toBeNull();
  });

  it('renders a pinned-right actions column with a 3-dot trigger per row when rowActions is set', async () => {
    const rowActions: DataGridRowActionsConfig<FacilityRow> = {
      items: [{ id: 'edit', label: 'Edit', icon: 'pen-to-square', onSelect: vi.fn() }],
    };
    const { container } = render(
      <DataGrid<FacilityRow>
        rowData={rows}
        columnDefs={columns}
        rowActions={rowActions}
        height={300}
        getRowId={(p) => String(p.data.id)}
      />,
    );
    await waitFor(() => expect(container.querySelectorAll('.ag-row').length).toBeGreaterThan(0));

    const actionCells = container.querySelectorAll(ACTIONS_CELL);
    expect(actionCells).toHaveLength(rows.length);

    // The actions column is pinned right.
    const actionsHeader = container.querySelector('[col-id="lp-row-actions"]');
    expect(actionsHeader).toBeTruthy();

    // Each cell has a menu trigger button.
    const triggers = container.querySelectorAll(`${ACTIONS_CELL} button[aria-haspopup="menu"]`);
    expect(triggers).toHaveLength(rows.length);
  });

  it('fires onSelect with the row data when Edit is activated (callback variant)', async () => {
    const onEdit = vi.fn();
    const rowActions: DataGridRowActionsConfig<FacilityRow> = {
      getRowLabel: (row) => row.facilityCode,
      items: [{ id: 'edit', label: 'Edit', icon: 'pen-to-square', onSelect: onEdit }],
    };
    const { container } = render(
      <DataGrid<FacilityRow>
        rowData={rows}
        columnDefs={columns}
        rowActions={rowActions}
        height={300}
        getRowId={(p) => String(p.data.id)}
      />,
    );
    await waitFor(() => expect(container.querySelector(ACTIONS_CELL)).toBeTruthy());

    // Open AL-ERI-001's menu (row 1), then click Edit.
    const trigger = Array.from(
      container.querySelectorAll<HTMLButtonElement>(`${ACTIONS_CELL} button[aria-haspopup="menu"]`),
    ).find((btn) => btn.getAttribute('aria-label')?.includes('AL-ERI-001'));
    expect(trigger).toBeTruthy();
    fireEvent.click(trigger!);

    const editItem = await waitFor(() => {
      // The menu is portaled to document.body, so query the document, not `container`.
      const openSurface = document.querySelector('.lp-dropdown-menu__surface--open');
      const el = openSurface
        ? Array.from(openSurface.querySelectorAll('[role="menuitem"]')).find((n) =>
            n.textContent?.includes('Edit'),
          )
        : null;
      if (!el) throw new Error('Edit item not rendered');
      return el as HTMLElement;
    });
    fireEvent.click(editItem);

    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith(rows[0]);
  });

  it('renders Edit as an anchor built from getHref (href variant)', async () => {
    const rowActions: DataGridRowActionsConfig<FacilityRow> = {
      getRowLabel: (row) => row.facilityCode,
      items: [{ id: 'edit', label: 'Edit', icon: 'pen-to-square', getHref: (row) => `/facilities/${row.id}/edit` }],
    };
    const { container } = render(
      <DataGrid<FacilityRow>
        rowData={rows}
        columnDefs={columns}
        rowActions={rowActions}
        height={300}
        getRowId={(p) => String(p.data.id)}
      />,
    );
    await waitFor(() => expect(container.querySelector(ACTIONS_CELL)).toBeTruthy());

    const trigger = Array.from(
      container.querySelectorAll<HTMLButtonElement>(`${ACTIONS_CELL} button[aria-haspopup="menu"]`),
    ).find((btn) => btn.getAttribute('aria-label')?.includes('AL-ERI-001'));
    fireEvent.click(trigger!);

    const editAnchor = await waitFor(() => {
      // Portaled to document.body — scope to the open surface in the document.
      const el = document.querySelector<HTMLAnchorElement>(
        '.lp-dropdown-menu__surface--open a[role="menuitem"]',
      );
      if (!el) throw new Error('Edit anchor not rendered');
      return el;
    });
    // Anchor points at the href the parent built for row 1.
    expect(editAnchor.getAttribute('href')).toBe('/facilities/1/edit');
  });

  it('hides an item for rows where hidden() returns true', async () => {
    const rowActions: DataGridRowActionsConfig<FacilityRow> = {
      // getRowLabel makes each trigger's aria-label carry the facility code, so a
      // specific row's menu can be targeted without depending on AG Grid's DOM layout.
      getRowLabel: (row) => row.facilityCode,
      items: [
        { id: 'edit', label: 'Edit', onSelect: vi.fn() },
        { id: 'delete', label: 'Delete', destructive: true, hidden: (row) => row.bedCount == null, onSelect: vi.fn() },
      ],
    };
    const { container } = render(
      <DataGrid<FacilityRow>
        rowData={rows}
        columnDefs={columns}
        rowActions={rowActions}
        height={300}
        getRowId={(p) => String(p.data.id)}
      />,
    );
    await waitFor(() => expect(container.querySelectorAll(ACTIONS_CELL)).toHaveLength(rows.length));

    // Row AL-DAY-005 has bedCount null → Delete must be hidden there. Target that
    // row's trigger by its accessible label (set via getRowLabel).
    const row2Trigger = Array.from(
      container.querySelectorAll<HTMLButtonElement>(`${ACTIONS_CELL} button[aria-haspopup="menu"]`),
    ).find((btn) => btn.getAttribute('aria-label')?.includes('AL-DAY-005'));
    expect(row2Trigger).toBeTruthy();
    fireEvent.click(row2Trigger!);

    await waitFor(() => {
      // Portaled to document.body; only the open row's menu is mounted at a time.
      const openSurface = document.querySelector('.lp-dropdown-menu__surface--open');
      if (!openSurface) throw new Error('menu not open yet');
      const labels = Array.from(openSurface.querySelectorAll('[role="menuitem"]')).map((n) => n.textContent);
      expect(labels.some((l) => l?.includes('Edit'))).toBe(true);
      expect(labels.some((l) => l?.includes('Delete'))).toBe(false);
    });
  });

  // ─── Regression guards ──────────────────────────────────────────────────

  describe('regressions', () => {
    const editOnly: DataGridRowActionsConfig<FacilityRow> = {
      getRowLabel: (row) => row.facilityCode,
      items: [{ id: 'edit', label: 'Edit', icon: 'pen-to-square', getHref: (row) => `/facilities/${row.id}/edit` }],
    };

    function openFirstMenu(container: HTMLElement) {
      const trigger = Array.from(
        container.querySelectorAll<HTMLButtonElement>(`${ACTIONS_CELL} button[aria-haspopup="menu"]`),
      ).find((btn) => btn.getAttribute('aria-label')?.includes('AL-ERI-001'));
      if (!trigger) throw new Error('trigger not found');
      fireEvent.click(trigger);
      return trigger;
    }

    it('focuses the first item without scrolling the page on open (no scroll-to-top jump)', async () => {
      // The portaled surface is position:fixed; a plain focus() would scroll the page to
      // reveal it. The fix passes { preventScroll: true }. Spy on focus() and inspect only
      // the calls targeting the dropdown's own elements (trigger + menu items), so unrelated
      // grid/cell focus calls don't affect the assertion.
      const focusSpy = vi.spyOn(HTMLElement.prototype, 'focus');
      try {
        const { container } = render(
          <DataGrid<FacilityRow>
            rowData={rows}
            columnDefs={columns}
            rowActions={editOnly}
            height={300}
            getRowId={(p) => String(p.data.id)}
          />,
        );
        await waitFor(() => expect(container.querySelector(ACTIONS_CELL)).toBeTruthy());

        openFirstMenu(container);

        const isDropdownElement = (el: HTMLElement | undefined) =>
          !!el &&
          (el.classList.contains('lp-dropdown-menu__item') ||
            el.classList.contains('lp-dropdown-menu__trigger'));

        // Collects focus() calls whose receiver is one of the dropdown's own elements.
        const dropdownFocusCalls = () => {
          const instances = focusSpy.mock.instances as unknown as HTMLElement[];
          return focusSpy.mock.calls
            .map((args, i) => ({ opts: args[0] as FocusOptions | undefined, target: instances[i] }))
            .filter((c) => isDropdownElement(c.target));
        };

        // The dropdown's own focus (first menu item on open) must have happened…
        await waitFor(() => expect(dropdownFocusCalls().length).toBeGreaterThan(0));

        // …and EVERY dropdown focus must pass preventScroll:true — a call without it is
        // exactly the bug that scrolled the page to the top.
        for (const call of dropdownFocusCalls()) {
          expect(call.opts?.preventScroll).toBe(true);
        }
      } finally {
        focusSpy.mockRestore();
      }
    });

    it('renders the open menu in a document.body portal, not inside the grid container', async () => {
      const { container } = render(
        <DataGrid<FacilityRow>
          rowData={rows}
          columnDefs={columns}
          rowActions={editOnly}
          height={300}
          getRowId={(p) => String(p.data.id)}
        />,
      );
      await waitFor(() => expect(container.querySelector(ACTIONS_CELL)).toBeTruthy());

      openFirstMenu(container);

      await waitFor(() => {
        const surface = document.querySelector('.lp-dropdown-menu__surface--open');
        expect(surface).toBeTruthy();
        // The portal mounts under <body>, outside the Testing Library container.
        expect(container.contains(surface)).toBe(false);
        // The portal root carries the portal marker class.
        expect(surface?.classList.contains('lp-dropdown-menu__surface--portal')).toBe(true);
      });
    });

    it('renders the Edit anchor as a link with the menu-item class and no inline underline', async () => {
      const { container } = render(
        <DataGrid<FacilityRow>
          rowData={rows}
          columnDefs={columns}
          rowActions={editOnly}
          height={300}
          getRowId={(p) => String(p.data.id)}
        />,
      );
      await waitFor(() => expect(container.querySelector(ACTIONS_CELL)).toBeTruthy());

      openFirstMenu(container);

      const anchor = await waitFor(() => {
        const el = document.querySelector<HTMLAnchorElement>(
          '.lp-dropdown-menu__surface--open a[role="menuitem"]',
        );
        if (!el) throw new Error('anchor not rendered');
        return el;
      });

      // Shares the item class so the (full-width, no-underline, box-sizing) CSS applies.
      expect(anchor.classList.contains('lp-dropdown-menu__item')).toBe(true);
      // No inline text-decoration that would reintroduce the underline.
      expect(anchor.style.textDecoration).toBe('');
      expect(anchor.getAttribute('href')).toBe('/facilities/1/edit');
    });
  });
});
