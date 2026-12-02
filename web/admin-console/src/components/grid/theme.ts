import { themeQuartz } from 'ag-grid-community'

/**
 * Grid density tiers. Row height, font size, header font size and header height move together.
 * Same scale as the Leveraged Platform design system, so grids feel identical across applications.
 */
export type Density = 'comfortable' | 'standard' | 'compact' | 'ultra-compact'

export const DENSITY: Record<Density, { rowHeight: number; fontSize: number; headerFontSize: number; headerHeight: number }> = {
  comfortable: { rowHeight: 48, fontSize: 13, headerFontSize: 13, headerHeight: 42 },
  standard: { rowHeight: 36, fontSize: 13, headerFontSize: 12, headerHeight: 36 },
  compact: { rowHeight: 32, fontSize: 12, headerFontSize: 11, headerHeight: 32 },
  'ultra-compact': { rowHeight: 28, fontSize: 11, headerFontSize: 10, headerHeight: 28 },
}

export const DENSITY_LABEL: Record<Density, string> = { comfortable: 'Comfortable', standard: 'Standard', compact: 'Compact', 'ultra-compact': 'Tight' }
export const SELECTION_COLUMN_WIDTH = 44

export function createGridTheme(density: Density) {
  const { fontSize, headerFontSize } = DENSITY[density]
  return themeQuartz.withParams({
    fontFamily: "'Nunito Sans', 'Open Sans', 'Segoe UI', Arial, sans-serif",
    fontSize,
    headerFontSize,
    headerFontWeight: 800,
    backgroundColor: '#ffffff',
    foregroundColor: '#31374a',
    borderColor: '#e3e6ed',
    headerBackgroundColor: '#f8fafc',
    headerTextColor: '#31374a',
    selectedRowBackgroundColor: '#d8eaf6',
    rowHoverColor: '#f3f8fc',
    accentColor: '#005390',
    borderRadius: 0,
    wrapperBorderRadius: 0,
    cellHorizontalPaddingScale: 0.9,
    checkboxBorderRadius: 4,
    checkboxCheckedBackgroundColor: '#23890b',
    checkboxCheckedBorderColor: '#23890b',
    checkboxCheckedShapeColor: '#ffffff',
    checkboxUncheckedBackgroundColor: '#ffffff',
    checkboxUncheckedBorderColor: '#9fa6bc',
    checkboxIndeterminateBackgroundColor: '#23890b',
    checkboxIndeterminateBorderColor: '#23890b',
    inputBorder: { style: 'solid', width: 1, color: '#9fa6bc' },
    inputBorderRadius: 6,
    inputFocusBorder: { style: 'solid', width: 1, color: '#005390' },
    inputFocusShadow: '0 0 0 3px rgba(0, 83, 144, 0.24)',
    inputPlaceholderTextColor: '#525b75',
    dialogBorder: { style: 'solid', width: 1, color: '#9fa6bc' },
    dialogShadow: '4px 4px 12px rgba(0, 0, 0, 0.22)',
    listItemHeight: 36,
  })
}
