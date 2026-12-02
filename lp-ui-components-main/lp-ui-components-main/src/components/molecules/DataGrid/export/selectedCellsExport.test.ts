import { describe, expect, it, vi } from 'vitest';
import type { MenuItemDef } from 'ag-grid-community';
import { buildSelectedCellsExportItem, buildSelectedCellsParams, withSelectedCellsExport } from './selectedCellsExport';

const col = (id: string) => ({ getColId: () => id });
const range = (a: number, b: number, ids: string[]) => ({
  startRow: { rowIndex: a, rowPinned: undefined },
  endRow: { rowIndex: b, rowPinned: undefined },
  columns: ids.map(col),
});
const makeApi = (ranges: unknown[] = []) => ({
  getCellRanges: () => ranges,
  exportDataAsCsv: vi.fn(),
  exportDataAsExcel: vi.fn(),
});
const cell = (rowIndex: number, colId: string) =>
  ({ node: { rowIndex }, column: col(colId), value: 'v', formatValue: (v: unknown) => `fmt:${String(v)}` }) as never;

describe('buildSelectedCellsParams', () => {
  it('is null without a range', () => {
    expect(buildSelectedCellsParams(makeApi() as never)).toBeNull();
  });
  it('covers the rows and columns of a reversed range', () => {
    const p = buildSelectedCellsParams(makeApi([range(4, 2, ['a', 'b'])]) as never)!;
    expect(p.columnKeys).toEqual(['a', 'b']);
    expect(p.rowPositions?.map((r) => r.rowIndex)).toEqual([2, 3, 4]);
  });
  it('blanks cells in the bounding area but outside every range', () => {
    const p = buildSelectedCellsParams(makeApi([range(0, 0, ['a']), range(2, 2, ['b'])]) as never)!;
    const f = p.processCellCallback!;
    expect(f(cell(0, 'a'))).toBe('fmt:v');
    expect(f(cell(0, 'b'))).toBe('');
    expect(f(cell(2, 'a'))).toBe('');
    expect(f(cell(2, 'b'))).toBe('fmt:v');
  });
});

describe('export menu', () => {
  const sub = (m: MenuItemDef) => m.subMenu as MenuItemDef[];
  it('disables CSV and Excel without a range', () => {
    const items = sub(buildSelectedCellsExportItem(makeApi() as never));
    expect(items.map((i) => i.name)).toEqual(['CSV Export', 'Excel Export']);
    expect(items.map((i) => !!i.disabled)).toEqual([true, true]);
  });
  it('runs the matching export with the range params', () => {
    const api = makeApi([range(1, 1, ['a'])]);
    const items = sub(buildSelectedCellsExportItem(api as never));
    items[0].action!({} as never);
    items[1].action!({} as never);
    expect(api.exportDataAsCsv).toHaveBeenCalledOnce();
    expect(api.exportDataAsExcel).toHaveBeenCalledOnce();
    expect(api.exportDataAsCsv.mock.calls[0][0]).toMatchObject({ columnKeys: ['a'] });
  });
  it('swaps only the export entry, and falls back to the default layout', () => {
    const custom = withSelectedCellsExport(() => ['copy', 'export'])({ api: makeApi() as never });
    expect(custom[0]).toBe('copy');
    expect((custom[1] as MenuItemDef).name).toBe('Export');
    expect(withSelectedCellsExport(undefined)({ api: makeApi() as never })[0]).toBe('cut');
  });
});
