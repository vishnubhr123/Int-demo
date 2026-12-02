import { createContext, useContext, useId, useLayoutEffect, useRef } from 'react';
import type { CSSProperties, RefObject } from 'react';
import type { GridApi, GridOptions, IOverlayParams, OverlaySelectorFunc } from 'ag-grid-community';
import { Icon } from '../../../atoms/Icon/Icon';
import { Button } from '../../../atoms/Button/Button';
import type {
  DataGridEmptyStateAction,
  DataGridEmptyStateActionEvent,
  DataGridEmptyStateConfig,
  DataGridEmptyStateKind,
  DataGridErrorRetryAction,
  DataGridErrorStateConfig,
} from '../types';

/**
 * Empty-state content after defaults and overrides are merged. `null` = hidden.
 * @internal
 */
export interface ResolvedEmptyStateContent<TData = unknown> {
  icon: string | null;
  title: string;
  body: string | null;
  action: DataGridEmptyStateAction<TData> | null;
}

/**
 * Design-system defaults (`grid-region-state`): copy and icons for each empty state.
 * The no-results action has no `onClick`; the overlay falls back to clearing filters.
 * @internal
 */
export const EMPTY_STATE_DEFAULTS: Readonly<Record<DataGridEmptyStateKind, ResolvedEmptyStateContent>> = {
  noData: {
    icon: 'box-open',
    title: 'No records yet',
    body: 'Rows will appear when data is available.',
    action: null,
  },
  noResults: {
    icon: 'magnifying-glass',
    title: 'No matching results',
    body: 'Clear filters or adjust the search terms.',
    action: { label: 'Clear Filters' },
  },
};

/**
 * Merges the design-system defaults with consumer overrides for one state.
 * `undefined` keeps the default, `null` hides the part. The legacy `noRowsMessage`
 * is the no-data title when `noData.title` is unset.
 * @internal
 */
export function resolveEmptyStateContent<TData = unknown>(
  kind: DataGridEmptyStateKind,
  config?: DataGridEmptyStateConfig<TData>,
  noRowsMessage?: string,
): ResolvedEmptyStateContent<TData> {
  const defaults = EMPTY_STATE_DEFAULTS[kind] as ResolvedEmptyStateContent<TData>;
  const overrides = config?.[kind] ?? {};
  const legacyTitle = kind === 'noData' && noRowsMessage ? noRowsMessage : undefined;
  return {
    icon: overrides.icon === undefined ? defaults.icon : overrides.icon,
    title: overrides.title ?? legacyTitle ?? defaults.title,
    body: overrides.body === undefined ? defaults.body : overrides.body,
    action: overrides.action === undefined ? defaults.action : overrides.action,
  };
}

/**
 * Design-system defaults (`grid-region-state` error): the error panel reuses the empty-state
 * `ResolvedEmptyStateContent` shape. `action` carries the retry label/icon; the retry's `onClick`
 * is resolved separately (it takes no grid API), so `action.onClick` stays unset here.
 * @internal
 */
export const ERROR_STATE_DEFAULTS: ResolvedEmptyStateContent = {
  icon: 'triangle-exclamation',
  title: 'Unable to load data',
  body: 'Something went wrong while loading. Try again.',
  action: { label: 'Try Again' },
};

/**
 * Resolved error-state content plus the retry handler. The handler is separate from `action`
 * because an error retry takes no grid API (it is owned by the host), unlike empty-state actions.
 * @internal
 */
export interface ResolvedErrorStateContent extends ResolvedEmptyStateContent {
  /** Retry handler, or `null` when the retry is hidden. @internal */
  onRetry: (() => void) | null;
}

/**
 * Merges the design-system error defaults with consumer overrides. `true` (or any truthy
 * non-object) yields the defaults; an object applies overrides (`undefined` keeps the default,
 * `null` hides the part), mapping `retry` → the resolved `action` and its `onClick` → `onRetry`.
 * @internal
 */
export function resolveErrorStateContent(config?: boolean | DataGridErrorStateConfig): ResolvedErrorStateContent {
  const overrides = typeof config === 'object' && config !== null ? config : {};
  const defaultLabel = ERROR_STATE_DEFAULTS.action!.label;
  // `undefined` keeps the default Try Again retry; `null` hides it; an object overrides it.
  const retry: DataGridErrorRetryAction | null = overrides.retry === undefined ? {} : overrides.retry;
  return {
    icon: overrides.icon === undefined ? ERROR_STATE_DEFAULTS.icon : overrides.icon,
    title: overrides.title ?? ERROR_STATE_DEFAULTS.title,
    body: overrides.body === undefined ? ERROR_STATE_DEFAULTS.body : overrides.body,
    action: retry ? { label: retry.label ?? defaultLabel, icon: retry.icon } : null,
    onRetry: retry ? (retry.onClick ?? null) : null,
  };
}

/**
 * Default no-results recovery: clears every column filter (including filter-panel
 * virtual filters, which live in the same filter model).
 * @internal
 */
export function clearGridFilters<TData>(api: GridApi<TData>): void {
  api.setFilterModel(null);
}

/** Moves keyboard focus to the first displayed column header, so focus is not lost to `<body>`. */
function focusFirstHeader<TData>(api: GridApi<TData>): void {
  if (api.isDestroyed()) return;
  const first = api.getAllDisplayedColumns()[0];
  if (first) api.setFocusedHeader(first);
}

/**
 * Values the overlay reads from DataGrid. AG Grid React renders overlay components
 * through portals inside the `<AgGridReact>` tree, so this context reaches them and
 * prop changes re-render the visible overlay.
 * @internal
 */
export interface DataGridEmptyStateContextValue<TData = unknown> {
  emptyState?: DataGridEmptyStateConfig<TData>;
  noRowsMessage?: string;
  onEmptyStateAction?: (event: DataGridEmptyStateActionEvent<TData>) => void;
}

/** @internal */
export const DataGridEmptyStateContext = createContext<DataGridEmptyStateContextValue | null>(null);

/** Maps AG Grid's overlay type to the empty state it represents. */
function kindForOverlay(overlayType: IOverlayParams['overlayType']): DataGridEmptyStateKind | null {
  if (overlayType === 'noRows') return 'noData';
  if (overlayType === 'noMatchingRows') return 'noResults';
  return null;
}

/** CSS custom property carrying the header-height correction (see `useHeaderOffset`). @internal */
export const EMPTY_STATE_HEADER_OFFSET_VAR = '--lp-datagrid-empty-state-header-offset';

/**
 * Keeps the panel below the whole header, floating-filter row included.
 *
 * AG Grid pads its overlay wrapper by the header height when the overlay is shown and
 * refreshes that padding only on grid resize. When the floating-filter row is laid out
 * after the overlay appeared (the usual case for an empty first render), the padding is
 * one row short and an opaque panel would paint over the filters. The missing amount is
 * measured against the rendered header and applied as a CSS custom property.
 */
function useHeaderOffset(rootRef: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => update());
    let observedHeader: HTMLElement | null = null;
    // AG Grid React may attach the overlay GUI to its wrapper after this component mounts,
    // so the wrapper and header are looked up on every update. The AG Grid overlay path has an
    // `.ag-overlay-wrapper` ancestor padded by (part of) the header height; the error panel is a
    // sibling of `<AgGridReact>` with no such ancestor, so its padding baseline is 0 and the
    // offset is the full header height — the panel then starts below the header/filter row.
    function update() {
      const wrapper = root!.closest<HTMLElement>('.ag-overlay-wrapper');
      const header = root!.closest('.lp-datagrid-container')?.querySelector<HTMLElement>('.ag-header');
      if (!header) return;
      if (observer && observedHeader !== header) {
        observer.observe(header);
        observedHeader = header;
      }
      const padding = wrapper ? Number.parseFloat(getComputedStyle(wrapper).paddingTop) || 0 : 0;
      const offset = Math.max(0, header.offsetHeight - padding);
      if (offset > 0) root!.style.setProperty(EMPTY_STATE_HEADER_OFFSET_VAR, `${offset}px`);
      else root!.style.removeProperty(EMPTY_STATE_HEADER_OFFSET_VAR);
    }
    update();
    const frame = requestAnimationFrame(update);
    observer?.observe(root);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [rootRef]);
}

const KIND_MODIFIER: Record<DataGridEmptyStateKind, string> = {
  noData: 'no-data',
  noResults: 'no-results',
};

/**
 * AG Grid overlay component for the no-data and no-results states (`grid-region-state`).
 * Shown in the grid body, so headers, floating filters and the pagination footer stay
 * visible. Never moves focus on show.
 * @internal
 */
export function DataGridEmptyStateOverlay(params: IOverlayParams) {
  const ctx = useContext(DataGridEmptyStateContext);
  const baseId = useId();
  const contentRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useHeaderOffset(rootRef);
  const kind = kindForOverlay(params.overlayType);
  if (!kind) return null;

  const content = resolveEmptyStateContent(kind, ctx?.emptyState, ctx?.noRowsMessage);
  const titleId = `${baseId}-title`;
  const bodyId = `${baseId}-body`;
  const api = params.api as GridApi<unknown>;
  const action = content.action;

  const runAction = () => {
    if (!action) return;
    const root = contentRef.current?.getRootNode() as Document | ShadowRoot | undefined;
    const actionHadFocus = !!root?.activeElement && !!contentRef.current?.contains(root.activeElement);
    if (action.onClick) {
      action.onClick(api);
    } else if (kind === 'noResults') {
      clearGridFilters(api);
      // The button unmounts with the panel; keep keyboard focus inside the grid.
      if (actionHadFocus) focusFirstHeader(api);
    }
    ctx?.onEmptyStateAction?.({ state: kind, api });
  };

  const modifier = KIND_MODIFIER[kind];
  return (
    <div
      ref={rootRef}
      className={`lp-datagrid-empty-state lp-datagrid-empty-state--${modifier}`}
      data-lp-empty-state={modifier}
      data-testid="lp-datagrid-empty-state"
    >
      <section
        className="lp-datagrid-empty-state__panel"
        role="status"
        aria-live="polite"
        aria-labelledby={titleId}
        aria-describedby={content.body ? bodyId : undefined}
      >
        <div className="lp-datagrid-empty-state__content" ref={contentRef}>
          {content.icon ? (
            <span className="lp-datagrid-empty-state__icon" aria-hidden="true">
              {/* DS `.empty-state-icon` is 32px (glyph = 1em of the wrapper). The Icon atom's
                  size tiers cap at xl=24px, so override --lp-icon-size inline (spread last in
                  the atom, so it wins over the size prop) to hit the DS 32px exactly. */}
              <Icon name={content.icon} size="xl" style={{ '--lp-icon-size': '32px' } as CSSProperties} />
            </span>
          ) : null}
          <p className="lp-datagrid-empty-state__title" id={titleId}>
            {content.title}
          </p>
          {content.body ? (
            <p className="lp-datagrid-empty-state__body" id={bodyId}>
              {content.body}
            </p>
          ) : null}
          {action ? (
            <Button variant="text" icon={action.icon} onClick={runAction} className="lp-datagrid-empty-state__action">
              {action.label}
            </Button>
          ) : null}
        </div>
      </section>
    </div>
  );
}

/**
 * Host-driven error panel for the DataGrid `grid-region-state` error state. Unlike
 * {@link DataGridEmptyStateOverlay} this is NOT an AG Grid overlay — AG Grid has no error overlay
 * type — so it renders as a sibling of `<AgGridReact>` inside the positioned
 * `.lp-datagrid-container`, overlaying the grid body while the header, floating filters and footer
 * stay mounted. It reuses the empty-state panel markup/classes with an `--error` modifier, uses
 * `role="alert"` (urgent load failure) and never moves focus on show (the retry stays reachable).
 * @internal
 */
export function DataGridErrorStateOverlay({ config }: { config?: boolean | DataGridErrorStateConfig }) {
  const baseId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  useHeaderOffset(rootRef);

  const content = resolveErrorStateContent(config);
  const titleId = `${baseId}-title`;
  const bodyId = `${baseId}-body`;
  const action = content.action;

  return (
    <div
      ref={rootRef}
      className="lp-datagrid-empty-state lp-datagrid-empty-state--error"
      data-lp-empty-state="error"
      data-testid="lp-datagrid-empty-state"
    >
      <section
        className="lp-datagrid-empty-state__panel"
        role="alert"
        aria-labelledby={titleId}
        aria-describedby={content.body ? bodyId : undefined}
      >
        <div className="lp-datagrid-empty-state__content">
          {content.icon ? (
            <span className="lp-datagrid-empty-state__icon" aria-hidden="true">
              <Icon name={content.icon} size="xl" />
            </span>
          ) : null}
          <p className="lp-datagrid-empty-state__title" id={titleId}>
            {content.title}
          </p>
          {content.body ? (
            <p className="lp-datagrid-empty-state__body" id={bodyId}>
              {content.body}
            </p>
          ) : null}
          {action ? (
            <Button
              variant="text"
              icon={action.icon}
              onClick={() => content.onRetry?.()}
              className="lp-datagrid-empty-state__action"
            >
              {action.label}
            </Button>
          ) : null}
        </div>
      </section>
    </div>
  );
}

/**
 * `overlayComponentSelector` for DataGrid: our panel for `noRows` / `noMatchingRows`,
 * `undefined` for everything else so AG Grid keeps its own loading / exporting overlays.
 * Module-level and stable (the option is `@initial`).
 * @internal
 */
export const selectEmptyStateOverlay: OverlaySelectorFunc = (params) =>
  kindForOverlay(params.overlayType) ? { component: DataGridEmptyStateOverlay } : undefined;

/** Overlay options that, when set by the consumer, take over and switch our empty state off. */
const CONSUMER_OVERLAY_OPTIONS = [
  'overlayNoRowsTemplate',
  'noRowsOverlayComponent',
  'overlayComponent',
  'overlayComponentSelector',
] as const;

/**
 * True when the consumer's `gridOptions` supplies its own no-rows/overlay rendering.
 * @internal
 */
export function hasConsumerOverlay<TData>(gridOptions: GridOptions<TData> | undefined): boolean {
  if (!gridOptions) return false;
  return CONSUMER_OVERLAY_OPTIONS.some((key) => gridOptions[key] != null);
}
