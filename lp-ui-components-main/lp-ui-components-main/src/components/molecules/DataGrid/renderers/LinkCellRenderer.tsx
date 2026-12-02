import React, { useCallback, useEffect, useRef } from 'react';
import type { ColTypeDef, ICellRendererParams, SuppressKeyboardEventParams } from 'ag-grid-community';
import type { LinkCellContext, LinkColumnConfig } from '../types';

/**
 * Cell renderer for `type: 'link'` columns.
 *
 * Renders an `<a>` when a safe URL resolves, a link-styled `<button>` when only `onClick`
 * is configured, and plain text otherwise (no dead links). Styles live in
 * `DATA_GRID_STYLES` under `.lp-datagrid-link`.
 *
 * @since 0.3.0
 */

/**
 * Params AG Grid passes to the renderer. `linkConfig` arrives via `cellRendererParams`
 * (DataGrid copies the colDef's `linkConfig` there; passing it in `cellRendererParams` directly
 * also works, which is how to use this renderer on a plain AG Grid).
 */
export interface LinkCellRendererParams<TData = unknown> extends ICellRendererParams<TData> {
  linkConfig?: LinkColumnConfig<TData>;
}

/** CSS class on the rendered link — also used by the Enter-key handler to find it. */
export const LINK_CELL_CLASS = 'lp-datagrid-link';

/** Schemes that may be rendered as a link. Anything else with a scheme is rejected. */
const SAFE_SCHEMES: ReadonlySet<string> = new Set(['http:', 'https:', 'mailto:', 'tel:']);

/**
 * AG Grid ignores mouse events carrying this flag (row click, row selection, cell click).
 * Mirrors AG Grid's internal `_stopPropagationForAgGrid`, which is not part of its public API.
 * Setting the flag — instead of calling `stopPropagation()` — keeps React's own handlers working.
 */
const AG_GRID_STOP_PROPAGATION = '__ag_Grid_Stop_Propagation';

/**
 * Returns the URL if it is safe to render as a link, otherwise `undefined`.
 *
 * Allows relative URLs and `http:`, `https:`, `mailto:`, `tel:`. Control characters and
 * whitespace are stripped before checking the scheme, because browsers ignore them
 * (`java\tscript:` is still `javascript:`).
 */
export function sanitizeLinkHref(raw: unknown): string | undefined {
  if (raw === null || raw === undefined) return undefined;
  const url = String(raw).trim();
  if (url === '') return undefined;

  // eslint-disable-next-line no-control-regex
  const normalized = url.replace(/[\u0000-\u0020\u007f]/g, '');
  const scheme = /^([a-z][a-z0-9+.-]*:)/i.exec(normalized);
  if (scheme && !SAFE_SCHEMES.has(scheme[1].toLowerCase())) return undefined;
  return url;
}

/** Name of the built-in AG Grid column type: `{ type: 'link' }`. */
export const LINK_COLUMN_TYPE = 'link';

/** True when an AG Grid `type` value (string or string[]) includes the link column type. */
export function hasLinkColumnType(type: string | string[] | undefined): boolean {
  if (Array.isArray(type)) return type.includes(LINK_COLUMN_TYPE);
  return type === LINK_COLUMN_TYPE;
}

/**
 * Enter on a focused link cell activates its link.
 *
 * Applies when cell focus is enabled: links then use `tabIndex=-1` so Tab/arrow navigation
 * stays cell-by-cell, as in every other AG Grid column, and Enter is the keyboard path to the link.
 */
function suppressEnterAndActivateLink(params: SuppressKeyboardEventParams): boolean {
  const { event, editing } = params;
  if (editing || event.type !== 'keydown' || event.key !== 'Enter') return false;
  const link = (event.target as HTMLElement | null)?.querySelector?.<HTMLElement>(`.${LINK_CELL_CLASS}`);
  if (!link) return false;
  event.preventDefault();
  link.click();
  return true;
}

/**
 * AG Grid column type definition for link columns, registered by DataGrid under
 * `columnTypes.link`. Like AG Grid's built-in types, any property set directly on a colDef
 * overrides the type (e.g. your own `cellRenderer` or `suppressKeyboardEvent`).
 *
 * Only presentation changes: sorting, filtering, quick filter, export, clipboard and editing
 * all operate on the cell value, exactly as for a plain text column.
 */
export const LINK_COLUMN_TYPE_DEF: ColTypeDef = {
  cellRenderer: LinkCellRenderer,
  suppressKeyboardEvent: suppressEnterAndActivateLink,
};

/** Replaces `{field}` placeholders with the URI-encoded row value. Missing fields → no link. */
function fillTemplate(template: string, data: unknown): string | undefined {
  let missing = false;
  const filled = template.replace(/\{([^{}]+)\}/g, (_match, key: string) => {
    const value = data && typeof data === 'object' ? (data as Record<string, unknown>)[key.trim()] : undefined;
    if (value === null || value === undefined || value === '') {
      missing = true;
      return '';
    }
    return encodeURIComponent(String(value));
  });
  return missing ? undefined : filled;
}

/** Resolves the link URL for a row: `href` → `hrefField` → the cell value. */
export function resolveLinkHref<TData>(
  config: LinkColumnConfig<TData> | undefined,
  ctx: LinkCellContext<TData>,
): string | undefined {
  let raw: unknown;
  if (typeof config?.href === 'function') {
    raw = config.href(ctx);
  } else if (typeof config?.href === 'string') {
    raw = fillTemplate(config.href, ctx.data);
  } else if (config?.hrefField) {
    raw = ctx.data && typeof ctx.data === 'object' ? (ctx.data as Record<string, unknown>)[config.hrefField] : undefined;
  } else {
    raw = ctx.value;
  }
  return sanitizeLinkHref(raw);
}

/** Resolves the visible text: `label` → formatted value → raw value. */
function resolveLabel<TData>(
  config: LinkColumnConfig<TData> | undefined,
  ctx: LinkCellContext<TData>,
  valueFormatted: string | null | undefined,
): string {
  const label = typeof config?.label === 'function' ? config.label(ctx) : config?.label;
  if (label !== null && label !== undefined) return label;
  if (valueFormatted !== null && valueFormatted !== undefined) return valueFormatted;
  return ctx.value === null || ctx.value === undefined ? '' : String(ctx.value);
}

export function LinkCellRenderer<TData = unknown>(props: LinkCellRendererParams<TData>): React.ReactElement | null {
  const { linkConfig, value, data, valueFormatted, api } = props;
  // Focusable cells (AG Grid keyboard navigation): keep the link out of the tab order and let
  // Enter on the cell activate it. Suppressed cell focus (DataGrid's default): cells can't take
  // focus, so the link must be reachable with Tab like any other link on the page.
  const tabIndex = api?.getGridOption('suppressCellFocus') ? undefined : -1;
  const elementRef = useRef<HTMLElement | null>(null);

  const ctx: LinkCellContext<TData> = { value, data };
  const href = resolveLinkHref(linkConfig, ctx);
  const label = resolveLabel(linkConfig, ctx, valueFormatted);
  const onClick = linkConfig?.onClick;
  const interactive = href !== undefined || onClick !== undefined;

  // Native listener: the anchor is deeper than AG Grid's row listener, so it runs first and
  // flags the event before the grid treats it as a row click / selection toggle.
  useEffect(() => {
    const el = elementRef.current;
    if (!el) return undefined;
    const flag = (event: Event) => {
      (event as unknown as Record<string, unknown>)[AG_GRID_STOP_PROPAGATION] = true;
    };
    el.addEventListener('click', flag);
    el.addEventListener('dblclick', flag);
    return () => {
      el.removeEventListener('click', flag);
      el.removeEventListener('dblclick', flag);
    };
  }, [interactive, href]);

  const handleClick = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      onClick?.({ value, data, event });
    },
    [onClick, value, data],
  );

  const renderContent = linkConfig?.renderContent;
  const content = renderContent ? renderContent({ value, data, label, href }) : label;

  if (!renderContent && label === '' && href === undefined) return null;
  if (!interactive) return <span className="lp-datagrid-link-text">{content}</span>;

  if (href === undefined) {
    return (
      <button
        ref={(el) => {
          elementRef.current = el;
        }}
        type="button"
        className={`${LINK_CELL_CLASS} ${LINK_CELL_CLASS}--button`}
        onClick={handleClick}
        tabIndex={tabIndex}
      >
        {content}
      </button>
    );
  }

  const newTab = linkConfig?.target === '_blank';
  return (
    <a
      ref={(el) => {
        elementRef.current = el;
      }}
      className={LINK_CELL_CLASS}
      href={href}
      target={newTab ? '_blank' : undefined}
      rel={newTab ? 'noopener noreferrer' : undefined}
      // Browsers drag links natively, which swallows a drag that starts on the link and breaks
      // AG Grid cell range selection (and so charting). Keep the drag for the grid.
      draggable={false}
      onClick={onClick ? handleClick : undefined}
      tabIndex={tabIndex}
    >
      {renderContent ? content : label || href}
      {newTab && <span className="lp-datagrid-sr-only"> {linkConfig?.newTabLabel ?? '(opens in new tab)'}</span>}
    </a>
  );
}
