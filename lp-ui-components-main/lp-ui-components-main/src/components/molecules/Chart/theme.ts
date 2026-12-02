/**
 * LP Chart theme — maps Convergence design-system tokens into an ag-charts theme.
 *
 * ag-charts does not read CSS custom properties, so the `--lp-*` tokens must be
 * resolved to concrete values here and passed via the chart `theme` option. This
 * keeps charts visually consistent with the rest of the component library instead
 * of rendering in ag-charts' out-of-the-box palette.
 *
 * Values are sourced from `src/tokens.ts` (COLOR / FONT_FAMILY), which in turn
 * mirror `design-system/tokens/convergence.tokens.json`.
 *
 * @since 0.3.0
 */
import { COLOR, FONT_FAMILY } from '../../../tokens';

/**
 * Categorical fill palette used for series (bars, slices, lines).
 * Ordered brand-first, then supporting status/accent hues, so the most common
 * single- and dual-series charts read as on-brand.
 * @since 0.3.0
 */
export const LP_CHART_PALETTE_FILLS: string[] = [
  COLOR.primary, // #005390 brand
  COLOR.controlSelected, // #23890b green
  COLOR.caution, // #f79352 orange
  COLOR.warning, // #b54708 amber
  COLOR.danger, // #b42318 red
  COLOR.primaryHover, // #032843 deep navy
  COLOR.textMuted, // #525b75 slate
  COLOR.success, // #0f7b4f teal-green
];

/**
 * Slightly darker strokes than fills for crisp edges on bars/slices.
 * ag-charts applies these as the outline color per series.
 * @since 0.3.0
 */
export const LP_CHART_PALETTE_STROKES: string[] = [
  COLOR.primaryHover,
  '#0b6b08',
  '#c46f2f',
  '#8a3606',
  '#8e1300',
  '#021d31',
  COLOR.text,
  '#0a5c3b',
];

/**
 * The ag-charts theme object derived from Convergence tokens.
 *
 * Passed as the base `theme` on every chart. A consumer-supplied `theme` in the
 * config is merged on top (consumer overrides win) — see `_buildAgChartOptions`.
 *
 * The shape is intentionally typed loosely (`Record<string, unknown>`) because
 * ag-charts' `AgChartTheme` overrides type is broad and version-sensitive; the
 * values below are validated against ag-charts-community v14.
 *
 * @since 0.3.0
 */
export const LP_CHART_THEME: Record<string, unknown> = {
  palette: {
    fills: LP_CHART_PALETTE_FILLS,
    strokes: LP_CHART_PALETTE_STROKES,
  },
  overrides: {
    common: {
      title: {
        color: COLOR.text,
        fontFamily: FONT_FAMILY,
        fontSize: 16,
        fontWeight: 700,
      },
      subtitle: {
        color: COLOR.textMuted,
        fontFamily: FONT_FAMILY,
        fontSize: 13,
      },
      legend: {
        item: {
          label: {
            color: COLOR.text,
            fontFamily: FONT_FAMILY,
            fontSize: 12,
          },
        },
      },
      axes: {
        category: {
          label: { color: COLOR.textMuted, fontFamily: FONT_FAMILY, fontSize: 12 },
          title: { color: COLOR.text, fontFamily: FONT_FAMILY, fontSize: 12 },
          line: { stroke: COLOR.border },
          gridLine: { style: [{ stroke: COLOR.border }] },
        },
        number: {
          label: { color: COLOR.textMuted, fontFamily: FONT_FAMILY, fontSize: 12 },
          title: { color: COLOR.text, fontFamily: FONT_FAMILY, fontSize: 12 },
          line: { stroke: COLOR.border },
          gridLine: { style: [{ stroke: COLOR.border }] },
        },
      },
    },
  },
};
