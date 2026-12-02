import { themeQuartz } from 'ag-grid-community';
import { FONT_FAMILY } from '../../../tokens';

/**
 * Design-system density tiers for the DataGrid.
 * Row height, font size, header font size, and header height move together.
 *
 * Per Convergence design-system CSS, header font size is 1px SMALLER than cell font size
 * at each density tier to visually distinguish labels from data.
 *
 * | Tier           | Row | Cell Font | Header Font | Header Height |
 * |----------------|-----|-----------|-------------|---------------|
 * | comfortable    | 42  | 13        | 13          | 40            |
 * | standard       | 36  | 13        | 12          | 36            |
 * | compact        | 32  | 12        | 11          | 32            |
 * | ultra-compact  | 28  | 11        | 10          | 28            |
 *
 * @since 0.3.0
 */
export type DensityTier = 'comfortable' | 'standard' | 'compact' | 'ultra-compact';

export interface DensityConfig {
  rowHeight: number;
  fontSize: number;
  headerFontSize: number;
  headerHeight: number;
}

export const DENSITY_MAP: Record<DensityTier, DensityConfig> = {
  comfortable: { rowHeight: 42, fontSize: 13, headerFontSize: 13, headerHeight: 40 },
  standard: { rowHeight: 36, fontSize: 13, headerFontSize: 12, headerHeight: 36 },
  compact: { rowHeight: 32, fontSize: 12, headerFontSize: 11, headerHeight: 32 },
  'ultra-compact': { rowHeight: 28, fontSize: 11, headerFontSize: 10, headerHeight: 28 },
};

/**
 * Height (px) of the row-actions ⋮ trigger box per density. The box sits inside
 * the row and its active-state border must not be clipped by the row's
 * overflow:hidden, so the height is fitted to each density's row height
 * (browser-measured). Width stays fixed (39px) — only the height varies.
 *
 * @since 0.3.2
 */
export const ROW_ACTIONS_TRIGGER_HEIGHT: Record<DensityTier, number> = {
  // Each value sits just under its density's row height (DENSITY_MAP) so the box
  // is FULLY INSIDE the row with a tight ~1px clearance. A box taller than the
  // row cannot show its top/bottom borders — the row clips the overflow — so the
  // box must stay <= rowHeight for all four borders to render.
  'ultra-compact': 27, // row 28
  compact: 31, // row 32
  standard: 35, // row 36
  comfortable: 40, // row 42
};

/**
 * Selection checkbox column width per design-system doctrine (44px fixed).
 * @since 0.5.0
 */
export const SELECTION_COLUMN_WIDTH = 44;

/**
 * Design-system token values for the AG Grid theme.
 * Values sourced from `design-system/tokens/convergence.intent.yaml`.
 *
 * Maps to the convergence design system tokens referenced in
 * `design-system/patterns/ag-grid-design-system.md` and
 * `design-system/src/ui/convergence-ui.css`.
 */
const DS_TOKENS = {
  // Typography
  fontFamily: FONT_FAMILY,

  // Surface & text — Convergence tokens
  backgroundColor: '#ffffff', // color.background.surface
  foregroundColor: '#31374a', // color.text.default
  borderColor: '#e3e6ed', // color.border.default

  // Header — per convergence-ui.css: bg = --cv-subtle, text = --cv-text, weight = 800
  headerBackgroundColor: '#f8fafc', // color.background.subtle
  headerForegroundColor: '#31374a', // color.text.default
  headerFontWeight: 800,

  // Selection & hover
  selectedRowBackgroundColor: '#d8eaf6', // color.brand.primaryHighlight (brand-aligned tint)
  rowHoverColor: '#f3f8fc', // color.interaction.hover

  // List item height for popup lists (set-filter options, column menu rows).
  // Matches the design-system grid theme so the set-filter option spacing
  // lines up with the demo.
  listItemHeight: 40,

  // Accent / brand — Convergence brand primary
  accentColor: '#005390', // color.brand.primary

  // Checkbox parity with design-system checkbox-field atom
  // Per convergence.intent.yaml: color.control.selected = #23890b (green)
  checkboxBorderRadius: 4,
  checkboxCheckedBackgroundColor: '#23890b', // color.control.selected
  checkboxCheckedBorderColor: '#23890b', // color.control.selected
  checkboxCheckedShapeColor: '#ffffff', // color.text.inverse
  checkboxUncheckedBackgroundColor: '#ffffff', // color.background.surface
  checkboxUncheckedBorderColor: '#9fa6bc', // color.control.offBorder
  checkboxIndeterminateBackgroundColor: '#23890b', // color.control.selected
  checkboxIndeterminateBorderColor: '#23890b', // color.control.selected

  // Borders — row dividers use border.default
  cellHorizontalBorder: { style: 'solid', width: 1, color: '#e3e6ed' },

  // Border radius – 0 for full-width listing grids (default use case)
  borderRadius: 0,
  wrapperBorderRadius: 0,

  // Filter / menu popup internals (operator selects + condition inputs). These are
  // the governed values the design-system grid theme uses so the column-filter popup
  // (text operator <select>, condition inputs, AND/OR body) matches the Leapfrog demo:
  // 40px rounded inputs on the surface fill, with the brand focus ring. The floating
  // filter ROW inputs are overridden separately in DataGrid.styles.ts (square, no radius)
  // and are unaffected. Mapped from design-system/src/ui/grid/leapfrog-ag-grid.tsx.
  inputHeight: 40,
  inputBorder: { style: 'solid', width: 1, color: '#9fa6bc' }, // color.control.offBorder
  inputBorderRadius: 6, // --radius-standard
  inputBackgroundColor: '#ffffff', // color.background.surface
  inputFocusBorder: { style: 'solid', width: 1, color: '#005390' }, // color.brand.primary
  inputFocusShadow: '0 0 0 3px rgba(0, 83, 144, 0.24)', // input focus ring
  inputIconColor: '#525b75', // color.text.muted
  inputPlaceholderTextColor: '#525b75', // color.text.muted
  // Operator <select> (AG Grid renders it as a picker-field button).
  pickerButtonBorder: { style: 'solid', width: 1, color: '#9fa6bc' },
  pickerButtonFocusBorder: { style: 'solid', width: 1, color: '#005390' },
  pickerButtonBackgroundColor: '#ffffff',
  // Popup surface / elevation to match the demo card.
  dialogBorder: { style: 'solid', width: 1, color: '#9fa6bc' },
  dialogShadow: '4px 4px 12px rgba(0, 0, 0, 0.22)',
} as const;

/**
 * Creates the AG Grid theme using the Theming API (`themeQuartz.withParams`).
 * This replaces legacy `ag-theme-*` CSS classes per the design-system doctrine.
 *
 * @param density - Density tier (default: 'standard')
 * @param borderRadius - Override border radius (e.g. 6 for card-style grids)
 */
export function createGridTheme(density: DensityTier = 'standard', borderRadius?: number) {
  const { fontSize, headerFontSize } = DENSITY_MAP[density];

  const borderRadiusOverrides = borderRadius == null ? {} : { borderRadius, wrapperBorderRadius: borderRadius };

  return themeQuartz.withParams({
    ...DS_TOKENS,
    fontSize,
    headerFontSize,
    ...borderRadiusOverrides,
  });
}
