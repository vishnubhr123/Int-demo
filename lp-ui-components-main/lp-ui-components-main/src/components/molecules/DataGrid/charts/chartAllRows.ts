/**
 * "Chart All Rows" context-menu item (FR-08).
 *
 * The menu structure is built by a pure function (`buildChartAllRowsMenu`) so it can be
 * property-tested; `buildChartAllRowsItem` adds the AG Grid API calls.
 *
 * @internal
 */
import type { GridApi, MenuItemDef } from 'ag-grid-community';
import { CHART_GROUPS, CHART_GROUP_LABELS, CHART_TYPE_LABELS, type CanonicalChartType } from './chartTypes';

export const CHART_ALL_ROWS_LABEL = 'Chart All Rows';

/** One group of the Chart All Rows submenu. */
export interface ChartAllRowsMenuGroup {
  label: string;
  types: { id: CanonicalChartType; label: string }[];
}

/**
 * Groups and types for the submenu: same groups and order as Chart Range, allowed types only,
 * no empty groups (BR-52).
 */
export function buildChartAllRowsMenu(allowed: readonly CanonicalChartType[]): ChartAllRowsMenuGroup[] {
  const allowedSet = new Set<string>(allowed);
  const groups: ChartAllRowsMenuGroup[] = [];
  for (const key of Object.keys(CHART_GROUPS) as (keyof typeof CHART_GROUPS)[]) {
    const types = (CHART_GROUPS[key] as readonly CanonicalChartType[])
      .filter((id) => allowedSet.has(id))
      .map((id) => ({ id, label: CHART_TYPE_LABELS[id] }));
    if (types.length > 0) groups.push({ label: CHART_GROUP_LABELS[key], types });
  }
  return groups;
}

/**
 * Columns to chart: everything the grid displays except AG Grid's own generated columns
 * (selection checkbox, row numbers, auto-group), whose ids start with `ag-Grid-` (BR-54).
 */
export function getChartableColumnIds(api: Pick<GridApi, 'getAllDisplayedColumns'>): string[] {
  return api
    .getAllDisplayedColumns()
    .map((column) => column.getColId())
    .filter((id) => !id.startsWith('ag-Grid-'));
}

/** The menu item, wired to the grid. Built per right-click so `disabled` reflects current rows. */
export function buildChartAllRowsItem<TData>(
  api: Pick<GridApi<TData>, 'getAllDisplayedColumns' | 'getDisplayedRowCount' | 'createRangeChart'>,
  allowed: readonly CanonicalChartType[],
): MenuItemDef<TData> {
  const columns = getChartableColumnIds(api);
  return {
    name: CHART_ALL_ROWS_LABEL,
    icon: '<span class="ag-icon ag-icon-chart" unselectable="on" role="presentation"></span>',
    // BR-55
    disabled: api.getDisplayedRowCount() === 0 || columns.length === 0,
    subMenu: buildChartAllRowsMenu(allowed).map((group) => ({
      name: group.label,
      subMenu: group.types.map((type) => ({
        name: type.label,
        // BR-53: no row bounds → every displayed (filtered, sorted, loaded) row.
        action: () => {
          api.createRangeChart({ chartType: type.id, cellRange: { columns } });
        },
      })),
    })),
  };
}

export const CHART_RANGE_LABEL = 'Chart Range';

/**
 * LP "Chart Range" item, used only when a grid restricts its chart types.
 *
 * AG Grid's own Chart Range item is used when every chart type is allowed. When a restricted
 * `chartGroupsDef` is supplied, AG Grid 36 rebuilds its menu from a key lookup in which the Line
 * and Funnel groups share a key with their first chart type, so those groups lose their submenu
 * (only "Line" / "Funnel" remain). This item mirrors AG Grid's layout without that defect.
 */
export function buildChartRangeItem<TData>(
  api: Pick<GridApi<TData>, 'getCellRanges' | 'createRangeChart'>,
  allowed: readonly CanonicalChartType[],
): MenuItemDef<TData> {
  const ranges = api.getCellRanges() ?? [];
  const range = ranges[ranges.length - 1];
  const cellRange =
    range?.startRow && range.endRow
      ? {
          rowStartIndex: Math.min(range.startRow.rowIndex, range.endRow.rowIndex),
          rowEndIndex: Math.max(range.startRow.rowIndex, range.endRow.rowIndex),
          columns: range.columns.map((column) => column.getColId()),
        }
      : null;
  return {
    name: CHART_RANGE_LABEL,
    icon: '<span class="ag-icon ag-icon-chart" unselectable="on" role="presentation"></span>',
    disabled: cellRange === null,
    subMenu: buildChartAllRowsMenu(allowed).map((group) => ({
      name: group.label,
      subMenu: group.types.map((type) => ({
        name: type.label,
        action: () => {
          if (cellRange) api.createRangeChart({ chartType: type.id, cellRange });
        },
      })),
    })),
  };
}
