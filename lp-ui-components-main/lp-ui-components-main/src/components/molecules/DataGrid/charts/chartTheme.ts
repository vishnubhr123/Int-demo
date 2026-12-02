/**
 * LP chart theme for DataGrid Integrated Charts (FR-13, BR-65).
 *
 * Reuses the palette and text/axis overrides already defined for the standalone `<lp-chart>`
 * (`Chart/theme.ts`, which depends only on design tokens), so grid charts and standalone charts
 * look the same.
 *
 * Grid charts also get category label rules (GRID-209), because AG Grid charts read raw cell
 * values instead of the grid's formatted text:
 * - ISO dates are shown in the grid's date format (`charts.dateFormat`, default `MM/DD/YYYY`);
 * - blank values are shown as `-`, and pie / donut charts keep rows with a blank label
 *   (AG Charts drops them by default, so a slice went missing).
 * The standalone `<lp-chart>` theme is not changed.
 *
 * @internal
 */
import type { CustomChartThemes } from 'ag-grid-community';
import { LP_CHART_THEME } from '../../Chart/theme';
import { DEFAULT_CHART_DATE_FORMAT, formatChartCategory } from './chartLabels';

/** AG Charts theme type, taken through ag-grid-community so no undeclared package is imported. */
type AgChartTheme = CustomChartThemes[string];

/** Name the theme is registered under in `customChartThemes`. */
export const LP_GRID_CHART_THEME_NAME = 'lp';

type Overrides = Record<string, Record<string, unknown>>;

/** Pie / donut series overrides: keep blank-label rows and format their labels. */
function sliceSeriesOverrides(dateFormat: string) {
  return {
    series: {
      // AG Charts drops pie rows whose label is null unless this is set. Not in AG Charts' public
      // types; verified against ag-charts-community 14.0.2 (used by the grid via
      // ag-charts-enterprise) and 14.1.0. DataGridChartLabels.test.tsx fails if an upgrade drops it.
      allowNullKeys: true,
      // The callout label text is reused for the legend and the tooltip.
      calloutLabel: {
        formatter: (params: { value: unknown }) => formatChartCategory(params.value, dateFormat),
      },
    },
  };
}

/** Builds the grid chart theme for a date format. */
export function buildGridChartTheme(dateFormat: string = DEFAULT_CHART_DATE_FORMAT): AgChartTheme {
  const base = LP_CHART_THEME as { overrides?: Overrides } & Record<string, unknown>;
  const common = (base.overrides?.common ?? {}) as Record<string, unknown>;
  const axes = (common.axes ?? {}) as Record<string, Record<string, unknown>>;
  const categoryAxis = axes.category ?? {};
  const categoryLabel = (categoryAxis.label ?? {}) as Record<string, unknown>;

  return {
    baseTheme: 'ag-default',
    ...(base as Omit<AgChartTheme, 'baseTheme'>),
    overrides: {
      ...base.overrides,
      common: {
        ...common,
        axes: {
          ...axes,
          category: {
            ...categoryAxis,
            // Category axis labels and cartesian tooltip headings.
            label: {
              ...categoryLabel,
              formatter: (params: { value: unknown }) => formatChartCategory(params.value, dateFormat),
            },
          },
        },
      },
      pie: sliceSeriesOverrides(dateFormat),
      donut: sliceSeriesOverrides(dateFormat),
    },
  } as AgChartTheme;
}

/** Grid chart theme with the default date format. */
export const LP_GRID_CHART_THEME: AgChartTheme = buildGridChartTheme();
