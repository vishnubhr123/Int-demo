import type {
  ColDef,
  GridApi,
  GridOptions,
  ICellRendererParams,
  RowClassParams,
  RowClassRules,
  RowStyle,
  GetRowIdParams,
  IsFullWidthRowParams,
  ColumnState,
  IRowNode,
  ChartType,
} from 'ag-grid-community';
import type { DensityTier } from './theme';
import type { LPColumnMenuActions, LPColumnMenuCapabilities } from './columnMenu';

/**
 * A chart type id offered by DataGrid Integrated Charts — AG Grid's own `ChartType` ids,
 * for example `'groupedColumn'`, `'stackedBar'`, `'pie'`, `'donut'`, `'heatmap'`, `'funnel'`.
 *
 * The aliases `'groupedColumn'`, `'groupedBar'` and `'doughnut'` are accepted and treated as
 * `'column'`, `'bar'` and `'donut'`.
 *
 * @since 0.3.0
 */
export type DataGridChartType = ChartType;

/**
 * Integrated Charts configuration for a `DataGrid`.
 *
 * Plain data only, so it can be passed from React, from the `<lp-data-grid>` Web Component
 * `config` property, or straight from a consumer backend.
 *
 * @since 0.3.0
 */
export interface DataGridChartsConfig {
  /**
   * Chart types offered on this grid — in the right-click Chart Range submenu and in the chart
   * window's chart-type picker. Omit to offer every chart type.
   *
   * Unknown values are ignored (with a development warning). A list with no valid value turns
   * charts off for the grid and logs an error.
   *
   * @example ['bar', 'stackedBar', 'normalizedBar', 'scatter', 'bubble', 'heatmap', 'pie', 'donut']
   * @since 0.3.0
   */
  chartTypes?: DataGridChartType[];

  /**
   * Adds **Chart All Rows** to the right-click menu, below Chart Range. It charts every row the
   * grid currently displays (after filters and sorting) without a cell selection, offering the
   * same chart types as Chart Range. On server-side or paginated grids that means the rows loaded
   * in the browser. Off by default, so the menu is Copy, Copy with Headers, Chart Range, Export.
   *
   * @default false
   * @since 0.3.0
   */
  chartAllRows?: boolean;

  /**
   * Filename prefix for a downloaded chart image. When set, the chart toolbar's **Download
   * Chart** saves the file as `${downloadFileName}-${chartType}` (for example
   * `facilities-stackedBar`, `orders-pie`), so the file reflects both the grid and the
   * selected chart type. The chart type is AG Grid's canonical id (`bar`, `groupedBar`,
   * `stackedBar`, `pie`, `donut`, ...). No extension is added; AG Grid appends it (`.png`).
   *
   * When omitted or blank, AG Grid's default filename is used.
   *
   * @since 0.3.1
   */
  downloadFileName?: string;

  /**
   * Display format for dates in chart labels (axis labels, pie labels, legend and tooltips).
   * AG Grid charts read the raw cell value, not the column's `valueFormatter`, so without this a
   * date shown as `11/19/2026` in the grid is labelled `2026-11-19` in the chart. Set it to the
   * format the grid uses so both match.
   *
   * Applies to ISO date values (`YYYY-MM-DD`, with or without a time) and `Date` values; other
   * values keep the chart's default text. `Date` values use the local calendar date, as the grid
   * does. Blank values are always shown as `-`.
   *
   * Supported tokens: `YYYY` (2026), `YY` (26), `MM` (03), `M` (3), `DD` (07), `D` (7). Any other
   * character is kept as written. Month and weekday names are NOT supported: in `MMM` or `MMMM`
   * each `M` is read as a month number, so use numeric formats such as `MM/DD/YYYY`.
   *
   * Grouped-category axes (charts built from grouped rows) keep AG Grid's default labels.
   *
   * @default 'MM/DD/YYYY'
   * @example 'DD/MM/YYYY'
   * @since 0.3.1
   */
  dateFormat?: string;
}

/**
 * Column state entry — mirrors AG Grid's `ColumnState` for saved views.
 * Re-exported so consumers don't need to import from `ag-grid-community` directly.
 *
 * @since 0.11.0
 */
export type ColumnStateEntry = ColumnState;

/**
 * Action that triggered a column state change.
 *
 * - `'move'` — user dragged a column to a new position
 * - `'visibility'` — user showed/hid a column via the tool panel, column menu, or
 *   context menu (including "Reset Columns", which reports the resulting state)
 * - `'pin'` — user pinned or unpinned a column
 * - `'reset'` — retained for backwards compatibility; no longer emitted
 * - `'api'` — change made through the grid API by the consumer (e.g. a direct
 *   `applyColumnState()` call on the instance from `onGridReady`)
 *
 * The callback never fires for changes the grid makes to itself — initial layout,
 * replaced `columnDefs`, row/data updates, or the `columnState` prop being applied.
 * Handlers therefore do not need guards against save-loops.
 *
 * @since 0.12.0
 */
export type ColumnStateAction = 'move' | 'visibility' | 'pin' | 'reset' | 'api';

/**
 * Position of a sidebar panel.
 * @since 0.15.0
 */
export type PanelPosition = 'left' | 'right';

/**
 * Button types available in filter UIs (set filter, tree filter, filter panel,
 * and the text/number column-filter popup).
 * @since 0.15.0
 */
export type FilterButton = 'apply' | 'clear' | 'reset' | 'cancel';

/**
 * Column filter type for the floating filter row.
 *
 * - `'text'` – Free text search (default)
 * - `'number'` – Numeric filter
 * - `'date'` – Date picker filter
 * - `'set'` – Multi-select dropdown filter
 * - `'tree'` – Hierarchical tree list filter (set filter with `treeList: true`)
 * - `'toggle'` – Boolean toggle switch filter (true/false)
 * - `'singleSelect'` – Single-value dropdown filter (one option at a time)
 * - `'none'` – Disable filter for this column
 *
 * @since 0.1.0
 */
export type ColumnFilterType = 'text' | 'number' | 'date' | 'set' | 'tree' | 'toggle' | 'singleSelect' | 'none';

/**
 * AG Grid column type name, for `colDef.type`.
 *
 * - `'link'` – Built into DataGrid: cells render as links (configure with `linkConfig`)
 * - `'rightAligned'`, `'numericColumn'` – AG Grid's own built-in types
 * - any other name registered through `gridOptions.columnTypes`
 *
 * Combine types with an array, e.g. `type: ['link', 'rightAligned']`.
 *
 * @since 0.3.0
 */
// `string & {}` keeps autocomplete for the known names while still accepting custom types.
// eslint-disable-next-line @typescript-eslint/ban-types
export type DataGridColumnType = 'link' | 'rightAligned' | 'numericColumn' | (string & {});

/**
 * Row context passed to `LinkColumnConfig` callbacks.
 * @since 0.3.0
 */
export interface LinkCellContext<TData = unknown> {
  /** Raw cell value. */
  value: unknown;
  /** Row data. `undefined` for group/loading rows. */
  data: TData | undefined;
}

/**
 * Configuration for a `type: 'link'` column.
 *
 * URL resolution order: `href` → `hrefField` → the cell value.
 * Unsafe URL schemes (`javascript:`, `data:`, `vbscript:`, …) are never rendered as links;
 * only `http:`, `https:`, `mailto:`, `tel:` and relative URLs are allowed.
 * A cell whose URL is missing or unsafe renders its label as plain text — never a dead link.
 *
 * @since 0.3.0
 */
export interface LinkColumnConfig<TData = unknown> {
  /**
   * URL for the link.
   *
   * - **Function** — receives the row context and returns the URL (or `null`/`undefined` for no link).
   * - **String** — a template; `{fieldName}` placeholders are replaced with the URI-encoded
   *   value of that row field, e.g. `'/users/{id}'`. Works from plain JSON (Web Component config).
   */
  href?: string | ((ctx: LinkCellContext<TData>) => string | null | undefined);

  /** Row field holding a full URL, used as-is (not encoded). Ignored when `href` is set. */
  hrefField?: string;

  /**
   * Visible link text.
   * - **Function** — receives the row context.
   * - **String** — static text shown in every row (e.g. `'View'`).
   *
   * Defaults to the cell's formatted value (respects `valueFormatter`).
   */
  label?: string | ((ctx: LinkCellContext<TData>) => string | null | undefined);

  /**
   * Custom content rendered inside the link (e.g. icon + text, avatar + name).
   *
   * The link wrapper, URL resolution and safety checks, `target`, `onClick`, row-click
   * suppression and keyboard handling all stay in place; only the inner content changes.
   * When no safe URL resolves, the same content renders as plain (non-link) text.
   *
   * Receives the row context plus the resolved `label` and `href`.
   *
   * @example renderContent: ({ label }) => <><Icon name="building" size="sm" /> {label}</>
   */
  renderContent?: (ctx: LinkCellContext<TData> & { label: string; href: string | undefined }) => React.ReactNode;

  /**
   * Where the link opens. `'_blank'` adds `rel="noopener noreferrer"` and a
   * screen-reader-only "opens in new tab" hint.
   * @default '_self'
   */
  target?: '_self' | '_blank';

  /** Screen-reader hint appended when `target: '_blank'`. @default '(opens in new tab)' */
  newTabLabel?: string;

  /**
   * Click handler. Fires before navigation; call `event.preventDefault()` to handle routing
   * yourself (e.g. SPA navigation). When no URL resolves but `onClick` is set, the cell
   * renders a link-styled `<button>` instead of an anchor.
   *
   * Clicking a link never triggers the grid's row click / row selection.
   */
  onClick?: (ctx: LinkCellContext<TData> & { event: React.MouseEvent<HTMLElement> }) => void;
}

/**
 * Available text filter condition options.
 * @since 0.5.0
 */
export type TextFilterOption =
  | 'contains'
  | 'notContains'
  | 'equals'
  | 'notEqual'
  | 'startsWith'
  | 'endsWith'
  | 'blank'
  | 'notBlank';

/**
 * The DataGrid's own canonical text filter operator set, in display order.
 *
 * This is the default applied to every `columnFilterType: 'text'` column that
 * does not specify its own `textFilterOptions`. The library passes this list to
 * AG Grid explicitly rather than relying on AG Grid's built-in default, so a
 * future AG Grid version changing its defaults cannot silently alter our
 * filters. It currently matches AG Grid's default text operators, so pinning it
 * is a no-op visually today and purely future-proofing.
 *
 * Consumers remain free to pass their own `textFilterOptions` per column (any
 * subset, in any order) to override this; they do not need to import this
 * constant to do so.
 * @since 0.10.0
 */
export const DEFAULT_TEXT_FILTER_OPTIONS = [
  'contains',
  'notContains',
  'equals',
  'notEqual',
  'startsWith',
  'endsWith',
  'blank',
  'notBlank',
] as const satisfies readonly TextFilterOption[];

/**
 * Available date filter condition options.
 * @since 0.10.0
 */
export type DateFilterOption =
  | 'equals'
  | 'notEqual'
  | 'lessThan'
  | 'greaterThan'
  | 'inRange'
  | 'blank'
  | 'notBlank';

/**
 * Extended column definition with LP-specific features.
 * @since 0.1.0
 */
export interface LPColDef<TData = unknown> extends ColDef<TData> {
  /** Type of floating filter to display. Defaults to `'text'`. */
  columnFilterType?: ColumnFilterType;

  /** Restricts text filter condition options. @since 0.5.0 */
  textFilterOptions?: TextFilterOption[];

  /**
   * Max conditions for the text filter. Set to `2` to allow two conditions joined by an
   * AND/OR toggle (AG Grid's standard multi-condition text filter). @default 1 @since 0.2.10
   */
  textFilterMaxConditions?: number;

  /**
   * Max conditions for the number filter. Set to `2` to allow two conditions joined by an
   * AND/OR toggle; set to `1` to disable it. Matches the design-system default where a
   * numeric column offers AND/OR. @default 2 @since 0.2.22
   */
  numberFilterMaxConditions?: number;

  /**
   * Action buttons shown in the text / number column-filter popup (e.g. `['clear']`).
   * Pairs with the governed filter footer: the injected Close sits at the left, these
   * native buttons at the right. @since 0.2.10
   */
  filterButtons?: FilterButton[];

  /** Placeholder for the floating filter input. @default 'Search…' @since 0.5.0 */
  filterPlaceholder?: string;

  /** Debounce delay (ms) for floating text filter. @default 300 @since 0.9.0 */
  filterDebounceMs?: number;

  /** Restricts date filter condition options. @default ['inRange'] @since 0.10.0 */
  dateFilterOptions?: DateFilterOption[];

  /** Max conditions for date filter. @default 1 @since 0.10.0 */
  dateFilterMaxConditions?: number;

  /** Whether to show the floating filter for this column. @default true */
  showFilter?: boolean;

  /** Name of a registered custom cell renderer. */
  customRenderer?: string;

  /**
   * AG Grid column type(s). Works exactly like AG Grid's `colDef.type`: properties from the
   * type are applied first, then anything set on the colDef overrides them.
   *
   * DataGrid registers a built-in `'link'` type that renders cells as links (see `linkConfig`).
   * Sorting, filtering, export, clipboard and editing still use the cell value, like any
   * other column.
   *
   * @example { field: 'website', type: 'link' }
   * @example { field: 'id', type: ['link', 'rightAligned'], linkConfig: { href: '/items/{id}' } }
   * @since 0.3.0
   */
  type?: DataGridColumnType | DataGridColumnType[];

  /**
   * Link configuration for `type: 'link'` columns.
   * With no config the cell value is used as both the URL and the label.
   * @since 0.3.0
   */
  linkConfig?: LinkColumnConfig<TData>;

  /** Set filter configuration. Requires `columnFilterType: 'set'`. @since 0.4.0 */
  setFilterConfig?: SetFilterConfig;

  /**
   * Tree filter configuration. Requires `columnFilterType: 'tree'`.
   *
   * Uses AG Grid's Set Filter with `treeList: true` to render a hierarchical
   * tree structure in the filter dropdown. Each value is mapped to a path in the
   * tree via `treeListPathGetter`.
   *
   * @since 0.14.0
   */
  treeFilterConfig?: TreeFilterConfig;

  /**
   * Toggle filter configuration. Requires `columnFilterType: 'toggle'`.
   * @since 0.15.0
   */
  toggleFilterConfig?: ToggleFilterConfig;

  /**
   * Single-select filter configuration. Requires `columnFilterType: 'singleSelect'`.
   * @since 0.15.0
   */
  singleSelectFilterConfig?: SingleSelectFilterConfig;

  /**
   * Custom date-filter configuration. Requires `columnFilterType: 'date'`.
   * @since 0.17.0
   */
  dateFilterConfig?: DateFilterConfig;
}

/**
 * Registration entry for a custom cell renderer component.
 * @since 0.1.0
 */
export interface CellRendererRegistration {
  name: string;
  component: React.ComponentType<ICellRendererParams>;
}

/**
 * Configuration for the Set Filter popup.
 * @since 0.4.0
 */
export interface SetFilterConfig {
  options: SetFilterOption[];
  searchPlaceholder?: string;
  showSelectAll?: boolean;
  showBlanks?: boolean;
  buttons?: FilterButton[];
  applyLabel?: string;
  clearLabel?: string;
}

/**
 * A single option in the Set Filter.
 * @since 0.4.0
 */
export interface SetFilterOption {
  value: string;
  label?: string;
}

/**
 * A node in the tree filter hierarchy.
 *
 * Each node has a `value` (the actual filter value stored in row data) and
 * a `path` array representing its position in the tree. The path is used by
 * AG Grid's `treeListPathGetter` to render the hierarchical structure.
 *
 * Example:
 * ```ts
 * // Flat list with paths representing hierarchy:
 * [
 *   { value: 'Main Store', path: ['Main Store'] },
 *   { value: 'Shelf A', path: ['Main Store', 'Shelf A'] },
 *   { value: 'Shelf B', path: ['Main Store', 'Shelf B'] },
 *   { value: 'Warehouse', path: ['Warehouse'] },
 *   { value: 'Bay 1', path: ['Warehouse', 'Bay 1'] },
 * ]
 * ```
 *
 * @since 0.14.0
 */
export interface TreeFilterNode {
  /** The filter value (must match the cell data value). */
  value: string;
  /** The tree path from root to this node. Last element is the node's own label. */
  path: string[];
  /** Optional display label. If omitted, the last element of `path` is used. */
  label?: string;
}

/**
 * Configuration for the Tree Filter (set filter with `treeList: true`).
 *
 * Renders the filter values as a collapsible tree hierarchy in the filter popup.
 * Uses AG Grid's built-in Set Filter tree list feature.
 *
 * @since 0.14.0
 */
export interface TreeFilterConfig {
  /** Tree nodes with their values and paths. */
  nodes: TreeFilterNode[];
  /** Placeholder text for the mini-filter search input. */
  searchPlaceholder?: string;
  /** Whether to show a "Select All" checkbox at the top. @default true */
  showSelectAll?: boolean;
  /** Buttons to display. @default ['apply', 'reset'] */
  buttons?: FilterButton[];
}

/**
 * Column Tool Panel configuration (enterprise).
 * @since 0.2.0
 */
export interface ColumnPanelConfig {
  allowDragFromColumnsToolPanel?: boolean;
  suppressColumnGroups?: boolean;
  suppressColumnFilter?: boolean;
  suppressColumnSelectAll?: boolean;
  suppressColumnExpandAll?: boolean;
  panelWidth?: number;
  position?: PanelPosition;
  hiddenByDefault?: boolean;
}

/**
 * Filter Tool Panel configuration (enterprise).
 *
 * Shows AG Grid's built-in Filters Tool Panel in the sidebar, giving users a
 * single place to manage all column filters (expand, collapse, clear). Also
 * supports "virtual" filters for fields that don't have a visible column in the
 * grid — useful for external/global filters like date ranges, tenant scoping, etc.
 *
 * @since 0.15.0
 */
export interface FilterPanelConfig {
  /**
   * Suppress the search input at the top of the filters panel.
   * @default false
   */
  suppressFilterSearch?: boolean;

  /**
   * Panel width in pixels.
   * @default 250
   */
  panelWidth?: number;

  /**
   * Position of the sidebar (applies only when `columnPanel` is not also set —
   * when both are set, the sidebar position is shared and `columnPanel.position` wins).
   * @default 'right'
   */
  position?: PanelPosition;

  /**
   * Whether the sidebar starts collapsed.
   * @default true
   */
  hiddenByDefault?: boolean;

  /**
   * Virtual filter columns — filters that appear in the Filters Tool Panel but
   * do NOT render as visible grid columns. Useful for external filters (date range,
   * tenant scoping, global search) that live in the sidebar.
   *
   * Each entry creates a hidden column with the specified filter type and config.
   */
  virtualFilters?: VirtualFilterDef[];

  /**
   * Global buttons shown at the bottom of the Filters Tool Panel.
   * These apply to ALL filters at once (not individual columns).
   *
   * - `'apply'` — applies all pending filter changes
   * - `'reset'` — clears all filter UIs and removes all active filters
   * - `'cancel'` — discards pending changes, restoring filters to their applied state
   *
   * When omitted, filters apply immediately on change (no deferred apply).
   * When `'apply'` is included, filters only take effect after clicking Apply.
   *
   * @example ['apply', 'reset']
   * @example ['apply', 'reset', 'cancel']
   */
  buttons?: FilterButton[];
  /**
   * Hide the Filters button in the side-bar strip. The panel stays registered, so the host
   * can still open it from its own control with `api.openToolPanel('filters')`.
   *
   * When `columnPanel` is also enabled only the Filters button is hidden and the Columns
   * button stays; when the Filters panel is the only panel, the whole strip is hidden.
   * @default false
   * @since 0.2.43
   */
  hideButton?: boolean;
  /**
   * Where the Filters panel opens.
   *
   * - `'sidebar'` (default): AG Grid's Filters Tool Panel in the side bar, opened from its
   *   side-bar button.
   * - `'floating'`: the design-system floating "Filters" dialog (ap-prototype parity). It hosts
   *   AG Grid's New Filters Tool Panel with every filterable column preloaded, a filter
   *   search with an "N of M" count, an applied-filter dot, active rows first and a per-row
   *   clear. It opens from a launcher (funnel + "Clear all filters") rendered into
   *   `launcherHost`. The side-bar button is always hidden. Filters still apply immediately;
   *   `buttons` is ignored in this mode.
   *
   * @default 'sidebar'
   * @since 0.2.43
   */
  presentation?: 'sidebar' | 'floating';
  /**
   * Floating mode only: element the launcher is portaled into, for example the `Tabs`
   * `activeCompanion` host beside the active tab. No launcher renders while it is null.
   * @since 0.2.43
   */
  launcherHost?: HTMLElement | null;
  /**
   * Floating mode only: names the filtered surface in the launcher's accessible name
   * ("Manage filters for {launcherLabel}").
   * @since 0.2.43
   */
  launcherLabel?: string;
}

/**
 * Definition for a virtual filter that appears in the Filters Tool Panel sidebar
 * without a visible grid column.
 *
 * @since 0.15.0
 */
export interface VirtualFilterDef {
  /** Unique column ID for the virtual filter. */
  colId: string;

  /** Display label in the Filters Tool Panel. */
  headerName: string;

  /** Filter type. @default 'text' */
  columnFilterType?: ColumnFilterType;

  /** Set filter options (when `columnFilterType: 'set'`). */
  setFilterConfig?: SetFilterConfig;

  /** Tree filter config (when `columnFilterType: 'tree'`). */
  treeFilterConfig?: TreeFilterConfig;

  /** Toggle filter config (when `columnFilterType: 'toggle'`). */
  toggleFilterConfig?: ToggleFilterConfig;

  /** Single-select filter config (when `columnFilterType: 'singleSelect'`). */
  singleSelectFilterConfig?: SingleSelectFilterConfig;

  /** Date filter config (when `columnFilterType: 'date'`). */
  dateFilterConfig?: DateFilterConfig;

  /** Placeholder for text-based filters. */
  filterPlaceholder?: string;

  /** Text filter condition options. */
  textFilterOptions?: TextFilterOption[];

  /** Text filter max conditions (set to 2 for an AND/OR two-condition text filter). */
  textFilterMaxConditions?: number;

  /** Number filter max conditions (set to 1 to disable the AND/OR two-condition filter). */
  numberFilterMaxConditions?: number;

  /** Date filter condition options. */
  dateFilterOptions?: DateFilterOption[];

  /** Date filter max conditions. */
  dateFilterMaxConditions?: number;

  /** Filter debounce ms. */
  filterDebounceMs?: number;
}

/**
 * Configuration for the toggle (boolean) filter.
 *
 * Renders a simple on/off switch in the Filters Tool Panel.
 * When toggled on, filters rows where the field value matches `trueValue`.
 * When toggled off (default), no filter is applied.
 *
 * @since 0.15.0
 */
export interface ToggleFilterConfig {
  /**
   * The value that represents "on" (filtered state).
   * Rows with this value in the column will be shown when the toggle is on.
   * @default true
   */
  trueValue?: unknown;

  /**
   * Label shown next to the toggle switch.
   * @default The column's headerName
   */
  label?: string;

  /**
   * Whether the toggle starts in the "on" position.
   * @default false
   */
  defaultValue?: boolean;
}

/**
 * Configuration for the single-select (dropdown) filter.
 *
 * Renders a dropdown with mutually exclusive options in the Filters Tool Panel.
 * Only one value can be active at a time (unlike set filter which is multi-select).
 *
 * @since 0.15.0
 */
export interface SingleSelectFilterConfig {
  /** Available options in the dropdown. */
  options: SingleSelectFilterOption[];

  /** Placeholder text when no option is selected. @default 'Select…' */
  placeholder?: string;

  /**
   * Whether to include an "All" option that clears the filter.
   * @default true
   */
  showAllOption?: boolean;

  /** Label for the "All" option. @default 'All' */
  allOptionLabel?: string;

  /**
   * Minimum width (px) of the filter popup in the column header menu, so the
   * dropdown does not collapse to the trigger width. @default 200
   */
  minWidth?: number;
}

/**
 * A single option in the single-select filter dropdown.
 * @since 0.15.0
 */
export interface SingleSelectFilterOption {
  /** The filter value. */
  value: string;
  /** Display label (defaults to `value` if omitted). */
  label?: string;
}

/**
 * Extra configuration for the date column filter (`columnFilterType: 'date'`).
 *
 * The date column uses AG Grid's native date filter with a custom Month / Day /
 * Year date input (plus a calendar), and offers "Single Day" (`equals`) and
 * "Date Range" (`inRange`) operators. It writes the standard AG Grid date model
 * (`type: 'equals' | 'inRange'`), so a server that already understands AG Grid
 * date filters needs no change.
 *
 * The operator set is controlled per column via `dateFilterOptions`, and the
 * AND/OR condition count via `dateFilterMaxConditions`. This config carries the
 * remaining optional popup tweaks.
 *
 * @since 0.17.0
 */
export interface DateFilterConfig {
  /** Minimum width (px) of the filter popup. @default 240 */
  minWidth?: number;
}

/**
 * Parameters passed to the `getDetailRowData` callback.
 *
 * @typeParam TData - Shape of each master row object.
 * @typeParam TDetail - Shape of each detail row object.
 * @since 0.16.0
 */
export interface DetailRowDataParams<TData = unknown, TDetail = unknown> {
  /** The master row node. */
  node: IRowNode<TData>;
  /** Data for the master row. */
  data: TData;
  /** Call this with the detail rows to populate the detail grid. */
  successCallback(rowData: TDetail[]): void;
}

/**
 * Configuration for the row expandable (master/detail) feature.
 *
 * Supports two patterns:
 * - **Client-side**: Pass `getDetailRowData` that synchronously or asynchronously
 *   calls `successCallback` with pre-loaded detail rows.
 * - **Server-side**: Pass `getDetailRowData` that fetches detail rows from an API
 *   and calls `successCallback` when the response arrives.
 *
 * @typeParam TData - Shape of each master row object.
 * @typeParam TDetail - Shape of each detail row object.
 * @since 0.16.0
 */
export interface RowExpandableConfig<TData = unknown, TDetail = unknown> {
  /**
   * Column definitions for the detail grid.
   * These define what columns appear inside the expanded detail panel.
   */
  detailColumnDefs: LPColDef<TDetail>[];

  /**
   * Callback to provide rows for the detail grid.
   *
   * Called when a master row is expanded. Must invoke `params.successCallback(rows)`
   * with the detail data — either synchronously (client-side) or after an async fetch
   * (server-side).
   *
   * @example
   * // Client-side: detail data already nested in master row
   * getDetailRowData: (params) => {
   *   params.successCallback(params.data.lineItems);
   * }
   *
   * @example
   * // Server-side: fetch detail data on expand
   * getDetailRowData: async (params) => {
   *   const details = await fetch(`/api/orders/${params.data.id}/items`).then(r => r.json());
   *   params.successCallback(details);
   * }
   */
  getDetailRowData: (params: DetailRowDataParams<TData, TDetail>) => void;

  /**
   * Determines which rows can be expanded. When omitted, all rows are expandable.
   *
   * @example
   * // Only rows with nested items are expandable
   * isRowMaster: (data) => data.lineItems?.length > 0
   */
  isRowMaster?: (data: TData) => boolean;

  /**
   * Fixed height (in pixels) for the detail panel.
   * Mutually exclusive with `detailRowAutoHeight`.
   *
   * @default undefined (uses AG Grid default of 300px)
   */
  detailRowHeight?: number;

  /**
   * Automatically size the detail panel to fit its content.
   * Mutually exclusive with `detailRowHeight`.
   *
   * @default true
   */
  detailRowAutoHeight?: boolean;

  /**
   * Keep detail grid instances in the DOM when master rows are collapsed.
   * Improves performance when users frequently toggle the same rows.
   *
   * @default false
   */
  keepDetailRows?: boolean;

  /**
   * Maximum number of detail grid instances to keep in the DOM when `keepDetailRows` is true.
   *
   * @default 10
   */
  keepDetailRowsCount?: number;

  /**
   * Custom detail cell renderer component. When provided, replaces the default
   * embedded grid with a fully custom React component.
   *
   * Receives the master row data and can render any content inside the detail panel.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  detailCellRenderer?: React.ComponentType<any>;

  /**
   * Density tier for the detail grid. Defaults to the parent grid's density.
   * @since 0.16.0
   */
  detailDensity?: DensityTier;

  /**
   * Default column definition overrides for the detail grid.
   * Merged with the parent grid's standard defaults (sortable, resizable, etc.).
   */
  detailDefaultColDef?: Partial<ColDef<TDetail>>;

  /**
   * Advanced escape hatch: extra AG Grid options merged into the embedded detail
   * grid's `detailGridOptions`. Use this when the detail grid needs capabilities
   * the curated fields above don't express — most notably a **server-side detail
   * grid** (`rowModelType: 'serverSide'` + `serverSideDatasource`), pagination,
   * or a custom `overlayNoRowsTemplate`.
   *
   * These options are layered on top of the design-system defaults the component
   * derives from `detailColumnDefs` / density, so you only specify what differs.
   * The derived `columnDefs` are preserved unless you explicitly override them
   * here; `defaultColDef` is deep-merged with the design-system defaults and
   * `detailDefaultColDef`. Ignored when `detailCellRenderer` is set (a custom
   * renderer replaces the embedded grid entirely).
   *
   * @example
   * // Server-side (SSRM) detail grid, paginated, with a no-rows message
   * detailGridOptions: {
   *   rowModelType: 'serverSide',
   *   pagination: true,
   *   paginationPageSize: 25,
   *   cacheBlockSize: 25,
   *   serverSideDatasource: { getRows: (params) => { ... } },
   *   overlayNoRowsTemplate: '<span>No rows found.</span>',
   * }
   *
   * @since 0.3.0
   */
  detailGridOptions?: Partial<GridOptions<TDetail>>;
}

/**
 * Props passed to a custom detail cell renderer component.
 *
 * @typeParam TData - Shape of each master row object.
 * @since 0.16.0
 */
export interface DetailCellRendererProps<TData = unknown> {
  /** The master row data. */
  data: TData;
  /** The master row node. */
  node: IRowNode<TData>;
  /** The master grid API. */
  api: unknown;
  /** Pin state of the detail row. */
  pinned: PanelPosition | null | undefined;
}

/**
 * Pagination footer copy that AG Grid's `localeText` does not cover.
 *
 * The footer reads `Showing 1 – 50 of 122` on the left and `1 / 3` on the right. AG Grid renders
 * the numbers and its own words (`to`, `of`, `page`, `pageSizeSelectorLabel`,
 * `ariaPageSizeSelectorLabel`, `firstPage`, `nextPage`, …) from `gridOptions.localeText`; the
 * range prefix and the page divider are drawn by the DataGrid, so they are set here. When
 * localizing, translate these together with `gridOptions.localeText`.
 *
 * Screen readers keep AG Grid's own wording: the prefix is read with the range, while the divider
 * is hidden from them where the browser supports it (they hear AG Grid's localized
 * `Page 1 of 3`).
 *
 * @example
 * <DataGrid
 *   paginationLabels={{ rangePrefix: 'Mostrando', pageDivider: 'de' }}
 *   gridOptions={{
 *     pagination: true,
 *     localeText: { to: 'a', of: 'de', page: 'Página', pageSizeSelectorLabel: 'Filas por página:' },
 *   }}
 * />
 *
 * @since 0.3.0
 */
export interface DataGridPaginationLabels {
  /**
   * Text before the result range. Pass `''` to show the range without a prefix.
   * @default 'Showing'
   * @since 0.3.0
   */
  rangePrefix?: string;

  /**
   * Text between the current page and the page count.
   * @default '/'
   * @since 0.3.0
   */
  pageDivider?: string;
}

/**
 * A single action in the row-level pinned actions menu.
 *
 * The redirect/behavior is owned by the consumer app (Hybrent / OnCare): supply
 * `getHref` to render a real anchor (right-click, open-in-new-tab, middle-click all
 * work), and/or `onSelect` to run a callback. When both are given, `getHref` renders
 * the anchor and `onSelect` still fires on activation (so the parent can intercept,
 * log, or run SPA navigation). At least one of the two should be provided for the
 * item to do anything.
 *
 * No permission logic lives here — the parent decides which items to include
 * (e.g. omit `edit` for users without edit access), so FR-08.3 is satisfied upstream.
 *
 * @typeParam TData - Shape of each row object.
 * @since 0.3.1
 */
export interface DataGridRowAction<TData = unknown> {
  /** Unique id for the action (e.g. `'edit'`). */
  id: string;

  /** Display label (e.g. `'Edit'`). */
  label: string;

  /** Optional Font Awesome icon name (e.g. `'pen-to-square'`). */
  icon?: string;

  /** Renders the item in the danger color when `true`. @default false */
  destructive?: boolean;

  /**
   * Builds the destination URL for this action from the row's data. When provided,
   * the menu item renders as an anchor (`<a href>`), so native browser navigation
   * (open in new tab, copy link, middle-click) works. Return `undefined` to render
   * a plain button instead for that row.
   */
  getHref?: (row: TData) => string | undefined;

  /**
   * Target for the anchor when `getHref` is used (e.g. `'_blank'`). Ignored when
   * `getHref` is not set.
   */
  hrefTarget?: '_self' | '_blank';

  /**
   * Called when the item is activated, with the row's data. Runs for both the
   * anchor and the plain-button variants. Use this for SPA navigation or to run
   * side effects. When `getHref` is also set and the item is an anchor, call
   * `preventDefault` is NOT done for you — return nothing and let the browser
   * follow the link, or omit `getHref` and navigate yourself here.
   */
  onSelect?: (row: TData) => void;

  /** Disables the item for this row when the predicate returns `true`. */
  disabled?: (row: TData) => boolean;

  /** Hides the item for this row when the predicate returns `true`. */
  hidden?: (row: TData) => boolean;
}

/**
 * Configuration for the opt-in row-level pinned actions menu (FR-08).
 *
 * When set on `DataGridProps.rowActions`, the grid appends a pinned-right column
 * with a 3-dot (⋮) overflow menu on every row. Omit the prop entirely to keep the
 * grid exactly as before (Hybrent's existing behavior is unchanged — FR-08.2).
 *
 * @typeParam TData - Shape of each row object.
 * @since 0.3.1
 */
export interface DataGridRowActionsConfig<TData = unknown> {
  /** The actions listed in each row's menu, top to bottom. */
  items: DataGridRowAction<TData>[];

  /**
   * Accessible label for the menu trigger. The row context is appended automatically
   * when a `getRowLabel` is supplied. @default 'Row actions'
   */
  ariaLabel?: string;

  /**
   * Builds a per-row suffix for the trigger's accessible label (e.g. the facility
   * code), so screen-reader users can tell the row menus apart.
   */
  getRowLabel?: (row: TData) => string;

  /** Column width in pixels. @default 40 */
  width?: number;

  /** Menu alignment relative to the trigger. @default 'bottom-end' */
  align?: 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end';

  /**
   * Height of each menu item, in pixels. Controls the clickable row height of
   * every action in the menu (e.g. a taller "Edit"). When omitted, the design-system
   * default is used.
   *
   * @since 0.3.1
   */
  itemHeight?: number;
}

/**
 * Which DataGrid empty state is showing.
 * - `'noData'` — the dataset has no rows.
 * - `'noResults'` — filters removed every row.
 *
 * @since 0.3.1
 */
export type DataGridEmptyStateKind = 'noData' | 'noResults';

/**
 * Guidance or recovery action rendered as a text button inside an empty state.
 *
 * @typeParam TData - Shape of each row object.
 * @since 0.3.1
 */
export interface DataGridEmptyStateAction<TData = unknown> {
  /** Visible label; also the button's accessible name. @since 0.3.1 */
  label: string;

  /**
   * Click handler; receives the grid API. On `noResults`, leaving it out keeps the
   * default behavior: clear every column filter (`api.setFilterModel(null)`). A quick
   * filter or external filter is owned by the consumer — supply `onClick` to clear it.
   *
   * @since 0.3.1
   */
  onClick?: (api: GridApi<TData>) => void;

  /**
   * Optional Font Awesome class string for the button icon
   * (e.g. `'fa-classic fa-solid fa-plus'`), passed to the Button atom's `icon` prop.
   *
   * @since 0.3.1
   */
  icon?: string;
}

/**
 * Overrides for one empty state. Omitted fields keep the design-system defaults;
 * `null` hides that part.
 *
 * @typeParam TData - Shape of each row object.
 * @since 0.3.1
 */
export interface DataGridEmptyStateContent<TData = unknown> {
  /** Font Awesome icon name for the Icon atom (e.g. `'box-open'`). `null` hides the icon. @since 0.3.1 */
  icon?: string | null;

  /** Title text. @since 0.3.1 */
  title?: string;

  /** Supporting text. `null` hides it. @since 0.3.1 */
  body?: string | null;

  /**
   * Action button. `null` hides it, including the default "Clear Filters" on `noResults`.
   *
   * @since 0.3.1
   */
  action?: DataGridEmptyStateAction<TData> | null;
}

/**
 * Empty-state configuration for the grid body.
 *
 * @typeParam TData - Shape of each row object.
 * @since 0.3.1
 */
export interface DataGridEmptyStateConfig<TData = unknown> {
  /**
   * The dataset has no rows. Default: `box-open` icon, "No records yet",
   * "Rows will appear when data is available.", no action.
   *
   * @since 0.3.1
   */
  noData?: DataGridEmptyStateContent<TData>;

  /**
   * Filters removed every row. Default: `magnifying-glass` icon, "No matching results",
   * "Clear filters or adjust the search terms.", and a "Clear Filters" action.
   *
   * @since 0.3.1
   */
  noResults?: DataGridEmptyStateContent<TData>;
}

/**
 * Retry command for the DataGrid error state. Rendered as a text-link-style button that keeps
 * button semantics (it retries data loading, it does not navigate), per the design-system
 * `grid-region-state` error contract.
 *
 * The retry handler takes no arguments because a load retry is owned by the host app, not the
 * grid — so, unlike {@link DataGridEmptyStateAction}, this type is not parameterized by `TData`.
 * @since 0.3.1
 */
export interface DataGridErrorRetryAction {
  /** Visible label; also the button's accessible name. @default 'Try Again' @since 0.3.1 */
  label?: string;

  /**
   * Click handler that re-triggers the host's data load. Takes no arguments — the grid does
   * not own the failed request, so there is no grid API to hand back here.
   *
   * @since 0.3.1
   */
  onClick?: () => void;

  /**
   * Optional Font Awesome class string for the button icon
   * (e.g. `'fa-classic fa-solid fa-rotate-right'`), passed to the Button atom's `icon` prop.
   *
   * @since 0.3.1
   */
  icon?: string;
}

/**
 * Overrides for the DataGrid error state (`grid-region-state` error). Omitted fields keep the
 * design-system defaults; `null` hides that part. The title identifies the load failure — it is
 * never passive no-data copy.
 *
 * @since 0.3.1
 */
export interface DataGridErrorStateConfig {
  /**
   * Font Awesome icon name for the Icon atom. `null` hides the icon.
   * @default 'triangle-exclamation' (shown in the danger color)
   * @since 0.3.1
   */
  icon?: string | null;

  /**
   * Title text. Must identify the load failure (the design-system contract forbids passive
   * no-data copy here).
   * @default 'Unable to load data'
   * @since 0.3.1
   */
  title?: string;

  /**
   * Supporting text. `null` hides it.
   * @default 'Something went wrong while loading. Try again.'
   * @since 0.3.1
   */
  body?: string | null;

  /**
   * Retry command. `null` hides it. Defaults to a **Try Again** text-link-style button.
   * @since 0.3.1
   */
  retry?: DataGridErrorRetryAction | null;
}

/**
 * Payload of `onEmptyStateAction`.
 *
 * @typeParam TData - Shape of each row object.
 * @since 0.3.1
 */
export interface DataGridEmptyStateActionEvent<TData = unknown> {
  /** The empty state whose action ran. @since 0.3.1 */
  state: DataGridEmptyStateKind;

  /** The grid API. @since 0.3.1 */
  api: GridApi<TData>;
}

/**
 * Text of the horizontal scrubber (`horizontalScrubber` prop). Passing this object keeps the
 * scrubber on; use it to translate the accessible name and value text.
 *
 * @example
 * <DataGrid
 *   horizontalScrubber={{
 *     ariaLabel: 'Desplazar la tabla horizontalmente',
 *     ariaValueText: (percent) => `${percent} % desplazado`,
 *   }}
 * />
 *
 * @since 0.2.18
 */
export interface DataGridHorizontalScrubberConfig {
  /**
   * Accessible name of the scrubber (`aria-label`).
   * @default 'Scroll grid horizontally'
   * @since 0.2.18
   */
  ariaLabel?: string;

  /**
   * Builds the scrubber's `aria-valuetext` from the horizontal scroll position, given as a whole
   * percentage from 0 (start) to 100 (end).
   * @default (percent) => `${percent}% horizontally scrolled`
   * @since 0.2.18
   */
  ariaValueText?: (percent: number) => string;
}

/**
 * DataGrid component props.
 *
 * This is a thin design-system wrapper around AG Grid. For server-side
 * pagination, pass AG Grid's native `serverSideDatasource` via `gridOptions`.
 * For infinite scroll, pass `datasource` via `gridOptions`.
 *
 * @typeParam TData - Shape of each row object.
 * @since 0.1.0
 */
export interface DataGridProps<TData = unknown> {
  /** Row data (client-side mode). Ignored when using SSRM or Infinite row model. */
  rowData?: TData[];

  /** Column definitions. */
  columnDefs: LPColDef<TData>[];

  /** Grid container height. @default '100%' */
  height?: string | number;

  /** Minimum grid height. @default 300 */
  minHeight?: string | number;

  /** Grid container width. @default '100%' */
  width?: string | number;

  /** Row selection mode. */
  rowSelection?: 'single' | 'multiple';

  /** Callback when selected rows change. */
  onRowSelected?: (selectedRows: TData[]) => void;

  /** Callback when a row is clicked. */
  onRowClicked?: (row: TData) => void;

  /** Callback when a cell is clicked. */
  onCellClicked?: (field: string, value: unknown, row: TData) => void;

  /** Custom cell renderer registrations. */
  cellRenderers?: CellRendererRegistration[];

  /**
   * Opt-in row-level pinned actions menu (FR-08).
   *
   * When set, the grid appends a pinned-right column rendering a 3-dot (⋮) overflow
   * menu on every row, with the configured actions (e.g. **Edit**). The redirect/behavior
   * for each action is supplied by the consumer app via `getHref` (renders a real anchor)
   * and/or `onSelect` (callback) — see {@link DataGridRowAction}.
   *
   * Omit this prop to leave the grid exactly as before. Permission gating is the parent's
   * responsibility: pass the prop (or include an item) only when the user may act.
   *
   * @example
   * // OnCare — URL redirect
   * rowActions={{
   *   items: [{ id: 'edit', label: 'Edit', icon: 'pen-to-square',
   *             getHref: (row) => `/facilities/${row.id}/edit` }],
   * }}
   *
   * @example
   * // Hybrent — existing callback behavior
   * rowActions={{
   *   items: [{ id: 'edit', label: 'Edit', icon: 'pen-to-square',
   *             onSelect: (row) => openFacilityEditor(row.id) }],
   * }}
   *
   * @since 0.3.1
   */
  rowActions?: DataGridRowActionsConfig<TData>;

  /** Show AG Grid loading overlay. @default false */
  loading?: boolean;

  /**
   * Legacy no-data title. Still applied as the no-data title when
   * `emptyState.noData.title` is not set; otherwise the design-system default
   * ("No records yet") is shown.
   *
   * @deprecated since 0.3.1 — use `emptyState.noData.title`.
   */
  noRowsMessage?: string;

  /**
   * Design-system empty states shown in the grid body (headers, floating filters and
   * the pagination footer stay visible):
   * - `noData` — the dataset has no rows.
   * - `noResults` — filters removed every row; offers a "Clear Filters" action by default.
   *
   * Both work with no configuration. Override the icon, title, body or action per state;
   * `null` hides a part. If `gridOptions` sets `overlayNoRowsTemplate`,
   * `noRowsOverlayComponent`, `overlayComponent` or `overlayComponentSelector`, that
   * consumer overlay is used instead and this prop is ignored.
   *
   * @example
   * emptyState={{
   *   noData: { title: 'No facilities yet', action: { label: 'Create Facility', onClick: openCreate } },
   *   noResults: { body: 'Try a different supplier name.' },
   * }}
   *
   * @since 0.3.1
   */
  emptyState?: DataGridEmptyStateConfig<TData>;

  /**
   * Called after any empty-state action has run, including the default "Clear Filters".
   *
   * @since 0.3.1
   */
  onEmptyStateAction?: (event: DataGridEmptyStateActionEvent<TData>) => void;

  /**
   * Host-driven error state shown in the grid body when data cannot be loaded
   * (`grid-region-state` error). A design-system empty-state-style panel on the standard white
   * surface with a red `triangle-exclamation` icon, red "Unable to load data" title, red border
   * and a text-link-style **Try Again** retry (button semantics). It uses `role="alert"` and is
   * not dismissible — it clears only when the consumer clears this prop after the load succeeds.
   *
   * - `true` shows the panel with the design-system defaults.
   * - A {@link DataGridErrorStateConfig} object overrides the icon, title, body or retry
   *   (`null` hides a part).
   * - Omitted / `false` / `undefined` hides the panel.
   *
   * The error panel takes **precedence** over `noData` / `noResults`: when `error` is truthy it
   * renders even if the grid also has zero rows, and the empty-state overlay is suppressed. It is
   * a DataGrid-level concern, so it still renders when `gridOptions` supplies its own overlay
   * (the consumer overlay governs AG Grid's own no-rows rendering, not this host-driven prop).
   *
   * @example
   * // Default copy and Try Again retry
   * <DataGrid error={loadFailed} rowData={rows} columnDefs={cols} />
   *
   * @example
   * // Overridden copy and retry handler
   * <DataGrid
   *   error={{ title: 'Unable to load facilities', body: 'Check your connection.',
   *            retry: { label: 'Retry', onClick: refetchFacilities } }}
   *   rowData={rows}
   *   columnDefs={cols}
   * />
   *
   * @since 0.3.1
   */
  error?: boolean | DataGridErrorStateConfig;

  /**
   * AG Grid options passed directly to `<AgGridReact>`.
   *
   * Use this for ALL AG Grid native features including:
   * - Server-side pagination: `rowModelType: 'serverSide'`, `serverSideDatasource`, `pagination: true`
   * - Infinite scroll: `rowModelType: 'infinite'`, `datasource`
   * - Initial state: `initialState`
   * - Any other AG Grid prop
   */
  gridOptions?: Partial<GridOptions<TData>>;

  /**
   * Density tier (row size). Defaults to the design-system recommended tier,
   * Compact (32px body rows).
   * @default 'compact'
   */
  density?: DensityTier;

  /**
   * Notifies the consumer when the row size (density) changes from the governed
   * column menu's "Row Size" panel. Applications own persistence. When the
   * `density` prop is updated in response, it becomes the controlled value;
   * otherwise the grid tracks the selection internally.
   *
   * @since 0.2.0
   */
  onDensityChange?: (density: DensityTier) => void;

  /** Border radius for grid wrapper. @default 0 */
  borderRadius?: number;

  /** Show floating filter inputs. @default true */
  enableHeaderFilters?: boolean;

  /** Suppress multi-column sorting. @default true @since 0.10.0 */
  suppressMultiSort?: boolean;

  /** Default sorting order cycle. @default ['asc', 'desc'] @since 0.10.0 */
  defaultSortingOrder?: Array<'asc' | 'desc' | null>;

  /** Suppress cell focus for static cells. @default true */
  suppressCellFocus?: boolean;

  /** CSS class for the outer container. */
  className?: string;

  /** DOM id for the outer container. */
  id?: string;

  /** Column Tool Panel config (enterprise). @since 0.2.0 */
  columnPanel?: ColumnPanelConfig | boolean;

  /** Filter Tool Panel config (enterprise). Shows filters in the sidebar. @since 0.15.0 */
  filterPanel?: FilterPanelConfig | boolean;

  /**
   * Row expandable (master/detail) configuration.
   *
   * Enables expanding rows to reveal a detail panel — either a nested grid or a custom
   * renderer. Supports both client-side (detail data in memory) and server-side (fetched
   * on expand) patterns.
   *
   * @example
   * // Client-side: detail data nested in master rows
   * <DataGrid
   *   rowData={orders}
   *   columnDefs={orderColumns}
   *   rowExpandable={{
   *     detailColumnDefs: lineItemColumns,
   *     getDetailRowData: (params) => params.successCallback(params.data.lineItems),
   *   }}
   * />
   *
   * @example
   * // Server-side: fetch detail data on expand
   * <DataGrid
   *   rowData={orders}
   *   columnDefs={orderColumns}
   *   rowExpandable={{
   *     detailColumnDefs: lineItemColumns,
   *     getDetailRowData: async (params) => {
   *       const items = await fetchLineItems(params.data.id);
   *       params.successCallback(items);
   *     },
   *     isRowMaster: (data) => data.hasLineItems,
   *   }}
   * />
   *
   * @since 0.16.0
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rowExpandable?: RowExpandableConfig<TData, any>;

  /** Enable enterprise column header menu. @default false @since 0.2.0 */
  enableColumnMenu?: boolean;

  /**
   * Opt in to the governed LP column header menu composition.
   *
   * When set (and `enableColumnMenu` is `true`), the column header menu is
   * composed by LP: sorting is removed from the menu (it stays on the header),
   * and the menu owns Choose columns, pinning, auto-size, Row Size, and the
   * reset commands, styled as an LP overlay. When omitted, the menu falls back
   * to AG Grid's native enterprise menu (unchanged behavior).
   *
   * Pass `true` for the default governed menu, or an object to supply action
   * callbacks (`onOpenColumnManager`, `onOpenGridSettings`, `onResetColumn`,
   * `onResetColumns`). Items whose action is omitted render
   * disabled; `onOpenColumnManager` defaults to opening the native column
   * chooser (`api.showColumnChooser()`) when not provided.
   *
   * @default undefined
   * @since 0.2.0
   */
  columnMenuActions?: boolean | LPColumnMenuActions<TData>;

  /**
   * Toggle individual command groups in the governed column menu. Only applies
   * when `columnMenuActions` is set. Each group defaults to enabled.
   *
   * @since 0.2.0
   */
  columnMenuCapabilities?: LPColumnMenuCapabilities;

  // ─── Row Styling ────────────────────────────────────────────────────
  getRowStyle?: (params: RowClassParams<TData>) => RowStyle | undefined;
  getRowClass?: (params: RowClassParams<TData>) => string | string[] | undefined;
  rowClassRules?: RowClassRules<TData>;

  // ─── Row Identity ───────────────────────────────────────────────────
  getRowId?: (params: GetRowIdParams<TData>) => string;

  // ─── Row Pinning ────────────────────────────────────────────────────
  pinnedTopRowData?: TData[];
  pinnedBottomRowData?: TData[];

  // ─── Row Drag ───────────────────────────────────────────────────────
  rowDragManaged?: boolean;
  animateRows?: boolean;

  // ─── Full-Width Rows ────────────────────────────────────────────────
  isFullWidthRow?: (params: IsFullWidthRowParams<TData>) => boolean;

  // ─── Column Behavior ────────────────────────────────────────────────
  suppressMovableColumns?: boolean;
  autoSizeColumns?: boolean;

  /**
   * Desired column state (visibility, order, pinning, width), applied declaratively.
   *
   * Pass saved user preferences here and the grid keeps them applied — including after
   * `columnDefs` are replaced, which otherwise resets `hide` back to the colDef value
   * and discards column order.
   *
   * `onColumnStateChanged` does **not** fire for these internal applies, so wiring this
   * prop directly to persisted state cannot cause a save loop.
   *
   * Omit (or pass `null`) to leave column state entirely under grid control.
   *
   * @since 0.13.0
   */
  columnState?: ColumnStateEntry[] | null;

  /**
   * Keep column order when `columnDefs` are replaced. AG Grid's own default is `false`,
   * which resets order to match the new definitions.
   *
   * @default true
   * @since 0.13.0
   */
  maintainColumnOrder?: boolean;

  // ─── Editing ────────────────────────────────────────────────────────
  editType?: 'fullRow';
  onCellValueChanged?: (field: string, oldValue: unknown, newValue: unknown, row: TData) => void;

  // ─── Sorting ────────────────────────────────────────────────────────
  multiSortKey?: 'ctrl';

  // ─── Clipboard ──────────────────────────────────────────────────────
  enableCellTextSelection?: boolean;
  ensureDomOrder?: boolean;

  // ─── Callbacks ──────────────────────────────────────────────────────
  onSortChanged?: (sortModel: Array<{ colId: string; sort: 'asc' | 'desc' }>) => void;
  onFilterChanged?: (filterModel: Record<string, unknown>) => void;
  onRowDoubleClicked?: (row: TData) => void;
  onGridReady?: (api: unknown) => void;
  onColumnStateChanged?: (state: ColumnStateEntry[], action: ColumnStateAction) => void;

  /**
   * Called when the user changes the page size.
   *
   * Fires only for a genuine user change — never for the initial page size, and never for one
   * restored through `gridOptions.initialState`. AG Grid reports a restore and a user action with
   * the same flag, so the grid de-duplicates against the size it last told you about.
   *
   * Wire this straight to your persistence layer; it cannot echo your own restore back at you.
   *
   * Note that changing the page size sends AG Grid back to the first page, so `onPageChanged`
   * may fire alongside this callback. Persist both, or a stored page number can end up pointing
   * somewhere the user is not.
   *
   * @since 0.2.0
   */
  onPageSizeChanged?: (pageSize: number) => void;

  /**
   * Called when the user navigates to a different page.
   *
   * The index is **0-based**, matching AG Grid's own `paginationGetCurrentPage()` and the
   * `gridOptions.initialState.pagination.page` value you pass in. Convert at the boundary if your
   * API is 1-based.
   *
   * Fires only for a genuine user navigation — never for the initial page, and never for one
   * restored through `initialState`.
   *
   * Prefer this over deriving the page from `request.startRow` inside a datasource: that
   * calculation is only correct when one page equals one fetch, and it silently reports the wrong
   * page when it is not.
   *
   * @since 0.2.0
   */
  onPageChanged?: (page: number) => void;

  /**
   * Range prefix and page divider of the pagination footer.
   *
   * A paginated grid (`gridOptions.pagination: true`) keeps AG Grid's native footer — AG Grid
   * owns paging state, keyboard handling and the rows-per-page list — styled to the
   * design-system pagination pattern: `Showing 1 – 50 of 122` on the left; `Rows per page:`, the
   * page-size selector, the page buttons and a `1 / 3` indicator on the right.
   *
   * For that layout the grid defaults `gridOptions.paginationPanels` to
   * `['rowSummary', 'pageSize', 'pageSummary']` and merges
   * `{ pageSizeSelectorLabel: 'Rows per page:', ariaPageSizeSelectorLabel: 'Rows per page', to: '–' }`
   * under `gridOptions.localeText`. Defaults only: a consumer `paginationPanels`, any consumer
   * `localeText` key, a `getLocaleText` callback (which then owns all copy) and
   * `suppressPaginationPanel` always win. Page size, page-size choices and whether the grid is
   * paginated are never changed.
   *
   * @default { rangePrefix: 'Showing', pageDivider: '/' }
   * @since 0.3.0
   */
  paginationLabels?: DataGridPaginationLabels;

  // ─── Integrated Charts ──────────────────────────────────────────────

  /**
   * Turns on AG Grid Integrated Charts for this grid.
   *
   * - Omitted / `false` — a plain grid, exactly as before.
   * - `true` — every chart type.
   * - `{ chartTypes: [...] }` — only the listed chart types.
   *
   * On a chart grid users select a range of cells, right-click and choose **Chart Range**. The
   * right-click menu is Copy, Copy with Headers, Chart Range and Export. Cell focus is turned
   * on and in-cell text selection is turned off for that grid (copy with Ctrl+C instead), so
   * the `suppressCellFocus` and `enableCellTextSelection` props are overridden.
   *
   * The chart code is loaded on demand the first time a chart grid mounts; the grid shows a
   * loading state meanwhile. Changing the set of chart types recreates the grid.
   *
   * @since 0.3.0
   */
  charts?: boolean | DataGridChartsConfig;

  /**
   * Called when the chart code fails to load. The grid still renders its data, without charts.
   * @since 0.3.0
   */
  onChartsError?: (error: Error) => void;

  /**
   * Shows a status bar below the grid with **Sum, Average, Count, Min and Max** of the selected
   * cells (numeric aggregates only for numeric cells). Works with or without `charts`.
   *
   * Needs cell range selection, so — like `charts` — it turns cell focus on and in-cell text
   * selection off for this grid. Changing it recreates the grid. A `gridOptions.statusBar` wins.
   *
   * @default false
   * @since 0.3.0
   */
  selectionAggregation?: boolean;

  // ─── Horizontal scrubber ────────────────────────────────────────────

  /**
   * The design-system horizontal scrubber: a compact floating handle 2px above AG Grid's native
   * horizontal scrollbar, shown only while the columns overflow horizontally. As in the
   * design-system grid it is a 76×20px pill inside a 76×40px drag target, with three grip bars and
   * inert left/right chevrons that dim at the start and end. It sits over the position the native
   * scrollbar's thumb would have and moves as the grid scrolls. Dragging anywhere on it scrolls
   * relative to where the press started (a press without movement never scrolls). It is a
   * focusable `role="scrollbar"` with `aria-controls` pointing at the grid; the native scrollbar
   * is unchanged.
   *
   * While it shows, the grid reserves a 56px end-of-list safe area so the last row scrolls clear
   * of it, and it sits above pinned-bottom rows, the pagination footer and the selection status
   * bar. Column menus, filter popups and the rows-per-page list stay above it; it hides while the
   * governed Row Size panel is open.
   *
   * - Omitted / `true` — on.
   * - `false` — off: no scrubber, no safe area and no `data-horizontal-overflow` attribute.
   * - `{ ariaLabel, ariaValueText }` — on, with your text (see `DataGridHorizontalScrubberConfig`).
   *
   * Keyboard, while it has focus: ←/→ scroll 40px; Page Up / Page Down scroll 80% of the visible
   * width (at least 40px); Home / End jump to the start / end.
   *
   * CSS custom properties, overridable on the grid or any ancestor:
   * `--lp-datagrid-scrubber-pinned-bottom-offset` (replaces the measured pinned-bottom clearance),
   * `--lp-datagrid-scrubber-row-clearance` (`56px`), `--lp-datagrid-scrubber-radius` (`8px`),
   * `--lp-datagrid-scrubber-shadow` (`0 4px 12px rgba(49, 55, 74, 0.22)`) and
   * `--lp-datagrid-scrubber-gap` (`2px`).
   *
   * Not shown when `gridOptions.enableRtl` is on; the native scrollbar remains.
   *
   * @default true
   * @since 0.2.18
   */
  horizontalScrubber?: boolean | DataGridHorizontalScrubberConfig;
}
