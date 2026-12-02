import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { DataGrid } from './DataGrid';
import type { DataGridHorizontalScrubberConfig, DataGridProps, LPColDef } from './types';
import type { DensityTier } from './theme';
import { DATA_GRID_POPUP_STYLES } from './DataGrid.styles';
import { injectFA, injectFAIntoShadow } from '../../atoms/Icon/injectFA';

/** Unique ID for the popup styles injected into document.head */
const POPUP_STYLE_ID = 'lp-datagrid-popup-styles';

/** Events whose target AG Grid reads after dispatch to start a drag (cell range selection). */
const DRAG_START_EVENTS = ['pointerdown', 'mousedown', 'touchstart'] as const;

const nativeTargetGetter = Object.getOwnPropertyDescriptor(Event.prototype, 'target')?.get;

/**
 * Keeps `event.target` pointing at the element inside the shadow root **after** dispatch has
 * finished, so code that stores the event and reads `target` later (AG Grid's drag start) still
 * finds the cell. While the event is being dispatched the native, browser-retargeted value is
 * returned unchanged — listeners outside the shadow root (for example AG Grid's "click outside
 * closes the menu" listener on `document`) must keep seeing the host, as they would without this.
 * Exported for tests.
 * @internal
 */
export function pinEventTarget(event: Event): void {
  const inner = event.composedPath()[0] ?? event.target;
  if (!inner || !nativeTargetGetter || Object.hasOwn(event, 'target')) return;
  try {
    Object.defineProperty(event, 'target', {
      configurable: true,
      get(this: Event) {
        return this.eventPhase === Event.NONE ? inner : nativeTargetGetter.call(this);
      },
    });
  } catch {
    // Non-configurable in some environment: leave the event untouched (drag selection then
    // behaves as without the fix; nothing else depends on this).
  }
}

/**
 * `<lp-data-grid>` – Web Component (Custom Element) wrapper for the DataGrid.
 *
 * Uses the AG Grid Theming API (no legacy CSS theme classes needed).
 * Supports ALL DataGridProps via the `.config` property, plus convenience
 * HTML attributes for common settings.
 *
 * ## Usage in plain HTML:
 * ```html
 * <lp-data-grid id="my-grid" height="500" density="standard"></lp-data-grid>
 * <script>
 *   const grid = document.getElementById('my-grid');
 *   grid.config = {
 *     rowData: [...],
 *     columnDefs: [...],
 *     rowSelection: 'multiple',
 *     gridOptions: { pagination: true, paginationPageSize: 25 },
 *     onRowClicked: (row) => console.log(row),
 *   };
 * </script>
 * ```
 *
 * ## All supported HTML attributes:
 * | Attribute               | Type            | Description                          |
 * |-------------------------|-----------------|--------------------------------------|
 * | `height`                | number | string | Grid height                          |
 * | `width`                 | number | string | Grid width                           |
 * | `density`               | string          | comfortable, standard, compact, ultra-compact |
 * | `border-radius`         | number          | Grid wrapper border radius           |
 * | `enable-header-filters` | boolean         | Toggle floating filters              |
 * | `row-selection`         | string          | single, multiple                     |
 * | `loading`               | boolean         | Show loading overlay                 |
 * | `no-rows-message`       | string          | No-data title (deprecated: use `config.emptyState.noData.title`) |
 * | `class-name`            | string          | Additional CSS class                 |
 * | `horizontal-scrubber`   | boolean         | `"false"` turns the horizontal scrubber off; any other value keeps it on (@since 0.2.18) |
 *
 * ## All supported JS properties:
 * | Property      | Type                 | Description                    |
 * |---------------|----------------------|--------------------------------|
 * | `config`      | `DataGridProps`      | Full grid config (re-renders)  |
 * | `rowData`     | `unknown[]`          | Update rows only               |
 * | `columnDefs`  | `LPColDef[]`         | Update columns only            |
 * | `horizontalScrubber` | `boolean \| DataGridHorizontalScrubberConfig` | Horizontal scrubber on / off, or its text (re-renders; @since 0.2.18) |
 *
 * ## Events (dispatched as CustomEvents):
 * | Event              | Detail                        |
 * |--------------------|-------------------------------|
 * | `row-clicked`      | `{ row }`                     |
 * | `row-selected`     | `{ selectedRows }`            |
 * | `cell-clicked`     | `{ field, value, row }`       |
 * | `row-action`       | `{ actionId, row }` — a row-actions menu item was activated (@since 0.3.1) |
 * | `charts-error`     | `{ error }` — chart code failed to load; grid shows data without charts (@since 0.3.0) |
 * | `empty-state-action` | `{ state }` — an empty-state action ran (`'noData'` / `'noResults'`), including the default Clear Filters (@since 0.3.1) |
 *
 * ## Integrated Charts (@since 0.3.0)
 * Turn charts on through `config.charts` (no attribute):
 * ```js
 * grid.config = { rowData, columnDefs, charts: { chartTypes: ['bar', 'pie', 'donut'] } };
 * ```
 * Users select cells → right-click → Chart Range. The chart window renders inside the shadow root.
 *
 * ## Pagination footer copy (@since 0.3.0)
 * The design-system footer copy goes through `config` too (no attribute); translate it together
 * with `gridOptions.localeText`:
 * ```js
 * grid.config = { rowData, columnDefs, paginationLabels: { rangePrefix: 'Mostrando', pageDivider: 'de' } };
 * ```
 *
 * ## Empty states (@since 0.3.1)
 * The design-system no-data and no-results panels are on by default. Override them through
 * `config.emptyState` (no attribute); action `onClick` handlers work when set from JS, and every
 * action also dispatches `empty-state-action`:
 * ```js
 * grid.config = { rowData: [], columnDefs, emptyState: { noData: { title: 'No facilities yet' } } };
 * grid.addEventListener('empty-state-action', (e) => trackEmptyStateAction(e.detail.state));
 * ```
 *
 * ## Error state (@since 0.3.1)
 * The design-system grid error panel (white surface, red icon/title/border, `role="alert"`, a
 * text-link-style **Try Again** retry) is host-driven through `config.error` — there is no HTML
 * attribute, because the retry carries a function (`retry.onClick`) that cannot be expressed as an
 * attribute (the same reason `config.emptyState` is config-only). Set it truthy to show the panel,
 * clear it once the load succeeds; it takes precedence over the no-data / no-results panels:
 * ```js
 * grid.config = { rowData: [], columnDefs, error: true };
 * // or, with overrides and a retry handler:
 * grid.config = { rowData: [], columnDefs,
 *   error: { title: 'Unable to load facilities', retry: { label: 'Retry', onClick: () => refetch() } } };
 * ```
 *
 * ## Horizontal scrubber (@since 0.2.18)
 * When the columns overflow, the design-system horizontal scrubber floats above the native
 * horizontal scrollbar inside the shadow root, as in the React DataGrid (see its
 * `horizontalScrubber` prop). It is on by default. Turn it off with the attribute (set before or
 * after the element connects), the property, or `config`; translate it with a config object:
 * ```html
 * <lp-data-grid horizontal-scrubber="false"></lp-data-grid>
 * ```
 * ```js
 * grid.horizontalScrubber = false;
 * grid.config = { rowData, columnDefs, horizontalScrubber: { ariaLabel: 'Desplazar la tabla horizontalmente' } };
 * ```
 * Setting the attribute to anything but `"false"` keeps a config object already set.
 *
 * @since 0.1.0
 */
export class LPDataGridElement extends HTMLElement {
  private _root: Root | null = null;
  private _config: DataGridProps<unknown> = { rowData: [], columnDefs: [] };
  private _mounted = false;
  private _container: HTMLDivElement | null = null;
  private _userOnRowClicked?: (row: unknown) => void;
  private _userOnRowSelected?: (selectedRows: unknown[]) => void;
  private _userOnCellClicked?: (field: string, value: unknown, row: unknown) => void;
  private _userOnChartsError?: (error: Error) => void;
  private _userOnEmptyStateAction?: DataGridProps<unknown>['onEmptyStateAction'];

  static get observedAttributes() {
    return [
      'height',
      'width',
      'density',
      'border-radius',
      'enable-header-filters',
      'row-selection',
      'loading',
      'no-rows-message',
      'class-name',
      'horizontal-scrubber',
    ];
  }

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });

    // Font Awesome class rules don't cross the shadow boundary, so Icon atoms rendered by
    // the grid (empty-state icons, row-action icons) need FA's CSS inside this root too.
    // The document copy carries the font loading.
    injectFA();
    injectFAIntoShadow(shadow);

    // AG Grid stores the pointer/mouse-down event and reads `event.target` after dispatch has
    // finished, to find the cell a drag started on (cell range selection, used by charts). Once
    // dispatch ends, the browser re-targets an event from inside a shadow tree to the host, so
    // AG Grid sees `<lp-data-grid>` instead of the cell and drag selection never starts.
    // Pin the real target on the event instance while it is still correct (capture phase).
    for (const type of DRAG_START_EVENTS) {
      shadow.addEventListener(type, pinEventTarget, { capture: true });
    }
  }

  connectedCallback() {
    this._mounted = true;

    // Inject popup CSS into document.head (once) so AG Grid popups
    // rendered at body level get the same styling as the React component.
    if (!document.getElementById(POPUP_STYLE_ID)) {
      const styleEl = document.createElement('style');
      styleEl.id = POPUP_STYLE_ID;
      styleEl.textContent = DATA_GRID_POPUP_STYLES;
      document.head.appendChild(styleEl);
    }

    // Create render container
    this._container = document.createElement('div');
    this._container.style.width = '100%';
    this._container.style.height = '100%';
    this.shadowRoot!.appendChild(this._container);

    this._root = createRoot(this._container);

    // Wire up event dispatching callbacks
    this._config = {
      ...this._config,
      onRowClicked: (row) => {
        this.dispatchEvent(new CustomEvent('row-clicked', { detail: { row }, bubbles: true, composed: true }));
        this._userOnRowClicked?.(row);
      },
      onRowSelected: (selectedRows) => {
        this.dispatchEvent(
          new CustomEvent('row-selected', { detail: { selectedRows }, bubbles: true, composed: true }),
        );
        this._userOnRowSelected?.(selectedRows);
      },
      onCellClicked: (field, value, row) => {
        this.dispatchEvent(
          new CustomEvent('cell-clicked', { detail: { field, value, row }, bubbles: true, composed: true }),
        );
        this._userOnCellClicked?.(field, value, row);
      },
      onChartsError: (error) => {
        this.dispatchEvent(new CustomEvent('charts-error', { detail: { error }, bubbles: true, composed: true }));
        this._userOnChartsError?.(error);
      },
      onEmptyStateAction: (event) => {
        this.dispatchEvent(
          new CustomEvent('empty-state-action', { detail: { state: event.state }, bubbles: true, composed: true }),
        );
        this._userOnEmptyStateAction?.(event);
      },
    };

    // attributeChangedCallback ignores attributes while the element is not connected, so an
    // attribute written in the HTML (or set before appending) is read here.
    if (this.hasAttribute('horizontal-scrubber')) {
      this._applyScrubberAttribute(this.getAttribute('horizontal-scrubber'));
    }

    this._render();
  }

  disconnectedCallback() {
    this._mounted = false;
    if (this._root) {
      this._root.unmount();
      this._root = null;
    }
  }

  attributeChangedCallback(name: string, _oldValue: string | null, newValue: string | null) {
    if (!this._mounted) return;

    switch (name) {
      case 'height':
        this._config = { ...this._config, height: this._parseDimension(newValue) };
        break;
      case 'width':
        this._config = { ...this._config, width: this._parseDimension(newValue) ?? '100%' };
        break;
      case 'density': {
        const validDensities: DensityTier[] = ['comfortable', 'standard', 'compact', 'ultra-compact'];
        if (newValue && validDensities.includes(newValue as DensityTier)) {
          this._config = { ...this._config, density: newValue as DensityTier };
        }
        break;
      }
      case 'border-radius': {
        const radius = newValue ? Number(newValue) : undefined;
        if (radius != null && !Number.isNaN(radius)) {
          this._config = { ...this._config, borderRadius: radius };
        }
        break;
      }
      case 'enable-header-filters':
        this._config = { ...this._config, enableHeaderFilters: newValue !== 'false' };
        break;
      case 'row-selection':
        if (newValue === 'single' || newValue === 'multiple') {
          this._config = { ...this._config, rowSelection: newValue };
        } else {
          this._config = { ...this._config, rowSelection: undefined };
        }
        break;
      case 'loading':
        this._config = { ...this._config, loading: newValue === '' || newValue === 'true' };
        break;
      case 'no-rows-message':
        this._config = { ...this._config, noRowsMessage: newValue ?? undefined };
        break;
      case 'class-name':
        this._config = { ...this._config, className: newValue ?? undefined };
        break;
      case 'horizontal-scrubber':
        this._applyScrubberAttribute(newValue);
        break;
    }
    this._render();
  }

  // ── Property setters / getters ──

  /** Full grid configuration. Triggers a complete re-render. */
  set config(value: DataGridProps<unknown>) {
    this._userOnRowClicked = value.onRowClicked;
    this._userOnRowSelected = value.onRowSelected;
    this._userOnCellClicked = value.onCellClicked;
    this._userOnChartsError = value.onChartsError;
    this._userOnEmptyStateAction = value.onEmptyStateAction;

    // Remove user callbacks from config (we wrap them with event dispatch)
    const {
      onRowClicked: _,
      onRowSelected: __,
      onCellClicked: ___,
      onChartsError: ____,
      onEmptyStateAction: _____,
      ...rest
    } = value;

    // Row actions (FR-08): every action's `onSelect` is wrapped so a `row-action`
    // CustomEvent fires for plain-HTML consumers (who cannot pass JS callbacks),
    // while any JS `onSelect` the consumer did supply still runs. `getHref` stays
    // as-is — it is plain data and already works through the config object.
    if (rest.rowActions) {
      rest.rowActions = this._wrapRowActions(rest.rowActions);
    }

    this._config = { ...this._config, ...rest };
    this._render();
  }

  /**
   * Wraps each row action's `onSelect` so activation dispatches a `row-action`
   * CustomEvent (`detail: { actionId, row }`) in addition to invoking any
   * consumer-supplied JS handler. Returns a new config object; the input is not mutated.
   */
  private _wrapRowActions(
    rowActions: NonNullable<DataGridProps<unknown>['rowActions']>,
  ): NonNullable<DataGridProps<unknown>['rowActions']> {
    const items = rowActions.items.map((action) => {
      const userOnSelect = action.onSelect;
      return {
        ...action,
        onSelect: (row: unknown) => {
          this.dispatchEvent(
            new CustomEvent('row-action', {
              detail: { actionId: action.id, row },
              bubbles: true,
              composed: true,
            }),
          );
          userOnSelect?.(row);
        },
      };
    });
    return { ...rowActions, items };
  }

  get config(): DataGridProps<unknown> {
    return this._config;
  }

  /** Update row data only. */
  set rowData(value: unknown[]) {
    this._config = { ...this._config, rowData: value };
    this._render();
  }

  get rowData(): unknown[] {
    return this._config.rowData ?? [];
  }

  /** Update column definitions only. */
  set columnDefs(value: LPColDef<unknown>[]) {
    this._config = { ...this._config, columnDefs: value };
    this._render();
  }

  get columnDefs(): LPColDef<unknown>[] {
    return this._config.columnDefs;
  }

  /**
   * Horizontal scrubber: `false` turns it off; `true` or a `DataGridHorizontalScrubberConfig`
   * (translated text) keeps it on. Re-renders the grid.
   * @since 0.2.18
   */
  set horizontalScrubber(value: boolean | DataGridHorizontalScrubberConfig) {
    this._config = { ...this._config, horizontalScrubber: value };
    this._render();
  }

  get horizontalScrubber(): boolean | DataGridHorizontalScrubberConfig {
    return this._config.horizontalScrubber ?? true;
  }

  // ── Private helpers ──

  /**
   * Maps the `horizontal-scrubber` attribute: only `"false"` turns the scrubber off; any other
   * value keeps a config object already set through `config` or the property, or turns it on.
   */
  private _applyScrubberAttribute(value: string | null): void {
    const current = this._config.horizontalScrubber;
    const keep = typeof current === 'object' && current !== null ? current : true;
    this._config = { ...this._config, horizontalScrubber: value === 'false' ? false : keep };
  }

  private _parseDimension(value: string | null): string | number | undefined {
    if (!value) return undefined;
    const num = Number(value);
    return Number.isNaN(num) ? value : num;
  }

  private _render() {
    if (!this._root || !this._mounted) return;
    const element = React.createElement(DataGrid, this._config);
    this._root.render(element);
  }
}

/**
 * Register the `<lp-data-grid>` custom element.
 * Call once in your application entry point.
 *
 * @param tagName - Custom element tag name (default: 'lp-data-grid')
 */
export function registerDataGridElement(tagName = 'lp-data-grid') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPDataGridElement);
  }
}
