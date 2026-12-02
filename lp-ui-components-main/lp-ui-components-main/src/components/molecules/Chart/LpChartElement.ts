import {
  AgCharts,
  AgChartsCommunityModule,
} from 'ag-charts-community';
import type { AgChartOptions, AgChartInstance } from 'ag-charts-community';
import type { LpChartConfig, LpChartClickEvent } from './types';
import { LP_CHART_THEME } from './theme';

/**
 * `<lp-chart>` – Web Component (Custom Element) wrapper for ag-charts-community.
 *
 * Pure vanilla JS — no React dependency. ag-charts renders directly into a
 * DOM container, making this lighter than the DataGrid web component.
 *
 * ## Usage in plain HTML:
 * ```html
 * <lp-chart id="myChart"></lp-chart>
 * <script>
 *   document.getElementById('myChart').config = {
 *     type: 'bar',
 *     data: [
 *       { category: 'A', value: 10 },
 *       { category: 'B', value: 20 },
 *     ],
 *     series: [{ type: 'bar', xKey: 'category', yKey: 'value' }],
 *   };
 * </script>
 * ```
 *
 * ## JS Properties:
 * | Property | Type            | Description                         |
 * |----------|-----------------|-------------------------------------|
 * | `config` | `LpChartConfig` | Full chart config (destroys & recreates chart) |
 * | `data`   | `unknown[]`     | Update data only (efficient update)  |
 *
 * ## HTML Attributes:
 * | Attribute | Type   | Description                    |
 * |-----------|--------|--------------------------------|
 * | `height`  | number | Chart height in px (default: 300) |
 * | `width`   | string | Chart width CSS value (default: '100%') |
 * | `type`    | string | Chart type: bar, pie, line     |
 *
 * ## Events (dispatched as CustomEvents):
 * | Event           | Detail                              |
 * |-----------------|-------------------------------------|
 * | `chart-click`   | `{ datum, seriesId }`               |
 *
 * @since 0.3.0
 */
export class LpChartElement extends HTMLElement {
  private static _modulesRegistered = false;
  private _chart: AgChartInstance | null = null;
  private _config: LpChartConfig = { type: 'bar', data: [], series: [] };
  private _mounted = false;
  private _container: HTMLDivElement | null = null;
  private _userOnClick?: (event: LpChartClickEvent) => void;
  private _resizeObserver: ResizeObserver | null = null;

  static get observedAttributes() {
    return ['height', 'width', 'type'];
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  connectedCallback() {
    this._mounted = true;

    // Register ag-charts modules lazily on first mount
    if (!LpChartElement._modulesRegistered) {
      AgChartsCommunityModule.setup();
      LpChartElement._modulesRegistered = true;
    }

    // Inject scoped styles into shadow root
    const style = document.createElement('style');
    style.textContent = `
      :host {
        display: block;
        width: 100%;
      }
      .lp-chart-container {
        width: 100%;
        height: 100%;
      }
    `;
    this.shadowRoot!.appendChild(style);

    // Create render container
    this._container = document.createElement('div');
    this._container.className = 'lp-chart-container';
    this._container.style.width = this._config.width ?? '100%';
    this._container.style.height = `${this._config.height ?? 300}px`;
    this.shadowRoot!.appendChild(this._container);

    // Observe resize for responsive behavior
    this._resizeObserver = new ResizeObserver(() => {
      if (this._chart && this._mounted && this._container) {
        const width = this._container.clientWidth;
        const height = this._container.clientHeight;
        if (width > 0 && height > 0) {
          // updateDelta returns a Promise; a resize applied after the chart has
          // been destroyed (rapid mount/unmount) can reject. Swallow it here —
          // a failed resize is non-fatal and must not surface as an unhandled
          // rejection.
          void Promise.resolve(this._chart.updateDelta({ width, height })).catch(
            () => undefined,
          );
        }
      }
    });
    this._resizeObserver.observe(this._container);

    this._createChart();
  }

  disconnectedCallback() {
    this._mounted = false;
    this._destroyChart();
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
  }

  attributeChangedCallback(name: string, _oldValue: string | null, newValue: string | null) {
    if (!this._mounted) return;

    switch (name) {
      case 'height': {
        const h = newValue ? Number(newValue) : 300;
        if (!Number.isNaN(h)) {
          this._config = { ...this._config, height: h };
          if (this._container) {
            this._container.style.height = `${h}px`;
          }
        }
        break;
      }
      case 'width': {
        this._config = { ...this._config, width: newValue ?? '100%' };
        if (this._container) {
          this._container.style.width = newValue ?? '100%';
        }
        break;
      }
      case 'type': {
        if (newValue === 'bar' || newValue === 'pie' || newValue === 'line') {
          this._config = { ...this._config, type: newValue };
          this._recreateChart();
        }
        break;
      }
    }
  }

  // ── Property setters / getters ──

  /** Full chart configuration. Destroys existing chart and creates a new one. */
  set config(value: LpChartConfig) {
    this._userOnClick = value.onClick;
    this._config = { ...value };
    if (this._container) {
      this._container.style.width = value.width ?? '100%';
      this._container.style.height = `${value.height ?? 300}px`;
    }
    this._recreateChart();
  }

  get config(): LpChartConfig {
    return this._config;
  }

  /**
   * Update data only (efficient — does not recreate the chart).
   *
   * Setting `data` before the element is connected to the DOM stores the value
   * on the config only; the chart is created from that stored data in
   * `connectedCallback`. This makes set-before-connect safe rather than a silent
   * no-op.
   */
  set data(value: unknown[]) {
    this._config = { ...this._config, data: value };

    // Not connected yet (no container) — value is retained on the config and
    // the chart is built on connect. Nothing more to do now.
    if (!this._mounted || !this._container) return;

    if (this._chart) {
      // updateDelta returns a Promise; guard against rejection so a stale update
      // never becomes an unhandled rejection.
      void Promise.resolve(
        this._chart.updateDelta({ data: value } as Partial<AgChartOptions>),
      ).catch(() => undefined);
    } else {
      this._createChart();
    }
  }

  get data(): unknown[] {
    return this._config.data;
  }

  // ── Private helpers ──

  private _destroyChart() {
    if (this._chart) {
      this._chart.destroy();
      this._chart = null;
    }
  }

  private _recreateChart() {
    if (!this._mounted || !this._container) return;
    this._destroyChart();
    this._createChart();
  }

  private _createChart() {
    if (!this._mounted || !this._container || this._config.data.length === 0) return;

    const options = this._buildAgChartOptions();
    this._chart = AgCharts.create(options);
  }

  private _buildAgChartOptions(): AgChartOptions {
    const { type, data, series, axes, title, subtitle, legend, direction, theme, tooltip } = this._config;

    // Build series with proper type and direction mapping
    const mappedSeries = series.map((s) => {
      const seriesEntry: Record<string, unknown> = { ...s };

      // Default series type to chart type
      if (!seriesEntry.type) {
        seriesEntry.type = type;
      }

      // Apply direction for bar charts
      if (seriesEntry.type === 'bar') {
        const dir = (s.direction ?? direction) ?? 'vertical';
        seriesEntry.direction = dir;
      }

      // Wire up the node click listener for click-to-filter. The component owns
      // series listeners, so this replaces any listeners field on the series.
      seriesEntry.listeners = {
        nodeClick: (event: { datum: unknown; seriesId?: string }) => {
          const detail: LpChartClickEvent = {
            datum: event.datum,
            seriesId: event.seriesId ?? '',
          };
          // Dispatch DOM event
          this.dispatchEvent(
            new CustomEvent('chart-click', { detail, bubbles: true, composed: true }),
          );
          // Call user callback
          this._userOnClick?.(detail);
        },
      };

      return seriesEntry;
    });

    // Build the options object
    const options: Record<string, unknown> = {
      container: this._container!,
      data,
      series: mappedSeries,
    };

    // Axes (only for cartesian charts: bar, line)
    if (type !== 'pie') {
      if (axes && axes.length > 0) {
        options.axes = axes;
      }
    }

    if (title) options.title = title;
    if (subtitle) options.subtitle = subtitle;
    if (legend) options.legend = legend;

    // Apply the Convergence design-system theme by default so charts match the
    // rest of the library. A consumer-supplied `theme` is merged on top so it
    // can override palette/overrides without losing the base tokens.
    options.theme = this._mergeTheme(theme);

    if (tooltip) options.tooltip = tooltip;

    // Set dimensions from container
    const width = this._container!.clientWidth;
    const height = this._container!.clientHeight;
    if (width > 0) options.width = width;
    if (height > 0) options.height = height;

    // AgChartOptions is a discriminated union across chart types (cartesian /
    // polar / etc.), so a dynamically-assembled Record cannot be assigned to it
    // structurally. The shape is validated by our own LpChartConfig types above
    // (series/axes/theme are all typed at the config boundary); this cast only
    // bridges the builder's intermediate Record to the union at the API edge.
    return options as unknown as AgChartOptions;
  }

  /**
   * Merge a consumer-supplied theme onto the base LP theme.
   *
   * Merge is shallow at the `palette` / `overrides` level: a consumer that
   * supplies `palette` replaces the LP palette; a consumer that supplies
   * `overrides` replaces the LP overrides. Anything the consumer omits falls
   * back to the LP token defaults.
   */
  private _mergeTheme(consumerTheme?: object): Record<string, unknown> {
    if (!consumerTheme) return LP_CHART_THEME;
    return { ...LP_CHART_THEME, ...(consumerTheme as Record<string, unknown>) };
  }
}

/**
 * Register the `<lp-chart>` custom element.
 * Call once in your application entry point.
 *
 * @param tagName - Custom element tag name (default: 'lp-chart')
 * @since 0.3.0
 */
export function registerChartElement(tagName = 'lp-chart') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LpChartElement);
  }
}
