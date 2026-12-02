/**
 * Chart download filename (FR-13.8, QA follow-up).
 *
 * AG Grid's built-in "Download Chart" names the file after the chart title, which for an
 * untitled grid chart is just `chart.png`. When a grid supplies a `downloadFileName` prefix,
 * the download is renamed to `${prefix}-${chartType}` (e.g. `facilities-stackedBar`,
 * `orders-pie`) so the saved file reflects both the grid and the selected chart type.
 *
 * The filename is composed by a pure function (`buildChartDownloadFileName`) so it is
 * trivially unit-testable; `buildChartMenuItems` wires the AG Grid API calls.
 *
 * @internal
 */
import type { DefaultChartMenuItem, GetChartMenuItems, GridApi, MenuItemDef } from 'ag-grid-community';

/** The default AG Grid chart-menu item id for the download action. */
const CHART_DOWNLOAD_ITEM = 'chartDownload';

/** Visible label for the download item (matches AG Grid's own "Download Chart"). */
export const CHART_DOWNLOAD_LABEL = 'Download Chart';

/**
 * Builds the download filename from a grid-supplied prefix and the live chart type, e.g.
 * `('facilities', 'stackedBar')` → `facilities-stackedBar`. The chart type is used verbatim
 * (AG Grid's canonical id, e.g. `groupedBar`, `stackedBar`, `pie`, `donut`), so the file name
 * reflects the exact selected type. Returns just the prefix when the chart type is unavailable.
 *
 * No extension is added: AG Grid appends it from the download `fileFormat` (`.png` by default).
 */
export function buildChartDownloadFileName(prefix: string, chartType?: string | null): string {
  const cleanPrefix = prefix.trim();
  if (!chartType) return cleanPrefix;
  return `${cleanPrefix}-${chartType}`;
}

/** Resolves the live chart type for a chart id from the grid's current chart models. */
function resolveChartType(
  api: Pick<GridApi, 'getChartModels'>,
  chartId: string,
): string | null {
  const model = api.getChartModels()?.find((m) => m.chartId === chartId);
  return model?.chartType ?? null;
}

/**
 * A `chartMenuItems` callback that keeps AG Grid's default chart menu, but replaces the default
 * "Download Chart" action with one that downloads using the `${prefix}-${chartType}` filename.
 *
 * Only used when a grid supplies `downloadFileName`; otherwise AG Grid's default menu (and
 * default filename) is left untouched.
 */
export function buildChartMenuItems<TData = unknown>(prefix: string): GetChartMenuItems<TData> {
  return (params) => {
    const items: (DefaultChartMenuItem | MenuItemDef<TData>)[] = [...params.defaultItems];
    const downloadIndex = items.indexOf(CHART_DOWNLOAD_ITEM);
    if (downloadIndex === -1) return items;

    const customDownload: MenuItemDef<TData> = {
      name: CHART_DOWNLOAD_LABEL,
      icon: '<span class="ag-icon ag-icon-save" unselectable="on" role="presentation"></span>',
      action: () => {
        const chartType = resolveChartType(params.api, params.chartId);
        params.api.downloadChart({
          chartId: params.chartId,
          fileName: buildChartDownloadFileName(prefix, chartType),
        });
      },
    };

    // Swap the string item for our custom item in place, preserving menu order.
    items[downloadIndex] = customDownload;
    return items;
  };
}
