import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

/**
 * ag-charts-community renders to a real <canvas>, which jsdom does not implement.
 * We mock the module so the tests can verify the <lp-chart> element's own
 * behaviour — registration, the config/data setters, chart lifecycle calls, and
 * the chart-click DOM event — without exercising the canvas renderer.
 *
 * The mock captures the options passed to AgCharts.create() and exposes a spied
 * chart instance so tests can assert create/updateDelta/destroy calls and invoke
 * the wired nodeClick listener.
 */
// vi.mock is hoisted above imports, so the spies it references must be created
// inside vi.hoisted() (which is also hoisted) rather than as plain top-level
// consts.
const { chartInstance, createSpy, setupSpy } = vi.hoisted(() => {
  const instance = {
    updateDelta: vi.fn((_opts: Record<string, unknown>) => Promise.resolve()),
    destroy: vi.fn(),
  };
  return {
    chartInstance: instance,
    // Typed with an options param so `createSpy.mock.calls[i][0]` is the
    // captured chart options (not `never`) under strict type-checking.
    createSpy: vi.fn((_options: Record<string, unknown>) => instance),
    setupSpy: vi.fn(),
  };
});

vi.mock('ag-charts-community', () => ({
  AgCharts: { create: createSpy },
  AgChartsCommunityModule: { setup: setupSpy },
}));

// Import AFTER the mock is registered.
import { registerChartElement, LpChartElement } from './LpChartElement';
import type { LpChartConfig, LpChartClickEvent } from './types';

registerChartElement();

const barConfig: LpChartConfig = {
  type: 'bar',
  height: 300,
  data: [
    { month: 'Jan', revenue: 100 },
    { month: 'Feb', revenue: 200 },
  ],
  series: [{ type: 'bar', xKey: 'month', yKey: 'revenue' }],
};

/**
 * Mount an <lp-chart> in the document and return it. jsdom returns 0 for
 * clientWidth/clientHeight, and _createChart bails when data is empty — but a
 * populated config still calls AgCharts.create, which is what we assert on.
 */
function mountChart(): LpChartElement {
  const el = document.createElement('lp-chart') as LpChartElement;
  document.body.appendChild(el);
  return el;
}

describe('LpChartElement / <lp-chart>', () => {
  beforeEach(() => {
    createSpy.mockClear();
    chartInstance.updateDelta.mockClear();
    chartInstance.destroy.mockClear();
    chartInstance.updateDelta.mockImplementation(() => Promise.resolve());
    // Note: setupSpy is intentionally NOT cleared here. Module registration is
    // guarded by a static flag on LpChartElement, so setup() only runs on the
    // first mount across the whole suite. Clearing it per-test would make the
    // registration assertion order-dependent.
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  // ── Registration ──

  it('registers the <lp-chart> custom element', () => {
    expect(customElements.get('lp-chart')).toBe(LpChartElement);
  });

  it('creates an instance of LpChartElement when the tag is used', () => {
    const el = mountChart();
    expect(el).toBeInstanceOf(LpChartElement);
  });

  it('registers ag-charts modules (setup called on first mount in the suite)', () => {
    mountChart();
    // setup() is guarded by a static flag, so it runs once across the suite.
    // By the time any chart has mounted, it must have been called.
    expect(setupSpy).toHaveBeenCalled();
  });

  // ── config setter ──

  it('config setter creates the chart via AgCharts.create', () => {
    const el = mountChart();
    el.config = barConfig;
    expect(createSpy).toHaveBeenCalledTimes(1);
    const options = createSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(options.data).toEqual(barConfig.data);
    expect(Array.isArray(options.series)).toBe(true);
  });

  it('config setter destroys the previous chart before recreating', () => {
    const el = mountChart();
    el.config = barConfig;
    expect(createSpy).toHaveBeenCalledTimes(1);
    // Setting config again should tear down the first chart, then recreate.
    el.config = { ...barConfig, title: { text: 'Updated' } };
    expect(chartInstance.destroy).toHaveBeenCalledTimes(1);
    expect(createSpy).toHaveBeenCalledTimes(2);
  });

  it('config getter returns the last config set', () => {
    const el = mountChart();
    el.config = barConfig;
    expect(el.config.type).toBe('bar');
    expect(el.config.data).toHaveLength(2);
  });

  it('applies the LP design-system theme by default', () => {
    const el = mountChart();
    el.config = barConfig;
    const options = createSpy.mock.calls[0][0] as Record<string, unknown>;
    const theme = options.theme as Record<string, unknown>;
    expect(theme).toBeDefined();
    expect(theme.palette).toBeDefined();
  });

  it('merges a consumer theme on top of the LP base theme', () => {
    const el = mountChart();
    const customPalette = { fills: ['#111111'], strokes: ['#222222'] };
    el.config = { ...barConfig, theme: { palette: customPalette } as object };
    const options = createSpy.mock.calls[0][0] as Record<string, unknown>;
    const theme = options.theme as Record<string, unknown>;
    expect(theme.palette).toEqual(customPalette);
    // overrides from the base theme are preserved
    expect(theme.overrides).toBeDefined();
  });

  // ── data setter ──

  it('data setter updates an existing chart via updateDelta (no recreate)', () => {
    const el = mountChart();
    el.config = barConfig;
    expect(createSpy).toHaveBeenCalledTimes(1);

    const newData = [{ month: 'Mar', revenue: 300 }];
    el.data = newData;

    expect(createSpy).toHaveBeenCalledTimes(1); // not recreated
    expect(chartInstance.updateDelta).toHaveBeenCalledWith({ data: newData });
    expect(el.data).toEqual(newData);
  });

  it('data setter creates the chart if none exists yet (connected, config-less)', () => {
    const el = mountChart();
    // No config set, so no chart yet. Setting non-empty data should create one.
    el.data = [{ month: 'Jan', revenue: 100 }];
    expect(createSpy).toHaveBeenCalledTimes(1);
  });

  it('data setter is safe before the element is connected (no throw, retains value)', () => {
    const el = document.createElement('lp-chart') as LpChartElement;
    // Not appended to DOM — disconnected.
    expect(() => {
      el.data = [{ month: 'Jan', revenue: 100 }];
    }).not.toThrow();
    expect(createSpy).not.toHaveBeenCalled();
    expect(el.data).toEqual([{ month: 'Jan', revenue: 100 }]);
  });

  it('does not throw when updateDelta rejects (rejection is swallowed)', async () => {
    const el = mountChart();
    el.config = barConfig;
    chartInstance.updateDelta.mockImplementationOnce(() =>
      Promise.reject(new Error('stale update')),
    );
    expect(() => {
      el.data = [{ month: 'Mar', revenue: 300 }];
    }).not.toThrow();
    // Let the microtask queue flush so the rejection is handled.
    await Promise.resolve();
  });

  // ── chart-click event ──

  it('dispatches a chart-click CustomEvent when a series node is clicked', () => {
    const el = mountChart();
    el.config = barConfig;

    const options = createSpy.mock.calls[0][0] as Record<string, unknown>;
    const series = (options.series as Array<Record<string, unknown>>)[0];
    const listeners = series.listeners as {
      nodeClick: (e: { datum: unknown; seriesId?: string }) => void;
    };

    const handler = vi.fn();
    el.addEventListener('chart-click', handler as EventListener);

    const datum = { month: 'Jan', revenue: 100 };
    listeners.nodeClick({ datum, seriesId: 'series-1' });

    expect(handler).toHaveBeenCalledTimes(1);
    const evt = handler.mock.calls[0][0] as CustomEvent<LpChartClickEvent>;
    expect(evt.detail.datum).toEqual(datum);
    expect(evt.detail.seriesId).toBe('series-1');
  });

  it('invokes the config onClick callback when a series node is clicked', () => {
    const el = mountChart();
    const onClick = vi.fn();
    el.config = { ...barConfig, onClick };

    const options = createSpy.mock.calls[0][0] as Record<string, unknown>;
    const series = (options.series as Array<Record<string, unknown>>)[0];
    const listeners = series.listeners as {
      nodeClick: (e: { datum: unknown; seriesId?: string }) => void;
    };

    const datum = { month: 'Feb', revenue: 200 };
    listeners.nodeClick({ datum, seriesId: 'series-1' });

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0][0].datum).toEqual(datum);
  });

  // ── lifecycle ──

  it('destroys the chart when the element is disconnected', () => {
    const el = mountChart();
    el.config = barConfig;
    el.remove();
    expect(chartInstance.destroy).toHaveBeenCalled();
  });

  // ── series mapping ──

  it('defaults series type to the chart type when omitted', () => {
    const el = mountChart();
    el.config = {
      type: 'line',
      height: 300,
      data: [{ x: 1, y: 2 }],
      series: [{ xKey: 'x', yKey: 'y' }],
    };
    const options = createSpy.mock.calls[0][0] as Record<string, unknown>;
    const series = (options.series as Array<Record<string, unknown>>)[0];
    expect(series.type).toBe('line');
  });

  it('applies vertical bar direction by default for bar series', () => {
    const el = mountChart();
    el.config = barConfig;
    const options = createSpy.mock.calls[0][0] as Record<string, unknown>;
    const series = (options.series as Array<Record<string, unknown>>)[0];
    expect(series.direction).toBe('vertical');
  });
});
