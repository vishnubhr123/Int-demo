/**
 * FloatingFilterPanel - the non-modal "Filters" dialog that hosts AG Grid's New Filters Tool Panel.
 *
 * Ported from the design-system `GridFloatingToolPanel` (filter-list mode, with filter activity)
 * in `@propar-dave/ui-core` 6.1.1. AG Grid owns the mounted tool panel, its filters and their
 * state: the DataGrid mounts it into this panel's host with `api.openToolPanel(id, host)`. This
 * component owns only the surrounding shell and presentation:
 *
 * - a draggable dialog placed under the launcher, kept inside the viewport, closed with X or Escape;
 * - a "Search for filter..." catalogue search with an "N of M" count;
 * - an applied-filter dot on active rows, active rows listed first on each open;
 * - a per-row clear (X) on active or edited rows, which resets that one column.
 *
 * Deliberately NOT ported: the design-system header Apply and the cancel-on-close. The panel is
 * registered without global buttons, so every change applies immediately, exactly like the
 * column filters. Closing never discards anything.
 *
 * The DOM hooks below (`.ag-filter-card*`) target AG Grid's native markup and must be
 * revalidated whenever the pinned AG Grid version changes.
 *
 * @since 0.2.43
 */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GridApi, INewFiltersToolPanel } from 'ag-grid-community';
import { Icon } from '../../../atoms/Icon';
import { FLOATING_FILTER_PANEL_STYLES } from './floatingFilterPanel.styles';

/** Viewport-relative trigger geometry used for initial placement on each open. */
export interface FloatingFilterPanelAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FloatingFilterPanelProps {
  open: boolean;
  /** Stable id: names the dialog and is the target of the launcher's aria-controls. */
  id: string;
  /** Grid API of the grid whose filters are shown. */
  api: GridApi | null;
  /** Id of the registered New Filters Tool Panel. */
  toolPanelId: string;
  /** Receives the host element the DataGrid mounts the tool panel into. */
  hostRef: (host: HTMLDivElement | null) => void;
  anchor?: FloatingFilterPanelAnchor | null;
  title?: string;
  onClose: () => void;
}

type Position = { x: number; y: number };
type RowClearTarget = { colId: string; label: string; host: HTMLElement };

const VIEWPORT_GUTTER = 16;
const ROW_SELECTOR = '.ag-filter-card:not(.ag-filter-card-add)';
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

function constrain(position: Position, surface: HTMLElement): Position {
  if (typeof window === 'undefined') return position;
  const rect = surface.getBoundingClientRect();
  return {
    x: Math.min(
      Math.max(VIEWPORT_GUTTER, position.x),
      Math.max(VIEWPORT_GUTTER, window.innerWidth - rect.width - VIEWPORT_GUTTER),
    ),
    y: Math.min(
      Math.max(VIEWPORT_GUTTER, position.y),
      Math.max(VIEWPORT_GUTTER, window.innerHeight - rect.height - VIEWPORT_GUTTER),
    ),
  };
}

export const FloatingFilterPanel: React.FC<FloatingFilterPanelProps> = ({
  open,
  id,
  api,
  toolPanelId,
  hostRef: hostRefProp,
  anchor,
  title = 'Filters',
  onClose,
}) => {
  const surfaceRef = useRef<HTMLDialogElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number } | null>(null);
  const [position, setPosition] = useState<Position>({ x: VIEWPORT_GUTTER, y: 96 });
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState({ visible: 0, total: 0 });
  const [rowClearTargets, setRowClearTargets] = useState<RowClearTarget[]>([]);
  const titleId = `${id}-title`;
  const statusId = `${id}-search-status`;

  const setHost = useCallback(
    (host: HTMLDivElement | null) => {
      hostRef.current = host;
      hostRefProp(host);
    },
    [hostRefProp],
  );

  // The three theme wrappers around the mount point, outer to inner.
  const themeRootRefs = useRef<Array<HTMLDivElement | null>>([null, null, null]);
  const setThemeRoot = useCallback(
    (level: number) => (element: HTMLDivElement | null) => {
      themeRootRefs.current[level] = element;
    },
    [],
  );

  // Copy the grid's own theme wrapper classes (outer: inherit, middle: apply, inner: direction)
  // before AG Grid mounts the tool panel. Runs in a layout effect, which precedes the DataGrid's
  // openToolPanel effect.
  useBrowserLayoutEffect(() => {
    if (!open || !api || api.isDestroyed() || typeof api.getGridId !== 'function') return;
    const gridId = api.getGridId();
    const gridElement = Array.from(document.querySelectorAll<HTMLElement>('[grid-id]')).find(
      (element) => element.getAttribute('grid-id') === gridId,
    );
    const chain: HTMLElement[] = [];
    let node = gridElement?.closest<HTMLElement>('.ag-styled-root') ?? null;
    while (node && chain.length < 3) {
      chain.unshift(node);
      node = node.parentElement?.closest<HTMLElement>('.ag-styled-root') ?? null;
    }
    if (chain.length !== 3) return;
    chain.forEach((source, level) => {
      const target = themeRootRefs.current[level];
      if (target) target.className = source.className;
    });
  }, [open, api]);

  // Initial focus: the close button, unless focus is already inside this non-modal surface.
  useEffect(() => {
    if (!open) return undefined;
    const frame = requestAnimationFrame(() => {
      const surface = surfaceRef.current;
      if (surface && !surface.contains(surface.ownerDocument.activeElement)) {
        surface.querySelector<HTMLButtonElement>('.lp-datagrid-filter-panel__close')?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  // Escape closes, after nested controls (pickers, set filter search) had the chance to consume it.
  // A native listener is used because AG Grid mounts the tool panel through its own React tree.
  useEffect(() => {
    const surface = surfaceRef.current;
    if (!open || !surface) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    surface.addEventListener('keydown', onKeyDown);
    return () => surface.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Filter activity: applied-filter marker, applied rows first (fixed until reopening), and a
  // per-row clear for active or edited rows. Existing nodes are moved, never recreated, so no
  // filter instance is remounted and no in-progress edit is lost. Restored on close.
  useEffect(() => {
    const host = hostRef.current;
    if (!open || !host || !api || api.isDestroyed()) return undefined;
    const doc = host.ownerDocument;
    const appliedOnOpen = new Set(
      Object.entries(api.getFilterModel() ?? {})
        .filter(([, model]) => model != null)
        .map(([colId]) => colId),
    );
    const identities = new Map<
      HTMLElement,
      { colId: string; marker: HTMLElement; toggle: HTMLElement; clearHost: HTMLElement }
    >();
    let nativeOrder: string[] = [];
    let markerSequence = 0;

    const update = () => {
      if (api.isDestroyed()) return;
      const panel = api.getToolPanelInstance<INewFiltersToolPanel>(toolPanelId);
      const filters = panel?.getState?.()?.filters;
      const rows = Array.from(host.querySelectorAll<HTMLElement>(ROW_SELECTOR));
      if (!filters?.length || rows.length !== filters.length) return;
      const ids = filters.map(({ colId }) => colId);
      if (new Set(ids).size !== ids.length) return;
      rows.forEach((row, index) => {
        if (identities.has(row)) return;
        const rowTitle = row.querySelector('.ag-filter-card-title');
        const toggle = row.querySelector<HTMLElement>('.ag-filter-card-expand');
        if (!rowTitle || !toggle) return;
        const marker = doc.createElement('span');
        marker.className = 'lp-datagrid-filter-panel__active-filter';
        marker.id = `${id}-active-filter-${markerSequence++}`;
        marker.textContent = 'Active filter';
        marker.title = 'Active filter';
        marker.setAttribute('aria-hidden', 'true');
        rowTitle.before(marker);
        const clearHost = doc.createElement('span');
        clearHost.className = 'lp-datagrid-filter-panel__row-clear';
        clearHost.hidden = true;
        row.querySelector('.ag-filter-card-header')?.appendChild(clearHost);
        identities.set(row, { colId: ids[index], marker, toggle, clearHost });
      });
      if (rows.some((row) => !identities.has(row))) return;
      nativeOrder = ids;
      const model = api.getFilterModel() ?? {};
      for (const row of rows) {
        const { colId, marker, toggle, clearHost } = identities.get(row)!;
        const active = model[colId] != null;
        row.dataset.lpFilterActive = String(active);
        marker.hidden = !active;
        const descriptions = (toggle.getAttribute('aria-describedby') ?? '')
          .split(/\s+/)
          .filter((value) => value && value !== marker.id);
        if (active) descriptions.push(marker.id);
        if (descriptions.length) toggle.setAttribute('aria-describedby', descriptions.join(' '));
        else toggle.removeAttribute('aria-describedby');
        const editing = row.querySelector('.ag-filter-card-editing-icon:not(.ag-hidden)');
        const canClear = active || !!editing;
        if (!canClear && clearHost.contains(doc.activeElement)) toggle.focus({ preventScroll: true });
        clearHost.hidden = !canClear;
        row.dataset.lpRowClear = String(canClear);
      }
      const targets = rows.map((row) => {
        const { colId, clearHost } = identities.get(row)!;
        return { colId, label: row.querySelector('.ag-filter-card-title')?.textContent ?? colId, host: clearHost };
      });
      setRowClearTargets((previous) =>
        previous.length === targets.length &&
        previous.every(
          (t, i) => t.colId === targets[i].colId && t.host === targets[i].host && t.label === targets[i].label,
        )
          ? previous
          : targets,
      );
      const byId = new Map(rows.map((row) => [identities.get(row)!.colId, row]));
      const orderedIds = [...ids.filter((c) => appliedOnOpen.has(c)), ...ids.filter((c) => !appliedOnOpen.has(c))];
      const container = rows[0].parentElement;
      if (!container || rows.some((row) => row.parentElement !== container)) return;
      orderedIds.forEach((colId, index) => {
        const row = byId.get(colId);
        if (row && container.children[index] !== row) container.insertBefore(row, container.children[index] ?? null);
      });
    };

    update();
    const observer = new MutationObserver(update);
    observer.observe(host, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class'],
    });
    api.addEventListener('filterChanged', update);
    return () => {
      observer.disconnect();
      if (!api.isDestroyed()) api.removeEventListener('filterChanged', update);
      // Return native DOM order before AG Grid reuses the panel next time.
      const byId = new Map(Array.from(identities, ([row, value]) => [value.colId, row]));
      const container = identities.keys().next().value?.parentElement;
      nativeOrder.forEach((colId, index) => {
        const row = byId.get(colId);
        if (row && container && row.parentElement === container && container.children[index] !== row) {
          container.insertBefore(row, container.children[index] ?? null);
        }
      });
      identities.forEach(({ marker, toggle, clearHost }, row) => {
        marker.remove();
        clearHost.remove();
        delete row.dataset.lpFilterActive;
        delete row.dataset.lpRowClear;
        const descriptions = (toggle.getAttribute('aria-describedby') ?? '')
          .split(/\s+/)
          .filter((value) => value && value !== marker.id);
        if (descriptions.length) toggle.setAttribute('aria-describedby', descriptions.join(' '));
        else toggle.removeAttribute('aria-describedby');
      });
      setRowClearTargets([]);
    };
  }, [open, api, toolPanelId, id]);

  // Catalogue search: presentation only. Never changes the panel layout or remounts a filter.
  useEffect(() => {
    const host = hostRef.current;
    if (!open || !host) return undefined;
    const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const updateMatches = () => {
      const rows = Array.from(host.querySelectorAll<HTMLElement>(ROW_SELECTOR));
      let visible = 0;
      for (const row of rows) {
        const label = row.querySelector('.ag-filter-card-title')?.textContent?.toLocaleLowerCase() ?? '';
        const isMatch = terms.every((term) => label.includes(term));
        row.dataset.lpFilterMatch = String(isMatch);
        if (isMatch) visible += 1;
      }
      setMatches((previous) =>
        previous.visible === visible && previous.total === rows.length ? previous : { visible, total: rows.length },
      );
    };
    updateMatches();
    const observer = new MutationObserver(updateMatches);
    observer.observe(host, { childList: true, subtree: true, characterData: true });
    const container = host.querySelector('.ag-filter-panel-container');
    if (container) container.scrollTop = 0;
    return () => {
      observer.disconnect();
      host.querySelectorAll<HTMLElement>('[data-lp-filter-match]').forEach((row) => {
        delete row.dataset.lpFilterMatch;
      });
    };
  }, [open, query]);

  // Placement under the launcher on each open; kept inside the viewport on resize.
  useBrowserLayoutEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const surface = surfaceRef.current;
    if (!surface) return;
    const rect = surface.getBoundingClientRect();
    setPosition(
      constrain(
        anchor
          ? { x: anchor.x, y: anchor.y + anchor.height + 8 }
          : {
              x: window.innerWidth - rect.width - 24,
              y: Math.min(112, Math.max(VIEWPORT_GUTTER, window.innerHeight / 8)),
            },
        surface,
      ),
    );
  }, [anchor, open]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const surface = surfaceRef.current;
    const onResize = () => {
      if (surface) setPosition((current) => constrain(current, surface));
    };
    const resizeObserver = surface && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    if (surface) resizeObserver?.observe(surface);
    window.addEventListener('resize', onResize);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  // Drag by the header.
  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      const surface = surfaceRef.current;
      if (drag?.pointerId !== event.pointerId || !surface) return;
      setPosition(constrain({ x: event.clientX - drag.offsetX, y: event.clientY - drag.offsetY }, surface));
    };
    const onEnd = (event: PointerEvent) => {
      if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    return () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
  }, [open]);

  const onHeaderPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    const surface = surfaceRef.current;
    if (!surface) return;
    const rect = surface.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
    };
  };

  const focusFirstMatch = () => {
    hostRef.current
      ?.querySelector<HTMLButtonElement>('.ag-filter-card[data-lp-filter-match="true"] .ag-filter-card-expand')
      ?.focus();
  };

  if (!open || typeof document === 'undefined') return null;

  const noMatches = matches.visible === 0 && query.trim().length > 0;

  return createPortal(
    // Native non-modal <dialog open>: implicit dialog role, opened by attribute (never showModal).
    <dialog
      open
      ref={surfaceRef}
      id={id}
      className="lp-datagrid-filter-panel"
      aria-modal="false"
      aria-labelledby={titleId}
      tabIndex={-1}
      style={{ left: position.x, top: position.y }}
    >
      <style>{FLOATING_FILTER_PANEL_STYLES}</style>
      <header className="lp-datagrid-filter-panel__header" onPointerDown={onHeaderPointerDown}>
        <h4 className="lp-datagrid-filter-panel__title" id={titleId}>
          {title}
        </h4>
        <button type="button" className="lp-datagrid-filter-panel__close" aria-label="Close filters" onClick={onClose}>
          <Icon name="xmark" decorative />
        </button>
      </header>
      <div className="lp-datagrid-filter-panel__search">
        <Icon name="search" decorative className="lp-datagrid-filter-panel__search-icon" />
        <input
          ref={searchRef}
          type="search"
          aria-label="Search for filter"
          placeholder="Search for filter..."
          value={query}
          aria-describedby={statusId}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              focusFirstMatch();
            }
          }}
        />
        {query.length > 0 ? (
          <button
            type="button"
            className="lp-datagrid-filter-panel__search-clear"
            aria-label="Clear filter search"
            onClick={() => {
              setQuery('');
              searchRef.current?.focus();
            }}
          >
            Clear
          </button>
        ) : null}
        <output id={statusId} className="lp-datagrid-filter-panel__search-status">
          {`${matches.visible} of ${matches.total}`}
          <span className="lp-datagrid-filter-panel__visually-hidden">
            {noMatches ? ' filters. No matching filters. Try another name.' : ' filters'}
          </span>
        </output>
      </div>
      {/* AG Grid 36 themes through classes on three nested .ag-styled-root wrappers (it wraps the
          grid and every popup this way). The tool panel is mounted into the innermost one, which
          carries the grid's own theme classes, so its controls render exactly like the column
          filter popup (chevron select, inputs, list) instead of AG Grid's unthemed defaults. */}
      <div className="lp-datagrid-filter-panel__host ag-tool-panel-external">
        <div ref={setThemeRoot(0)} className="ag-styled-root">
          <div ref={setThemeRoot(1)} className="ag-styled-root">
            <div
              ref={(element) => {
                setThemeRoot(2)(element);
                setHost(element);
              }}
              className="ag-styled-root"
            />
          </div>
        </div>
      </div>
      {rowClearTargets.map(({ colId, label, host }) =>
        createPortal(
          <button
            type="button"
            aria-label={`Clear ${label} filter`}
            title={`Clear ${label} filter`}
            onClick={() => {
              // An empty colId would reset every column, so guard it.
              if (colId && api && !api.isDestroyed()) api.doFilterAction({ colId, action: 'reset' });
            }}
          >
            <Icon name="circle-xmark" decorative />
          </button>,
          host,
          colId,
        ),
      )}
    </dialog>,
    document.body,
  );
};

FloatingFilterPanel.displayName = 'LPDataGridFloatingFilterPanel';
