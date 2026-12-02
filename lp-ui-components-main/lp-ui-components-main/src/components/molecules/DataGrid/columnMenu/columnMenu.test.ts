import { describe, it, expect, vi } from 'vitest';
import type { GetMainMenuItemsParams, MenuItemDef, PostProcessPopupParams } from 'ag-grid-community';
import {
  buildColumnMenuItems,
  labelColumnMenuSection,
  labelColumnChooserPopup,
  resetColumnFromBaseline,
  findOwnHeaderCell,
  LP_COLUMN_MENU_GLOBAL_COMMAND_CLASS,
  LP_COLUMN_MENU_POPUP_CLASS,
  LP_COLUMN_MENU_SECTION_CLASS,
  LP_COLUMN_SUBMENU_POPUP_CLASS,
  LP_COLUMN_CHOOSER_POPUP_CLASS,
  type LPColumnMenuItem,
} from './columnMenu';

// ─── Helpers ──────────────────────────────────────────────────────────────

/** The native main-menu items AG Grid passes for a typical sortable/filterable column. */
const NATIVE_DEFAULT_ITEMS = [
  'sortAscending',
  'sortDescending',
  'sortUnSort',
  'separator',
  'pinSubMenu',
  'separator',
  'autoSizeThis',
  'autoSizeAll',
  'separator',
  'columnChooser',
  'resetColumns',
  'columnFilter',
] as const;

function makeParams(overrides: Partial<GetMainMenuItemsParams> = {}): GetMainMenuItemsParams {
  const api = {
    showColumnChooser: vi.fn(),
    applyColumnState: vi.fn(() => true),
    getColumnState: vi.fn(() => []),
  };
  return {
    defaultItems: [...NATIVE_DEFAULT_ITEMS],
    column: { getColId: () => 'email' },
    columnGroup: null,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    api: api as any,
    context: undefined,
    ...overrides,
  } as unknown as GetMainMenuItemsParams;
}

function names(items: LPColumnMenuItem[]): string[] {
  return items.map((item) => (typeof item === 'string' ? item : (item as MenuItemDef).name));
}

/** Case-insensitive lookup of a custom item by its visible name. */
function findByName(items: LPColumnMenuItem[], name: string): MenuItemDef | undefined {
  return items.find(
    (item): item is MenuItemDef =>
      typeof item !== 'string' && item.name.trim().toLowerCase() === name.toLowerCase(),
  );
}

// ─── buildColumnMenuItems ───────────────────────────────────────────────────

describe('buildColumnMenuItems', () => {
  it('never includes native sort commands (sorting stays on the header)', () => {
    const items = buildColumnMenuItems(makeParams());
    const flat = names(items);
    expect(flat).not.toContain('sortAscending');
    expect(flat).not.toContain('sortDescending');
    expect(flat).not.toContain('sortUnSort');
    expect(flat).not.toContain('sortAbsoluteAscending');
    expect(flat).not.toContain('sortAbsoluteDescending');
  });

  it('composes the governed management + reset entry points', () => {
    const items = buildColumnMenuItems(makeParams());
    expect(findByName(items, 'Choose columns')).toBeDefined();
    expect(findByName(items, 'Row Size')).toBeDefined();
    expect(findByName(items, 'Reset this column')).toBeDefined();
    // "Reset entire view" matches the design-system menu; disabled without an action.
    expect(findByName(items, 'Reset entire view')?.disabled).toBe(true);
    // Reset Columns falls back to the native string item when no action is given.
    expect(names(items)).toContain('resetColumns');
  });

  it('"Reset entire view" is the last global command and invokes onResetView', () => {
    const onResetView = vi.fn();
    const params = makeParams();
    const items = buildColumnMenuItems(params, { actions: { onResetView } });
    const flat = names(items);
    expect(flat.at(-1)).toBe('Reset entire view');
    const resetView = findByName(items, 'Reset entire view')!;
    expect(resetView.disabled).toBe(false);
    expect(resetView.cssClasses).toContain(LP_COLUMN_MENU_GLOBAL_COMMAND_CLASS);
    (resetView.action as () => void)();
    expect(onResetView).toHaveBeenCalledWith(params);
  });

  it('omits "Reset entire view" when the resetView capability is off', () => {
    const flat = names(buildColumnMenuItems(makeParams(), { capabilities: { resetView: false } }));
    expect(flat).not.toContain('Reset entire view');
  });

  it('keeps native pinning, auto-size, and filter recovery items', () => {
    const flat = names(buildColumnMenuItems(makeParams()));
    expect(flat).toContain('pinSubMenu');
    expect(flat).toContain('autoSizeThis');
    expect(flat).toContain('autoSizeAll');
    expect(flat).toContain('columnFilter');
  });

  it('"Choose columns" is enabled and invokes onOpenColumnManager', () => {
    const onOpenColumnManager = vi.fn();
    const params = makeParams();
    const items = buildColumnMenuItems(params, { actions: { onOpenColumnManager } });
    const choose = findByName(items, 'Choose columns')!;
    expect(choose.disabled).toBeFalsy();
    (choose.action as () => void)();
    expect(onOpenColumnManager).toHaveBeenCalledWith(params);
  });

  it('renders Choose columns disabled when no onOpenColumnManager is supplied', () => {
    const choose = findByName(buildColumnMenuItems(makeParams()), 'Choose columns')!;
    expect(choose.disabled).toBe(true);
  });

  it('uses the custom Reset Columns action when supplied (not the native item)', () => {
    const onResetColumns = vi.fn();
    const params = makeParams();
    const items = buildColumnMenuItems(params, { actions: { onResetColumns } });
    expect(names(items)).not.toContain('resetColumns');
    const reset = findByName(items, 'Reset Columns')!;
    expect(reset).toBeDefined();
    (reset.action as () => void)();
    expect(onResetColumns).toHaveBeenCalledWith(params);
  });

  it('tags global commands with the global-command css class', () => {
    const items = buildColumnMenuItems(makeParams());
    const choose = findByName(items, 'Choose columns')!;
    expect(choose.cssClasses).toContain(LP_COLUMN_MENU_GLOBAL_COMMAND_CLASS);
  });

  it('groups the global management/reset commands after the column-local items', () => {
    const items = buildColumnMenuItems(makeParams());
    const flat = names(items);
    const pinIdx = flat.indexOf('pinSubMenu');
    const chooseIdx = flat.findIndex((n) => n === 'Choose columns');
    // The last hoisted global command is the reset (native `resetColumns` string
    // when no onResetColumns action is supplied).
    const resetIdx = flat.findIndex((n) => n === 'resetColumns');
    // Column-local pinning stays near the top; management/reset are hoisted below.
    expect(pinIdx).toBeGreaterThan(-1);
    expect(chooseIdx).toBeGreaterThan(pinIdx);
    expect(resetIdx).toBeGreaterThan(chooseIdx);
    // A separator divides the local items from the hoisted global section.
    const sepBeforeChoose = flat.lastIndexOf('separator', chooseIdx);
    expect(sepBeforeChoose).toBeGreaterThan(-1);
    expect(sepBeforeChoose).toBeLessThan(chooseIdx);
    expect(sepBeforeChoose).toBeGreaterThan(pinIdx);
  });

  it('respects capability toggles (pinning + sizing off)', () => {
    const flat = names(
      buildColumnMenuItems(makeParams(), { capabilities: { pinning: false, sizing: false } }),
    );
    expect(flat).not.toContain('pinSubMenu');
    expect(flat).not.toContain('autoSizeThis');
    expect(flat).not.toContain('autoSizeAll');
    // Management entries still present.
    expect(flat).toContain('Choose columns');
  });

  it('omits "Reset this column" when there is no column (e.g. a column group header)', () => {
    const flat = names(buildColumnMenuItems(makeParams({ column: null })));
    expect(flat).not.toContain('Reset this column');
  });
});

// ─── labelColumnMenuSection ─────────────────────────────────────────────────

describe('labelColumnMenuSection', () => {
  function makePopup(withGlobalCommand: boolean): HTMLElement {
    const popup = document.createElement('div');
    popup.className = 'ag-menu';
    const list = document.createElement('div');
    list.className = 'ag-menu-list';
    const local = document.createElement('div');
    local.className = 'ag-menu-option';
    list.appendChild(local);
    const separator = document.createElement('div');
    separator.className = 'ag-menu-separator';
    list.appendChild(separator);
    const global = document.createElement('div');
    global.className = withGlobalCommand ? `ag-menu-option ${LP_COLUMN_MENU_GLOBAL_COMMAND_CLASS}` : 'ag-menu-option';
    list.appendChild(global);
    popup.appendChild(list);
    return popup;
  }

  it('tags a governed column menu popup and labels the global section', () => {
    const ePopup = makePopup(true);
    labelColumnMenuSection({ ePopup, type: 'columnMenu' } as unknown as PostProcessPopupParams);
    expect(ePopup.classList.contains(LP_COLUMN_MENU_POPUP_CLASS)).toBe(true);
    const section = ePopup.querySelector(`.${LP_COLUMN_MENU_SECTION_CLASS}`);
    expect(section).not.toBeNull();
    expect(section?.getAttribute('role')).toBe('separator');
    expect(section?.getAttribute('aria-label')).toBe('Global Grid Settings');
    expect(section?.textContent).toContain('Global Grid Settings');
  });

  it('tags a submenu opened from a governed column menu', () => {
    const menu = makePopup(true);
    labelColumnMenuSection({ ePopup: menu, type: 'columnMenu' } as unknown as PostProcessPopupParams);
    const eventSource = menu.querySelector<HTMLElement>('.ag-menu-option')!;
    const subMenu = document.createElement('div');
    labelColumnMenuSection({ ePopup: subMenu, type: 'subMenu', eventSource } as unknown as PostProcessPopupParams);
    expect(subMenu.classList.contains(LP_COLUMN_SUBMENU_POPUP_CLASS)).toBe(true);
    expect(subMenu.classList.contains(LP_COLUMN_MENU_POPUP_CLASS)).toBe(false);
  });

  it('leaves a submenu from a non-governed menu untouched', () => {
    const eventSource = document.createElement('div');
    const subMenu = document.createElement('div');
    labelColumnMenuSection({ ePopup: subMenu, type: 'subMenu', eventSource } as unknown as PostProcessPopupParams);
    expect(subMenu.classList.contains(LP_COLUMN_SUBMENU_POPUP_CLASS)).toBe(false);
  });

  it('does nothing for non-columnMenu popups', () => {
    const ePopup = makePopup(true);
    labelColumnMenuSection({ ePopup, type: 'columnChooser' } as unknown as PostProcessPopupParams);
    expect(ePopup.classList.contains(LP_COLUMN_MENU_POPUP_CLASS)).toBe(false);
  });

  it('does not label a menu that has no governed global command', () => {
    const ePopup = makePopup(false);
    labelColumnMenuSection({ ePopup, type: 'columnMenu' } as unknown as PostProcessPopupParams);
    // The popup is still class-tagged, but no section label is created.
    expect(ePopup.querySelector(`.${LP_COLUMN_MENU_SECTION_CLASS}`)).toBeNull();
  });

  it('is idempotent — labelling twice does not create a second section', () => {
    const ePopup = makePopup(true);
    const params = { ePopup, type: 'columnMenu' } as unknown as PostProcessPopupParams;
    labelColumnMenuSection(params);
    labelColumnMenuSection(params);
    expect(ePopup.querySelectorAll(`.${LP_COLUMN_MENU_SECTION_CLASS}`)).toHaveLength(1);
  });
});

// ─── labelColumnChooserPopup ────────────────────────────────────────────────

describe('labelColumnChooserPopup', () => {
  function makeChooserPopup(): HTMLElement {
    const popup = document.createElement('div');
    popup.className = 'ag-popup-child';
    const chooser = document.createElement('div');
    chooser.className = 'ag-column-select';
    popup.appendChild(chooser);
    return popup;
  }

  it.each([
    { type: 'columnChooser', tagged: true, desc: 'tags a columnChooser popup with the governed chooser class' },
    { type: 'columnMenu', tagged: false, desc: 'leaves a columnMenu popup untouched (chooser labelling is scoped)' },
    { type: 'contextMenu', tagged: false, desc: 'leaves an unrelated popup type untouched' },
  ])('$desc', ({ type, tagged }) => {
    const ePopup = makeChooserPopup();
    labelColumnChooserPopup({ ePopup, type } as unknown as PostProcessPopupParams);
    expect(ePopup.classList.contains(LP_COLUMN_CHOOSER_POPUP_CLASS)).toBe(tagged);
  });

  it('is idempotent — tagging twice keeps a single class', () => {
    const ePopup = makeChooserPopup();
    const params = { ePopup, type: 'columnChooser' } as unknown as PostProcessPopupParams;
    labelColumnChooserPopup(params);
    labelColumnChooserPopup(params);
    expect(ePopup.className.split(/\s+/).filter((c) => c === LP_COLUMN_CHOOSER_POPUP_CLASS)).toHaveLength(1);
  });
});

// ─── findOwnHeaderCell ──────────────────────────────────────────────────────

describe('findOwnHeaderCell', () => {
  function header(colId: string, extraClass = ''): HTMLElement {
    const cell = document.createElement('div');
    cell.className = `ag-header-cell ${extraClass}`.trim();
    cell.setAttribute('col-id', colId);
    return cell;
  }
  function grid(): HTMLElement {
    const container = document.createElement('div');
    container.className = 'lp-datagrid-container';
    return container;
  }

  it('returns this grid’s header, not a same-col-id header in another grid', () => {
    const other = grid();
    other.appendChild(header('name'));
    const own = grid();
    const ownHeader = header('name');
    own.appendChild(ownHeader);
    document.body.append(other, own);
    expect(findOwnHeaderCell(own, 'name')).toBe(ownHeader);
    other.remove();
    own.remove();
  });

  it('skips floating-filter cells and nested detail-grid headers', () => {
    const own = grid();
    const floating = header('id', 'ag-floating-filter');
    const detailRow = document.createElement('div');
    detailRow.className = 'ag-details-row';
    detailRow.appendChild(header('id'));
    const ownHeader = header('id');
    own.append(floating, detailRow, ownHeader);
    expect(findOwnHeaderCell(own, 'id')).toBe(ownHeader);
  });

  it('skips headers of a nested DataGrid container', () => {
    const own = grid();
    const nested = grid();
    nested.appendChild(header('id'));
    const ownHeader = header('id');
    own.append(nested, ownHeader);
    expect(findOwnHeaderCell(own, 'id')).toBe(ownHeader);
  });

  it('finds its own headers when the whole grid sits inside another grid’s detail row', () => {
    const detailRow = document.createElement('div');
    detailRow.className = 'ag-details-row';
    const own = grid();
    const ownHeader = header('id');
    own.appendChild(ownHeader);
    detailRow.appendChild(own);
    expect(findOwnHeaderCell(own, 'id')).toBe(ownHeader);
  });

  it('returns null without a container or a matching column', () => {
    expect(findOwnHeaderCell(null, 'id')).toBeNull();
    expect(findOwnHeaderCell(grid(), 'missing')).toBeNull();
  });
});

// ─── resetColumnFromBaseline ────────────────────────────────────────────────

describe('resetColumnFromBaseline', () => {
  it('applies the matching baseline column state and returns true', () => {
    const applyColumnState = vi.fn(() => true);
    const baseline = [
      { colId: 'email', hide: false, pinned: null },
      { colId: 'name', hide: true, pinned: null },
    ];
    const result = resetColumnFromBaseline(applyColumnState, 'email', baseline);
    expect(result).toBe(true);
    expect(applyColumnState).toHaveBeenCalledWith({
      state: [{ colId: 'email', hide: false, pinned: null }],
      applyOrder: false,
    });
  });

  it('returns false and does nothing when the column is not in the baseline', () => {
    const applyColumnState = vi.fn(() => true);
    const result = resetColumnFromBaseline(applyColumnState, 'missing', [{ colId: 'email' }]);
    expect(result).toBe(false);
    expect(applyColumnState).not.toHaveBeenCalled();
  });
});
