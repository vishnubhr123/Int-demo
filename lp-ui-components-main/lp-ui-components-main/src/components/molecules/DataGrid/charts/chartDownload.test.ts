import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import {
  buildChartDownloadFileName,
  buildChartMenuItems,
  CHART_DOWNLOAD_LABEL,
} from './chartDownload';
import type { DefaultChartMenuItem, GetChartMenuItemsParams, MenuItemDef } from 'ag-grid-community';

// ─── buildChartDownloadFileName ────────────────────────────────────────

describe('buildChartDownloadFileName', () => {
  it('joins the prefix and the chart type', () => {
    expect(buildChartDownloadFileName('facilities', 'stackedBar')).toBe('facilities-stackedBar');
    expect(buildChartDownloadFileName('orders', 'pie')).toBe('orders-pie');
  });

  it('trims surrounding whitespace on the prefix', () => {
    expect(buildChartDownloadFileName('  facilities  ', 'bar')).toBe('facilities-bar');
  });

  it('falls back to just the prefix when the chart type is missing', () => {
    expect(buildChartDownloadFileName('facilities', null)).toBe('facilities');
    expect(buildChartDownloadFileName('facilities', undefined)).toBe('facilities');
    expect(buildChartDownloadFileName('facilities', '')).toBe('facilities');
  });

  it('always starts with the prefix and ends with the chart type when present (property)', () => {
    // A realistic grid prefix: a non-empty slug of letters/digits/hyphen/underscore.
    const arbPrefix = fc
      .stringMatching(/^[a-zA-Z0-9_-]+$/)
      .filter((s) => s.trim().length > 0);
    fc.assert(
      fc.property(
        arbPrefix,
        fc.constantFrom('bar', 'groupedBar', 'stackedBar', 'normalizedBar', 'pie', 'donut', 'heatmap'),
        (prefix, chartType) => {
          const name = buildChartDownloadFileName(prefix, chartType);
          expect(name.startsWith(prefix.trim())).toBe(true);
          expect(name.endsWith(`-${chartType}`)).toBe(true);
          // No file extension is added here (AG Grid appends it).
          expect(name.includes('.')).toBe(false);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ─── buildChartMenuItems ───────────────────────────────────────────────

function makeParams(
  defaultItems: DefaultChartMenuItem[],
  chartId: string,
  models: { chartId: string; chartType: string }[],
): GetChartMenuItemsParams {
  return {
    defaultItems,
    chartId,
    api: {
      getChartModels: () => models,
      downloadChart: vi.fn(),
    },
  } as unknown as GetChartMenuItemsParams;
}

describe('buildChartMenuItems', () => {
  const DEFAULTS: DefaultChartMenuItem[] = [
    'chartEdit',
    'chartAdvancedSettings',
    'chartUnlink',
    'chartDownload',
  ];

  it('replaces the default download item in place, preserving order and other items', () => {
    const items = buildChartMenuItems('facilities')(
      makeParams(DEFAULTS, 'c1', [{ chartId: 'c1', chartType: 'bar' }]),
    ) as (DefaultChartMenuItem | MenuItemDef)[];

    expect(items).toHaveLength(DEFAULTS.length);
    // Non-download items are untouched and keep their positions.
    expect(items[0]).toBe('chartEdit');
    expect(items[1]).toBe('chartAdvancedSettings');
    expect(items[2]).toBe('chartUnlink');
    // The download item is now a custom object, at the same index.
    const download = items[3] as MenuItemDef;
    expect(typeof download).toBe('object');
    expect(download.name).toBe(CHART_DOWNLOAD_LABEL);
  });

  it('downloads with the ${prefix}-${chartType} filename for the current chart', () => {
    const downloadChart = vi.fn();
    const params = {
      defaultItems: DEFAULTS,
      chartId: 'c1',
      api: {
        getChartModels: () => [
          { chartId: 'other', chartType: 'pie' },
          { chartId: 'c1', chartType: 'stackedBar' },
        ],
        downloadChart,
      },
    } as unknown as GetChartMenuItemsParams;

    const items = buildChartMenuItems('facilities')(params) as (DefaultChartMenuItem | MenuItemDef)[];
    const download = items[3] as MenuItemDef;
    download.action?.({} as never);

    expect(downloadChart).toHaveBeenCalledWith({
      chartId: 'c1',
      fileName: 'facilities-stackedBar',
    });
  });

  it('falls back to the prefix alone when the chart type cannot be resolved', () => {
    const downloadChart = vi.fn();
    const params = {
      defaultItems: DEFAULTS,
      chartId: 'missing',
      api: { getChartModels: () => [], downloadChart },
    } as unknown as GetChartMenuItemsParams;

    const items = buildChartMenuItems('orders')(params) as (DefaultChartMenuItem | MenuItemDef)[];
    (items[3] as MenuItemDef).action?.({} as never);

    expect(downloadChart).toHaveBeenCalledWith({ chartId: 'missing', fileName: 'orders' });
  });

  it('leaves the menu unchanged when there is no download item', () => {
    const noDownload: DefaultChartMenuItem[] = ['chartEdit', 'chartUnlink'];
    const items = buildChartMenuItems('facilities')(makeParams(noDownload, 'c1', []));
    expect(items).toEqual(noDownload);
  });
});
