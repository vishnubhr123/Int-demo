import type {
  ColumnState,
  DefaultMenuItem,
  GetMainMenuItemsParams,
  MenuItemDef,
  PostProcessPopupParams,
} from 'ag-grid-community';

/**
 * Governed AG Grid column-header menu for the LP DataGrid.
 *
 * This mirrors the design-system `createLeapfrogGridColumnMenuItems` doctrine
 * (`design-system/patterns/ag-grid-design-system.md`, "Column And Filter
 * Management"): the column menu is the canonical management entry point. It
 * composes native AG Grid commands with LP-owned entry points and enforces the
 * platform rules:
 *
 * - Sorting is NEVER duplicated in the menu — it lives on the column header
 *   (pointer + keyboard). Native sort commands are stripped.
 * - Entry points the menu owns: Choose columns (native column chooser via
 *   `api.showColumnChooser()`), pinning, auto-size, a Row Size / Grid settings
 *   command, and the reset commands.
 * - No standalone toolbar launchers and no staged Save drawer.
 *
 * @since 0.2.0
 */

/** Native AG Grid item or an LP custom menu item accepted by the governed menu. */
export type LPColumnMenuItem<TData = unknown, TContext = unknown> =
  | DefaultMenuItem
  | MenuItemDef<TData, TContext>;

/**
 * Capabilities exposed by the governed LP column-header menu. Every capability
 * defaults to the platform recommendation; a consumer may turn an individual
 * group off without losing the rest of the menu.
 */
export type LPColumnMenuCapabilities = {
  /**
   * @deprecated Sorting is controlled through column headers, not duplicate
   * menu commands. Enabling this has no effect — native sort commands are
   * always stripped from the governed menu.
   */
  sorting?: boolean;
  /** Column pinning sub-menu (pin left/right/none). @default true */
  pinning?: boolean;
  /** Auto-size this column / all columns commands. @default true */
  sizing?: boolean;
  /**
   * @deprecated Filter access follows AG Grid's available header/floating
   * launchers; the native `columnFilter` item is preserved when present.
   */
  filtering?: boolean;
  /** "Choose columns" command that opens the native column chooser. @default true */
  columnManagement?: boolean;
  /** "Row Size" / grid-settings command. @default true */
  gridSettings?: boolean;
  /** "Reset this column" command. @default true */
  resetColumn?: boolean;
  /** "Reset Columns" command (restores column-definition defaults). @default true */
  resetColumns?: boolean;
  /** "Reset entire view" command (columns, filters, and row size). @default true */
  resetView?: boolean;
};

/**
 * Product-neutral actions emitted by the governed column-header menu. When an
 * action is omitted its menu item is rendered disabled (except Reset Columns,
 * which falls back to AG Grid's native `resetColumns` command).
 */
export type LPColumnMenuActions<TData = unknown, TContext = unknown> = {
  /** Open the column chooser. Typically `({ api }) => api.showColumnChooser()`. */
  onOpenColumnManager?: (params: GetMainMenuItemsParams<TData, TContext>) => void;
  /** Open grid/row-size settings. Density is an LP controlled prop, so this is a callback. */
  onOpenGridSettings?: (params: GetMainMenuItemsParams<TData, TContext>) => void;
  /** Reset a single column to its recommended baseline. */
  onResetColumn?: (columnId: string, params: GetMainMenuItemsParams<TData, TContext>) => void;
  /** Reset all columns to their definition defaults (does not clear filters or density). */
  onResetColumns?: (params: GetMainMenuItemsParams<TData, TContext>) => void;
  /** Reset the entire view: columns, filters, and row size back to recommended. */
  onResetView?: (params: GetMainMenuItemsParams<TData, TContext>) => void;
};

/** Options for composing AG Grid's native menu with LP management entry points. */
export type LPColumnMenuOptions<TData = unknown, TContext = unknown> = {
  capabilities?: LPColumnMenuCapabilities;
  actions?: LPColumnMenuActions<TData, TContext>;
};

type Item<TData, TContext> = LPColumnMenuItem<TData, TContext>;

/** CSS class applied to the global (management/reset) commands so the popup
 * styler can recognize a governed menu and label its global section. */
export const LP_COLUMN_MENU_GLOBAL_COMMAND_CLASS = 'lp-datagrid-column-menu-global-command';
/** CSS class applied to the governed menu popup element. */
export const LP_COLUMN_MENU_POPUP_CLASS = 'lp-datagrid-column-menu';
/** CSS class applied to submenu popups (e.g. Pin Column) opened from the governed menu. */
export const LP_COLUMN_SUBMENU_POPUP_CLASS = 'lp-datagrid-column-submenu';
/** CSS class applied to the labelled global-section separator. */
export const LP_COLUMN_MENU_SECTION_CLASS = 'lp-datagrid-column-menu-section';
/**
 * CSS class applied to the native column-chooser popup element so LP styling
 * governs it. The chooser itself stays native (opened via
 * `api.showColumnChooser()`); only its surface is themed — the design-system
 * forbids hand-building a replacement chooser
 * (`design-system/components/organisms/grid-floating-tool-panel.yaml`).
 */
export const LP_COLUMN_CHOOSER_POPUP_CLASS = 'lp-datagrid-column-chooser';

const HEADER_SORT_COMMANDS = new Set([
  'sortAscending',
  'sortDescending',
  'sortUnSort',
  'sortAbsoluteAscending',
  'sortAbsoluteDescending',
]);

const DEFAULT_CAPABILITIES: Required<LPColumnMenuCapabilities> = {
  sorting: false,
  pinning: true,
  sizing: true,
  filtering: false,
  columnManagement: true,
  gridSettings: true,
  resetColumn: true,
  resetColumns: true,
  resetView: true,
};

/**
 * Ordering weight for a "global" (management/reset) command. Items with a
 * non-negative weight are hoisted below a separator and sorted by weight;
 * everything else stays column-local in its native position. Unknown consumer
 * commands remain column-local (weight -1) — their scope is not guessed.
 */
function globalOrder<TData, TContext>(item: Item<TData, TContext>): number {
  if (typeof item === 'string') {
    return ({ autoSizeAll: 0, columnChooser: 1, resetColumns: 3 } as Record<string, number>)[item] ?? -1;
  }
  const name = item.name.trim().toLowerCase();
  return (
    {
      'choose columns': 1,
      'row size': 2,
      'grid settings': 2,
      'reset columns': 3,
      'reset entire view': 4,
    } as Record<string, number>
  )[name] ?? -1;
}

/**
 * Normalizes the composed menu: strips native sort commands, drops a duplicate
 * `columnFilter` entry when a governed launcher is present, tags global
 * commands, and groups the global commands below a separator in a stable order.
 */
/** True when an item must be dropped from the governed menu: native sort
 * commands (sorting lives on the header) and a duplicate `columnFilter` when a
 * governed launcher is present. */
function isSkippedItem<TData, TContext>(
  item: Item<TData, TContext>,
  hasGovernedFilterLauncher: boolean,
): boolean {
  if (typeof item === 'string' && HEADER_SORT_COMMANDS.has(item)) return true;
  return item === 'columnFilter' && hasGovernedFilterLauncher;
}

/** Tags a global command with the global-command css class (string items pass
 * through unchanged — they carry no class list). */
function tagGlobalCommand<TData, TContext>(item: Item<TData, TContext>): Item<TData, TContext> {
  if (typeof item === 'string') return item;
  return {
    ...item,
    cssClasses: [...new Set([...(item.cssClasses ?? []), LP_COLUMN_MENU_GLOBAL_COMMAND_CLASS])],
  };
}

/** Appends a column-local item, collapsing consecutive separators. */
function pushLocalItem<TData, TContext>(local: Item<TData, TContext>[], item: Item<TData, TContext>): void {
  const isRedundantSeparator = item === 'separator' && (!local.length || local.at(-1) === 'separator');
  if (!isRedundantSeparator) local.push(item);
}

function groupMenuItems<TData, TContext>(
  items: Item<TData, TContext>[],
  hasGovernedFilterLauncher: boolean,
): Item<TData, TContext>[] {
  const local: Item<TData, TContext>[] = [];
  const global: Item<TData, TContext>[] = [];

  for (const item of items) {
    if (isSkippedItem(item, hasGovernedFilterLauncher)) continue;
    if (globalOrder(item) >= 0) global.push(tagGlobalCommand(item));
    else pushLocalItem(local, item);
  }

  if (local.at(-1) === 'separator') local.pop();
  if (!global.length) return local;
  global.sort((a, b) => globalOrder(a) - globalOrder(b));
  return [...local, ...(local.length ? ['separator' as const] : []), ...global];
}

function appendGroup<TData, TContext>(target: Item<TData, TContext>[], group: Item<TData, TContext>[]) {
  if (group.length === 0) return;
  if (target.length > 0) target.push('separator');
  target.push(...group);
}

/**
 * Builds the canonical LP column-header menu from native AG Grid items and LP
 * action callbacks. Pass this as `getMainMenuItems` on the grid.
 *
 * @since 0.2.0
 */
export function buildColumnMenuItems<TData = unknown, TContext = unknown>(
  params: GetMainMenuItemsParams<TData, TContext>,
  options: LPColumnMenuOptions<TData, TContext> = {},
): LPColumnMenuItem<TData, TContext>[] {
  const capabilities = { ...DEFAULT_CAPABILITIES, ...options.capabilities };
  const actions = options.actions ?? {};
  const column = params.column;
  const columnId = column?.getColId();
  const items: Item<TData, TContext>[] = [];

  // Preserve native filter recovery when the floating/header filter is present.
  const hasNativeFilter = Boolean(params.defaultItems?.includes('columnFilter'));
  if (hasNativeFilter) appendGroup(items, ['columnFilter']);

  if (column && capabilities.pinning) {
    appendGroup(items, ['pinSubMenu']);
  }

  if (column && capabilities.sizing) {
    appendGroup(items, ['autoSizeThis', 'autoSizeAll']);
  }

  const managementItems: Item<TData, TContext>[] = [];
  if (capabilities.columnManagement) {
    managementItems.push({
      name: 'Choose columns',
      disabled: !actions.onOpenColumnManager,
      action: () => actions.onOpenColumnManager?.(params),
    });
  }
  if (capabilities.gridSettings) {
    managementItems.push({
      name: 'Row Size',
      disabled: !actions.onOpenGridSettings,
      action: () => actions.onOpenGridSettings?.(params),
    });
  }
  appendGroup(items, managementItems);

  const resetItems: Item<TData, TContext>[] = [];
  if (capabilities.resetColumn && columnId) {
    resetItems.push({
      name: 'Reset this column',
      disabled: !actions.onResetColumn,
      action: () => actions.onResetColumn?.(columnId, params),
    });
  }
  if (capabilities.resetColumns) {
    resetItems.push(
      actions.onResetColumns
        ? {
            name: 'Reset Columns',
            action: () => actions.onResetColumns?.(params),
          }
        : 'resetColumns',
    );
  }
  if (capabilities.resetView) {
    resetItems.push({
      name: 'Reset entire view',
      disabled: !actions.onResetView,
      action: () => actions.onResetView?.(params),
    });
  }
  appendGroup(items, resetItems);

  // The LP DataGrid exposes filtering through the floating-filter row and the
  // native header filter button, not a bespoke governed launcher the way the
  // design-system wrapper does. The native `columnFilter` entry is therefore
  // always kept for recovery, so no governed-launcher dedupe is applied here.
  return groupMenuItems(items, false);
}

/**
 * Tags the governed column-menu popup so LP styling applies, and labels the
 * global-command section. Pass this (composed with any existing handler) as
 * `postProcessPopup` on the grid.
 *
 * Only acts on `type === 'columnMenu'` popups that contain a governed global
 * command — it never labels an unrecognized consumer-only menu or a nested
 * submenu. Mirrors design-system `labelGridMenuSection`.
 *
 * @since 0.2.0
 */
export function labelColumnMenuSection<TData = unknown>(params: PostProcessPopupParams<TData>): void {
  if (params.type === 'subMenu') {
    // Submenus (Pin Column) keep the native theme surface, like the design
    // system. Tag only those opened from a governed column menu so context-menu
    // submenus are left alone.
    if (params.eventSource?.closest(`.${LP_COLUMN_MENU_POPUP_CLASS}`)) {
      params.ePopup.classList.add(LP_COLUMN_SUBMENU_POPUP_CLASS);
    }
    return;
  }
  if (params.type !== 'columnMenu') return;
  const { ePopup } = params;
  ePopup.classList.add(LP_COLUMN_MENU_POPUP_CLASS);

  const list = ePopup.querySelector<HTMLElement>('.ag-menu-list');
  // Explicit per-column menu overrides can bypass the governed composition.
  // Never label an unrecognized consumer-only menu or a nested submenu, and
  // never label twice.
  if (
    !list?.querySelector(`:scope > .${LP_COLUMN_MENU_GLOBAL_COMMAND_CLASS}`) ||
    list.querySelector(`.${LP_COLUMN_MENU_SECTION_CLASS}`)
  ) {
    return;
  }

  const separators = list.querySelectorAll<HTMLElement>(':scope > .ag-menu-separator');
  let separator = separators.item(separators.length - 1);
  if (!separator) {
    separator = ePopup.ownerDocument.createElement('div');
    list.prepend(separator);
  }
  separator.classList.add(LP_COLUMN_MENU_SECTION_CLASS);
  separator.removeAttribute('aria-hidden');
  separator.setAttribute('role', 'separator');
  separator.setAttribute('aria-label', 'Global Grid Settings');

  const cells = ['icon', 'text', 'shortcut', 'popup-pointer'].map((part) => {
    const cell = ePopup.ownerDocument.createElement('span');
    cell.className = `ag-menu-option-part ag-menu-option-${part}`;
    if (part === 'text') cell.textContent = 'Global Grid Settings';
    return cell;
  });
  separator.replaceChildren(...cells);
}

/**
 * Tags the native AG Grid column-chooser popup so LP styling applies. The
 * chooser stays fully native (opened via `api.showColumnChooser()`); this only
 * adds the `lp-datagrid-column-chooser` class to its popup element so the
 * governed surface CSS (shared with the Web Component via
 * `DATA_GRID_POPUP_STYLES`) themes it to match the design system — section
 * band, option rows, selection colour, radius and elevation — the way the
 * design-system styles its native chooser rather than copying it
 * (`design-system/components/organisms/grid-floating-tool-panel.yaml`).
 *
 * Only acts on `type === 'columnChooser'` popups; leaves every other popup
 * (including the governed column menu) untouched.
 *
 * @since 0.2.0
 */
export function labelColumnChooserPopup<TData = unknown>(params: PostProcessPopupParams<TData>): void {
  if (params.type !== 'columnChooser') return;
  params.ePopup.classList.add(LP_COLUMN_CHOOSER_POPUP_CLASS);
}

/** Class on the Close button injected into the column-filter popup footer. */
export const LP_COLUMN_FILTER_CLOSE_CLASS = 'lp-datagrid-column-filter-close';
/** Minimum gap (px) between a date filter popup and the right edge of the viewport. */
export const LP_DATE_FILTER_RIGHT_INSET = 30;

/**
 * AG Grid clamps popups flush to the viewport edge, so a date filter opened from
 * a right-most column touches the screen edge. Once the popup has been
 * positioned (and its React date input has mounted), shift it left so it keeps
 * at least `LP_DATE_FILTER_RIGHT_INSET` px of gap. Only date filter popups
 * (those hosting `.lp-compact-date`) are adjusted; shifting is idempotent.
 */
function keepDateFilterPopupInset(ePopup: HTMLElement): void {
  const win = ePopup.ownerDocument.defaultView;
  if (!win) return;
  const clamp = () => {
    if (!ePopup.isConnected || !ePopup.querySelector('.lp-compact-date')) return;
    const viewportWidth = ePopup.ownerDocument.documentElement.clientWidth || win.innerWidth;
    const overflow = ePopup.getBoundingClientRect().right - (viewportWidth - LP_DATE_FILTER_RIGHT_INSET);
    if (overflow <= 0) return;
    const currentLeft = Number.parseFloat(ePopup.style.left) || 0;
    ePopup.style.left = `${Math.max(0, currentLeft - overflow)}px`;
  };
  win.requestAnimationFrame(clamp);
  win.setTimeout(clamp, 60);
  win.setTimeout(clamp, 200);
}

/** Stable string for a filter model: sorted keys, sorted `values` arrays, null for empty. */
function compareText(a: string, b: string): number {
  return a.localeCompare(b);
}

function normalizeModelValue(key: string, value: unknown): unknown {
  // `values` is an unordered selection: sort so selection order never counts as a change.
  if (key === 'values' && Array.isArray(value)) return value.map(String).sort(compareText);
  return normalizeModel(value);
}

function normalizeModel(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeModel);
  if (!value || typeof value !== 'object') return value ?? null;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => compareText(a, b))
    .map(([k, v]) => [k, normalizeModelValue(k, v)]);
  return Object.fromEntries(entries);
}

function stableModelKey(model: unknown): string {
  return JSON.stringify(normalizeModel(model ?? null));
}

/** AG Grid's native Apply / Clear buttons inside a filter popup's apply panel. */
const APPLY_BUTTON_SELECTOR = '.ag-filter-apply-panel-apply-button';
const CLEAR_BUTTON_SELECTOR = '.ag-filter-apply-panel [data-ref="clearFilterButton"]';

/** True for a null model or a set model with no selected values. */
function isEmptyModel(model: unknown): boolean {
  if (model == null) return true;
  const values = (model as { values?: unknown }).values;
  return Array.isArray(values) && values.length === 0;
}

/** True when every Month / Day / Year input of the date filter popup is empty. */
function isDateUiEmpty(ePopup: HTMLElement): boolean {
  const inputs = ePopup.querySelectorAll<HTMLInputElement>('.lp-compact-date input');
  return Array.from(inputs).every((input) => input.value.trim() === '');
}

/** True when a date model has every date its operator needs (Single Day: 1, Date Range: 2). */
function isCompleteDateModel(model: unknown): boolean {
  if (!model || typeof model !== 'object') return false;
  const m = model as Record<string, unknown>;
  const conditions = Array.isArray(m.conditions) ? (m.conditions as Array<Record<string, unknown>>) : [m];
  return conditions.every((c) => (c.type === 'inRange' ? Boolean(c.dateFrom && c.dateTo) : Boolean(c.dateFrom)));
}

const GATED_FILTER_TYPES = new Set([
  'agDateColumnFilter',
  'agSetColumnFilter',
  'agTextColumnFilter',
  'agNumberColumnFilter',
]);

function setButtonDisabled(button: HTMLButtonElement, disabled: boolean): void {
  button.disabled = disabled;
  button.setAttribute('aria-disabled', String(disabled));
}

/** The operator dropdown ("Single Day" / "Date Range") of an AG Grid simple filter. */
interface FilterOperatorSelect {
  getValue(): unknown;
  setValue(value: unknown, silent?: boolean): unknown;
}

/**
 * The operator dropdowns of a native simple filter instance. AG Grid does not
 * document this field (`eTypes`), so anything unexpected yields an empty list and
 * the caller does nothing (AG Grid's own behaviour is kept).
 */
function getOperatorSelects(filter: unknown): FilterOperatorSelect[] {
  const eTypes = (filter as { eTypes?: unknown } | null | undefined)?.eTypes;
  if (!Array.isArray(eTypes)) return [];
  return eTypes.filter(
    (select): select is FilterOperatorSelect =>
      typeof select?.getValue === 'function' && typeof select?.setValue === 'function',
  );
}

/** True when a click / Enter / Space event activates the popup's Clear button. */
function isClearActivation(event: Event): boolean {
  if (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return false;
  const target = event.target;
  return target instanceof Element && Boolean(target.closest(CLEAR_BUTTON_SELECTOR));
}

/** Selects the given operators again, by position. Not silent, so AG Grid updates its state. */
function restoreOperators(selects: FilterOperatorSelect[], operators: unknown[]): void {
  selects.forEach((select, index) => {
    if (select.getValue() !== operators[index]) select.setValue(operators[index]);
  });
}

/**
 * Clear on a date filter, done in place:
 * - when a date filter is applied, Clear removes it right away (the grid
 *   re-filters, e.g. a new server request for all rows) instead of waiting for
 *   Apply; with nothing applied it stays a draft reset, so no extra request;
 * - AG Grid resets the operator to its default (Single Day) on both Clear and
 *   removing the filter, so the operator the user had picked (e.g. Date Range)
 *   is read just before Clear runs and selected again afterwards, with empty dates.
 * Returns a tear-down that removes the listeners.
 */
function handleDateFilterClear<TData>(
  ePopup: HTMLElement,
  api: PostProcessPopupParams<TData>['api'],
  column: NonNullable<PostProcessPopupParams<TData>['column']>,
): () => void {
  const win = ePopup.ownerDocument.defaultView;
  let filter: unknown = null;
  let disposed = false;
  api.getColumnFilterInstance(column).then((instance) => {
    if (!disposed) filter = instance;
  });

  // Capture phase: runs before AG Grid's own Clear handler resets the operator.
  const onClearCapture = (event: Event) => {
    if (!isClearActivation(event)) return;
    const selects = getOperatorSelects(filter);
    const operators = selects.map((select) => select.getValue());
    const wasApplied = api.getColumnFilterModel(column) != null;
    win?.setTimeout(() => {
      if (disposed || api.isDestroyed()) return;
      if (!wasApplied) {
        restoreOperators(selects, operators);
        return;
      }
      // Remove the applied filter now, then restore the operator (removing the
      // model resets it to Single Day again).
      api.setColumnFilterModel(column, null).then(() => {
        if (disposed || api.isDestroyed()) return;
        // A user action on the column filter, so report it as one (not as 'api').
        api.onFilterChanged('columnFilter');
        restoreOperators(selects, operators);
      });
    }, 0);
  };
  ePopup.addEventListener('click', onClearCapture, true);
  ePopup.addEventListener('keydown', onClearCapture, true);
  return () => {
    disposed = true;
    ePopup.removeEventListener('click', onClearCapture, true);
    ePopup.removeEventListener('keydown', onClearCapture, true);
  };
}

/** Delay (ms) for the second button re-check, after React-rendered inputs settle. */
const REFRESH_SETTLE_MS = 80;

/** Tear-down for each gated popup, so re-processing a popup never stacks listeners. */
const gatedPopupCleanups = new WeakMap<HTMLElement, () => void>();

function hasFooterButtons(ePopup: HTMLElement): boolean {
  return Boolean(ePopup.querySelector(APPLY_BUTTON_SELECTOR) || ePopup.querySelector(CLEAR_BUTTON_SELECTOR));
}

/**
 * Keeps a filter popup's native Apply button disabled until Apply would do
 * something: the draft model must differ from the applied one, and a date
 * filter's draft must be complete (Single Day needs a date, Date Range needs
 * both). Without this, Apply on an untouched or empty date filter re-runs the
 * server request for nothing. The native Clear button is likewise disabled while
 * there is nothing to clear (no applied filter and an empty draft).
 *
 * Only acts on `.ag-filter-menu` popups of the native text / number / date / set
 * filters that have an Apply button; others are left untouched. The state is
 * recomputed on every `filterUiChanged` / `filterChanged` event and after any
 * click / Enter / Space in the popup (AG Grid's Clear fires no event when an
 * Apply button exists), and re-asserted after AG Grid's own validity update,
 * which would otherwise re-enable it. Re-processing the same popup replaces the
 * previous wiring instead of adding to it.
 *
 * @since 0.2.39
 */
export function gateFilterApplyButton<TData = unknown>(params: PostProcessPopupParams<TData>): void {
  const { ePopup, api, column } = params;
  if (!column || !ePopup.matches('.ag-filter-menu')) return;
  const filterType = column.getColDef().filter;
  if (typeof filterType !== 'string' || !GATED_FILTER_TYPES.has(filterType)) return;
  const isDate = filterType === 'agDateColumnFilter';
  // A popup can be processed again; drop the previous wiring so listeners never stack.
  gatedPopupCleanups.get(ePopup)?.();
  const win = ePopup.ownerDocument.defaultView;

  const update = () => {
    if (!ePopup.isConnected || api.isDestroyed()) return;
    const applyButton = ePopup.querySelector<HTMLButtonElement>(APPLY_BUTTON_SELECTOR);
    const clearButton = ePopup.querySelector<HTMLButtonElement>(CLEAR_BUTTON_SELECTOR);
    if (!applyButton && !clearButton) return;
    const draft = api.getColumnFilterModel(column, true);
    const applied = api.getColumnFilterModel(column);
    // An empty draft is "nothing typed / checked / picked". For a date filter the
    // model is also null while a date is only partly entered, so the date inputs
    // decide: all empty = empty draft, some filled = incomplete draft.
    const draftEmpty = isEmptyModel(draft) && (!isDate || isDateUiEmpty(ePopup));
    if (applyButton) {
      const unchanged = stableModelKey(draft) === stableModelKey(applied);
      const incomplete = isDate && !draftEmpty && !isCompleteDateModel(draft);
      setButtonDisabled(applyButton, unchanged || incomplete);
    }
    // Clear acts on what the popup currently shows: with an empty draft there is
    // nothing to clear, even when a filter is still applied (Apply stays available
    // to commit the emptied draft).
    if (clearButton) setButtonDisabled(clearButton, draftEmpty);
  };

  const onChange = () => {
    if (ePopup.isConnected && !api.isDestroyed()) update();
    else gatedPopupCleanups.get(ePopup)?.();
  };

  // With an Apply button, AG Grid's Clear only resets the draft and fires neither
  // event above, so re-check after any click / Enter / Space inside the popup. The
  // second pass lets React-rendered inputs (the date fields) settle first.
  const refreshSoon = () => {
    win?.setTimeout(update, 0);
    win?.setTimeout(update, REFRESH_SETTLE_MS);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') refreshSoon();
  };

  // The apply panel mounts after postProcessPopup for React / async filters, and
  // AG Grid enables the button when it builds it: re-assert until it is there.
  const observer = new MutationObserver(() => {
    if (ePopup.isConnected && !hasFooterButtons(ePopup)) return;
    update();
    observer.disconnect();
  });

  api.addEventListener('filterUiChanged', onChange);
  api.addEventListener('filterChanged', onChange);
  ePopup.addEventListener('click', refreshSoon);
  ePopup.addEventListener('keydown', onKeyDown);
  observer.observe(ePopup, { childList: true, subtree: true });
  const releaseDateClear = isDate ? handleDateFilterClear(ePopup, api, column) : undefined;
  gatedPopupCleanups.set(ePopup, () => {
    releaseDateClear?.();
    if (!api.isDestroyed()) {
      api.removeEventListener('filterUiChanged', onChange);
      api.removeEventListener('filterChanged', onChange);
    }
    ePopup.removeEventListener('click', refreshSoon);
    ePopup.removeEventListener('keydown', onKeyDown);
    observer.disconnect();
    gatedPopupCleanups.delete(ePopup);
  });

  win?.requestAnimationFrame(update);
  win?.setTimeout(update, 60);
  win?.setTimeout(update, 200);
}

/** Class on the fallback footer created when a filter popup has no native apply panel. */
export const LP_COLUMN_FILTER_FOOTER_CLASS = 'lp-datagrid-column-filter-footer';

/**
 * Adds a left-aligned "Close" button to a column-filter popup, so text / number
 * filters match the design-system filter footer (Close at left; Clear / Apply, when the
 * column defines them, remain at the right of the native apply panel). AG Grid keeps full
 * ownership of the filter model and dismissal; this only decorates the popup.
 *
 * Only acts on `.ag-filter-menu` popups; every other popup (column menu, chooser, set-filter
 * mini list) is left untouched. Ported from the design-system column-filter-close behavior.
 *
 * @since 0.2.10
 */
export function addColumnFilterClose<TData = unknown>(params: PostProcessPopupParams<TData>): void {
  const { ePopup, api, column, eventSource } = params;
  if (!ePopup.matches('.ag-filter-menu')) return;

  keepDateFilterPopupInset(ePopup);

  const doc = ePopup.ownerDocument;
  const existing = ePopup.querySelector<HTMLButtonElement>('.' + LP_COLUMN_FILTER_CLOSE_CLASS);
  const button = existing ?? doc.createElement('button');
  button.type = 'button';
  button.className = LP_COLUMN_FILTER_CLOSE_CLASS;
  button.setAttribute('aria-label', 'Close column filter');
  button.textContent = 'Close';

  // Native filter forms treat a bubbled Enter / Space as Apply. Stop activation
  // keys here so Close never submits a staged (set / date) draft model.
  const stopFilterSubmit = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
  };
  button.onkeydown = stopFilterSubmit;
  button.onkeyup = stopFilterSubmit;
  button.onclick = (event) => {
    event.stopPropagation();
    api.hideColumnFilter();
    const launcher = eventSource?.matches('button, [tabindex="0"]')
      ? eventSource
      : eventSource?.querySelector<HTMLElement>('button:not(:disabled)') ??
        eventSource?.closest<HTMLElement>('.ag-header-cell');
    if (launcher?.isConnected && launcher.getClientRects().length) {
      launcher.focus({ preventScroll: true });
    } else if (column && !api.isDestroyed()) {
      api.setFocusedHeader(column);
    }
  };

  const placeInFooter = (): boolean => {
    const nativeFooter = ePopup.querySelector<HTMLElement>('.ag-filter-apply-panel');
    if (nativeFooter) {
      if (button.parentElement !== nativeFooter) nativeFooter.prepend(button);
      ePopup.querySelector(':scope > .' + LP_COLUMN_FILTER_FOOTER_CLASS)?.remove();
      return true;
    }
    let footer = ePopup.querySelector<HTMLElement>(':scope > .' + LP_COLUMN_FILTER_FOOTER_CLASS);
    if (!footer) {
      footer = doc.createElement('div');
      footer.className = LP_COLUMN_FILTER_FOOTER_CLASS;
      ePopup.append(footer);
    }
    if (button.parentElement !== footer) footer.prepend(button);
    return false;
  };

  if (placeInFooter()) return;

  // A React / custom filter can mount its native apply panel AFTER postProcessPopup
  // runs. Keep a fallback footer until that panel appears, then move Close into it.
  const observer = new MutationObserver(() => {
    if (!ePopup.isConnected || placeInFooter()) observer.disconnect();
  });
  observer.observe(ePopup, { childList: true, subtree: true });
}

/**
 * Finds the column-header cell for `colId` that belongs to THIS grid only.
 * Excludes header cells of other grids on the page and of nested detail grids
 * (which render inside the master container and can reuse the same col-ids),
 * and skips floating-filter cells, which share the `col-id` attribute.
 * Returns `null` when the container is absent or no matching header exists.
 *
 * @since 0.2.0
 */
export function findOwnHeaderCell(container: HTMLElement | null, colId: string): HTMLElement | null {
  if (!container) return null;
  const cells = container.querySelectorAll<HTMLElement>('.ag-header-cell[col-id]:not(.ag-floating-filter)');
  for (const cell of cells) {
    if (cell.getAttribute('col-id') !== colId) continue;
    if (cell.closest('.lp-datagrid-container') !== container) continue;
    // Skip nested detail grids rendered inside this grid (a detail row that
    // contains this whole grid is an ancestor of the container, not inside it).
    const detailRow = cell.closest('.ag-details-row');
    if (detailRow && container.contains(detailRow)) continue;
    return cell;
  }
  return null;
}

/**
 * Restores one column from a consumer-supplied recommended baseline using the
 * public AG Grid `applyColumnState` API. Returns `true` when a baseline for the
 * column was found and applied.
 *
 * @since 0.2.0
 */
export function resetColumnFromBaseline(
  applyColumnState: (params: { state: ColumnState[]; applyOrder?: boolean }) => boolean,
  columnId: string,
  recommendedColumnState: ColumnState[],
): boolean {
  const baseline = recommendedColumnState.find((column) => column.colId === columnId);
  return baseline ? applyColumnState({ state: [baseline], applyOrder: false }) : false;
}
