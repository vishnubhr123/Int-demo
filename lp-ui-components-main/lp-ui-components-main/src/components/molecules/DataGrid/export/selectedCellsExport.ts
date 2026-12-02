/**
 * Context-menu Export for the selected cells.
 *
 * On grids with cell range selection (`charts` / `selectionAggregation`) the Export submenu holds
 * "CSV Export" and "Excel Export", each exporting only the cells inside the selected ranges. Cells
 * in the same rows but outside every range are written blank. Both items are disabled until a range
 * is selected.
 *
 * @internal
 */
import type { CsvExportParams, DefaultMenuItem, ExcelExportParams, GridApi, MenuItemDef } from 'ag-grid-community';

const DEFAULT_MENU: readonly DefaultMenuItem[] = [
  'cut',
  'copy',
  'copyWithHeaders',
  'copyWithGroupHeaders',
  'paste',
  'separator',
  'export',
];

const icon = (name: string) => `<span class="ag-icon ag-icon-${name}" unselectable="on" role="presentation"></span>`;

type ExportApi = Pick<GridApi, 'getCellRanges' | 'exportDataAsCsv' | 'exportDataAsExcel'>;

/** Export params limited to the current ranges, or `null` when no range is selected. */
export function buildSelectedCellsParams(api: Pick<GridApi, 'getCellRanges'>): (CsvExportParams & ExcelExportParams) | null {
  const ranges = (api.getCellRanges() ?? []).filter((r) => r.startRow && r.endRow && r.columns.length > 0);
  if (ranges.length === 0) return null;

  const bounds = ranges.map((r) => ({
    first: Math.min(r.startRow!.rowIndex, r.endRow!.rowIndex),
    last: Math.max(r.startRow!.rowIndex, r.endRow!.rowIndex),
    pinned: r.startRow!.rowPinned ?? null,
    colIds: new Set(r.columns.map((c) => c.getColId())),
  }));
  const rowPositions = [
    ...new Map(
      bounds.flatMap((b) =>
        Array.from({ length: b.last - b.first + 1 }, (_, i) => {
          const rowIndex = b.first + i;
          return [`${b.pinned}:${rowIndex}`, { rowIndex, rowPinned: b.pinned ?? undefined }] as const;
        }),
      ),
    ).values(),
  ];

  return {
    columnKeys: [...new Set(bounds.flatMap((b) => [...b.colIds]))],
    rowPositions,
    processCellCallback: (cell) => {
      const rowIndex = cell.node?.rowIndex;
      const colId = cell.column.getColId();
      const inRange = bounds.some(
        (b) =>
          rowIndex != null &&
          rowIndex >= b.first &&
          rowIndex <= b.last &&
          (cell.node?.rowPinned ?? null) === b.pinned &&
          b.colIds.has(colId),
      );
      return inRange ? cell.formatValue(cell.value) : '';
    },
  };
}

/** The Export submenu. Built per right-click so `disabled` reflects the current selection. */
export function buildSelectedCellsExportItem(api: ExportApi): MenuItemDef {
  const disabled = buildSelectedCellsParams(api) === null;
  return {
    name: 'Export',
    icon: icon('save'),
    subMenu: [
      {
        name: 'CSV Export',
        icon: icon('csv'),
        disabled,
        action: () => {
          const params = buildSelectedCellsParams(api);
          if (params) api.exportDataAsCsv(params);
        },
      },
      {
        name: 'Excel Export',
        icon: icon('excel'),
        disabled,
        action: () => {
          const params = buildSelectedCellsParams(api);
          if (params) api.exportDataAsExcel(params);
        },
      },
    ],
  };
}

/**
 * Wraps a context-menu builder so its `'export'` entry becomes the selected-cells submenu.
 * With no builder, AG Grid's default menu layout is used.
 */
export function withSelectedCellsExport(
  base: ((params: { api: GridApi }) => (DefaultMenuItem | MenuItemDef)[]) | undefined,
) {
  return (params: { api: GridApi }): (DefaultMenuItem | MenuItemDef)[] =>
    (base ? base(params) : [...DEFAULT_MENU]).map((item) =>
      item === 'export' ? buildSelectedCellsExportItem(params.api) : item,
    );
}
