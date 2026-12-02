import type { DateFilterModel } from 'ag-grid-community';
import type { CustomFloatingFilterDisplayProps } from 'ag-grid-react';

/** Custom params supplied via `floatingFilterComponentParams` for the date floating filter. */
export interface DateFloatingFilterParams {
  /** Column label, used in the control's accessible name. */
  label?: string;
}

type DateFloatingFilterProps = CustomFloatingFilterDisplayProps<
  unknown,
  unknown,
  DateFilterModel
> &
  DateFloatingFilterParams;

/** Formats a YYYY-MM-DD model value as "MMM D, YYYY"; empty string when absent. */
function formatDateFilterValue(value?: string | null): string {
  if (!value) return '';
  const iso = value.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return value;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Floating filter for a date column backed by AG Grid's native date filter.
 *
 * Instead of a date input, the header row shows a summary button ("All", a
 * single formatted date, or a formatted range) that opens the filter popup. The
 * button is a controlled reflection of the grid-owned date model, so it always
 * matches what the popup shows.
 *
 * Shares the `ag-runtime-category-filter` classes with the category floating
 * filter so both bounded-value controls look identical. Ported from the
 * design-system `LeapfrogDateFloatingFilter`.
 *
 * @since 0.2.22
 */
export function DateFloatingFilter(props: Readonly<DateFloatingFilterProps>) {
  const { model, showParentFilter, column, label } = props;
  const accessibleLabel = label ?? column.getColDef().headerName ?? 'date';

  const start = formatDateFilterValue(model?.dateFrom);
  const end = formatDateFilterValue(model?.dateTo);
  const summary = start && end ? `${start} - ${end}` : start || 'All';
  const isActive = Boolean(start || end);

  return (
    <button
      type="button"
      className={`ag-runtime-category-filter ag-runtime-date-filter${isActive ? ' ag-runtime-filter-active' : ''}`}
      data-filter-active={String(isActive)}
      aria-label={`Filter ${accessibleLabel}: ${summary}`}
      aria-haspopup="dialog"
      onClick={showParentFilter}
    >
      <span className="ag-runtime-category-filter-value">{summary}</span>
      <span
        className={`ag-runtime-category-filter-icon${isActive ? ' ag-filter-active' : ''}`}
        aria-hidden="true"
      >
        <span className="ag-icon ag-icon-filter" />
      </span>
    </button>
  );
}
