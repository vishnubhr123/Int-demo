import React, { useCallback, useMemo } from 'react';
import type { ICellRendererParams } from 'ag-grid-community';
import { PopoverDropdownMenu } from '../../PopoverDropdownMenu';
import type { PopoverDropdownMenuEntry, PopoverDropdownMenuItem } from '../../PopoverDropdownMenu';
import type { DataGridRowAction, DataGridRowActionsConfig } from '../types';

/**
 * Params handed to the internal row-actions renderer through AG Grid's
 * `cellRendererParams`. Carries the consumer's `rowActions` config so a single
 * registered renderer serves every grid instance.
 */
export interface RowActionsCellRendererParams<TData = unknown> extends ICellRendererParams<TData> {
  lpRowActions: DataGridRowActionsConfig<TData>;
  /**
   * Height (px) of the ⋮ trigger box, computed by the DataGrid from the active
   * density so the active box's borders are not clipped by a short row. Passed
   * here (not read from `node.rowHeight`) because AG Grid resizes rows on a
   * density change WITHOUT re-rendering React cell renderers — so a value read
   * from `node` would be stale. The DataGrid rebuilds `cellRendererParams` when
   * density changes, which forces this cell to re-render with the fresh height.
   */
  lpTriggerHeight?: number;
}

/** Stable name the actions column references via `cellRenderer`. */
export const ROW_ACTIONS_RENDERER_NAME = 'lpRowActions';

/**
 * Internal cell renderer for the opt-in pinned row-actions menu (FR-08).
 *
 * Renders the shared {@link PopoverDropdownMenu} (3-dot overflow trigger) and maps the
 * consumer's {@link DataGridRowAction} items onto it for the current row:
 *
 * - `hidden(row)` items are dropped.
 * - `disabled(row)` items render disabled.
 * - `getHref(row)` turns the item into a real anchor (native open-in-new-tab, etc.).
 * - `onSelect(row)` runs on activation for both anchor and button variants.
 *
 * Not registered by consumers — the DataGrid wires it in automatically when the
 * `rowActions` prop is set.
 */
function RowActionsCellRendererInner<TData>(params: Readonly<RowActionsCellRendererParams<TData>>) {
  const { data, lpRowActions, lpTriggerHeight } = params;
  const { items, align = 'bottom-end', ariaLabel = 'Row actions', getRowLabel, itemHeight } = lpRowActions;

  // Resolve per-row item state (hidden/disabled/href) from the row's data.
  // `data` can be undefined for pinned/loading rows — render nothing then.
  const resolved = useMemo<{ entries: PopoverDropdownMenuEntry[]; actionById: Map<string, DataGridRowAction<TData>> }>(() => {
    const actionById = new Map<string, DataGridRowAction<TData>>();
    if (data == null) return { entries: [], actionById };

    const entries: PopoverDropdownMenuEntry[] = [];
    for (const action of items) {
      if (action.hidden?.(data)) continue;
      actionById.set(action.id, action);
      const href = action.getHref?.(data);
      const item: PopoverDropdownMenuItem = {
        id: action.id,
        label: action.label,
        icon: action.icon,
        destructive: action.destructive,
        disabled: action.disabled?.(data) ?? false,
        ...(href ? { href, target: action.hrefTarget } : {}),
      };
      entries.push(item);
    }
    return { entries, actionById };
  }, [data, items]);

  const handleSelect = useCallback(
    (actionId: string) => {
      if (data == null) return;
      const action = resolved.actionById.get(actionId);
      action?.onSelect?.(data);
    },
    [data, resolved],
  );

  // No row data, or every item hidden for this row — render an empty cell.
  if (data == null || resolved.entries.length === 0) return null;

  const rowLabel = getRowLabel?.(data);
  const triggerAriaLabel = rowLabel ? `${ariaLabel} for ${rowLabel}` : ariaLabel;

  return (
    <div className="lp-datagrid-row-actions-cell">
      <PopoverDropdownMenu
        items={resolved.entries}
        onSelect={handleSelect}
        ariaLabel={triggerAriaLabel}
        align={align}
        itemHeight={itemHeight}
        // Anchor the menu's vertical gap to the grid ROW (its height tracks
        // density) rather than the fixed-size ⋮ trigger box, so the 3px gap
        // looks identical at dense / standard / comfortable. See PopoverDropdownMenu
        // `verticalAnchorSelector`.
        verticalAnchorSelector=".ag-row"
        // Fit the active box HEIGHT to the row so its top/bottom borders are not
        // clipped at tighter densities. Supplied by the DataGrid from the active
        // density (reactive); see PopoverDropdownMenu `triggerHeight`.
        triggerHeight={lpTriggerHeight}
        portal
      />
    </div>
  );
}

export const RowActionsCellRenderer = React.memo(RowActionsCellRendererInner) as typeof RowActionsCellRendererInner;
