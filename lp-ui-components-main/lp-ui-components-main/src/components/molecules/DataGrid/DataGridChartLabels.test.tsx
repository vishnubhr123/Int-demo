import { describe, it, expect, beforeAll, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import type { ChartRef, GridApi } from 'ag-grid-community';
import { DataGrid } from './DataGrid';
import type { LPColDef } from './types';

/** Canvas methods AG Charts calls on a `Path2D`; the stub only needs them to exist. */
const PATH_METHODS = ['addPath', 'closePath', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect'];

/** Measures text as 6px per character, which is all label layout needs here. */
function measureText(text: string) {
  const width = String(text).length * 6;
  return { width, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: width, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 };
}

/**
 * jsdom has no canvas, so this installs a 2D context that ignores drawing calls, plus stub
 * `Path2D` and `OffscreenCanvas`. Chart data processing and label text stay real.
 * Returns a function that restores the originals.
 */
function installCanvasStub(): () => void {
  const globals = globalThis as Record<string, unknown>;
  const originals = { getContext: HTMLCanvasElement.prototype.getContext, Path2D: globals.Path2D, OffscreenCanvas: globals.OffscreenCanvas };
  const ignore = () => undefined;
  const special: Record<string, unknown> = {
    measureText,
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    createLinearGradient: () => ({ addColorStop: ignore }),
    createRadialGradient: () => ({ addColorStop: ignore }),
    createPattern: () => ({ setTransform: ignore }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    getLineDash: () => [],
  };
  const store: Record<string | symbol, unknown> = {};
  const context = new Proxy(store, {
    get(target, prop) {
      if (typeof prop === 'string' && prop in special) return special[prop];
      return prop in target ? target[prop] : ignore;
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
  HTMLCanvasElement.prototype.getContext = (() => context) as unknown as HTMLCanvasElement['getContext'];
  globals.Path2D = class StubPath2D {
    constructor() {
      for (const name of PATH_METHODS) (this as Record<string, unknown>)[name] = ignore;
    }
  };
  globals.OffscreenCanvas = class StubOffscreenCanvas {
    getContext() {
      return context;
    }
  };
  return () => {
    HTMLCanvasElement.prototype.getContext = originals.getContext;
    globals.Path2D = originals.Path2D;
    globals.OffscreenCanvas = originals.OffscreenCanvas;
  };
}

/**
 * GRID-209 end to end: a real DataGrid creates a real AG Grid integrated chart (AG Charts
 * Enterprise, canvas stubbed). Checks what the chart shows for blank and date categories,
 * through the same path the app uses (customChartThemes, AG Grid's own data extraction).
 */
interface Row {
  facility: string | null;
  opened: string;
  beds: number;
}
const rows: Row[] = [
  { facility: 'North', opened: '2026-11-19', beds: 10 },
  { facility: 'South', opened: '2026-11-12', beds: 20 },
  { facility: null, opened: '2026-11-05', beds: 30 },
];
const cols: LPColDef<Row>[] = [
  { field: 'facility', headerName: 'Facility' },
  { field: 'opened', headerName: 'Opened' },
  { field: 'beds', headerName: 'Beds' },
];

type LegendSeries = { getLegendData: (type: string) => Array<{ label: { text: string } }> };

beforeAll(() => installCanvasStub());

async function pieLegend(categoryCol: keyof Row, charts: object = { chartTypes: ['pie'] }): Promise<string[]> {
  let api: GridApi | null = null;
  const container = document.createElement('div');
  document.body.append(container);
  render(
    <DataGrid<Row>
      rowData={rows}
      columnDefs={cols}
      height={300}
      charts={charts}
      onGridReady={(a) => {
        api = a as GridApi;
      }}
    />,
  );
  await waitFor(() => expect(api).toBeTruthy());
  const ref = api!.createRangeChart({
    chartType: 'pie',
    cellRange: { rowStartIndex: 0, rowEndIndex: rows.length - 1, columns: [categoryCol, 'beds'] },
    chartContainer: container,
  }) as ChartRef | undefined;
  expect(ref).toBeDefined();
  const chart = ref!.chart as unknown as { waitForUpdate: () => Promise<void>; chart: { series: LegendSeries[] } };
  await waitFor(async () => {
    await chart.waitForUpdate();
    expect(chart.chart.series.length).toBeGreaterThan(0);
  });
  const texts = chart.chart.series[0].getLegendData('category').map((item) => item.label.text);
  ref!.destroyChart();
  container.remove();
  return texts;
}

type CategoryAxis = { type: string; formatDatum: (...args: unknown[]) => string };

/** Creates a real bar chart and returns how its category axis labels each row's category. */
async function barCategoryLabels(categoryCol: keyof Row): Promise<string[]> {
  let api: GridApi | null = null;
  const container = document.createElement('div');
  document.body.append(container);
  render(
    <DataGrid<Row>
      rowData={rows}
      columnDefs={cols}
      height={300}
      charts={{ chartTypes: ['bar'] }}
      onGridReady={(a) => {
        api = a as GridApi;
      }}
    />,
  );
  await waitFor(() => expect(api).toBeTruthy());
  const ref = api!.createRangeChart({
    chartType: 'bar',
    cellRange: { rowStartIndex: 0, rowEndIndex: rows.length - 1, columns: [categoryCol, 'beds'] },
    chartContainer: container,
  }) as ChartRef | undefined;
  const chart = ref!.chart as unknown as {
    waitForUpdate: () => Promise<void>;
    getOptions: () => { data?: Array<Record<string, unknown>> };
    chart: { axes: unknown };
  };
  await chart.waitForUpdate();
  const axes = chart.chart.axes;
  const list = (Array.isArray(axes) ? axes : Object.values(axes as object)) as CategoryAxis[];
  const category = list.find((axis) => axis.type === 'category');
  expect(category).toBeDefined();
  // The categories exactly as AG Grid handed them to the chart (its own wrapper objects).
  const data = chart.getOptions().data ?? [];
  expect(data).toHaveLength(rows.length);
  const labels = data.map((datum) =>
    category!.formatDatum({}, datum[categoryCol], 'tooltip', undefined, undefined, datum, categoryCol),
  );
  ref!.destroyChart();
  container.remove();
  return labels;
}

describe('DataGrid charts — category labels (GRID-209)', () => {
  it('bar chart labels blanks "-" and dates in the grid format', async () => {
    expect(await barCategoryLabels('facility')).toEqual(['North', 'South', '-']);
    expect(await barCategoryLabels('opened')).toEqual(['11/19/2026', '11/12/2026', '11/05/2026']);
  });

  it('pie chart keeps the row with a blank label and shows it as "-"', async () => {
    expect(await pieLegend('facility')).toEqual(['North', 'South', '-']);
  });

  it('pie chart shows dates in the default grid format', async () => {
    expect(await pieLegend('opened')).toEqual(['11/19/2026', '11/12/2026', '11/05/2026']);
  });

  it('honours charts.dateFormat', async () => {
    const texts = await pieLegend('opened', { chartTypes: ['pie'], dateFormat: 'DD/MM/YYYY' });
    expect(texts).toEqual(['19/11/2026', '12/11/2026', '05/11/2026']);
  });

  it('does not log AG Charts option warnings for the LP theme', async () => {
    const warn = vi.spyOn(console, 'warn');
    await pieLegend('facility');
    const chartWarnings = warn.mock.calls.filter((args) => String(args[0]).includes('AG Charts'));
    warn.mockRestore();
    expect(chartWarnings).toEqual([]);
  });
});
