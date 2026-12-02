import type { SetFilterModel } from 'ag-grid-community';
import type { CustomFloatingFilterDisplayProps } from 'ag-grid-react';

/** Custom params supplied via `floatingFilterComponentParams` for the category floating filter. */
export interface CategoryFloatingFilterParams {
  /** Column label, used in the control's accessible name. */
  label?: string;
  /**
   * Maps a stored Set Filter value (which may be an id) to its display label,
   * so the summary shows the label rather than the raw value. Defaults to the
   * identity function when not supplied.
   */
  formatValue?: (value: string) => string;
}

type CategoryFloatingFilterProps = CustomFloatingFilterDisplayProps<
  unknown,
  unknown,
  SetFilterModel
> &
  CategoryFloatingFilterParams;

/**
 * Floating filter for a bounded-value (category) column backed by AG Grid's
 * Enterprise Set Filter.
 *
 * Instead of a text input, the header row shows a summary button ("All",
 * "None", the single selected value, or "N selected") that opens the native
 * Set Filter popup. The button is a controlled reflection of the grid-owned
 * Set Filter model, so it always matches what the popup shows.
 *
 * Ported from the design-system category floating filter
 * (`design-system/src/ui/grid/grid-filters.tsx`, `LeapfrogCategoryFloatingFilter`).
 */
export function CategoryFloatingFilter(props: CategoryFloatingFilterProps) {
  const { model, showParentFilter, column, label, formatValue } = props;
  const colDef = column.getColDef();
  const accessibleLabel = label ?? colDef.headerName ?? 'category';

  // Resolve a stored value (which may be an id) to its display label. For a Set
  // Filter the id->label mapping lives on filterParams.valueFormatter (NOT the
  // colDef top level), and AG Grid keeps it current as the option list loads.
  // Read that first; then a top-level valueFormatter if present; then the
  // formatValue prop; then identity.
  const toLabel = (value: string): string => {
    const filterParams = colDef.filterParams as
      | { valueFormatter?: (p: { value: string }) => unknown }
      | undefined;
    const formatter = filterParams?.valueFormatter ?? colDef.valueFormatter;
    if (typeof formatter === 'function') {
      const formatted = (formatter as (p: { value: string }) => unknown)({ value });
      if (formatted != null && formatted !== '') return String(formatted);
    }
    if (formatValue) return formatValue(value);
    return value;
  };

  const selectedValues = model?.values ?? [];
  const isFilterActive = model !== null && model !== undefined;
  const summary = !isFilterActive
    ? 'All'
    : selectedValues.length === 0
      ? 'None'
      : selectedValues.length === 1
        ? toLabel(String(selectedValues[0]))
        : `${selectedValues.length} selected`;

  return (
    <button
      type="button"
      className={`ag-runtime-category-filter${isFilterActive ? ' ag-runtime-filter-active' : ''}`}
      data-filter-active={String(isFilterActive)}
      aria-label={`Filter ${accessibleLabel}: ${summary}`}
      aria-haspopup="dialog"
      onClick={showParentFilter}
    >
      <span className="ag-runtime-category-filter-value">{summary}</span>
      <span
        className={`ag-runtime-category-filter-icon${isFilterActive ? ' ag-filter-active' : ''}`}
        aria-hidden="true"
      >
        <span className="ag-icon ag-icon-filter" />
      </span>
    </button>
  );
}
