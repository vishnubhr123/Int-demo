import { useState, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { within, userEvent, waitFor, expect } from 'storybook/test';
import { DataGrid } from './DataGrid';
import type { DataGridProps, LPColDef } from './types';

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
  title: 'Molecules/DataGrid/Column Menu',
  component: DataGrid,
  parameters: {
    docs: {
      description: {
        component:
          'Governed LP column header menu, aligned with the design-system AG Grid doctrine ' +
          '(patterns/ag-grid-design-system.md, "Column And Filter Management"). The column menu ' +
          'is the canonical management entry point: it composes native AG Grid commands with ' +
          'LP-owned entries (Choose columns, pinning, auto-size, Row Size, and reset commands) ' +
          'under a labelled "Global Grid Settings" section. Sorting is intentionally kept OUT of the ' +
          'menu — it stays on the column header. Opt in with `columnMenuActions` (requires ' +
          '`enableColumnMenu`).',
      },
    },
  },
};

export default meta;
type Story = StoryObj<DataGridProps<SampleRow>>;

/** Shared base args for the governed-menu stories (spread into each story's
 * `args` so the common dataset/size/opt-in is declared once). */
const baseArgs = {
  rowData: sampleData,
  columnDefs: columns,
  height: 400,
  enableColumnMenu: true,
} satisfies Partial<DataGridProps<SampleRow>>;

/** Interaction helper: wait for the first column's header menu button and click
 * it to open the governed column menu. Shared by the interaction `play` tests. */
async function openColumnHeaderMenu(canvasElement: HTMLElement): Promise<void> {
  await waitFor(() =>
    expect(canvasElement.querySelector('.ag-header-cell-menu-button')).not.toBeNull(),
  );
  const header = canvasElement.querySelector<HTMLElement>(
    '.ag-header-cell:has(.ag-header-cell-menu-button)',
  )!;
  await userEvent.click(header.querySelector<HTMLElement>('.ag-header-cell-menu-button')!);
}

/**
 * Default governed menu — pass `columnMenuActions` to opt in.
 *
 * Open any column header menu (hamburger icon). "Choose columns" opens the native
 * column chooser, pinning and auto-size are available, and "Reset Columns" restores
 * column-definition defaults. Sorting is NOT in the menu; it lives on the header.
 */
export const GovernedMenu: Story = {
  args: {
    ...baseArgs,
    columnMenuActions: true,
  },
};

/**
 * Custom actions — supply callbacks for Row Size and Reset Columns.
 *
 * `onOpenGridSettings` and `onResetColumns` are wired to app-owned handlers
 * here. Items without a handler render disabled; `onOpenColumnManager`
 * defaults to opening the native column chooser.
 */
export const CustomActions: Story = {
  render: (args) => {
    const [log, setLog] = useState<{ id: number; text: string }[]>([]);
    const nextId = useRef(0);
    const push = (text: string) =>
      setLog((prev) => [{ id: nextId.current++, text }, ...prev].slice(0, 6));
    return (
      <div>
        <DataGrid
          {...args}
          columnMenuActions={{
            onOpenGridSettings: () => push('Row Size / Grid settings opened'),
            onResetColumns: ({ api }) => {
              api.resetColumnState();
              push('Reset Columns');
            },
          }}
        />
        <div
          style={{
            marginTop: 8,
            fontFamily: 'var(--lp-font-family, Inter, sans-serif)',
            fontSize: 12,
            color: 'var(--lp-color-text-muted, #8a94a6)',
          }}
        >
          {log.length === 0
            ? 'Menu action log will appear here.'
            : log.map((entry) => <div key={entry.id}>{entry.text}</div>)}
        </div>
      </div>
    );
  },
  args: baseArgs,
};

/**
 * Capability toggles — hide the pinning and auto-size groups.
 *
 * `columnMenuCapabilities` turns individual command groups off while keeping the
 * rest of the governed menu intact.
 */
export const CapabilityToggles: Story = {
  args: {
    ...baseArgs,
    columnMenuActions: true,
    columnMenuCapabilities: {
      pinning: false,
      sizing: false,
    },
  },
};

/**
 * Row Size flow (interaction test). Ported from the design-system
 * `GridHeaderSettings.Default` play, adapted to LP density tiers.
 *
 * Opens a column header menu, opens the Row Size panel, cycles every density
 * tier verifying the live row height, resets to recommended (Compact), and
 * closes with the close button. The panel is anchored to the header and the
 * grid re-sizes rows immediately on each selection.
 */
export const RowSize: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Open the column menu, choose Row Size, and change the density. The grid ' +
          'resizes rows live. Reset to recommended returns to Compact (the default tier). ' +
          'This story is for visual review — it does not auto-open the panel. The scripted ' +
          'open/cycle/reset/close flow lives in the RowSizeInteraction story.',
      },
    },
  },
  args: {
    ...baseArgs,
    columnMenuActions: true,
  },
};

/**
 * Row Size flow (interaction test). Ported from the design-system
 * `GridHeaderSettings.Default` play, adapted to LP density tiers.
 *
 * Opens a column header menu, opens the Row Size panel, cycles every density
 * tier verifying the live row height, resets to recommended (Compact), and
 * closes with the close button. This story runs its `play` on load, so the
 * panel opens and closes automatically — that is the test driving it, not a
 * component behaviour. For a static view use the RowSize story above.
 */
export const RowSizeInteraction: Story = {
  tags: ['interaction'],
  parameters: {
    docs: {
      description: {
        story:
          'Automated interaction test: opens the column menu, opens Row Size, cycles every ' +
          'density tier verifying live row height, resets to recommended, and closes.',
      },
    },
  },
  args: {
    ...baseArgs,
    columnMenuActions: true,
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);

    await openColumnHeaderMenu(canvasElement);

    // The governed menu excludes sort commands and includes Row Size + Reset Columns.
    await page.findByRole('menuitem', { name: /^row size$/i });
    expect(
      page.queryByRole('menuitem', { name: /Sort Ascending|Sort Descending|Unsort/i }),
    ).not.toBeInTheDocument();
    expect(page.getAllByRole('menuitem', { name: /^reset columns$/i })).toHaveLength(1);

    // Open the Row Size panel.
    await userEvent.click(await page.findByRole('menuitem', { name: /^row size$/i }));
    const dialog = await page.findByRole('dialog', { name: 'Row Size' });
    expect(dialog).toHaveAttribute('aria-modal', 'false');

    // Options render in DS order; Compact is the recommended default.
    expect(within(dialog).getAllByRole('radio').map((r) => r.closest('label')!.textContent?.trim())).toEqual([
      'Relaxed',
      'Standard',
      'Compact',
      'Dense',
    ]);
    expect(within(dialog).getByRole('radio', { name: 'Compact' })).toBeChecked();

    // Cycle every tier and verify the live row height. Selecting a tier mutates
    // the grid, so each step must settle before the next — chain them
    // sequentially via reduce rather than awaiting inside a loop.
    const tiers: ReadonlyArray<[string, string, number]> = [
      ['Relaxed', 'comfortable', 42],
      ['Standard', 'standard', 36],
      ['Compact', 'compact', 32],
      ['Dense', 'ultra-compact', 28],
    ];
    const selectTier = async ([label, density, rowHeight]: readonly [string, string, number]) => {
      await userEvent.click(within(dialog).getByRole('radio', { name: label }));
      await waitFor(() => {
        expect(canvasElement.querySelector('.lp-datagrid-container')).toHaveAttribute('data-density', density);
        expect(canvasElement.querySelector('.ag-row')!.getBoundingClientRect().height).toBe(rowHeight);
      });
    };
    await tiers.reduce<Promise<void>>((chain, tier) => chain.then(() => selectTier(tier)), Promise.resolve());

    // Reset to recommended → Compact (32px).
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reset to recommended' }));
    expect(within(dialog).getByRole('radio', { name: 'Compact' })).toBeChecked();
    await waitFor(() =>
      expect(canvasElement.querySelector('.ag-row')!.getBoundingClientRect().height).toBe(32),
    );

    // Close the panel.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close row size' }));
    await waitFor(() =>
      expect(page.queryByRole('dialog', { name: 'Row Size' })).not.toBeInTheDocument(),
    );
  },
};

/**
 * Governed column chooser ("Manage Columns") — the design-system approach.
 *
 * The column menu's "Choose columns" item opens AG Grid's NATIVE column chooser
 * (`api.showColumnChooser()`). Per the design-system doctrine
 * (`components/organisms/grid-floating-tool-panel.yaml`: "Keep AG Grid's native
 * column chooser and allow LeapfrogDataGrid to apply its governed theme and
 * popup class"), we do NOT build a replacement modal — we theme the native
 * chooser popup. `postProcessPopup` tags it `lp-datagrid-column-chooser` and the
 * shared popup CSS aligns its 48px header band, 40px option rows, selection
 * colour, radius and elevation with the rest of the DataGrid surfaces.
 *
 * This story also verifies the real end-to-end mount + class tagging that jsdom
 * cannot (see the UNVERIFIED note in DataGridColumnChooser.test.tsx).
 */
export const GovernedColumnChooser: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Open a column header menu and choose "Choose columns". The native AG Grid ' +
          'column chooser opens, themed to match the design system via the ' +
          '`lp-datagrid-column-chooser` popup class.',
      },
    },
  },
  args: {
    ...baseArgs,
    columnMenuActions: true,
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);

    await openColumnHeaderMenu(canvasElement);

    // Choose columns opens the native chooser.
    await userEvent.click(await page.findByRole('menuitem', { name: /^choose columns$/i }));

    // The chooser popup mounts at document.body and is tagged with the governed
    // class so the design-system styling applies (the seam this feature owns).
    await waitFor(() =>
      expect(
        canvasElement.ownerDocument.body.querySelector('.lp-datagrid-column-chooser'),
      ).not.toBeNull(),
    );
  },
};

/**
 * Two independent grids with identical column ids (interaction test).
 *
 * Opening Row Size from the SECOND grid must anchor the panel under that
 * grid's header — never under the same-named column of the first grid. Each
 * grid owns its own Row Size panel and density. Mirrors the design-system
 * `GridHeaderSettings.IndependentGrids` story.
 */
export const IndependentGrids: Story = {
  tags: ['interaction'],
  parameters: {
    docs: {
      description: {
        story:
          'Two grids sharing column ids. Row Size opened from either grid anchors to that ' +
          "grid's own header and changes only that grid's row size.",
      },
    },
  },
  render: (args) => (
    <div style={{ display: 'grid', gap: 24 }}>
      <div data-testid="grid-a">
        <DataGrid {...args} id="grid-a" height={260} />
      </div>
      <div data-testid="grid-b">
        <DataGrid {...args} id="grid-b" height={260} />
      </div>
    </div>
  ),
  args: {
    ...baseArgs,
    columnMenuActions: true,
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const gridB = canvasElement.querySelector<HTMLElement>('[data-testid="grid-b"] .lp-datagrid-container')!;
    const gridA = canvasElement.querySelector<HTMLElement>('[data-testid="grid-a"] .lp-datagrid-container')!;

    await waitFor(() => expect(gridB.querySelector('.ag-header-cell-menu-button')).not.toBeNull());
    const headerB = gridB.querySelector<HTMLElement>('.ag-header-cell[col-id="name"]')!;
    const buttonB = headerB.querySelector<HTMLElement>('.ag-header-cell-menu-button')!;
    await userEvent.click(buttonB);
    await userEvent.click(await page.findByRole('menuitem', { name: /^row size$/i }));

    const dialog = await page.findByRole('dialog', { name: 'Row Size' });
    // The panel belongs to grid B (it is portaled to document.body, so ownership
    // is asserted via its labelled region) and sits directly under grid B's
    // menu button.
    expect(within(dialog).getByRole('region', { name: 'grid-b row size' })).toBeInTheDocument();
    expect(gridB.contains(dialog)).toBe(false);
    const anchor = buttonB.getBoundingClientRect();
    const panel = dialog.getBoundingClientRect();
    expect(Math.round(panel.top)).toBe(Math.round(anchor.bottom + 8));
    expect(Math.abs(panel.left - anchor.left)).toBeLessThan(1);

    // Changing row size affects grid B only.
    await userEvent.click(within(dialog).getByText('Dense', { exact: true }));
    await waitFor(() => expect(gridB).toHaveAttribute('data-density', 'ultra-compact'));
    expect(gridA).toHaveAttribute('data-density', 'compact');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Close row size' }));
    await waitFor(() => expect(page.queryByRole('dialog', { name: 'Row Size' })).toBeNull());
  },
};

/**
 * Row Size inside a transformed, scroll-clipping host (interaction test).
 *
 * The grid sits in a wrapper with `transform: translateZ(0)` and
 * `overflow: auto` — both of which re-base `position: fixed` descendants and
 * clip them. The Row Size panel is portaled to `document.body`, so it still
 * opens directly beneath the header menu button and is not clipped by the
 * wrapper. Scrolling the wrapper keeps the panel anchored to the trigger.
 */
export const RowSizeInTransformedContainer: Story = {
  tags: ['interaction'],
  parameters: {
    docs: {
      description: {
        story:
          'Grid inside a `transform: translateZ(0); overflow: auto` wrapper. Row Size still ' +
          'anchors beneath the menu button in viewport space and is never clipped by the wrapper.',
      },
    },
  },
  render: (args) => (
    <div style={{ paddingTop: 48 }}>
      <div
        data-testid="transformed-host"
        style={{
          transform: 'translateZ(0)',
          overflow: 'auto',
          height: 220,
          margin: '0 40px',
          border: '1px dashed var(--lp-color-border, #e3e6ed)',
        }}
      >
        <DataGrid {...args} id="transformed-grid" height={360} />
      </div>
    </div>
  ),
  args: {
    ...baseArgs,
    columnMenuActions: true,
  },
  play: async ({ canvasElement }) => {
    const doc = canvasElement.ownerDocument;
    const page = within(doc.body);
    const host = canvasElement.querySelector<HTMLElement>('[data-testid="transformed-host"]')!;

    await waitFor(() => expect(host.querySelector('.ag-header-cell-menu-button')).not.toBeNull());
    const button = host
      .querySelector<HTMLElement>('.ag-header-cell[col-id="email"]')!
      .querySelector<HTMLElement>('.ag-header-cell-menu-button')!;
    await userEvent.click(button);
    await userEvent.click(await page.findByRole('menuitem', { name: /^row size$/i }));

    const dialog = await page.findByRole('dialog', { name: 'Row Size' });
    // Portaled out of the transformed / clipping host.
    expect(host.contains(dialog)).toBe(false);
    expect(dialog.parentElement).toBe(doc.body);

    const anchor = button.getBoundingClientRect();
    const panel = dialog.getBoundingClientRect();
    expect(Math.round(panel.top)).toBe(Math.round(anchor.bottom + 8));
    expect(Math.abs(panel.left - anchor.left)).toBeLessThan(1);
    // Fully visible in the viewport (not clipped to the 220px host).
    expect(panel.bottom).toBeLessThanOrEqual(doc.defaultView!.innerHeight);
    expect(panel.height).toBeGreaterThan(200);

    // Styled: the bundled panel CSS applies at body level.
    expect(getComputedStyle(dialog).position).toBe('fixed');

    // Escape closes the panel.
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(page.queryByRole('dialog', { name: 'Row Size' })).toBeNull());
  },
};
