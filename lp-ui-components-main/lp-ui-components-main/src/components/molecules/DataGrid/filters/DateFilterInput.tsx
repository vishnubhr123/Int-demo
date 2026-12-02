import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CustomDateProps } from 'ag-grid-react';
import { CompactDateInput, toISODateFromParts, type ISODate } from './CompactDateInput';

/**
 * AG Grid date-component adapter: the `dateComponent` of the native
 * `agDateColumnFilter`. Renders the compact Month / Day / Year input in place
 * of AG Grid's default browser date input.
 *
 * The "Single Day" / "Date Range" operator labels are supplied by the filter's
 * custom `filterOptions` (displayName on the standard equals / inRange keys),
 * configured in DataGrid.applyDateFilter — not by this component. AG Grid's
 * underlying date model stays standard, so the server GridFilterBuilder
 * understands it as-is.
 *
 * This keeps the date filter on AG Grid's native machinery, the same pattern
 * the text and number filters use (native filter + theme + CSS), rather than a
 * bespoke filter component.
 *
 * Self-contained: no import from the design-system or any prototype package.
 *
 * @since 0.2.22
 */

function toISODate(date: unknown): ISODate | null {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  return toISODateFromParts(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function fromISODate(value: ISODate): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** Resolves whether this input is the range Start or End, for its visible label. */
function resolveDateRole(root: HTMLElement | null): 'Start' | 'End' | null {
  if (!root) return null;
  const wrapper = root.closest('.ag-filter-date-from, .ag-filter-date-to');
  if (wrapper?.classList.contains('ag-filter-date-from')) return 'Start';
  if (wrapper?.classList.contains('ag-filter-date-to')) return 'End';

  const filter = root.closest('.ag-filter');
  if (!filter) return null;
  const dateControls = Array.from(filter.querySelectorAll('.lp-compact-date'));
  const index = dateControls.indexOf(root);
  if (index === 0) return 'Start';
  if (index === 1) return 'End';
  return null;
}

/** AG Grid `agDateInput` adapter wrapping the compact Month / Day / Year input. */
export function DateFilterInput(params: Readonly<CustomDateProps>) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [label, setLabel] = useState<'Start' | 'End' | null>(null);
  const [value, setValue] = useState<ISODate | null>(() => toISODate(params.date));

  // Resolve the Start / End role once the input is mounted in the filter DOM.
  useLayoutEffect(() => {
    const updateLabel = () => {
      const nextLabel = resolveDateRole(rootRef.current);
      if (nextLabel) setLabel(nextLabel);
    };
    updateLabel();
    const observer = new MutationObserver(updateLabel);
    observer.observe(document.body, { childList: true, subtree: true });
    const frame = window.requestAnimationFrame(updateLabel);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, []);

  // Mirror AG Grid's controlled date into local state.
  useEffect(() => {
    setValue(toISODate(params.date));
  }, [params.date]);

  return (
    <CompactDateInput
      accessibilityLabel={label ?? 'Date value'}
      className="lp-compact-date--ag"
      containerRef={rootRef}
      label={label ?? 'Date'}
      value={value}
      onFocusIn={params.onFocusIn}
      onValueClear={() => {
        // A segment was emptied: the date is no longer valid, so clear AG Grid's value.
        setValue(null);
        params.onDateChange(null);
      }}
      onValueChange={(next) => {
        setValue(next);
        params.onDateChange(fromISODate(next));
      }}
      onValueCommit={(_next, trigger) => {
        if (trigger !== 'enter') return;
        // Enter commits: trigger the native Apply button so the model applies.
        window.requestAnimationFrame(() => {
          rootRef.current
            ?.closest<HTMLElement>('.ag-filter')
            ?.querySelector<HTMLButtonElement>('.ag-filter-apply-panel-apply-button')
            ?.click();
        });
      }}
    />
  );
}

// Keep the ISODate type referenced here for consumers that import from this
// module, without widening the public surface.
export type { ISODate };
