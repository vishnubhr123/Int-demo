import React, { useMemo, useCallback, useRef, useState, useEffect, useId, useLayoutEffect } from 'react';
import '../../../license';
import { AgGridReact } from 'ag-grid-react';
import type {
  ColDef,
  GridReadyEvent,
  RowClickedEvent,
  CellClickedEvent,
  RowDoubleClickedEvent,
  GridApi,
  CellValueChangedEvent,
  SortChangedEvent,
  FilterChangedEvent,
  SideBarDef,
  ToolPanelVisibleChangedEvent,
  DisplayedColumnsChangedEvent,
  PaginationChangedEvent,
  GetMainMenuItemsParams,
  PostProcessPopupParams,
  ColTypeDefs,
  LocaleText,
} from 'ag-grid-community';
import { ModuleRegistry } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';
import { AgChartsEnterpriseModule } from 'ag-charts-enterprise';
import type {
  DataGridProps,
  DataGridHorizontalScrubberConfig,
  LPColDef,
  ColumnPanelConfig,
  FilterPanelConfig,
  ColumnStateEntry,
  ColumnStateAction,
} from './types';
import { DEFAULT_TEXT_FILTER_OPTIONS } from './types';
import {
  createGridTheme,
  DENSITY_MAP,
  ROW_ACTIONS_TRIGGER_HEIGHT,
  SELECTION_COLUMN_WIDTH,
  type DensityTier,
} from './theme';
import { DATA_GRID_STYLES } from './DataGrid.styles';
import { resolvePaginationOptions } from './paginationSync';
import {
  fitPageSizeList,
  paginationLabelVars,
  resolvePaginationFooterOptions,
  shallowEqualStringRecord,
  syncPaginationEmptyState,
  tagPageSizeList,
} from './paginationFooter';
import { ToggleFilter } from './filters/ToggleFilter';
import { createToggleFilterHandler } from './filters/toggleFilterHandler';
import { SingleSelectFilter } from './filters/SingleSelectFilter';
import { SingleSelectFloatingFilter } from './filters/SingleSelectFloatingFilter';
import { createSingleSelectFilterHandler } from './filters/singleSelectFilterHandler';
import { DateFilterInput } from './filters/DateFilterInput';
import { DateFloatingFilter } from './filters/DateFloatingFilter';
import { CategoryFloatingFilter } from './filters/CategoryFloatingFilter';
import { setupFloatingFilterClear } from './filters/floatingFilterClear';
import { hideSideBarButton } from './sideBar/hideSideBarButton';
import { FloatingFilterPanel, type FloatingFilterPanelAnchor } from './filterPanel/FloatingFilterPanel';
import { FilterPanelLauncher } from './filterPanel/FilterPanelLauncher';
import { setupNoOpFilterKeyGuard } from './filters/suppressNoOpFilterKeys';
import { LINK_COLUMN_TYPE, LINK_COLUMN_TYPE_DEF, hasLinkColumnType } from './renderers/LinkCellRenderer';
import {
  buildColumnMenuItems,
  labelColumnMenuSection,
  labelColumnChooserPopup,
  findOwnHeaderCell,
  addColumnFilterClose,
  gateFilterApplyButton,
  type LPColumnMenuActions,
} from './columnMenu';
import { RowSizePanel, RECOMMENDED_ROW_SIZE, type RowSizeAnchor } from './columnMenu/RowSizePanel';
import { RowActionsCellRenderer, ROW_ACTIONS_RENDERER_NAME } from './renderers/RowActionsCellRenderer';
import { resolveChartOptions, resolveSelectionAggregation, CHARTS_OFF_SIGNATURE } from './charts';
import type { ResolvedCharts } from './charts';
import { withSelectedCellsExport } from './export/selectedCellsExport';
import {
  DataGridEmptyStateContext,
  DataGridErrorStateOverlay,
  hasConsumerOverlay,
  selectEmptyStateOverlay,
} from './emptyState';
import type { DataGridEmptyStateContextValue } from './emptyState';
import { DataGridHorizontalScrubber } from './horizontalScrubber';

// ─── AG Grid Module Registration ─────────────────────────────────────────────
// Register the ENTIRE AG Grid feature set — Community + Enterprise — plus Integrated
// Charts, in one call. This is deliberate (GRID-121 follow-up): consumer apps
// (Hybrent, Oncare) can turn on ANY AG Grid feature — row grouping, pivot, charts,
// status bar, master/detail, tree data, clipboard, etc. — purely through their own
// `gridOptions`, without ever changing this library again.
//
// `.with(AgChartsEnterpriseModule)` wires Integrated Charts to AG Charts Enterprise,
// so every enterprise chart type (heatmap, polar, statistical, funnel, …) is available.
//
// Trade-off (accepted): charts are no longer lazy, so every grid ships the enterprise +
// AG Charts bundle. For these internal admin apps the larger initial download is
// acceptable in exchange for zero per-feature config churn. All of this is covered by
// the existing AG Grid Enterprise Bundle licence key set in `../../../license`.
// ──────────────────────────────────────────────────────────────────────────────
ModuleRegistry.registerModules([AllEnterpriseModule.with(AgChartsEnterpriseModule)]);

// ─── Column filter helpers ───────────────────────────────────────────────

/**
 * Resolves a `columnFilterType` to an AG Grid provided-filter id.
 *
 * Only handles the built-in (provided) filters. Custom filters (`toggle`,
 * `singleSelect`) are wired directly in their `apply*` helpers as
 * `{ component, handler }` pairs (the enableFilterHandlers API), so they are
 * intentionally not returned here.
 */
function resolveFilterType(columnFilterType: string | undefined): string {
  if (columnFilterType === 'number') return 'agNumberColumnFilter';
  if (columnFilterType === 'date') return 'agDateColumnFilter';
  if (columnFilterType === 'set' || columnFilterType === 'tree') return 'agSetColumnFilter';
  return 'agTextColumnFilter';
}

/**
 * AG Grid sources that represent the grid reacting to its own props or data
 * (new columnDefs, new rows, inferred types, flex/viewport recalculation).
 *
 * These are not user intent and not consumer API calls, so they are never reported
 * through `onColumnStateChanged`. Reporting them is what causes persistence consumers
 * to save state they never asked to change.
 */
const INTERNAL_COLUMN_SOURCES: ReadonlySet<string> = new Set([
  'gridInitializing',
  'gridOptionsChanged',
  'rowModelUpdated',
  'rowDataUpdated',
  'cellDataTypeInferred',
  'calculatedColumn',
  'rowNumbersService',
  'viewportSizeFeature',
  'alignedGridChanged',
  'filterChanged',
  'filterDestroyed',
  'flex',
  // Sizing and sorting cannot change visibility, pinning or order — the only things
  // `columnStateSignature` tracks. They are listed so they can never trail a genuine user
  // action within the same frame and downgrade the reported action to `'api'`.
  'uiColumnResized',
  'uiColumnExpanded',
  'uiColumnSorted',
  'sizeColumnsToFit',
  'autosizeColumns',
  'autosizeColumnHeaderHeight',
]);

/** AG Grid source → LP action. Sources absent from this map are reported as `'api'`. */
const COLUMN_SOURCE_ACTIONS: Readonly<Record<string, ColumnStateAction>> = {
  uiColumnMoved: 'move',
  uiColumnDragged: 'move',
  toolPanelDragAndDrop: 'move',
  toolPanelUi: 'visibility',
  columnMenu: 'visibility',
  contextMenu: 'visibility',
  api: 'api',
};

/**
 * How much a reported action tells a persistence consumer.
 *
 * AG Grid emits several column events for one user gesture, and they are coalesced into a
 * single report. Keeping the *last* source seen meant a trailing event could downgrade a real
 * `'visibility'` change to `'api'` — which consumers filtering on user intent then discarded,
 * silently losing the user's preference. The highest-ranked action in a batch wins instead.
 */
const ACTION_PRIORITY: Readonly<Record<ColumnStateAction, number>> = {
  api: 0,
  reset: 1,
  pin: 2,
  move: 2,
  visibility: 2,
};

/**
 * Persistence-relevant fingerprint of column state: visibility, pinning, and order.
 *
 * Used to collapse the many events AG Grid emits per logical change into a single
 * notification, and to stay silent when the settled state matches what was applied.
 * Deliberately excludes width, which changes on layout/flex without user intent.
 */
function columnStateSignature(state: ColumnStateEntry[]): string {
  let sig = '';
  for (const col of state) {
    sig += `${col.colId}:${col.hide ? 1 : 0}:${col.pinned ?? ''}|`;
  }
  return sig;
}

// ─── Column-state diagnostics (opt-in) ───────────────────────────────────────
// Traces every column-state decision: which AG Grid source arrived, which branch the layout
// effect took, and whether an `applyColumnState` actually changed anything.
//
// Kept because this area is genuinely hard to observe. Column visibility is reset by grid
// *options* changing, not only by `columnDefs`, and those resets arrive as an internal source
// that is intentionally not reported to consumers — so the failure is invisible from the
// outside. Reproducing it also needs a real browser: under jsdom, revealing a column whose
// colDef has `hide: true` is silently ignored by both `setColumnsVisible` and
// `applyColumnState`, with no warning.
//
// Opt in at runtime, no rebuild needed:
//   window.__LP_DATAGRID_DIAG__ = true
//
// Deliberately NOT gated on `import.meta.env.DEV`: consumers load the built `dist`, where Vite
// has already replaced that with `false`, which would make this dead exactly where it is needed.
function diagEnabled(): boolean {
  return (globalThis as Record<string, unknown>).__LP_DATAGRID_DIAG__ === true;
}

/** Comma-joined ids of hidden columns — the thing this bug is actually about. */
function hiddenIds(state: ReadonlyArray<{ colId?: string; hide?: boolean | null }>): string {
  const ids = state.filter((col) => col.hide).map((col) => col.colId);
  return ids.length > 0 ? ids.join(',') : '(none)';
}

function diag(label: string, detail: Record<string, unknown>): void {
  if (!diagEnabled()) return;
  console.log(`[LP-DIAG] ${label}`, detail);
}

/**
 * Stable defaults for props whose fallback is an object or array.
 *
 * Declared at module scope on purpose. Writing `cellRenderers = []` or
 * `sortingOrder = ['asc','desc']` inline in the destructuring creates a NEW value on every
 * render whenever the consumer omits the prop, which invalidates any memo that depends on it.
 * For `defaultColDef` that is not cosmetic: AG Grid compares grid options by reference and
 * rebuilds all columns when `defaultColDef` changes, discarding column visibility.
 */
const EMPTY_CELL_RENDERERS: readonly [] = [];
const DEFAULT_SORTING_ORDER: Array<'asc' | 'desc' | null> = ['asc', 'desc'];
/** `horizontalScrubber={true}` (the default): the scrubber with its default text. */
const DEFAULT_HORIZONTAL_SCRUBBER: Readonly<DataGridHorizontalScrubberConfig> = Object.freeze({});

/**
 * Resolves the `horizontalScrubber` prop: `false` turns the scrubber off (`null`), a config object
 * is used as is, anything else (`true`, omitted) is the default scrubber.
 */
function resolveHorizontalScrubber(
  value: DataGridProps['horizontalScrubber'],
): Readonly<DataGridHorizontalScrubberConfig> | null {
  if (value === false) return null;
  return typeof value === 'object' && value !== null ? value : DEFAULT_HORIZONTAL_SCRUBBER;
}

/**
 * Shallow equality, comparing one level of arrays element-wise.
 *
 * Functions and nested objects are compared by reference, which is correct: a genuinely new
 * callback or nested params object should count as a change. Arrays are compared by value so
 * a fresh `sortingOrder`/`type` literal does not register as one.
 */
function shallowEqualColDef(a: Record<string, unknown> | null, b: Record<string, unknown>): boolean {
  if (a === null) return false;
  const aKeys = Object.keys(a);
  if (aKeys.length !== Object.keys(b).length) return false;

  for (const key of aKeys) {
    const av = a[key];
    const bv = b[key];
    if (av === bv) continue;
    if (Array.isArray(av) && Array.isArray(bv)) {
      if (av.length !== bv.length) return false;
      if (av.some((item, i) => item !== bv[i])) return false;
      continue;
    }
    return false;
  }
  return true;
}

function mapColumnDef<TData>(col: LPColDef<TData>, enableHeaderFilters: boolean): ColDef<TData> {
  const agCol: ColDef<TData> = { ...col };

  // Remove LP-specific keys
  delete (agCol as Record<string, unknown>)['columnFilterType'];
  delete (agCol as Record<string, unknown>)['showFilter'];
  delete (agCol as Record<string, unknown>)['customRenderer'];
  delete (agCol as Record<string, unknown>)['textFilterOptions'];
  delete (agCol as Record<string, unknown>)['textFilterMaxConditions'];
  delete (agCol as Record<string, unknown>)['numberFilterMaxConditions'];
  delete (agCol as Record<string, unknown>)['filterButtons'];
  delete (agCol as Record<string, unknown>)['filterPlaceholder'];
  delete (agCol as Record<string, unknown>)['filterDebounceMs'];
  delete (agCol as Record<string, unknown>)['dateFilterOptions'];
  delete (agCol as Record<string, unknown>)['dateFilterMaxConditions'];
  delete (agCol as Record<string, unknown>)['setFilterConfig'];
  delete (agCol as Record<string, unknown>)['treeFilterConfig'];
  delete (agCol as Record<string, unknown>)['toggleFilterConfig'];
  delete (agCol as Record<string, unknown>)['singleSelectFilterConfig'];
  delete (agCol as Record<string, unknown>)['dateFilterConfig'];
  delete (agCol as Record<string, unknown>)['linkConfig'];

  // Custom renderer
  if (col.customRenderer) {
    agCol.cellRenderer = col.customRenderer;
  }

  // Link column (`type: 'link'`). The renderer itself comes from the registered `link` column
  // type; only the per-column config travels on the colDef, merged into cellRendererParams.
  if (col.linkConfig && hasLinkColumnType(col.type)) {
    agCol.cellRendererParams = {
      ...(typeof col.cellRendererParams === 'object' && col.cellRendererParams !== null ? col.cellRendererParams : {}),
      linkConfig: col.linkConfig,
    };
  }

  // Numeric columns are NOT right-aligned: every column (numeric or text) uses the
  // same header layout (label left, menu ⋮ right) and left-aligned cell values, so
  // the grid reads consistently regardless of data type. A consumer can still opt a
  // specific column into right alignment via `cellStyle`/`headerClass` on its colDef.

  // Floating filter config
  if (enableHeaderFilters && col.showFilter !== false) {
    applyFloatingFilter(agCol, col);
  }

  return agCol;
}

/**
 * Built-in AG Grid column types, merged with any consumer `gridOptions.columnTypes`
 * (consumer entries win, so a consumer can redefine `link`).
 */
function withBuiltInColumnTypes(consumer: ColTypeDefs | undefined): ColTypeDefs {
  return { [LINK_COLUMN_TYPE]: LINK_COLUMN_TYPE_DEF, ...consumer };
}

/** Applies the floating filter configuration for a column that participates in filtering. */
function applyFloatingFilter<TData>(agCol: ColDef<TData>, col: LPColDef<TData>): void {
  if (col.columnFilterType === 'none') {
    agCol.filter = false;
    agCol.floatingFilter = false;
    agCol.suppressFloatingFilterButton = true;
    return;
  }

  agCol.filter = resolveFilterType(col.columnFilterType);
  agCol.floatingFilter = true;
  // The floating-filter row already provides filter access and shows active
  // state, so AG Grid's header filter button (the funnel next to the column
  // name) is a redundant duplicate. Suppress it to match the demo, which sets
  // suppressHeaderFilterButton: true on filtered columns. The 3-dot header menu
  // button (suppressHeaderMenuButton) is left untouched.
  agCol.suppressHeaderFilterButton = true;

  const filterType = col.columnFilterType ?? 'text';
  if (filterType === 'text') {
    applyTextFilter(agCol, col);
  } else if (filterType === 'number') {
    applyNumberFilter(agCol, col);
  } else if (filterType === 'date') {
    applyDateFilter(agCol, col);
  } else if (filterType === 'set' && col.setFilterConfig) {
    applySetFilter(agCol, col);
  } else if (filterType === 'tree' && col.treeFilterConfig) {
    applyTreeFilter(agCol, col);
  } else if (filterType === 'toggle') {
    applyToggleFilter(agCol, col);
  } else if (filterType === 'singleSelect') {
    applySingleSelectFilter(agCol, col);
  }
}

function applyTextFilter<TData>(agCol: ColDef<TData>, col: LPColDef<TData>): void {
  const filterParams: Record<string, unknown> = {
    ...(agCol.filterParams as object),
    maxNumConditions: col.textFilterMaxConditions ?? 1,
    debounceMs: col.filterDebounceMs ?? 300,
  };
  // Always pass an explicit operator list so AG Grid's built-in default is
  // never used: the consumer's list when provided, otherwise our pinned
  // DEFAULT_TEXT_FILTER_OPTIONS. This keeps the operator set stable across AG
  // Grid versions, while still letting a consumer restrict/reorder per column.
  filterParams.filterOptions = col.textFilterOptions?.length
    ? col.textFilterOptions
    : [...DEFAULT_TEXT_FILTER_OPTIONS];
  // Opt-in filter-popup action buttons (e.g. ['clear']). Without this the text
  // filter popup has no Clear/Apply row; the design-system footer pairs the
  // injected Close (left) with these native buttons (right).
  if (col.filterButtons?.length) {
    filterParams.buttons = col.filterButtons;
  }
  // Placeholder for the popup CONDITION inputs (both first and second condition
  // when textFilterMaxConditions > 1). AG Grid's own default is "Filter...".
  // The demo uses a generic "Search..." on every condition input, so this is a
  // fixed string rather than the per-column col.filterPlaceholder. That stays a
  // separate concern from floatingFilterComponentParams below, which drives the
  // column-specific placeholder on the floating-filter row in the header.
  filterParams.filterPlaceholder = 'Search...';
  agCol.filterParams = filterParams;
  agCol.floatingFilterComponentParams = { filterPlaceholder: col.filterPlaceholder ?? 'Search…' };
}

function applyNumberFilter<TData>(agCol: ColDef<TData>, col: LPColDef<TData>): void {
  // agNumberColumnFilter shares the same params surface as the text filter
  // (buttons, filterPlaceholder, floatingFilterComponentParams). Without this
  // branch a numeric column got the native filter but none of these, so its
  // popup had no Clear button and its floating row no "Search…" placeholder -
  // out of line with every text column. Mirror applyTextFilter's wiring.
  const filterParams: Record<string, unknown> = {
    ...(agCol.filterParams as object),
    // The design-system numeric column offers a two-condition AND/OR filter by
    // default (AG Grid's native default for agNumberColumnFilter is 2). A
    // consumer can set numberFilterMaxConditions: 1 to disable AND/OR.
    maxNumConditions: col.numberFilterMaxConditions ?? 2,
    debounceMs: col.filterDebounceMs ?? 300,
  };
  // Opt-in filter-popup action buttons (e.g. ['clear']); the design-system
  // footer pairs the injected Close (left) with these native buttons (right).
  if (col.filterButtons?.length) {
    filterParams.buttons = col.filterButtons;
  }
  // The POPUP condition input uses "Value..." (the design-system number
  // contract), distinct from the text filter's "Search...". The HEADER floating
  // input stays "Search…" like every other column (see below).
  filterParams.filterPlaceholder = 'Value...';
  agCol.filterParams = filterParams;
  // The floating-filter row in the header keeps the standard "Search…"
  // placeholder, matching the demo (only the popup says "Value...").
  agCol.floatingFilterComponentParams = { filterPlaceholder: col.filterPlaceholder ?? 'Search…' };
}

function applyDateFilter<TData>(agCol: ColDef<TData>, col: LPColDef<TData>): void {
  // Date filter: AG Grid's NATIVE agDateColumnFilter with a custom date input
  // (DateFilterInput → CompactDateInput, the Month / Day / Year + calendar
  // field). This mirrors the OnCare prototype and matches how the text and
  // number filters work here — a native provided filter styled by the Quartz
  // theme and popup CSS, with the governed Close injected by postProcessPopup.
  //
  // CRITICAL: `dateComponent` lives on the COLUMN DEF, not in `filterParams`.
  // AG Grid resolves the date input component from the colDef; putting it in
  // filterParams is silently ignored and the native browser date input (the
  // dd-mm-yyyy field) is used instead. `browserDatePicker: false` further
  // disables that native picker. Matches the prototype colDef exactly.
  (agCol as { dateComponent?: unknown }).dateComponent = DateFilterInput;
  // cellDataType 'dateString' tells AG Grid the column holds ISO date strings
  // (not Date objects), matching the prototype and the server contract.
  agCol.cellDataType = 'dateString';
  // The floating-filter row shows a summary "All" / formatted-value button that
  // opens the popup — NOT the date input. Without this, AG Grid renders the
  // date input inline in the header row (the Month/Day/Year fields jammed into
  // the floating cell). suppressFloatingFilterButton hides the redundant funnel.
  agCol.floatingFilter = true;
  agCol.floatingFilterComponent = DateFloatingFilter;
  agCol.suppressFloatingFilterButton = true;

  // The operator dropdown labels come from CUSTOM filter options: the visible
  // "Single Day" / "Date Range" names via `displayName`, but keyed on the
  // STANDARD AG Grid date keys ('equals' / 'inRange') via `displayKey`, so the
  // emitted model stays the standard date model the server GridFilterBuilder
  // already understands. (We do not use the New Filters Tool Panel, so reusing
  // the built-in keys is safe here.)
  // numberOfInputs drives how many date fields AG Grid renders: Single Day = 1
  // (Start only), Date Range = 2 (Start + End). Without numberOfInputs: 2 the
  // End row never appears for a range. The predicate is a no-op because filtering
  // is server-side (the model is forwarded to GridFilterBuilder); it exists only
  // to satisfy the custom-option contract.
  const singleDayOption = {
    displayKey: 'equals',
    displayName: 'Single Day',
    numberOfInputs: 1 as const,
    predicate: () => true,
  };
  const dateRangeOption = {
    displayKey: 'inRange',
    displayName: 'Date Range',
    numberOfInputs: 2 as const,
    predicate: () => true,
  };
  const optionByKey: Record<string, unknown> = {
    equals: singleDayOption,
    inRange: dateRangeOption,
  };
  const requestedKeys = col.dateFilterOptions?.length ? col.dateFilterOptions : ['equals', 'inRange'];
  // Map known keys to the relabeled custom options; pass any others through
  // unchanged so a consumer can still use a native operator if they ask for it.
  const filterOptions = requestedKeys.map((key) => optionByKey[key] ?? key);

  const filterParams: Record<string, unknown> = {
    ...(agCol.filterParams as object),
    filterOptions,
    defaultOption: 'equals',
    // Inclusive range so both endpoints match, matching the prototype.
    inRangeInclusive: true,
    // Do not fall back to the browser's native date input.
    browserDatePicker: false,
    maxNumConditions: col.dateFilterMaxConditions ?? 1,
    debounceMs: col.filterDebounceMs ?? 300,
    // Close the filter popup once Apply is clicked (same as the set filter).
    closeOnApply: true,
  };
  // Opt-in filter-popup action buttons (e.g. ['clear']); the governed footer
  // pairs the injected Close (left) with these native buttons (right), exactly
  // like the text and number filters.
  if (col.filterButtons?.length) {
    filterParams.buttons = col.filterButtons;
  }
  agCol.filterParams = filterParams;
  // The summary floating button shows the column label in its accessible name.
  agCol.floatingFilterComponentParams = {
    ...(agCol.floatingFilterComponentParams as object),
    label: col.headerName ?? (typeof agCol.field === 'string' ? agCol.field : undefined),
  };
}

function applySetFilter<TData>(agCol: ColDef<TData>, col: LPColDef<TData>): void {
  const config = col.setFilterConfig!;
  const values = config.options.map((opt) => opt.value);
  const buttons = config.buttons;
  const labelMap = new Map(config.options.map((opt) => [opt.value, opt.label ?? opt.value]));
  agCol.filterParams = {
    ...(agCol.filterParams as object),
    values,
    valueFormatter: (params: { value: string }) => labelMap.get(params.value) ?? params.value,
    // Open with nothing selected (an inactive filter), matching the demo, rather
    // than AG Grid's default of every value pre-checked.
    defaultToNothingSelected: true,
    // Close the popup when Apply is clicked, matching the demo.
    closeOnApply: true,
    ...(buttons?.length ? { buttons } : {}),
  };
  // The header row shows a summary button ("All" / "N selected") that opens the
  // native Set Filter popup, rather than AG Grid's own filtered-icon button.
  // This matches the design-system category floating filter.
  agCol.floatingFilter = true;
  agCol.floatingFilterComponent = CategoryFloatingFilter;
  agCol.suppressFloatingFilterButton = true;
  agCol.floatingFilterComponentParams = {
    ...(agCol.floatingFilterComponentParams as object),
    label: col.headerName,
    // Map the stored value (which may be an id) to its display label so the
    // summary button shows "Cardiology", not the raw id. Mirrors the set
    // filter's own valueFormatter.
    formatValue: (value: string) => labelMap.get(value) ?? value,
  };
}

function applyTreeFilter<TData>(agCol: ColDef<TData>, col: LPColDef<TData>): void {
  const config = col.treeFilterConfig!;
  const values = config.nodes.map((node) => node.value);
  const buttons = config.buttons ?? ['apply', 'reset'];

  // Build a lookup from value → path for the treeListPathGetter
  const pathMap = new Map(config.nodes.map((node) => [node.value, node.path]));

  agCol.filterParams = {
    ...(agCol.filterParams as object),
    values,
    treeList: true,
    treeListPathGetter: (value: string | null) => {
      if (value == null) return null;
      return pathMap.get(value) ?? [value];
    },
    buttons,
    ...(config.showSelectAll !== undefined ? { showSelectAll: config.showSelectAll } : {}),
  };
}

function applyToggleFilter<TData>(agCol: ColDef<TData>, col: LPColDef<TData>): void {
  // Toggle filter uses a custom component — no floating filter input needed.
  // Under enableFilterHandlers, the filter is a { component, handler } pair:
  // the handler owns doesFilterPass, the component is the controlled display.
  agCol.filter = {
    component: ToggleFilter,
    handler: createToggleFilterHandler,
  } as unknown as ColDef<TData>['filter'];
  agCol.floatingFilter = false;
  agCol.filterParams = {
    ...(agCol.filterParams as object),
    ...col.toggleFilterConfig,
  };
}

function applySingleSelectFilter<TData>(agCol: ColDef<TData>, col: LPColDef<TData>): void {
  // Single-select filter uses a custom component plus a matching floating
  // filter (inline dropdown row under the header). Under enableFilterHandlers
  // both the header-menu display and the floating filter are controlled by the
  // same grid-owned model, so they can never show different values.
  agCol.filter = {
    component: SingleSelectFilter,
    handler: createSingleSelectFilterHandler,
  } as unknown as ColDef<TData>['filter'];
  agCol.floatingFilter = true;
  agCol.floatingFilterComponent = SingleSelectFloatingFilter;
  agCol.suppressFloatingFilterButton = true;
  agCol.filterParams = {
    ...(agCol.filterParams as object),
    ...col.singleSelectFilterConfig,
  };
  // The floating filter reads the same options/config as the parent filter.
  agCol.floatingFilterComponentParams = {
    ...(agCol.floatingFilterComponentParams as object),
    ...col.singleSelectFilterConfig,
  };
}

// ─── Component ───────────────────────────────────────────────────────────

/**
 * LPDataGrid – Design-system themed AG Grid wrapper.
 *
 * Paginated grids keep AG Grid's native pagination footer, styled to the design-system
 * pagination pattern (see `paginationLabels`). For server-side pagination, use AG Grid's native
 * props via `gridOptions`:
 * ```tsx
 * <DataGrid
 *   columnDefs={columns}
 *   gridOptions={{
 *     rowModelType: 'serverSide',
 *     serverSideDatasource: myDatasource,
 *     pagination: true,
 *     paginationPageSize: 25,
 *     paginationPageSizeSelector: [10, 25, 50],
 *     cacheBlockSize: 25,
 *   }}
 * />
 * ```
 *
 * When the columns overflow horizontally, the design-system horizontal scrubber floats 2px above
 * AG Grid's native horizontal scrollbar (on by default; see `horizontalScrubber`).
 *
 * @since 0.1.0
 */
export function DataGrid<TData = unknown>(props: Readonly<DataGridProps<TData>>) {
  const {
    rowData,
    columnDefs,
    height = '100%',
    minHeight = 300,
    width = '100%',
    rowSelection,
    onRowSelected,
    onRowClicked,
    onCellClicked,
    cellRenderers = EMPTY_CELL_RENDERERS,
    rowActions,
    loading = false,
    noRowsMessage,
    emptyState,
    onEmptyStateAction,
    error,
    gridOptions = {},
    density = 'compact',
    onDensityChange,
    borderRadius,
    enableHeaderFilters = true,
    suppressMultiSort = true,
    defaultSortingOrder = DEFAULT_SORTING_ORDER,
    suppressCellFocus = true,
    className = '',
    id,
    columnPanel,
    filterPanel,
    rowExpandable,
    enableColumnMenu = false,
    columnMenuActions,
    columnMenuCapabilities,
    getRowStyle,
    getRowClass,
    rowClassRules,
    getRowId,
    pinnedTopRowData,
    pinnedBottomRowData,
    rowDragManaged = false,
    animateRows = true,
    isFullWidthRow,
    suppressMovableColumns = false,
    autoSizeColumns = false,
    columnState,
    maintainColumnOrder = true,
    editType,
    onCellValueChanged,
    multiSortKey,
    enableCellTextSelection = true,
    ensureDomOrder = false,
    onSortChanged,
    onFilterChanged,
    onRowDoubleClicked,
    onGridReady: onGridReadyProp,
    onColumnStateChanged,
    onPageSizeChanged,
    onPageChanged,
    paginationLabels,
    charts,
    // `onChartsError` stays in the props type for API compatibility but is intentionally not read:
    // charts register synchronously at import, so there is no async load failure to report.
    selectionAggregation,
    horizontalScrubber = true,
  } = props;
  const scrubberConfig = resolveHorizontalScrubber(horizontalScrubber);

  const gridRef = useRef<AgGridReact<TData>>(null);
  // This grid's root element. Scopes DOM lookups (e.g. the Row Size anchor) so
  // other grids on the page — including nested detail grids — never match.
  const containerRef = useRef<HTMLDivElement>(null);
  const gridApiRef = useRef<GridApi<TData> | null>(null);

  // Active row size (density). Initialized from the `density` prop and kept in
  // sync when the prop changes, but also updatable live from the governed
  // column menu's "Row Size" panel. When a consumer updates `density` in
  // response to `onDensityChange`, the prop becomes authoritative; otherwise
  // the selection is tracked here (uncontrolled).
  const [activeDensity, setActiveDensity] = useState<DensityTier>(density);
  useEffect(() => {
    setActiveDensity(density);
  }, [density]);

  // Theme — driven by the active row size, not the raw prop.
  const theme = useMemo(() => createGridTheme(activeDensity, borderRadius), [activeDensity, borderRadius]);
  const densityConfig = DENSITY_MAP[activeDensity];

  // Framework components from custom renderers + built-in custom filters
  const frameworkComponents = useMemo(() => {
    // Custom filters (toggle, singleSelect) are wired directly as component
    // references on each colDef.filter, so they do not need name registration
    // here. Only consumer cell renderers are registered by name.
    const components: Record<string, React.ComponentType<unknown>> = {};
    cellRenderers.forEach((reg) => {
      components[reg.name] = reg.component as React.ComponentType<unknown>;
    });
    // Internal renderer for the opt-in row-actions column (FR-08). Registered only
    // when the consumer sets `rowActions`, so a plain grid carries no extra component.
    if (rowActions) {
      components[ROW_ACTIONS_RENDERER_NAME] = RowActionsCellRenderer as React.ComponentType<unknown>;
    }
    return components;
  }, [cellRenderers, rowActions]);

  // Map columns
  const mappedColumnDefs: ColDef<TData>[] = useMemo(() => {
    const mapped = columnDefs.map((col) => mapColumnDef(col, enableHeaderFilters));

    // When master/detail is enabled, the first column needs the group cell renderer
    // to display the expand/collapse chevron icon. AG Grid v35+ does not inject this
    // automatically — the column definition must explicitly declare it.
    if (rowExpandable && mapped.length > 0) {
      mapped[0] = {
        ...mapped[0],
        cellRenderer: 'agGroupCellRenderer',
      };
    }

    // Opt-in row-actions column (FR-08): a pinned-right 3-dot menu on every row.
    // Appended only when `rowActions` is set, so an unconfigured grid is byte-for-byte
    // unchanged (Hybrent keeps its current layout — FR-08.2). The consumer's config is
    // handed to the internal renderer via `cellRendererParams.lpRowActions`.
    if (rowActions) {
      const actionsWidth = rowActions.width ?? 40;
      mapped.push({
        colId: 'lp-row-actions',
        headerName: '',
        width: actionsWidth,
        minWidth: actionsWidth,
        maxWidth: actionsWidth,
        pinned: 'right',
        sortable: false,
        resizable: false,
        filter: false,
        floatingFilter: false,
        suppressHeaderMenuButton: true,
        suppressHeaderContextMenu: true,
        suppressColumnsToolPanel: true,
        suppressMovable: true,
        lockPinned: true,
        lockPosition: 'right',
        cellClass: 'lp-datagrid-row-actions',
        cellRenderer: ROW_ACTIONS_RENDERER_NAME,
        // lpTriggerHeight is derived from the ACTIVE density so the ⋮ box fits
        // the row and its border is not clipped. It is passed through params
        // (not read from node.rowHeight in the renderer) and activeDensity is a
        // dependency below, so AG Grid rebuilds this column and re-renders the
        // actions cells whenever density changes — making the height reactive.
        cellRendererParams: {
          lpRowActions: rowActions,
          lpTriggerHeight: ROW_ACTIONS_TRIGGER_HEIGHT[activeDensity],
        },
      });
    }

    return mapped;
  }, [columnDefs, enableHeaderFilters, rowExpandable, rowActions, activeDensity]);

  // ─── defaultColDef: reference must be stable while contents are unchanged ──
  //
  // AG Grid's React wrapper diffs grid options with `prevProps[key] !== value` — reference
  // equality — and applies the result with `force: true`, so listeners fire even for a
  // deep-equal value. `defaultColDef` is registered against `recreateColumnDefs`, which
  // rebuilds every column from its colDef and therefore re-applies `hide`. A new-but-identical
  // object on an unrelated re-render is enough to silently un-reveal every column the user
  // revealed, arriving as source `gridOptionsChanged`.
  //
  // A `useMemo` cannot fix this: the dependency `gridOptions?.defaultColDef` is itself a fresh
  // object whenever the consumer passes `gridOptions` as an inline literal — which is the
  // documented way to use this component. So compare the merged result by value and hand back
  // the previous reference when nothing changed.
  //
  // Computed here, above the column-layout effect, because that effect depends on it.
  // Resolve filter panel buttons early (before the sidebar section destructures it)
  // so it can be used in defaultColDef construction.
  const filterPanelButtons =
    typeof filterPanel === 'object' && filterPanel?.buttons?.length ? filterPanel.buttons : undefined;

  const defaultColDefRef = useRef<ColDef<TData> | null>(null);
  const nextDefaultColDef: ColDef<TData> = {
    sortable: false,
    resizable: true,
    floatingFilter: enableHeaderFilters,
    filter: enableHeaderFilters ? 'agTextColumnFilter' : false,
    sortingOrder: defaultSortingOrder,
    suppressHeaderMenuButton: !enableColumnMenu,
    suppressHeaderContextMenu: !enableColumnMenu,
    ...(filterPanelButtons ? { filterParams: { buttons: filterPanelButtons } } : {}),
    ...(gridOptions?.defaultColDef as object),
  };
  if (
    !shallowEqualColDef(
      defaultColDefRef.current as Record<string, unknown> | null,
      nextDefaultColDef as Record<string, unknown>,
    )
  ) {
    defaultColDefRef.current = nextDefaultColDef;
  }
  // `?? nextDefaultColDef` is unreachable — the block above guarantees a non-null ref — but it
  // keeps the type non-nullable without a cast.
  const defaultColDef: ColDef<TData> = defaultColDefRef.current ?? nextDefaultColDef;

  // ─── Event handlers ─────────────────────────────────────────────────

  // Column state tracking refs (declared early for use in onGridReady)
  const columnStateRafRef = useRef<number | null>(null);
  const columnStateActionRef = useRef<ColumnStateAction>('api');
  const prevColumnStateRef = useRef<ColumnStateEntry[] | null>(null);

  // Set when a governed "Reset Columns" runs. AG Grid's resetColumnState() emits
  // its column events with source 'api', which the persistence layer ignores as
  // programmatic. A menu reset IS a user action and must persist, so this flag
  // lets the next column-state batch be reported as 'reset' rather than 'api'.
  const pendingResetRef = useRef(false);

  // True while the grid is applying `columnState` itself — used to stay silent so
  // consumers never see their own restore echoed back as a user action.
  const applyingColumnStateRef = useRef(false);

  // Fingerprint of the last state the consumer was told about (or that we applied).
  // AG Grid dispatches column events after the triggering call returns, so a timing
  // flag alone cannot suppress our own applies — comparing the settled state can.
  const columnStateSigRef = useRef<string | null>(null);

  /** Previous mapped colDefs, so a genuine rebuild can be told from an ordinary re-render. */
  const prevMappedDefsRef = useRef<ColDef<TData>[] | null>(null);

  /**
   * Previous `defaultColDef`, tracked for the same reason as `prevMappedDefsRef`.
   *
   * Changing `defaultColDef` triggers AG Grid's `recreateColumnDefs`, which resets visibility
   * just as replaced `columnDefs` do. Snapshotting only on `columnDefs` left this path
   * unguarded: the layout was already lost by the time a later rebuild took its snapshot, so
   * the restore faithfully re-applied the damaged state.
   */
  const prevDefaultColDefRef = useRef<ColDef<TData> | null>(null);

  /**
   * Layout captured immediately before AG Grid is handed replaced `columnDefs`.
   *
   * Replacing `columnDefs` makes AG Grid rebuild its columns and re-apply `hide` from each
   * colDef, so a column the user revealed silently disappears again. Consumers hit this
   * whenever colDefs derive from async data — filter options, permissions, feature flags —
   * which is common, and the loss surfaces at a moment that looks unrelated to the user.
   *
   * The snapshot is taken synchronously during render rather than from a debounced event,
   * because the grid's live state is only still intact before the rebuild commits.
   */
  const pendingRestoreRef = useRef<ColumnStateEntry[] | null>(null);

  // `gridReady` is state (not a ref) so the columnState effect re-runs once the API exists.
  const [gridReady, setGridReady] = useState(false);

  // ─── Pagination sync refs ─────────────────────────────────────────────
  // Refs, not state: pagination events must not re-render the grid.

  /** Block size currently applied, so a redundant `setGridOption` never resets the store for nothing. */
  const lastAppliedBlockSizeRef = useRef<number | null>(null);

  /**
   * Baselines for the two pagination callbacks.
   *
   * AG Grid dispatches `newPageSize: true` for *any* source that changes the effective size,
   * including an `initialState` restore — so without a baseline a restore is indistinguishable
   * from a user action. Same problem `columnStateSigRef` solves for column state.
   */
  const lastReportedPageSizeRef = useRef<number | null>(null);
  const lastReportedPageRef = useRef<number | null>(null);

  /** Conditions already warned about, so each is reported once per grid instance. */
  const warnedRef = useRef<Set<string>>(new Set());

  // ─── Integrated Charts ────────────────────────────────────────────────
  // Resolved every render (pure, cheap), but the result is held by key so an inline `charts`
  // literal — a new object each render — never changes identity (BR-32). The key includes the
  // issue kinds so a change from one malformed value to another is still reported.
  const chartsNow = resolveChartOptions(charts);
  const chartsKey = `${chartsNow.signature}#${chartsNow.issues.map((i) => i.kind).join(',')}`;
  const resolvedChartsRef = useRef<{ key: string; value: ResolvedCharts }>({ key: chartsKey, value: chartsNow });
  if (resolvedChartsRef.current.key !== chartsKey) {
    resolvedChartsRef.current = { key: chartsKey, value: chartsNow };
  }
  const resolvedCharts = resolvedChartsRef.current.value;
  const chartsSignature = resolvedCharts.signature;
  // Chart modules are registered globally at load (AllEnterpriseModule.with(AgCharts)), so a
  // chart-enabled grid is ready immediately — no lazy load, no loading state (was BR-04/BR-22/BR-24).
  const chartsOn = resolvedCharts.status === 'on';

  // Close the right-click menu when the user clicks the page outside <body> (BR-43).
  // AG Grid closes its popups on a document `mousedown` unless the target looks like part of a
  // popup — and it walks up from the target until an element with no parent, so `<html>` itself
  // (empty space below a short page) is mistaken for a popup and the menu stays open.
  useEffect(() => {
    if (!chartsOn) return;
    const doc = document;
    const onMouseDown = (event: MouseEvent) => {
      if (event.target === doc.documentElement) gridApiRef.current?.hidePopupMenu();
    };
    doc.addEventListener('mousedown', onMouseDown, true);
    return () => doc.removeEventListener('mousedown', onMouseDown, true);
  }, [chartsOn]);

  // Config problems (BR-07). Unknown ids warn in development only; a config that turns charts
  // off is an error in every environment, because it otherwise looks like "no feature".
  useEffect(() => {
    for (const issue of resolvedCharts.issues) {
      if (issue.kind === 'unknown-chart-type') {
        if (import.meta.env.DEV) {
          console.warn(
            `[LPDataGrid] Ignoring unknown chart type ${JSON.stringify(issue.value)} in \`charts.chartTypes\`.`,
          );
        }
      } else if (issue.kind === 'no-valid-chart-types') {
        console.error(
          '[LPDataGrid] `charts.chartTypes` contains no valid chart type, so charts are off for this grid.',
        );
      } else {
        console.error(
          '[LPDataGrid] Invalid `charts` value, so charts are off for this grid. Expected `true`, `false` or ' +
            '`{ chartTypes?: string[] }`.',
        );
      }
    }
  }, [resolvedCharts]);

  // ─── Selection aggregation (FR-11) ────────────────────────────────────
  // Independent of charts; its modules are already bundled, so no lazy load (BR-70..BR-73).
  const aggregation = useMemo(() => resolveSelectionAggregation(selectionAggregation), [selectionAggregation]);

  /** Cell range selection is on for chart grids and for aggregation grids (BR-11, BR-72). */
  const cellSelectionOn = chartsOn || aggregation.on;

  // All enterprise modules (charts, cell selection, status bar, …) are registered globally, so
  // nothing needs to be passed per grid via the `modules` prop any more.

  // Per-grid chart / aggregation props for `<AgGridReact>`, assembled here rather than as inline
  // ternaries in the JSX. Placed in the element before the `gridOptions` spread, so a consumer
  // option still wins (BR-66, BR-75). Empty object on plain grids — no extra AG Grid options.
  const chartGridProps = useMemo(() => {
    const extra: Record<string, unknown> = {};
    if (aggregation.on) Object.assign(extra, aggregation.gridOptions);
    // `status === 'on'` is the discriminant that exposes `gridOptions` on the union; it is exactly
    // what `chartsOn` means, so narrow on it directly rather than repeating both.
    if (resolvedCharts.status === 'on') Object.assign(extra, resolvedCharts.gridOptions);
    // Export on cell-selection grids exports only the selected cells.
    if (aggregation.on || resolvedCharts.status === 'on') {
      extra.getContextMenuItems = withSelectedCellsExport(
        extra.getContextMenuItems as Parameters<typeof withSelectedCellsExport>[0],
      );
    }
    return extra;
  }, [aggregation, resolvedCharts]);

  // Props that charts / aggregation override (BR-11), warned once per grid in development.
  useEffect(() => {
    if (!import.meta.env.DEV || !cellSelectionOn) return;
    const warned = warnedRef.current;
    const reason = chartsOn ? 'charts are on' : '`selectionAggregation` is on';
    for (const [name, value] of [
      ['suppressCellFocus', props.suppressCellFocus],
      ['enableCellTextSelection', props.enableCellTextSelection],
    ] as const) {
      if (value === true && !warned.has(`cell-selection:${name}`)) {
        warned.add(`cell-selection:${name}`);
        console.warn(
          `[LPDataGrid] \`${name}={true}\` is ignored because ${reason}: selecting cells needs ` +
            'cell focus and turns in-cell text selection off.',
        );
      }
    }
  }, [cellSelectionOn, chartsOn, props.suppressCellFocus, props.enableCellTextSelection]);

  // The AG Grid instance is recreated whenever the chart or aggregation configuration changes
  // (BR-30, BR-80), because `modules` and these options are read only at creation. Per-grid
  // state is reset during render so the new grid is treated as fresh (BR-31).
  const gridKey = `${chartsOn ? chartsSignature : CHARTS_OFF_SIGNATURE}${aggregation.on ? '|agg' : ''}`;
  const prevGridKeyRef = useRef(gridKey);
  const gridRecreated = prevGridKeyRef.current !== gridKey;
  if (gridRecreated) {
    prevGridKeyRef.current = gridKey;
    gridApiRef.current = null;
    prevColumnStateRef.current = null;
    columnStateSigRef.current = null;
    pendingRestoreRef.current = null;
    lastReportedPageSizeRef.current = null;
    lastReportedPageRef.current = null;
    if (columnStateRafRef.current !== null) {
      cancelAnimationFrame(columnStateRafRef.current);
      columnStateRafRef.current = null;
    }
    if (gridReady) setGridReady(false);
  }

  const onGridReady = useCallback(
    (event: GridReadyEvent<TData>) => {
      gridApiRef.current = event.api;
      if (autoSizeColumns) {
        event.api.sizeColumnsToFit();
      }
      // Capture initial column state for pin detection
      prevColumnStateRef.current = event.api.getColumnState();
      // Baseline the fingerprint so the initial layout is never reported as a change.
      columnStateSigRef.current = columnStateSignature(prevColumnStateRef.current);

      // Baseline pagination *before* handing the API to the consumer, so a consumer that
      // navigates inside its own onGridReady cannot race us into reporting a restore.
      // `initialState` is applied during grid init, so these values are only correct now.
      try {
        lastReportedPageSizeRef.current = event.api.paginationGetPageSize();
        lastReportedPageRef.current = event.api.paginationGetCurrentPage();
      } catch {
        // Pagination module absent, or grid not paginated. Nothing to baseline.
      }
      // A grid that starts empty must read `0 / 0` before its first pagination event.
      syncPaginationEmptyState(event.api, containerRef.current);

      setGridReady(true);
      onGridReadyProp?.(event.api);
    },
    [autoSizeColumns, onGridReadyProp],
  );

  // ─── Governed column menu ──────────────────────────────────────────────
  // The governed LP menu is active only when the enterprise column menu is
  // enabled AND the consumer opts in via `columnMenuActions`. Otherwise we fall
  // back to AG Grid's native enterprise menu (unchanged behavior).
  const governedMenuEnabled = enableColumnMenu && columnMenuActions != null;

  // ─── Row Size panel state ──────────────────────────────────────────────
  const [rowSizeOpen, setRowSizeOpen] = useState(false);
  const [rowSizeAnchor, setRowSizeAnchor] = useState<RowSizeAnchor | null>(null);
  const rowSizeInvokerRef = useRef<HTMLElement | null>(null);

  // Apply a new row size: update the live grid density and notify the consumer.
  const changeRowSize = useCallback(
    (next: DensityTier) => {
      setActiveDensity(next);
      onDensityChange?.(next);
    },
    [onDensityChange],
  );

  // Latest changeRowSize for the stable (empty-deps) menu actions below.
  const changeRowSizeRef = useRef(changeRowSize);
  changeRowSizeRef.current = changeRowSize;

  const closeRowSize = useCallback(() => setRowSizeOpen(false), []);

  // Mirror rowSizeOpen into a ref so the stable (empty-deps) onOpenGridSettings
  // guard below reads the CURRENT open state rather than a stale closure value.
  const rowSizeOpenRef = useRef(rowSizeOpen);
  rowSizeOpenRef.current = rowSizeOpen;

  // When the AG Grid instance is recreated (gridKey change — chart/agg config),
  // the header the panel was anchored to is torn down. Close the Row Size panel
  // and drop its stale anchor/invoker so a structural refresh can never leave a
  // panel floating against a detached header (defense for H2). AG Grid owns the
  // panel's close lifecycle on refresh per the design-system contract
  // (grid-floating-tool-panel.yaml state_ownership).
  useEffect(() => {
    setRowSizeOpen(false);
    setRowSizeAnchor(null);
    rowSizeInvokerRef.current = null;
  }, [gridKey]);

  // Hold the consumer's menu actions + postProcessPopup in refs, updated during
  // render. A consumer commonly passes `columnMenuActions` (and `gridOptions`)
  // as inline object literals, whose identity changes on EVERY parent re-render
  // — including the re-render a data refresh causes. Keying the memo/callbacks
  // on that identity would churn the `getMainMenuItems`/`postProcessPopup`
  // references handed to AgGridReact, forcing AG Grid to re-process the column
  // menu on refresh and flashing the governed Row Size popover open/closed.
  // Reading from refs keeps those grid-option identities STABLE across refresh
  // while still invoking the latest consumer callbacks. Mirrors the in-file
  // defaultColDefRef / resolvedChartsRef pattern. See
  // .agents/tasks/datagrid-column-menu/rowsize-autoopen-on-refresh.md (H1).
  const consumerMenuActions: LPColumnMenuActions<TData> =
    typeof columnMenuActions === 'object' && columnMenuActions !== null ? columnMenuActions : {};
  const consumerMenuActionsRef = useRef(consumerMenuActions);
  consumerMenuActionsRef.current = consumerMenuActions;

  const consumerPostProcessPopup = gridOptions?.postProcessPopup;
  const consumerPostProcessPopupRef = useRef(consumerPostProcessPopup);
  consumerPostProcessPopupRef.current = consumerPostProcessPopup;

  // Resolve the governed actions ONCE (stable identity). `columnMenuActions === true`
  // means "use the default governed menu"; an object supplies explicit callbacks
  // (read via the ref so the latest consumer handler always runs).
  // "Choose columns" defaults to opening the native column chooser, and
  // "Reset Columns"/"Reset this column" default to the public applyColumnState
  // API (restoring column-definition defaults without touching filters/density).
  const resolvedMenuActions = useMemo<LPColumnMenuActions<TData>>(() => {
    return {
      onOpenColumnManager: (params) =>
        (consumerMenuActionsRef.current.onOpenColumnManager ??
          ((p) => p.api.showColumnChooser()))(params),
      onResetColumn: (columnId, params) => {
        const override = consumerMenuActionsRef.current.onResetColumn;
        if (override) return override(columnId, params);
        const exists = params.api.getColumnState().some((state) => state.colId === columnId);
        if (!exists) return;
        // Restore the column-definition default: visible, unpinned, default order.
        params.api.applyColumnState({
          state: [{ colId: columnId, hide: false, pinned: null }],
          applyOrder: false,
        });
      },
      // "Reset Columns" restores column-definition defaults (order, width,
      // visibility, pinning, sort) via the public resetColumnState API.
      onResetColumns: (params) => {
        const override = consumerMenuActionsRef.current.onResetColumns;
        // Mark the batch as a user 'reset' so persistence treats it like any
        // other layout change (resetColumnState otherwise emits source 'api',
        // which the persistence layer ignores).
        pendingResetRef.current = true;
        if (override) return override(params);
        params.api.resetColumnState();
      },
      // "Reset entire view" mirrors the design-system review composition:
      // clear filters, restore column defaults, and return row size to the
      // recommended tier (notifying a controlled consumer via onDensityChange).
      onResetView: (params) => {
        const override = consumerMenuActionsRef.current.onResetView;
        // Same as onResetColumns: the column layout reset is a user action and
        // must persist, even though resetColumnState emits source 'api'.
        pendingResetRef.current = true;
        if (override) return override(params);
        params.api.setFilterModel(null);
        params.api.resetColumnState();
        changeRowSizeRef.current(RECOMMENDED_ROW_SIZE);
      },
      // "Row Size" opens the governed floating panel by default. A consumer may
      // override this to open their own settings surface instead.
      onOpenGridSettings: (params) => {
        const override = consumerMenuActionsRef.current.onOpenGridSettings;
        if (override) return override(params);
        const colId = params.column?.getColId();
        const header = colId ? findOwnHeaderCell(containerRef.current, colId) : null;
        const trigger = header?.querySelector<HTMLElement>('.ag-header-cell-menu-button') ?? header;
        // Guard: opening is only valid from a genuine user activation. If the
        // panel is already open for the same trigger, treat the call as a no-op
        // so a stray menu re-process cannot re-open/flash it (defense for H1c).
        if (rowSizeOpenRef.current && rowSizeInvokerRef.current === (trigger ?? null)) return;
        rowSizeInvokerRef.current = trigger ?? null;
        const rect = trigger?.getBoundingClientRect();
        setRowSizeAnchor(
          rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
        );
        setRowSizeOpen(true);
      },
    };
    // Intentionally empty deps: the returned object is stable for the grid's
    // lifetime; the latest consumer callbacks are read from the ref at call time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getMainMenuItems = useCallback(
    (params: GetMainMenuItemsParams<TData>) =>
      buildColumnMenuItems(params, {
        actions: resolvedMenuActions,
        capabilities: columnMenuCapabilities,
      }),
    [resolvedMenuActions, columnMenuCapabilities],
  );

  // Compose the governed popup styler with the consumer-supplied postProcessPopup
  // (read via ref so an inline gridOptions object does not churn this callback's
  // identity on refresh). The styler tags the popup and labels its global
  // section; the Set-Filter popup CSS (shared with the Web Component) renders it.
  // The pagination footer's rows-per-page list is tagged and kept in view above
  // a bottom-edge footer. The consumer's handler runs last, so it always sees —
  // and can override — the final popup.
  const postProcessPopup = useCallback((params: PostProcessPopupParams<TData>) => {
    labelColumnMenuSection(params);
    labelColumnChooserPopup(params);
    addColumnFilterClose(params);
    gateFilterApplyButton(params);
    const pageSizeList = tagPageSizeList(params);
    if (pageSizeList && params.eventSource) {
      fitPageSizeList(pageSizeList, params.eventSource);
    }
    consumerPostProcessPopupRef.current?.(params);
  }, []);

  const handleRowClicked = useCallback(
    (event: RowClickedEvent<TData>) => {
      const target = event.event?.target as HTMLElement | undefined;
      if (target?.closest('button, a, input, select, [role="button"]')) return;
      if (onRowClicked && event.data) onRowClicked(event.data);
    },
    [onRowClicked],
  );

  const handleCellClicked = useCallback(
    (event: CellClickedEvent<TData>) => {
      if (onCellClicked && event.colDef.field && event.data) {
        onCellClicked(event.colDef.field, event.value, event.data);
      }
    },
    [onCellClicked],
  );

  const handleSelectionChanged = useCallback(() => {
    if (gridApiRef.current && onRowSelected) {
      onRowSelected(gridApiRef.current.getSelectedRows());
    }
  }, [onRowSelected]);

  const handleCellValueChanged = useCallback(
    (event: CellValueChangedEvent<TData>) => {
      if (onCellValueChanged && event.colDef.field && event.data) {
        onCellValueChanged(event.colDef.field, event.oldValue, event.newValue, event.data);
      }
    },
    [onCellValueChanged],
  );

  const handleSortChanged = useCallback(
    (event: SortChangedEvent<TData>) => {
      if (onSortChanged) {
        const columnState = event.api.getColumnState() ?? [];
        const sortModel = columnState
          .filter((col) => col.sort)
          .sort((a, b) => (a.sortIndex ?? 0) - (b.sortIndex ?? 0))
          .map((col) => ({ colId: col.colId, sort: col.sort as 'asc' | 'desc' }));
        onSortChanged(sortModel);
      }
    },
    [onSortChanged],
  );

  const handleFilterChanged = useCallback(
    (event: FilterChangedEvent<TData>) => {
      if (onFilterChanged) {
        onFilterChanged(event.api.getFilterModel());
      }
    },
    [onFilterChanged],
  );

  const handleRowDoubleClicked = useCallback(
    (event: RowDoubleClickedEvent<TData>) => {
      if (onRowDoubleClicked && event.data) onRowDoubleClicked(event.data);
    },
    [onRowDoubleClicked],
  );

  // ─── Column state (debounced) ─────────────────────────────────────────
  // AG Grid fires multiple column events during a single logical action
  // (e.g., "Reset Columns" fires moved + visible + resized + displayChanged).
  // We use only onDisplayedColumnsChanged (fires for ALL column changes) and
  // debounce with a short RAF delay so the consumer receives exactly one call
  // per logical user action with the final settled state.

  const handleDisplayedColumnsChanged = useCallback(
    (event: DisplayedColumnsChangedEvent<TData>) => {
      if (!event.api) return;

      // Our own `columnState` application — not a user action, stay silent.
      if (applyingColumnStateRef.current) {
        diag('event skipped: our own apply', { source: event.source });
        return;
      }

      // Grid-internal reaction to props/data (e.g. replaced columnDefs) — not user intent.
      if (INTERNAL_COLUMN_SOURCES.has(event.source)) {
        diag('event skipped: internal source', {
          source: event.source,
          hiddenNow: hiddenIds(event.api.getColumnState()),
        });
        return;
      }

      // Keep the most significant action in the batch rather than the last one seen.
      // A governed menu reset emits source 'api'; treat it as a user 'reset' so it
      // persists. The flag is cleared once the batch has started consuming it.
      const nextAction: ColumnStateAction = pendingResetRef.current
        ? 'reset'
        : COLUMN_SOURCE_ACTIONS[event.source] ?? 'api';
      const batchPending = columnStateRafRef.current !== null;

      diag('event received', {
        source: event.source,
        mapsToAction: nextAction,
        batchPending,
        currentBatchAction: columnStateActionRef.current,
        hiddenNow: hiddenIds(event.api.getColumnState()),
      });

      if (!batchPending || ACTION_PRIORITY[nextAction] >= ACTION_PRIORITY[columnStateActionRef.current]) {
        columnStateActionRef.current = nextAction;
      }

      // Cancel any pending call — one report per logical user action
      if (batchPending) {
        cancelAnimationFrame(columnStateRafRef.current as number);
      }

      columnStateRafRef.current = requestAnimationFrame(() => {
        columnStateRafRef.current = null;
        flushColumnStateBatch(event.api);
      });
    },
    [onColumnStateChanged],
  );

  /** Settles the debounced column-state batch and reports to the consumer if anything changed. */
  function flushColumnStateBatch(api: GridApi<TData>): void {
    const settled = api.getColumnState();
    const sig = columnStateSignature(settled);

    if (sig === columnStateSigRef.current) {
      diag('batch settled: signature unchanged → NOT reported', {
        wouldHaveBeenAction: columnStateActionRef.current,
        hidden: hiddenIds(settled),
      });
      // Nothing to report, but the reset intent is spent either way.
      pendingResetRef.current = false;
      return;
    }

    columnStateSigRef.current = sig;
    diag('batch settled: REPORTED to consumer', {
      action: columnStateActionRef.current,
      hidden: hiddenIds(settled),
    });
    onColumnStateChanged?.(settled, columnStateActionRef.current);
    // The reset action has been reported; subsequent batches resolve normally.
    pendingResetRef.current = false;
  }

  // ─── Declarative column state ─────────────────────────────────────────
  // Replacing `columnDefs` makes AG Grid rebuild its columns, which re-applies `hide`
  // from each colDef and (without `maintainColumnOrder`) discards column order. Consumers
  // that restore saved preferences imperatively therefore lose them on the next colDef
  // change. Re-applying here on every rebuild keeps `columnState` authoritative, and the
  // suppression flag means the restore is never echoed back through onColumnStateChanged.

  /**
   * Signature of the `columnState` prop as last applied.
   *
   * Deliberately does NOT track colDef identity. Keying on colDefs is what made a rebuild
   * re-apply an unchanged prop and clobber the user's live layout.
   */
  const appliedColumnStateSigRef = useRef<string | null>(null);
  // A recreated grid (BR-31) starts from its colDefs, so the `columnState` prop must be
  // applied to it again.
  if (gridRecreated) appliedColumnStateSigRef.current = null;

  const applyColumnStateSilently = useCallback((state: ColumnStateEntry[], reason: string) => {
    const api = gridApiRef.current;
    if (!api) {
      diag('apply skipped: no grid api', { reason });
      return;
    }
    applyingColumnStateRef.current = true;
    try {
      api.applyColumnState({ state, applyOrder: true });
    } finally {
      applyingColumnStateRef.current = false;
    }

    // Record the settled result so the events this apply triggers — which AG Grid
    // dispatches after this call returns — are recognised as our own and dropped.
    const after = api.getColumnState();

    // Requested vs. actual. If these disagree, the restore logic ran correctly and AG Grid
    // ignored it — which would mean all three previous fixes targeted the wrong layer.
    const requestedHidden = hiddenIds(state);
    const actualHidden = hiddenIds(after);
    diag('apply performed', {
      reason,
      requestedHidden,
      actualHiddenAfter: actualHidden,
      tookEffect: requestedHidden === actualHidden,
    });

    columnStateSigRef.current = columnStateSignature(after);
    if (columnStateRafRef.current !== null) {
      cancelAnimationFrame(columnStateRafRef.current);
      columnStateRafRef.current = null;
    }
  }, []);

  // ─── Column layout: desired state vs. what the user is looking at ─────
  //
  // Two different situations arrive through the same effect, and telling them apart is the
  // whole point:
  //
  // 1. The `columnState` prop CHANGED — the consumer expressed new intent (saved preferences
  //    arrived, a view was switched). Apply it.
  //
  // 2. Only `columnDefs` were rebuilt, with the same `columnState`. AG Grid has just reset
  //    `hide` from the colDefs, so something must restore the layout — but it must NOT be the
  //    prop. The prop is only as fresh as the consumer's last save, and persistence is usually
  //    debounced or filtered by action type. Re-applying it here discards any change the user
  //    made since, which is exactly how a revealed column vanishes on an unrelated sort.
  //    Restore the pre-rebuild snapshot instead: it already reflects the prop from when it was
  //    last applied, plus whatever the user did afterwards.
  useEffect(() => {
    if (!gridReady) return;

    const desired = columnState && columnState.length > 0 ? columnState : null;
    const sig = desired ? JSON.stringify(desired) : null;
    const propChanged = sig !== null && sig !== appliedColumnStateSigRef.current;

    const pending = pendingRestoreRef.current;
    pendingRestoreRef.current = null;

    let branch: string;
    if (propChanged) branch = 'apply columnState prop';
    else if (pending && pending.length > 0) branch = 'restore pre-rebuild snapshot';
    else branch = 'no-op';

    diag('layout effect', {
      branch,
      propChanged,
      propHidden: desired ? hiddenIds(desired) : '(no prop supplied)',
      snapshotHidden: pending ? hiddenIds(pending) : '(no snapshot)',
      liveHiddenBefore: gridApiRef.current ? hiddenIds(gridApiRef.current.getColumnState()) : '(no api)',
    });

    // Case 1 — consumer intent wins.
    if (propChanged) {
      appliedColumnStateSigRef.current = sig;
      applyColumnStateSilently(desired as ColumnStateEntry[], 'columnState prop changed');
      return;
    }

    // Case 2 — a rebuild happened and the desired state is unchanged.
    if (pending && pending.length > 0) {
      applyColumnStateSilently(pending, 'restore pre-rebuild snapshot');
    }
    // `defaultColDef` is a dependency because changing it recreates columns exactly as
    // replaced `columnDefs` do; without it a snapshot taken for that trigger would sit
    // unconsumed until some later, unrelated effect run applied it at the wrong moment.
  }, [gridReady, columnState, mappedColumnDefs, defaultColDef, applyColumnStateSilently]);

  // Drop any pending column-state notification on unmount.
  useEffect(
    () => () => {
      if (columnStateRafRef.current !== null) {
        cancelAnimationFrame(columnStateRafRef.current);
        columnStateRafRef.current = null;
      }
    },
    [],
  );

  // Floating-filter clear control (design-system parity): an "x" replaces the
  // funnel while a floating filter has a value. Scoped to this grid's container.
  useEffect(() => {
    if (!gridReady || !enableHeaderFilters) return undefined;
    return setupFloatingFilterClear(containerRef.current, gridApiRef.current);
  }, [gridReady, enableHeaderFilters]);

  // No-op filter-key guard: stop keys that cannot change the filter text (Shift,
  // Control, Alt, arrows, Caps Lock, function keys, ...) from re-applying the
  // floating filter and, under the server-side row model, flashing the loading
  // row. Scoped to this grid's container. See suppressNoOpFilterKeys.ts.
  useEffect(() => {
    if (!gridReady || !enableHeaderFilters) return undefined;
    return setupNoOpFilterKeyGuard(containerRef.current);
  }, [gridReady, enableHeaderFilters]);

  // ─── Derived config ─────────────────────────────────────────────────

  const selectionConfig = useMemo(() => {
    if (!rowSelection) return { rowSelection: undefined, selectionColumnDef: undefined };
    return {
      rowSelection: {
        mode: rowSelection === 'multiple' ? ('multiRow' as const) : ('singleRow' as const),
        headerCheckbox: rowSelection === 'multiple',
      },
      selectionColumnDef: {
        width: SELECTION_COLUMN_WIDTH,
        maxWidth: SELECTION_COLUMN_WIDTH,
        minWidth: SELECTION_COLUMN_WIDTH,
        resizable: false,
        suppressHeaderMenuButton: true,
      },
    };
  }, [rowSelection]);

  // Suppress cell focus unless editing, or charting (cell range selection needs focus, BR-11)
  const effectiveSuppressCellFocus =
    cellSelectionOn || editType || columnDefs.some((c) => c.editable) ? false : suppressCellFocus;
  const effectiveEnableCellTextSelection = cellSelectionOn ? false : enableCellTextSelection;

  // Sidebar (Column Tool Panel + Filter Tool Panel)
  //
  // Memoized on the *contents* of `columnPanel` and `filterPanel`, not their identity.
  // Consumers commonly pass inline objects, which are new references on every render;
  // keying on identity handed AG Grid a new `sideBar` and collapsed an open tool panel
  // whenever the parent re-rendered.
  const panelEnabled = Boolean(columnPanel);
  const panel: ColumnPanelConfig = columnPanel === true || !columnPanel ? {} : columnPanel;
  const {
    suppressColumnFilter,
    suppressColumnSelectAll,
    suppressColumnExpandAll,
    allowDragFromColumnsToolPanel,
    panelWidth,
    hiddenByDefault,
    position,
  } = panel;

  const filterPanelEnabled = Boolean(filterPanel);
  const fPanel: FilterPanelConfig = filterPanel === true || !filterPanel ? {} : filterPanel;
  const {
    suppressFilterSearch: fpSuppressSearch,
    panelWidth: fpPanelWidth,
    position: fpPosition,
    hiddenByDefault: fpHiddenByDefault,
    buttons: fpButtons,
    hideButton: fpHideButtonProp,
    presentation: fpPresentation,
    launcherHost: fpLauncherHost,
    launcherLabel: fpLauncherLabel,
  } = fPanel;
  // Floating mode (design-system Filters dialog): opened from the launcher, never from the strip.
  const floatingFilterPanel = filterPanelEnabled && fpPresentation === 'floating';
  const fpHideButton = fpHideButtonProp || floatingFilterPanel;
  const fpVirtualFilters = fPanel.virtualFilters;

  const sideBarConfig = useMemo((): SideBarDef | undefined => {
    if (!panelEnabled && !filterPanelEnabled) return undefined;

    const toolPanels: SideBarDef['toolPanels'] = [];

    if (panelEnabled) {
      toolPanels.push({
        id: 'columns',
        labelKey: 'columns',
        labelDefault: 'Columns',
        iconKey: 'columns',
        toolPanel: 'agColumnsToolPanel',
        toolPanelParams: {
          suppressColumnFilter: suppressColumnFilter ?? false,
          suppressColumnSelectAll: suppressColumnSelectAll ?? false,
          suppressColumnExpandAll: suppressColumnExpandAll ?? false,
          allowDragFromColumnsToolPanel: allowDragFromColumnsToolPanel ?? true,
          suppressRowGroups: true,
          suppressValues: true,
          suppressPivots: true,
          suppressPivotMode: true,
        },
        width: panelWidth ?? 250,
      });
    }

    if (filterPanelEnabled) {
      toolPanels.push({
        id: 'filters',
        labelKey: 'filters',
        labelDefault: 'Filters',
        iconKey: 'filter',
        // Floating mode hosts the New Filters Tool Panel with no global buttons, so every change
        // applies immediately (no staged Apply).
        ...(floatingFilterPanel
          ? { toolPanel: 'agNewFiltersToolPanel' }
          : {
              toolPanel: 'agFiltersToolPanel',
              toolPanelParams: { suppressFilterSearch: fpSuppressSearch ?? false },
              width: fpPanelWidth ?? 250,
            }),
      });
    }

    // Position: column panel wins when both are set, otherwise filter panel's preference
    const resolvedPosition = panelEnabled ? (position ?? 'right') : (fpPosition ?? 'right');
    const resolvedHidden = panelEnabled ? (hiddenByDefault ?? true) : (fpHiddenByDefault ?? true);

    return {
      toolPanels,
      hiddenByDefault: resolvedHidden,
      position: resolvedPosition,
      // Filters is the only panel: AG Grid can hide the whole strip itself.
      ...(filterPanelEnabled && fpHideButton && !panelEnabled ? { hideButtons: true } : {}),
    };
  }, [
    panelEnabled,
    filterPanelEnabled,
    suppressColumnFilter,
    suppressColumnSelectAll,
    suppressColumnExpandAll,
    allowDragFromColumnsToolPanel,
    panelWidth,
    hiddenByDefault,
    position,
    fpSuppressSearch,
    fpPanelWidth,
    fpPosition,
    fpHiddenByDefault,
    fpButtons,
    fpHideButton,
    floatingFilterPanel,
  ]);
  // Filters button hidden while the Columns button stays: AG Grid can only hide the whole strip,
  // so the Filters button is hidden in the DOM by its position in tool panel order. The panel
  // still opens through the grid API (see FilterPanelConfig.hideButton).
  const filtersButtonIndex = sideBarConfig?.toolPanels?.findIndex((toolPanel) => typeof toolPanel !== 'string' && toolPanel.id === 'filters') ?? -1;
  useEffect(() => {
    if (!gridReady || !fpHideButton || !panelEnabled || filtersButtonIndex < 0) return undefined;
    return hideSideBarButton(containerRef.current, filtersButtonIndex);
  }, [gridReady, fpHideButton, panelEnabled, filtersButtonIndex]);

  // --- Floating Filters panel (filterPanel.presentation === 'floating') ---
  // Design-system parity: the New Filters Tool Panel is mounted into a floating dialog with
  // api.openToolPanel('filters', host) and opened from a launcher in `launcherHost`.
  const filterPanelDomId = useId();
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const filterPanelOpenRef = useRef(false);
  useLayoutEffect(() => {
    filterPanelOpenRef.current = filterPanelOpen;
  }, [filterPanelOpen]);
  const [filterPanelAnchor, setFilterPanelAnchor] = useState<FloatingFilterPanelAnchor | null>(null);
  const [activeFilterCount, setActiveFilterCount] = useState(0);
  const [filterPanelApi, setFilterPanelApi] = useState<GridApi<TData> | null>(null);
  const filterPanelHostRef = useRef<HTMLDivElement | null>(null);
  const filterLauncherRef = useRef<HTMLButtonElement | null>(null);
  const setFilterPanelHost = useCallback((host: HTMLDivElement | null) => {
    filterPanelHostRef.current = host;
  }, []);

  // Track the grid API and the applied-filter count for the launcher (outlined vs filled funnel).
  useEffect(() => {
    // Plain grids (no floating panel) must not schedule any extra state update or render here.
    if (!floatingFilterPanel) return undefined;
    const api = gridApiRef.current;
    if (!gridReady || !api) {
      setFilterPanelApi(null);
      return undefined;
    }
    setFilterPanelApi(api);
    const update = () => {
      if (api.isDestroyed()) return;
      const model = api.getFilterModel() ?? {};
      setActiveFilterCount(Object.values(model).filter((value) => value != null).length);
    };
    update();
    api.addEventListener('filterChanged', update);
    return () => {
      if (!api.isDestroyed()) api.removeEventListener('filterChanged', update);
    };
  }, [gridReady, floatingFilterPanel]);

  // Mount AG Grid's tool panel into the dialog host once the dialog has rendered.
  useEffect(() => {
    const api = gridApiRef.current;
    const host = filterPanelHostRef.current;
    if (!filterPanelOpen || !api || api.isDestroyed() || !host) return;
    api.openToolPanel('filters', host);
  }, [filterPanelOpen]);

  // AG Grid popups opened from inside the dialog (operator select, date picker, set filter
  // menus) default to the grid root, which sits in the grid's own stacking context
  // (`isolation: isolate`) below the body-level dialog. While the dialog is open they are
  // re-parented to document.body (raised above it by FLOATING_FILTER_PANEL_STYLES), and the
  // consumer's own popupParent is restored on close.
  useEffect(() => {
    const api = gridApiRef.current;
    if (!filterPanelOpen || !api || api.isDestroyed() || typeof document === 'undefined') return undefined;
    const previousPopupParent = api.getGridOption('popupParent');
    api.setGridOption('popupParent', document.body);
    return () => {
      if (!api.isDestroyed()) api.setGridOption('popupParent', previousPopupParent);
    };
  }, [filterPanelOpen]);

  const closeFilterPanel = useCallback(() => {
    setFilterPanelOpen(false);
    const api = gridApiRef.current;
    if (api && !api.isDestroyed() && api.getOpenedToolPanel() === 'filters') api.closeToolPanel();
    requestAnimationFrame(() => {
      if (filterLauncherRef.current?.isConnected) filterLauncherRef.current.focus();
    });
  }, []);

  const toggleFilterPanel = useCallback(() => {
    if (filterPanelOpenRef.current) {
      closeFilterPanel();
      return;
    }
    const rect = filterLauncherRef.current?.getBoundingClientRect();
    setFilterPanelAnchor(rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null);
    setFilterPanelOpen(true);
  }, [closeFilterPanel]);

  const clearAllFilters = useCallback(() => {
    const api = gridApiRef.current;
    if (api && !api.isDestroyed()) api.setFilterModel(null);
    filterLauncherRef.current?.focus();
  }, []);

  // Another tool panel (e.g. Columns) replaced the floating one, or AG Grid closed it.
  const handleToolPanelVisibleChanged = useCallback(() => {
    const api = gridApiRef.current;
    if (filterPanelOpenRef.current && (!api || api.isDestroyed() || api.getOpenedToolPanel() !== 'filters')) {
      setFilterPanelOpen(false);
    }
  }, []);

  // ─── Virtual filter columns (hidden cols that only appear in the Filters panel) ──
  const virtualFilterDefs: ColDef<TData>[] = useMemo(() => {
    if (!filterPanelEnabled || !fpVirtualFilters?.length) return [];
    return fpVirtualFilters.map((vf) => {
      const col: LPColDef<TData> = {
        colId: vf.colId,
        headerName: vf.headerName,
        hide: true,
        suppressColumnsToolPanel: true,
        lockVisible: true,
        columnFilterType: vf.columnFilterType ?? 'text',
        setFilterConfig: vf.setFilterConfig,
        treeFilterConfig: vf.treeFilterConfig,
        toggleFilterConfig: vf.toggleFilterConfig,
        singleSelectFilterConfig: vf.singleSelectFilterConfig,
        dateFilterConfig: vf.dateFilterConfig,
        filterPlaceholder: vf.filterPlaceholder,
        textFilterOptions: vf.textFilterOptions,
        textFilterMaxConditions: vf.textFilterMaxConditions,
        numberFilterMaxConditions: vf.numberFilterMaxConditions,
        dateFilterOptions: vf.dateFilterOptions,
        dateFilterMaxConditions: vf.dateFilterMaxConditions,
        filterDebounceMs: vf.filterDebounceMs,
      };
      return mapColumnDef(col, true);
    });
  }, [filterPanelEnabled, fpVirtualFilters]);

  // Dimensions
  const gridHeight = typeof height === 'number' ? `${height}px` : height;
  const gridMinHeight = typeof minHeight === 'number' ? `${minHeight}px` : minHeight;

  // ─── Capture layout before a columnDefs rebuild ───────────────────────
  // Runs during render, deliberately: this is the last moment the grid's live column layout
  // is still intact. Once React commits the new `columnDefs`, AG Grid has already re-applied
  // `hide` from them and the user's layout is gone. Writing to a ref here is idempotent.
  // Both triggers must be covered: replaced `columnDefs` and a changed `defaultColDef` each
  // make AG Grid rebuild columns from their colDefs and re-apply `hide`.
  const colDefsRebuilt = prevMappedDefsRef.current !== null && prevMappedDefsRef.current !== mappedColumnDefs;
  const defaultColDefChanged = prevDefaultColDefRef.current !== null && prevDefaultColDefRef.current !== defaultColDef;

  if (gridApiRef.current && (colDefsRebuilt || defaultColDefChanged)) {
    pendingRestoreRef.current = gridApiRef.current.getColumnState();
    diag('columns will be recreated → snapshot taken during render', {
      trigger: colDefsRebuilt ? 'columnDefs replaced' : 'defaultColDef changed',
      hiddenAtSnapshot: hiddenIds(pendingRestoreRef.current),
    });
  }
  prevMappedDefsRef.current = mappedColumnDefs;
  prevDefaultColDefRef.current = defaultColDef;

  // Separate defaultColDef from gridOptions pass-through
  const { defaultColDef: _dcd, ...gridOptionsRest } = gridOptions;

  // ─── Pagination block-size sync ───────────────────────────────────────
  // AG Grid never checks that `cacheBlockSize` agrees with `paginationPageSize`, so a page of
  // 20 with a block of 10 quietly costs two fetches. Resolving here — during render, before
  // the grid is created — is what makes a *restored* page size correct on its very first
  // fetch. An event-driven fix cannot do that, because no event fires on a restore.
  //
  // Recomputed each render: consumers pass `gridOptions` as an inline literal, so
  // `gridOptionsRest` is a fresh object every time and memoising on its identity would never
  // hit. The resolver is pure and trivial, so this is cheaper than the bookkeeping to avoid it.
  const { options: syncedGridOptions, decision: paginationDecision } = resolvePaginationOptions<TData>(gridOptionsRest);

  // A consumer-supplied `onPaginationChanged` is pulled out of the spread deliberately.
  // The spread lands *after* our explicit props, so leaving it in would let the consumer's
  // handler silently replace ours — and every paginated consumer screen supplies one. The
  // block-size sync would then be dead code in production while passing in Storybook.
  // `postProcessPopup` and `getMainMenuItems` are also pulled out of the spread.
  // The spread lands after our explicit props, so leaving them in would let the
  // consumer's raw handlers override the governed-menu composition. Our composed
  // `postProcessPopup` already invokes the consumer's handler, and
  // `resolvedGetMainMenuItems` falls back to the consumer's when the governed
  // menu is not active — so consumer behavior is preserved, not dropped.
  // `localeText` and `paginationPanels` are pulled out for the same reason: the
  // pagination footer defaults are merged UNDER them below, and leaving them in
  // the spread would replace the merged values wholesale.
  const {
    onPaginationChanged: consumerOnPaginationChanged,
    onToolPanelVisibleChanged: consumerOnToolPanelVisibleChanged,
    initialState: consumerInitialState,
    postProcessPopup: _consumerPostProcessPopup,
    getMainMenuItems: consumerGetMainMenuItems,
    columnTypes: consumerColumnTypes,
    localeText: consumerLocaleText,
    paginationPanels: consumerPaginationPanels,
    ...gridOptionsForGrid
  } = syncedGridOptions;

  // ─── Pagination footer (design-system alignment) ──────────────────────
  // Layout and copy defaults of the design-system footer; consumer values win.
  // AG Grid compares grid options by reference: the panels default is a module
  // constant, and the merged `localeText` (an initial-only option) is kept
  // value-stable so an inline `gridOptions` literal never hands AG Grid a new one.
  const paginationFooter = resolvePaginationFooterOptions({
    paginationPanels: consumerPaginationPanels,
    localeText: consumerLocaleText,
    getLocaleText: gridOptionsForGrid.getLocaleText,
  });
  // React's "adjust state while rendering" pattern: a value-equal localeText keeps the
  // previous reference; a changed one is stored and React re-renders before committing.
  const [stableLocaleText, setStableLocaleText] = useState<LocaleText | undefined>(paginationFooter.localeText);
  if (!shallowEqualStringRecord(stableLocaleText, paginationFooter.localeText)) {
    setStableLocaleText(paginationFooter.localeText);
  }

  // Footer copy outside AG Grid's localeText, applied as CSS custom properties.
  const paginationRangePrefix = paginationLabels?.rangePrefix;
  const paginationPageDivider = paginationLabels?.pageDivider;
  const paginationLabelStyle = useMemo(
    () => paginationLabelVars({ rangePrefix: paginationRangePrefix, pageDivider: paginationPageDivider }),
    [paginationRangePrefix, paginationPageDivider],
  );

  // Stable reference: AG Grid rebuilds columns when `columnTypes` changes identity.
  const columnTypes = useMemo(() => withBuiltInColumnTypes(consumerColumnTypes), [consumerColumnTypes]);

  // When the governed menu is off, honor a consumer-supplied getMainMenuItems.
  const resolvedGetMainMenuItems = governedMenuEnabled
    ? getMainMenuItems
    : consumerGetMainMenuItems;

  const handlePaginationChanged = useCallback(
    (event: PaginationChangedEvent<TData>) => {
      // Fires on every model update too (new rows, filters), so the footer always
      // knows whether it must read `0 / 0`.
      syncPaginationEmptyState(event.api, containerRef.current);

      if (event.newPageSize) {
        const pageSize = event.api.paginationGetPageSize();

        // Keep the block aligned with the new page size. Setting `cacheBlockSize` is
        // registered against AG Grid's own `resetRootStore`, so this discards the stale
        // blocks and triggers exactly one refetch. Calling `refreshServerSide` as well —
        // which is what consumers hand-rolled — would double every request.
        if (pageSize > 0 && pageSize !== lastAppliedBlockSizeRef.current) {
          lastAppliedBlockSizeRef.current = pageSize;
          event.api.setGridOption('cacheBlockSize', pageSize);
        }

        if (onPageSizeChanged && pageSize !== lastReportedPageSizeRef.current) {
          lastReportedPageSizeRef.current = pageSize;
          onPageSizeChanged(pageSize);
        }
      }

      if (event.newPage && onPageChanged) {
        const page = event.api.paginationGetCurrentPage();
        if (page !== lastReportedPageRef.current) {
          lastReportedPageRef.current = page;
          onPageChanged(page);
        }
      }

      // The consumer's own handler still runs, after ours.
      consumerOnPaginationChanged?.(event);
    },
    [onPageSizeChanged, onPageChanged, consumerOnPaginationChanged],
  );

  // Floating Filters panel: our visibility tracking runs first, then the consumer's handler.
  const onToolPanelVisibleChanged = useCallback(
    (event: ToolPanelVisibleChangedEvent<TData>) => {
      handleToolPanelVisibleChanged();
      consumerOnToolPanelVisibleChanged?.(event);
    },
    [handleToolPanelVisibleChanged, consumerOnToolPanelVisibleChanged],
  );

  // Floating Filters panel: preload every filterable column into the New Filters Tool Panel
  // (a fixed catalogue, no "Add filter"), merged UNDER the consumer's own initialState.
  const allColumnDefsForGrid = virtualFilterDefs.length > 0 ? [...mappedColumnDefs, ...virtualFilterDefs] : mappedColumnDefs;
  const filterCatalogueKey = floatingFilterPanel
    ? JSON.stringify(
        allColumnDefsForGrid
          .filter((def) => def.filter !== undefined && def.filter !== false && def.filter !== null)
          .map((def) => String(def.colId ?? def.field ?? ''))
          .filter(Boolean),
      )
    : '[]';
  const resolvedInitialState = useMemo(() => {
    if (!floatingFilterPanel) return consumerInitialState;
    const filters = (JSON.parse(filterCatalogueKey) as string[]).map((colId) => ({ colId, expanded: false }));
    const consumerSideBar = consumerInitialState?.sideBar;
    return {
      ...consumerInitialState,
      sideBar: {
        visible: panelEnabled ? !(hiddenByDefault ?? true) : false,
        position: panelEnabled ? (position ?? 'right') : (fpPosition ?? 'right'),
        openToolPanel: null,
        ...consumerSideBar,
        toolPanels: { ...consumerSideBar?.toolPanels, filters: { filters } },
      },
    };
  }, [floatingFilterPanel, consumerInitialState, filterCatalogueKey, panelEnabled, hiddenByDefault, position, fpPosition]);

  // Seed the applied block size from the creation-time decision, so the first runtime change
  // is compared against what the grid was actually built with.
  if (paginationDecision.action === 'align' && lastAppliedBlockSizeRef.current === null) {
    lastAppliedBlockSizeRef.current = paginationDecision.pageSize;
  }

  // ─── Master/Detail (Row Expandable) ───────────────────────────────────
  const masterDetailConfig = useMemo(() => {
    if (!rowExpandable) return {};

    const {
      detailColumnDefs,
      getDetailRowData,
      isRowMaster,
      detailRowHeight,
      detailRowAutoHeight = true,
      keepDetailRows = false,
      keepDetailRowsCount = 10,
      detailCellRenderer,
      detailDensity,
      detailDefaultColDef,
      detailGridOptions,
    } = rowExpandable;

    const config: Record<string, unknown> = {
      masterDetail: true,
      ...(isRowMaster ? { isRowMaster } : {}),
      ...(keepDetailRows ? { keepDetailRows, keepDetailRowsCount } : {}),
    };

    // Height: explicit height wins over auto-height
    if (detailRowHeight != null) {
      config.detailRowHeight = detailRowHeight;
    } else if (detailRowAutoHeight) {
      config.detailRowAutoHeight = true;
    }

    // Custom renderer — bypasses the default embedded grid entirely
    if (detailCellRenderer) {
      config.detailCellRenderer = detailCellRenderer;
      return config;
    }

    // Default embedded detail grid with design-system styling
    const detailDensityTier = detailDensity ?? density;
    const detailDensityConfig = DENSITY_MAP[detailDensityTier];

    const mappedDetailCols = detailColumnDefs.map((col) => mapColumnDef(col, false));

    // Pull `defaultColDef` out of the consumer escape hatch so it can be
    // deep-merged with the design-system defaults rather than replacing them.
    const { defaultColDef: consumerDetailDefaultColDef, ...restDetailGridOptions } = detailGridOptions ?? {};

    config.detailCellRendererParams = {
      detailGridOptions: {
        columnDefs: mappedDetailCols,
        rowHeight: detailDensityConfig.rowHeight,
        headerHeight: detailDensityConfig.headerHeight,
        // Consumer escape-hatch options (rowModelType, serverSideDatasource,
        // pagination, overlayNoRowsTemplate, etc.) layered on top of the
        // design-system defaults. `columnDefs` above stays authoritative unless
        // the consumer explicitly provides its own.
        ...restDetailGridOptions,
        // Built-in column types (e.g. `type: 'link'`) work in detail grids too.
        columnTypes: withBuiltInColumnTypes(restDetailGridOptions.columnTypes),
        // defaultColDef is deep-merged: design-system defaults, then the curated
        // `detailDefaultColDef`, then any consumer `defaultColDef` from the escape hatch.
        defaultColDef: {
          sortable: true,
          resizable: true,
          flex: 1,
          ...detailDefaultColDef,
          ...consumerDetailDefaultColDef,
        },
      },
      getDetailRowData: (params: { data: unknown; successCallback: (rowData: unknown[]) => void; node: unknown }) => {
        getDetailRowData({
          data: params.data as TData,
          node: params.node as import('ag-grid-community').IRowNode<TData>,
          successCallback: params.successCallback as (rowData: unknown[]) => void,
        });
      },
    };

    return config;
  }, [rowExpandable, density]);

  // ─── Empty states (design-system grid-region-state) ───────────────────
  // AG Grid already tells "no rows" from "filters removed every row" (overlay types
  // `noRows` / `noMatchingRows`); the selector maps both to our panel. A consumer
  // overlay option in `gridOptions` switches ours off so it keeps working as before.
  const useLpEmptyState = !hasConsumerOverlay(gridOptions);
  // The host-driven error panel wins over no-data / no-results: while it shows, the empty-state
  // overlay selector is suppressed so AG Grid does not paint a no-rows panel underneath it.
  const showError = !!error;
  const emptyStateContext = useMemo(
    () => ({ emptyState, noRowsMessage, onEmptyStateAction }) as DataGridEmptyStateContextValue,
    [emptyState, noRowsMessage, onEmptyStateAction],
  );

  // ─── Development warnings ─────────────────────────────────────────────
  // Stripped from production builds. Option names and numbers only — never row data.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const warned = warnedRef.current;

    if (paginationDecision.action === 'align') {
      for (const { option, suppliedValue, appliedValue } of paginationDecision.overridden) {
        if (warned.has(option)) continue;
        warned.add(option);
        console.warn(
          `[LPDataGrid] Ignoring \`${option}: ${suppliedValue}\` and using ${appliedValue} instead. ` +
            `When a grid is paginated, DataGrid keeps the fetch block size equal to the page size so ` +
            `one page costs one request. Remove \`${option}\` from gridOptions to silence this.`,
        );
      }
      return;
    }

    if (paginationDecision.reason === 'auto-page-size' && !warned.has('auto-page-size')) {
      warned.add('auto-page-size');
      console.warn(
        '[LPDataGrid] `paginationAutoPageSize` is on, so the block size is left alone. ' +
          'DataGrid aligns the fetch block size to a page size supplied by the consumer; a size ' +
          'derived from viewport height would change on every resize and refetch each time. ' +
          'Set `paginationPageSize` instead to get one request per page.',
      );
    }
  }, [paginationDecision]);

  return (
    <div
      ref={containerRef}
      id={id}
      className={`lp-datagrid-container ${className}`.trim()}
      style={{ width, height: gridHeight, minHeight: gridMinHeight, ...paginationLabelStyle } as React.CSSProperties}
      data-density={activeDensity}
      data-charts={chartsOn ? 'on' : undefined}
      data-cell-selection={cellSelectionOn ? 'on' : undefined}
      // Hides the horizontal scrubber while the governed Row Size panel is open (DS contract).
      data-floating-panel-open={governedMenuEnabled && rowSizeOpen ? 'true' : undefined}
    >
      <style>{DATA_GRID_STYLES}</style>

      <DataGridEmptyStateContext.Provider value={emptyStateContext}>
        <AgGridReact<TData>
          key={gridKey}
          ref={gridRef}
          theme={theme}
          rowData={rowData}
          columnDefs={virtualFilterDefs.length > 0 ? [...mappedColumnDefs, ...virtualFilterDefs] : mappedColumnDefs}
          defaultColDef={defaultColDef}
          components={frameworkComponents}
          columnTypes={columnTypes}
          enableFilterHandlers
          rowHeight={densityConfig.rowHeight}
          headerHeight={densityConfig.headerHeight}
          floatingFiltersHeight={densityConfig.headerHeight}
          suppressCellFocus={effectiveSuppressCellFocus}
          suppressMultiSort={suppressMultiSort}
          onGridReady={onGridReady}
          onRowClicked={handleRowClicked}
          onCellClicked={handleCellClicked}
          onSelectionChanged={handleSelectionChanged}
          rowSelection={selectionConfig.rowSelection}
          selectionColumnDef={selectionConfig.selectionColumnDef}
          overlayComponentSelector={useLpEmptyState && !showError ? selectEmptyStateOverlay : undefined}
          animateRows={animateRows}
          loading={loading}
          getRowStyle={getRowStyle}
          getRowClass={getRowClass}
          rowClassRules={rowClassRules}
          getRowId={getRowId}
          pinnedTopRowData={pinnedTopRowData}
          pinnedBottomRowData={pinnedBottomRowData}
          rowDragManaged={rowDragManaged}
          isFullWidthRow={isFullWidthRow}
          suppressMovableColumns={suppressMovableColumns}
          maintainColumnOrder={maintainColumnOrder}
          editType={editType}
          enableCellTextSelection={effectiveEnableCellTextSelection}
          ensureDomOrder={ensureDomOrder}
          sideBar={sideBarConfig}
          multiSortKey={multiSortKey === 'ctrl' ? 'ctrl' : undefined}
          columnMenu={enableColumnMenu ? 'new' : undefined}
          getMainMenuItems={resolvedGetMainMenuItems}
          postProcessPopup={postProcessPopup}
          onCellValueChanged={onCellValueChanged ? handleCellValueChanged : undefined}
          onSortChanged={onSortChanged ? handleSortChanged : undefined}
          onFilterChanged={onFilterChanged ? handleFilterChanged : undefined}
          onRowDoubleClicked={onRowDoubleClicked ? handleRowDoubleClicked : undefined}
          onDisplayedColumnsChanged={onColumnStateChanged ? handleDisplayedColumnsChanged : undefined}
          onPaginationChanged={handlePaginationChanged}
          onToolPanelVisibleChanged={
            floatingFilterPanel || consumerOnToolPanelVisibleChanged ? onToolPanelVisibleChanged : undefined
          }
          {...(resolvedInitialState !== undefined ? { initialState: resolvedInitialState } : {})}
          paginationPanels={paginationFooter.paginationPanels}
          localeText={stableLocaleText}
          // Charts and selection aggregation (FR-03, FR-05, FR-11): per-grid modules and options,
          // placed before the `gridOptions` spread so any consumer option wins (BR-66, BR-75).
          // Empty on plain grids. Assembled above as `chartGridProps`.
          {...chartGridProps}
          {...gridOptionsForGrid}
          {...masterDetailConfig}
        />
      </DataGridEmptyStateContext.Provider>
      {/* Host-driven error state (grid-region-state error): a direct child of the container,
          overlaying the grid body while header/filters/footer stay mounted. AG Grid has no error
          overlay type, so this is a sibling of <AgGridReact>, not an overlay. It renders whatever
          the row count and takes precedence over no-data / no-results. */}
      {showError ? <DataGridErrorStateOverlay config={error} /> : null}
      {/* Design-system horizontal scrubber: a direct child of the container, synced to this
          grid's own native horizontal viewport. Reconnects whenever the grid is recreated. */}
      {scrubberConfig ? (
        <DataGridHorizontalScrubber
          containerRef={containerRef}
          connectKey={gridKey}
          ariaLabel={scrubberConfig.ariaLabel}
          ariaValueText={scrubberConfig.ariaValueText}
        />
      ) : null}
      {floatingFilterPanel && fpLauncherHost ? (
        <FilterPanelLauncher
          ref={filterLauncherRef}
          host={fpLauncherHost}
          label={fpLauncherLabel}
          activeCount={activeFilterCount}
          open={filterPanelOpen}
          panelId={filterPanelDomId}
          onToggle={toggleFilterPanel}
          onClearAll={clearAllFilters}
        />
      ) : null}
      {floatingFilterPanel && filterPanelOpen ? (
        <FloatingFilterPanel
          open
          id={filterPanelDomId}
          api={filterPanelApi as GridApi | null}
          toolPanelId="filters"
          hostRef={setFilterPanelHost}
          anchor={filterPanelAnchor}
          onClose={closeFilterPanel}
        />
      ) : null}
      {governedMenuEnabled ? (
        <RowSizePanel
          open={rowSizeOpen}
          density={activeDensity}
          onChange={changeRowSize}
          onClose={closeRowSize}
          anchor={rowSizeAnchor}
          anchorElement={rowSizeInvokerRef.current}
          ariaLabel={typeof id === 'string' && id ? id : 'Data grid'}
          restoreFocusTo={rowSizeInvokerRef.current}
        />
      ) : null}
    </div>
  );
}

DataGrid.displayName = 'LPDataGrid';
