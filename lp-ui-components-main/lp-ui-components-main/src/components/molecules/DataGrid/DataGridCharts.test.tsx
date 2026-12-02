import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import type { GridApi } from 'ag-grid-community';
import { DataGrid } from './DataGrid';
import type { DataGridProps, LPColDef } from './types';

interface Row {
  region: string;
  beds: number;
}
const rows: Row[] = [
  { region: 'North', beds: 10 },
  { region: 'South', beds: 20 },
];
const cols: LPColDef<Row>[] = [
  { field: 'region', headerName: 'Region' },
  { field: 'beds', headerName: 'Beds' },
];

const FACILITIES = ['bar', 'stackedBar', 'normalizedBar', 'scatter', 'bubble', 'heatmap', 'pie', 'donut'] as const;

// All enterprise modules are registered globally now, so a grid is "charting" when its OPTIONS
// say so (enableCharts + cellSelection), not by which modules are registered.
function chartOptionsOf(api: GridApi) {
  return {
    enableCharts: api.getGridOption('enableCharts') === true,
    cellSelection: api.getGridOption('cellSelection') === true,
    customMenu: typeof api.getGridOption('getContextMenuItems') === 'function',
  };
}

type MenuEntry = string | { name: string };
interface MenuLeaf {
  name: string;
  action: () => void;
}
interface ChartAllRowsEntry {
  name: string;
  disabled?: boolean;
  subMenu: { name: string; subMenu: MenuLeaf[] }[];
}

/** The context menu the grid would show, with custom items reduced to their names. */
function menuOf(api: GridApi): string[] {
  const getItems = api.getGridOption('getContextMenuItems') as (p: { api: GridApi }) => MenuEntry[];
  return getItems({ api }).map((item) => (typeof item === 'string' ? item : item.name));
}

function chartAllRowsItemOf(api: GridApi): ChartAllRowsEntry {
  const getItems = api.getGridOption('getContextMenuItems') as (p: { api: GridApi }) => MenuEntry[];
  const item = getItems({ api }).find((i) => typeof i === 'object' && i.name === 'Chart All Rows');
  if (!item) throw new Error('Chart All Rows item not found');
  return item as ChartAllRowsEntry;
}

function statusPanelsOf(api: GridApi): string[] {
  return (api.getGridOption('statusBar')?.statusPanels ?? []).map((p) => String(p.statusPanel));
}

/** Renders a grid and resolves with the API it hands to `onGridReady`. */
async function renderGrid(props: Partial<DataGridProps<Row>> = {}) {
  const apis: GridApi[] = [];
  const onGridReady = vi.fn((api: unknown) => apis.push(api as GridApi));
  const element = (extra: Partial<DataGridProps<Row>> = {}) => (
    <DataGrid<Row> rowData={rows} columnDefs={cols} height={200} onGridReady={onGridReady} {...props} {...extra} />
  );
  const utils = render(element());
  await waitFor(() => expect(apis.length).toBeGreaterThan(0), WAIT);
  return {
    ...utils,
    apis,
    onGridReady,
    api: () => apis[apis.length - 1],
    rerenderWith: (extra: Partial<DataGridProps<Row>>) => utils.rerender(element(extra)),
  };
}

// Grid creation and the dynamic import are slow when the whole suite runs in parallel; the
// default 1 s `waitFor` timeout is a scheduling limit here, not a behaviour under test.
const WAIT = { timeout: 10_000 };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DataGrid charts — plain grids are unchanged (FR-01, FR-03, NFR-01)', () => {
  it('a grid without `charts` has no chart options or marker', async () => {
    const { api, container } = await renderGrid();
    expect(chartOptionsOf(api())).toEqual({ enableCharts: false, cellSelection: false, customMenu: false });
    expect(api().getGridOption('suppressCellFocus')).toBe(true);
    expect(api().getGridOption('enableCellTextSelection')).toBe(true);
    expect(container.querySelector('.lp-datagrid-container')?.hasAttribute('data-charts')).toBe(false);
  });
});

describe('DataGrid charts — chart grids (FR-01..FR-07)', () => {
  it('charts={true} turns on the chart grid options', async () => {
    const { api, container } = await renderGrid({ charts: true });
    expect(chartOptionsOf(api())).toEqual({ enableCharts: true, cellSelection: true, customMenu: true });
    expect(api().getGridOption('suppressCellFocus')).toBe(false);
    expect(api().getGridOption('enableCellTextSelection')).toBe(false);
    // Every type allowed → AG Grid's own menu and picker, untouched (all 12 groups, BR-12).
    expect(api().getGridOption('chartToolPanelsDef')).toBeUndefined();
    expect(container.querySelector('.lp-datagrid-container')?.getAttribute('data-charts')).toBe('on');
  });

  it('a chart grid and a plain grid on the same page keep separate options (FR-03)', async () => {
    const chart = await renderGrid({ charts: true });
    const plain = await renderGrid();
    expect(chartOptionsOf(chart.api()).enableCharts).toBe(true);
    expect(chartOptionsOf(plain.api())).toEqual({ enableCharts: false, cellSelection: false, customMenu: false });
  });

  it('chartTypes limits the chart groups (FR-02, Facilities set)', async () => {
    const { api } = await renderGrid({ charts: { chartTypes: [...FACILITIES] } });
    expect(api().getGridOption('chartToolPanelsDef')?.settingsPanel?.chartGroupsDef).toEqual({
      barGroup: ['bar', 'stackedBar', 'normalizedBar'],
      pieGroup: ['pie', 'donut'],
      scatterGroup: ['scatter', 'bubble'],
      specializedGroup: ['heatmap'],
    });
  });

  it('by default the menu is Copy, Copy with Headers, separator, Chart Range, Export (FR-07)', async () => {
    const { api } = await renderGrid({ charts: true });
    // Export is the selected-cells submenu (CSV / Excel of the selected ranges).
    expect(menuOf(api())).toEqual(['copy', 'copyWithHeaders', 'separator', 'chartRange', 'Export']);
  });

  it('chartAllRows: true adds Chart All Rows after Chart Range (FR-08)', async () => {
    const { api } = await renderGrid({ charts: { chartAllRows: true } });
    expect(menuOf(api())).toEqual(['copy', 'copyWithHeaders', 'separator', 'chartRange', 'Chart All Rows', 'Export']);
  });

  it('a restricted set uses the LP Chart Range item (BR-12)', async () => {
    const { api } = await renderGrid({ charts: { chartTypes: ['pie', 'bar'], chartAllRows: true } });
    expect(menuOf(api())).toEqual(['copy', 'copyWithHeaders', 'separator', 'Chart Range', 'Chart All Rows', 'Export']);
  });

  it('Chart All Rows charts every displayed row of the data columns, honouring filters (BR-53, FR-10)', async () => {
    const { api } = await renderGrid({ charts: { chartTypes: ['pie'], chartAllRows: true }, rowSelection: 'multiple' });
    const createRangeChart = vi.spyOn(api(), 'createRangeChart').mockReturnValue(undefined);
    await api().setColumnFilterModel('region', { filterType: 'text', type: 'equals', filter: 'North' });
    api().onFilterChanged();
    await waitFor(() => expect(api().getDisplayedRowCount()).toBe(1), WAIT);

    const item = chartAllRowsItemOf(api());
    expect(item.disabled).toBe(false);
    const pieGroup = item.subMenu[0];
    expect(pieGroup.name).toBe('Pie');
    pieGroup.subMenu[0].action();
    // No row bounds → AG Grid charts the displayed (filtered) rows. The selection column is excluded.
    expect(createRangeChart).toHaveBeenCalledWith({ chartType: 'pie', cellRange: { columns: ['region', 'beds'] } });
  });

  it('Chart All Rows is disabled when the grid shows no rows (BR-55)', async () => {
    const { api } = await renderGrid({ charts: { chartAllRows: true }, rowData: [] });
    expect(chartAllRowsItemOf(api()).disabled).toBe(true);
  });

  it('only the LP chart theme is offered (FR-13)', async () => {
    const { api } = await renderGrid({ charts: true });
    expect(api().getGridOption('chartThemes')).toEqual(['lp']);
    expect(Object.keys(api().getGridOption('customChartThemes') ?? {})).toEqual(['lp']);
  });

  it('gridOptions wins over chart defaults (FR-05)', async () => {
    const consumerMenu = () => ['copy' as const];
    const { api } = await renderGrid({
      charts: true,
      gridOptions: { getContextMenuItems: consumerMenu, enableCellTextSelection: true },
    });
    expect(api().getGridOption('getContextMenuItems')).toBe(consumerMenu);
    expect(api().getGridOption('enableCellTextSelection')).toBe(true);
  });

  it('warns in development when charts override an explicit prop (BR-11)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await renderGrid({ charts: true, suppressCellFocus: true });
    expect(warn.mock.calls.some((c) => String(c[0]).includes('`suppressCellFocus={true}` is ignored'))).toBe(true);
  });
});

describe('DataGrid charts — menu closes on a click outside <body> (BR-43)', () => {
  it('a mousedown on <html> hides the popup menu; other targets are left to AG Grid', async () => {
    const { api } = await renderGrid({ charts: true });
    const hide = vi.spyOn(api(), 'hidePopupMenu');
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(hide).not.toHaveBeenCalled();
    document.documentElement.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('plain grids add no document listener', async () => {
    const add = vi.spyOn(document, 'addEventListener');
    await renderGrid();
    expect(add.mock.calls.some(([type, , capture]) => type === 'mousedown' && capture === true)).toBe(false);
  });
});

describe('DataGrid charts — runtime changes (BR-30..BR-32)', () => {
  it('re-rendering with an equal inline config does not recreate the grid', async () => {
    const { onGridReady, rerenderWith, api } = await renderGrid({ charts: { chartTypes: ['pie', 'donut'] } });
    const first = api();
    rerenderWith({ charts: { chartTypes: ['donut', 'pie', 'pie'] } });
    await new Promise((r) => setTimeout(r, 50));
    expect(onGridReady).toHaveBeenCalledTimes(1);
    expect(api()).toBe(first);
  });

  it('changing the chart set recreates the grid and hands over the new API', async () => {
    const { onGridReady, rerenderWith, api } = await renderGrid({ charts: { chartTypes: ['pie'] } });
    const first = api();
    rerenderWith({ charts: { chartTypes: ['bar'] } });
    await waitFor(() => expect(onGridReady).toHaveBeenCalledTimes(2), WAIT);
    expect(api()).not.toBe(first);
    expect(api().getGridOption('chartToolPanelsDef')?.settingsPanel?.chartGroupsDef).toEqual({ barGroup: ['bar'] });
  });

  it('turning charts on after mount recreates the grid with charts', async () => {
    const { onGridReady, rerenderWith, api } = await renderGrid();
    expect(chartOptionsOf(api()).enableCharts).toBe(false);
    rerenderWith({ charts: true });
    await waitFor(() => expect(onGridReady).toHaveBeenCalledTimes(2), WAIT);
    expect(chartOptionsOf(api()).enableCharts).toBe(true);
  });
});

describe('DataGrid selection aggregation (FR-11)', () => {
  it('without charts: status bar + cell selection, no charts, menu with selected-cells Export', async () => {
    const { api, container } = await renderGrid({ selectionAggregation: true });

    expect(statusPanelsOf(api())).toEqual(['agAggregationComponent']);
    expect(api().getGridOption('cellSelection')).toBe(true);
    expect(api().getGridOption('suppressCellFocus')).toBe(false);
    expect(api().getGridOption('enableCellTextSelection')).toBe(false);
    expect(chartOptionsOf(api())).toEqual({ enableCharts: false, cellSelection: true, customMenu: true });
    expect(menuOf(api())).toEqual(['cut', 'copy', 'copyWithHeaders', 'copyWithGroupHeaders', 'paste', 'separator', 'Export']);
    const root = container.querySelector('.lp-datagrid-container');
    expect(root?.getAttribute('data-cell-selection')).toBe('on');
    expect(root?.hasAttribute('data-charts')).toBe(false);
  });

  it('with charts: both feature sets on the same grid', async () => {
    const { api } = await renderGrid({ charts: true, selectionAggregation: true });
    expect(statusPanelsOf(api())).toEqual(['agAggregationComponent']);
    expect(chartOptionsOf(api())).toEqual({ enableCharts: true, cellSelection: true, customMenu: true });
  });

  it('a consumer gridOptions.statusBar wins (BR-75)', async () => {
    const statusBar = { statusPanels: [{ statusPanel: 'agTotalRowCountComponent' }] };
    const { api } = await renderGrid({ selectionAggregation: true, gridOptions: { statusBar } });
    expect(statusPanelsOf(api())).toEqual(['agTotalRowCountComponent']);
  });

  it('toggling it recreates the grid (BR-80)', async () => {
    const { onGridReady, rerenderWith, api } = await renderGrid();
    expect(statusPanelsOf(api())).toEqual([]);
    rerenderWith({ selectionAggregation: true });
    await waitFor(() => expect(onGridReady).toHaveBeenCalledTimes(2), WAIT);
    expect(statusPanelsOf(api())).toEqual(['agAggregationComponent']);
  });

  it('a plain grid has no status bar', async () => {
    const { api } = await renderGrid();
    expect(statusPanelsOf(api())).toEqual([]);
  });
});

describe('DataGrid charts — invalid config (BR-05..BR-07)', () => {
  it('logs an error and renders a plain grid for a malformed `charts` value', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { api } = await renderGrid({ charts: 'yes' as unknown as boolean });
    expect(chartOptionsOf(api()).enableCharts).toBe(false);
    expect(error.mock.calls.some((c) => String(c[0]).includes('Invalid `charts` value'))).toBe(true);
  });

  it('logs an error and renders a plain grid when no chart type is valid', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { api } = await renderGrid({ charts: { chartTypes: [] } });
    expect(chartOptionsOf(api()).enableCharts).toBe(false);
    expect(error.mock.calls.some((c) => String(c[0]).includes('no valid chart type'))).toBe(true);
  });

  it('warns about unknown chart types and keeps the valid ones', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { api } = await renderGrid({
      charts: { chartTypes: ['pie', 'banana'] as unknown as ['pie'] },
    });
    expect(api().getGridOption('chartToolPanelsDef')?.settingsPanel?.chartGroupsDef).toEqual({ pieGroup: ['pie'] });
    expect(warn.mock.calls.some((c) => String(c[0]).includes('"banana"'))).toBe(true);
  });
});
