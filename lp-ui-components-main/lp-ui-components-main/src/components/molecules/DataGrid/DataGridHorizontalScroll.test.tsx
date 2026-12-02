import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import type { GetMainMenuItemsParams, GridApi, MenuItemDef } from 'ag-grid-community';
import { DataGrid } from './DataGrid';
import type { DataGridProps, LPColDef } from './types';
import { DATA_GRID_STYLES, DATA_GRID_POPUP_STYLES } from './DataGrid.styles';
import { DATA_GRID_SCRUBBER_STYLES } from './horizontalScrubber/horizontalScrubber.styles';

// ─── Real DataGrid in jsdom (no layout: the native viewport's widths are faked) ──────────────────

interface Row {
  id: string;
  record: string;
  status: string;
  owner: string;
  amount: number;
}

const columns: LPColDef<Row>[] = [
  { field: 'record', headerName: 'Record', width: 240 },
  { field: 'status', headerName: 'Status', width: 200 },
  { field: 'owner', headerName: 'Owner', width: 200 },
  { field: 'amount', headerName: 'Amount', width: 160 },
];
const rows: Row[] = [
  { id: 'operations', record: 'Operations', status: 'Ready', owner: 'Team A', amount: 4280 },
  { id: 'facilities', record: 'Facilities', status: 'Review', owner: 'Team B', amount: 950.25 },
  { id: 'supplies', record: 'Supplies', status: 'Exception', owner: 'Team C', amount: 12 },
];

/** Generous timeout: grid creation is slow when the whole suite runs. */
const WAIT = { timeout: 10_000 };

function renderGrid(props: Partial<DataGridProps<Row>> = {}) {
  const apiRef: { current: GridApi<Row> | null } = { current: null };
  const element = (overrides: Partial<DataGridProps<Row>>) => (
    <DataGrid<Row>
      rowData={rows}
      columnDefs={columns}
      height={300}
      {...overrides}
      onGridReady={(api) => {
        apiRef.current = api as GridApi<Row>;
      }}
    />
  );
  const utils = render(element(props));
  const grid = utils.container.querySelector<HTMLElement>('.lp-datagrid-container')!;
  return { ...utils, grid, apiRef, rerenderWith: (overrides: Partial<DataGridProps<Row>>) => utils.rerender(element(overrides)) };
}

/** The native horizontal viewport, with faked `clientWidth` / `scrollWidth`. */
async function fakeNativeViewport(grid: HTMLElement, clientWidth: number, scrollWidth: number) {
  const viewport = await waitFor(() => {
    const found = grid.querySelector<HTMLElement>('.ag-body-horizontal-scroll-viewport');
    expect(found).not.toBeNull();
    return found!;
  }, WAIT);
  Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: clientWidth });
  Object.defineProperty(viewport, 'scrollWidth', { configurable: true, value: scrollWidth });
  return viewport;
}

/**
 * Waits until the scrubber has connected to this grid (it gives the AG Grid viewport an id), then
 * dispatches one `scroll` on the native viewport so it re-measures, and waits for `check`.
 * Events are never dispatched inside `waitFor`: AG Grid mutates the DOM on scroll, which would
 * re-run the callback from `waitFor`'s MutationObserver in an endless microtask loop.
 */
async function afterScroll<T>(grid: HTMLElement, viewport: HTMLElement, check: () => T): Promise<T> {
  await waitFor(() => expect(grid.querySelector('.ag-grid-viewport')?.id).toBeTruthy(), WAIT);
  fireEvent.scroll(viewport);
  return waitFor(check, WAIT);
}

const scrubberIn = (grid: HTMLElement) => grid.querySelector<HTMLElement>('[role="scrollbar"]');

function findMenuItem(items: ReadonlyArray<string | MenuItemDef<Row>>, name: string): MenuItemDef<Row> | undefined {
  for (const item of items) {
    if (typeof item === 'string') continue;
    if (item.name === name) return item;
    const nested = Array.isArray(item.subMenu) ? findMenuItem(item.subMenu, name) : undefined;
    if (nested) return nested;
  }
  return undefined;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('DataGrid horizontal scrubber — integration', () => {
  it('is on by default: one scrubber, a direct child of the container, wired to the AG Grid 36 DOM', async () => {
    const { grid } = renderGrid();
    const viewport = await fakeNativeViewport(grid, 300, 800);

    const scrubber = await afterScroll(grid, viewport, () => {
      const found = scrubberIn(grid);
      expect(found).not.toBeNull();
      return found!;
    });

    expect(grid.querySelectorAll('[role="scrollbar"]')).toHaveLength(1);
    expect(scrubber.getAttribute('aria-label')).toBe('Scroll grid horizontally');
    expect(scrubber.parentElement).toBe(grid);
    expect(scrubber.getAttribute('aria-orientation')).toBe('horizontal');
    expect(scrubber.getAttribute('aria-valuemin')).toBe('0');
    expect(scrubber.getAttribute('aria-valuemax')).toBe('500');
    expect(scrubber.getAttribute('aria-valuenow')).toBe('0');
    expect(scrubber.getAttribute('aria-valuetext')).toBe('0% horizontally scrolled');
    expect(scrubber.getAttribute('tabindex')).toBe('0');

    // aria-controls names the grid's own AG Grid 36 viewport, which carries the grid role.
    const gridViewport = grid.querySelector<HTMLElement>('.ag-grid-viewport')!;
    expect(gridViewport.getAttribute('role')).toBe('grid');
    expect(scrubber.getAttribute('aria-controls')).toBe(gridViewport.id);
    expect(document.getElementById(gridViewport.id)).toBe(gridViewport);

    // Safe area on the single AG Grid 36 scrolling container; AG Grid 35 classes do not exist.
    expect(grid.getAttribute('data-horizontal-overflow')).toBe('true');
    expect(grid.querySelector('.ag-grid-scrolling-container')?.getAttribute('data-lp-scrubber-clearance')).toBe('true');
    expect(grid.querySelector('.ag-grid-pinned-bottom-rows')).not.toBeNull();
    for (const legacy of ['.ag-body-viewport', '.ag-center-cols-container', '.ag-floating-bottom']) {
      expect(grid.querySelector(legacy), legacy).toBeNull();
    }

    // The scrubber writes the native viewport only.
    fireEvent.keyDown(scrubber, { key: 'End' });
    expect(viewport.scrollLeft).toBe(500);
    fireEvent.keyDown(scrubber, { key: 'Home' });
    expect(viewport.scrollLeft).toBe(0);

    // No overflow: no scrubber, no attributes.
    Object.defineProperty(viewport, 'scrollWidth', { configurable: true, value: 300 });
    await afterScroll(grid, viewport, () => expect(scrubberIn(grid)).toBeNull());
    expect(grid.hasAttribute('data-horizontal-overflow')).toBe(false);
    expect(grid.querySelector('.ag-grid-scrolling-container')?.hasAttribute('data-lp-scrubber-clearance')).toBe(false);
  });

  it('renders nothing with horizontalScrubber={false}, and switching it off removes everything', async () => {
    const off = renderGrid({ horizontalScrubber: false });
    const viewport = await fakeNativeViewport(off.grid, 300, 800);
    for (let i = 0; i < 5; i += 1) {
      fireEvent.scroll(viewport);
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 40));
      });
    }
    expect(scrubberIn(off.grid)).toBeNull();
    expect(off.grid.hasAttribute('data-horizontal-overflow')).toBe(false);
    expect(off.grid.querySelector('[data-lp-scrubber-clearance]')).toBeNull();
    off.unmount();

    const on = renderGrid();
    const onViewport = await fakeNativeViewport(on.grid, 300, 800);
    await afterScroll(on.grid, onViewport, () => expect(scrubberIn(on.grid)).not.toBeNull());
    const gridViewport = on.grid.querySelector<HTMLElement>('.ag-grid-viewport')!;
    expect(gridViewport.id).not.toBe('');

    on.rerenderWith({ horizontalScrubber: false });
    expect(scrubberIn(on.grid)).toBeNull();
    expect(on.grid.hasAttribute('data-horizontal-overflow')).toBe(false);
    expect(on.grid.querySelector('[data-lp-scrubber-clearance]')).toBeNull();
    expect(gridViewport.hasAttribute('id')).toBe(false);
  });

  it('applies the configured label and value text', async () => {
    const { grid } = renderGrid({
      horizontalScrubber: {
        ariaLabel: 'Desplazar la tabla horizontalmente',
        ariaValueText: (percent) => `${percent} % desplazado`,
      },
    });
    const viewport = await fakeNativeViewport(grid, 300, 800);
    const scrubber = await afterScroll(grid, viewport, () => {
      const found = scrubberIn(grid);
      expect(found).not.toBeNull();
      return found!;
    });

    expect(scrubber.getAttribute('aria-label')).toBe('Desplazar la tabla horizontalmente');
    expect(scrubber.getAttribute('aria-valuetext')).toBe('0 % desplazado');
  });

  it('marks the container while the governed Row Size panel is open', async () => {
    const { grid, apiRef } = renderGrid({ enableColumnMenu: true, columnMenuActions: true });
    const viewport = await fakeNativeViewport(grid, 300, 800);
    await afterScroll(grid, viewport, () => expect(scrubberIn(grid)).not.toBeNull());
    await waitFor(() => expect(apiRef.current).not.toBeNull(), WAIT);
    expect(grid.hasAttribute('data-floating-panel-open')).toBe(false);

    // jsdom cannot open AG Grid's menu popup, so run the governed menu's own "Row Size" item.
    const api = apiRef.current!;
    const getMainMenuItems = api.getGridOption('getMainMenuItems')!;
    const items = getMainMenuItems({
      api,
      column: api.getColumn('record'),
      defaultItems: [],
    } as unknown as GetMainMenuItemsParams<Row>);
    const rowSize = findMenuItem(items, 'Row Size');
    expect(rowSize?.action).toBeDefined();
    act(() => rowSize!.action!({} as never));

    // Direct queries: *ByRole computes styles for the whole AG Grid DOM, which is slow in jsdom.
    const dialog = document.querySelector<HTMLElement>('[role="dialog"].lp-datagrid-row-size-panel');
    expect(dialog).not.toBeNull();
    expect(grid.contains(dialog)).toBe(false);
    expect(grid.getAttribute('data-floating-panel-open')).toBe('true');
    expect(scrubberIn(grid)).not.toBeNull(); // hidden by CSS, not unmounted

    fireEvent.click(dialog!.querySelector<HTMLElement>('button[aria-label="Close row size"]')!);
    expect(grid.hasAttribute('data-floating-panel-open')).toBe(false);
  });

  it('resolves the AG Grid 36 pinned-bottom region and clears it', async () => {
    const { grid } = renderGrid({
      pinnedBottomRowData: [{ id: 'subtotal', record: 'Subtotal', status: 'Ready', owner: '', amount: 5242.25 }],
    });
    const viewport = await fakeNativeViewport(grid, 300, 800);
    const pinned = await waitFor(() => {
      const found = grid.querySelector<HTMLElement>('.ag-grid-pinned-bottom-rows:not(.ag-hidden)');
      expect(found).not.toBeNull();
      return found!;
    }, WAIT);
    pinned.getBoundingClientRect = () =>
      ({ x: 0, y: 200, left: 0, top: 200, width: 300, height: 32, right: 300, bottom: 232, toJSON: () => ({}) }) as DOMRect;

    const scrubber = await afterScroll(grid, viewport, () => {
      const found = scrubberIn(grid);
      expect(found?.dataset.pinnedBottom).toBe('true');
      return found!;
    });
    expect(scrubber.style.getPropertyValue('--lp-datagrid-scrubber-measured-pinned-bottom-offset')).toBe('32px');
  });
});

// ─── CSS contract (placement, scoping, tokens, governed values) ──────────────────────────────────

const SCRUBBER_MARKER = '/* ─── Grid Container & Horizontal Scrubber (design-system alignment)';
const FLOATING_FILTER_MARKER = '/* ─── Floating Filter Row';

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const section = stripComments(
  DATA_GRID_STYLES.slice(DATA_GRID_STYLES.indexOf(SCRUBBER_MARKER), DATA_GRID_STYLES.indexOf(FLOATING_FILTER_MARKER)),
);
const rules = [...section.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((match) => ({
  selector: match[1].trim().replace(/\s+/g, ' '),
  body: match[2],
}));
/** Declarations of the rule whose selector is exactly `selector`. */
const ruleBody = (selector: string) => {
  const found = rules.find((rule) => rule.selector === selector);
  expect(found, `rule ${selector}`).toBeDefined();
  return found!.body.replace(/\s+/g, ' ');
};
const ruleIndex = (selector: string) => rules.findIndex((rule) => rule.selector === selector);

/** Removes every `var(--lp-…, fallback)` (fallbacks may nest one level of parentheses or vars). */
function withoutTokenFallbacks(css: string): string {
  let previous = '';
  let current = css;
  while (current !== previous) {
    previous = current;
    current = current.replace(/var\(--lp-[a-z0-9-]+,\s*[^()]*(?:\([^()]*(?:\([^()]*\)[^()]*)*\)[^()]*)*\)/gi, 'TOKEN');
  }
  return current;
}

describe('DataGrid horizontal scrubber — CSS contract', () => {
  it('is the first section of DATA_GRID_STYLES, before the floating filter row', () => {
    expect(DATA_GRID_STYLES.startsWith(DATA_GRID_SCRUBBER_STYLES)).toBe(true);
    expect(DATA_GRID_STYLES.trimStart().startsWith(SCRUBBER_MARKER)).toBe(true);
    expect(DATA_GRID_STYLES.indexOf(SCRUBBER_MARKER)).toBeLessThan(DATA_GRID_STYLES.indexOf(FLOATING_FILTER_MARKER));
    expect(rules.length).toBeGreaterThan(10);
  });

  it('never reaches the document-level popup CSS', () => {
    expect(DATA_GRID_POPUP_STYLES).not.toContain(SCRUBBER_MARKER);
    expect(DATA_GRID_POPUP_STYLES).not.toContain('lp-datagrid-scrubber');
    expect(DATA_GRID_POPUP_STYLES).not.toContain('data-lp-scrubber-clearance');
    expect(DATA_GRID_POPUP_STYLES).not.toContain('isolation: isolate');
  });

  it('scopes every selector to the grid container', () => {
    for (const { selector } of rules) {
      for (const part of selector.split(',')) {
        expect(part.trim(), selector).toMatch(/^(\.lp-datagrid-container[\s[]|:where\(\.lp-datagrid-container\))/);
      }
    }
  });

  it('takes every color from a --lp-* token with a fallback', () => {
    const bare = withoutTokenFallbacks(section);
    expect(bare).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(bare).not.toMatch(/\b(rgba?|hsla?)\(/i);
    expect(bare).toContain('TOKEN');
  });

  it('lifts the root above the scrubber for in-root popups except tooltips', () => {
    const lift = rules.find((rule) => rule.selector.includes('.ag-root-wrapper:has('));
    expect(lift?.selector).toBe(
      '.lp-datagrid-container .ag-root-wrapper:has(.ag-popup-child:not(.ag-tooltip):not(.ag-tooltip-custom))',
    );
    expect(lift!.body).toContain('z-index: 5;');
    expect(ruleBody('.lp-datagrid-container .lp-datagrid-scrubber')).toContain('z-index: 4;');
  });

  it('contains horizontal overflow on the container with zero specificity', () => {
    const shell = ruleBody(':where(.lp-datagrid-container)');
    for (const declaration of [
      'position: relative;',
      'isolation: isolate;',
      'min-width: 0;',
      'max-width: 100%;',
      'overflow-x: clip;',
    ]) {
      expect(shell).toContain(declaration);
    }
  });

  it('carries the governed scrubber geometry, cursors and safe area', () => {
    const control = ruleBody('.lp-datagrid-container .lp-datagrid-scrubber');
    for (const declaration of [
      'position: absolute;',
      'left: var(--lp-datagrid-scrubber-left, 0px);',
      'width: var(--lp-datagrid-scrubber-width, 76px);',
      'height: 40px;',
      'grid-template-columns: 18px minmax(0, 1fr) 18px;',
      'cursor: grab;',
      'touch-action: none;',
      'user-select: none;',
      'var(--lp-datagrid-scrubber-measured-bottom-inset, 0px) + var(--lp-datagrid-scrubber-measured-scrollbar-size, 16px) + var(--lp-datagrid-scrubber-pinned-bottom-offset, calc(var(--lp-datagrid-scrubber-gap, 2px) - 10px))',
    ]) {
      expect(control).toContain(declaration);
    }
    expect(ruleBody(".lp-datagrid-container .lp-datagrid-scrubber[data-pinned-bottom='true']")).toContain(
      'var( --lp-datagrid-scrubber-pinned-bottom-offset, var(--lp-datagrid-scrubber-measured-pinned-bottom-offset, 0px) )',
    );

    const visual = ruleBody('.lp-datagrid-container .lp-datagrid-scrubber__visual');
    for (const declaration of [
      'height: 20px;',
      'transform: translateY(-50%);',
      'border: 1px solid var(--lp-color-border-input, #9fa6bc);',
      'border-radius: var(--lp-datagrid-scrubber-radius, 8px);',
      'background: var(--lp-color-surface, #ffffff);',
      'box-shadow: var(--lp-datagrid-scrubber-shadow, 0 4px 12px rgba(49, 55, 74, 0.22));',
      'pointer-events: none;',
    ]) {
      expect(visual).toContain(declaration);
    }

    const step = ruleBody('.lp-datagrid-container .lp-datagrid-scrubber__step');
    expect(step).toContain('width: 18px;');
    expect(step).toContain('font-size: 12px;');
    expect(step).toContain('pointer-events: none;');
    expect(ruleBody('.lp-datagrid-container .lp-datagrid-scrubber__grip')).toContain('height: 10px;');
    expect(ruleBody('.lp-datagrid-container .lp-datagrid-scrubber__grip')).toContain('gap: 4px;');
    expect(ruleBody('.lp-datagrid-container .lp-datagrid-scrubber__grip-bar')).toContain('width: 2px;');
    expect(ruleBody(".lp-datagrid-container .lp-datagrid-scrubber[data-dragging='true']")).toContain('cursor: grabbing;');

    const clearance = ruleBody(".lp-datagrid-container .ag-grid-scrolling-container[data-lp-scrubber-clearance='true']");
    expect(clearance).toContain('box-sizing: content-box;');
    expect(clearance).toContain('min-height: calc(100% - var(--lp-datagrid-scrubber-row-clearance, 56px));');
    expect(clearance).toContain('padding-bottom: var(--lp-datagrid-scrubber-row-clearance, 56px);');

    const hidden = ruleBody(".lp-datagrid-container[data-floating-panel-open='true'] > .lp-datagrid-scrubber");
    expect(hidden).toContain('visibility: hidden;');
    expect(hidden).toContain('pointer-events: none;');
  });

  it('orders the dragging rules after the hover rule', () => {
    const hover = ruleIndex('.lp-datagrid-container .lp-datagrid-scrubber:hover .lp-datagrid-scrubber__handle');
    const dragging = ruleIndex(
      ".lp-datagrid-container .lp-datagrid-scrubber[data-dragging='true'] .lp-datagrid-scrubber__handle",
    );
    expect(hover).toBeGreaterThanOrEqual(0);
    expect(dragging).toBeGreaterThan(hover);
  });

  it('never restyles the native horizontal scrollbar', () => {
    expect(stripComments(DATA_GRID_STYLES)).not.toMatch(/\.ag-body-horizontal-scroll/);
  });
});
