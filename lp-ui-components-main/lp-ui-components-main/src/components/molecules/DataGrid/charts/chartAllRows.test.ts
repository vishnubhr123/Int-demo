import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import {
  buildChartAllRowsMenu,
  buildChartAllRowsItem,
  buildChartRangeItem,
  getChartableColumnIds,
  CHART_ALL_ROWS_LABEL,
} from './chartAllRows';
import { ALLOWED_CHART_TYPES, CHART_GROUPS, CHART_GROUP_LABELS, CHART_TYPE_LABELS } from './chartTypes';
import { resolveChartOptions } from './resolveChartOptions';
import { arbChartsProp } from './chartTypes.arbitraries';

function fakeApi(columnIds: string[], rowCount: number) {
  return {
    getAllDisplayedColumns: () => columnIds.map((id) => ({ getColId: () => id })),
    getDisplayedRowCount: () => rowCount,
    createRangeChart: vi.fn(),
  } as unknown as Parameters<typeof buildChartAllRowsItem>[0] & { createRangeChart: ReturnType<typeof vi.fn> };
}

// ─── Example-based ─────────────────────────────────────────────────────

describe('chart labels', () => {
  it('every allowlisted chart type and group has a label', () => {
    for (const id of ALLOWED_CHART_TYPES) expect(CHART_TYPE_LABELS[id]).toBeTruthy();
    for (const key of Object.keys(CHART_GROUPS)) {
      expect(CHART_GROUP_LABELS[key as keyof typeof CHART_GROUP_LABELS]).toBeTruthy();
    }
  });
});

describe('buildChartAllRowsMenu', () => {
  it('mirrors the Chart Range groups for the Facilities set', () => {
    expect(
      buildChartAllRowsMenu(['bar', 'stackedBar', 'normalizedBar', 'pie', 'donut', 'scatter', 'bubble', 'heatmap']),
    ).toEqual([
      {
        label: 'Bar',
        types: [
          { id: 'bar', label: 'Grouped' },
          { id: 'stackedBar', label: 'Stacked' },
          { id: 'normalizedBar', label: '100% Stacked' },
        ],
      },
      { label: 'Pie', types: [{ id: 'pie', label: 'Pie' }, { id: 'donut', label: 'Donut' }] },
      { label: 'X Y (Scatter)', types: [{ id: 'scatter', label: 'Scatter' }, { id: 'bubble', label: 'Bubble' }] },
      { label: 'Specialized', types: [{ id: 'heatmap', label: 'Heatmap' }] },
    ]);
  });
});

describe('getChartableColumnIds (BR-54)', () => {
  it("excludes AG Grid's generated columns", () => {
    expect(getChartableColumnIds(fakeApi(['ag-Grid-SelectionColumn', 'region', 'ag-Grid-RowNumbersColumn', 'beds'], 1))).toEqual([
      'region',
      'beds',
    ]);
  });
});

describe('buildChartAllRowsItem', () => {
  it('charts every displayed row of the data columns (BR-53)', () => {
    const api = fakeApi(['ag-Grid-SelectionColumn', 'region', 'beds'], 5);
    const item = buildChartAllRowsItem(api, ['pie']);
    expect(item.name).toBe(CHART_ALL_ROWS_LABEL);
    expect(item.disabled).toBe(false);
    const pieGroup = item.subMenu![0] as { name: string; subMenu: { name: string; action: () => void }[] };
    expect(pieGroup.name).toBe('Pie');
    pieGroup.subMenu[0].action();
    expect(api.createRangeChart).toHaveBeenCalledWith({ chartType: 'pie', cellRange: { columns: ['region', 'beds'] } });
  });

  it('is disabled when no rows are displayed (BR-55)', () => {
    expect(buildChartAllRowsItem(fakeApi(['region'], 0), ['pie']).disabled).toBe(true);
  });

  it('LP Chart Range charts the latest selected range, normalising reversed rows', () => {
    const createRangeChart = vi.fn();
    const api = {
      getCellRanges: () => [
        {
          startRow: { rowIndex: 4 },
          endRow: { rowIndex: 1 },
          columns: [{ getColId: () => 'region' }, { getColId: () => 'beds' }],
        },
      ],
      createRangeChart,
    } as unknown as Parameters<typeof buildChartRangeItem>[0];
    const item = buildChartRangeItem(api, ['bar']);
    expect(item.disabled).toBe(false);
    const group = item.subMenu![0] as unknown as { subMenu: { action: () => void }[] };
    group.subMenu[0].action();
    expect(createRangeChart).toHaveBeenCalledWith({
      chartType: 'bar',
      cellRange: { rowStartIndex: 1, rowEndIndex: 4, columns: ['region', 'beds'] },
    });
  });

  it('LP Chart Range is disabled without a selection', () => {
    const api = { getCellRanges: () => [], createRangeChart: vi.fn() } as unknown as Parameters<
      typeof buildChartRangeItem
    >[0];
    expect(buildChartRangeItem(api, ['bar']).disabled).toBe(true);
  });

  it('is disabled when no data column is displayed (BR-55)', () => {
    expect(buildChartAllRowsItem(fakeApi(['ag-Grid-SelectionColumn'], 3), ['pie']).disabled).toBe(true);
  });
});

// ─── Property-based ────────────────────────────────────────────────────

const groupOrder = Object.keys(CHART_GROUPS).map((k) => CHART_GROUP_LABELS[k as keyof typeof CHART_GROUP_LABELS]);

describe('Chart All Rows — properties', () => {
  it('P7: flattening the submenu gives exactly the resolved chart types, in order (round-trip)', () => {
    fc.assert(
      fc.property(arbChartsProp, (charts) => {
        const r = resolveChartOptions(charts);
        if (r.status !== 'on') return;
        const flat = buildChartAllRowsMenu(r.chartTypes).flatMap((g) => g.types.map((t) => t.id));
        expect(flat).toEqual(r.chartTypes);
      }),
    );
  });

  it('P8: groups keep Chart Range order and none is empty', () => {
    fc.assert(
      fc.property(fc.subarray([...ALLOWED_CHART_TYPES]), (allowed) => {
        const menu = buildChartAllRowsMenu(allowed);
        expect(menu.every((g) => g.types.length > 0)).toBe(true);
        const positions = menu.map((g) => groupOrder.indexOf(g.label));
        expect([...positions].sort((a, b) => a - b)).toEqual(positions);
      }),
    );
  });

  it('P9: only chartAllRows: true adds the item (opt-in)', () => {
    fc.assert(
      fc.property(fc.oneof(fc.constant(true), fc.anything()), (flag) => {
        const r = resolveChartOptions({ chartAllRows: flag });
        if (r.status !== 'on') throw new Error('expected on');
        const items = r.gridOptions.getContextMenuItems({ api: fakeApi(['region'], 1) } as never);
        const hasItem = items.some((i) => typeof i === 'object' && i.name === CHART_ALL_ROWS_LABEL);
        expect(hasItem).toBe(flag === true);
      }),
    );
  });

  it('with every chart type allowed, Chart All Rows offers all 12 groups', () => {
    const r = resolveChartOptions({ chartAllRows: true });
    if (r.status !== 'on') throw new Error('expected on');
    expect(buildChartAllRowsMenu(r.chartTypes).map((g) => g.label)).toEqual(groupOrder);
    expect(groupOrder).toHaveLength(12);
  });
});
