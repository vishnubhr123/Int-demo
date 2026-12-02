import type { KeyboardEvent as ReactKeyboardEvent, Ref, RefObject } from 'react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';

/**
 * Shared compact Month / Day / Year date input used by the DataGrid date
 * filter. One row of three typeable fields (Month accepts a name via a
 * scrollable option list; Day and Year are numeric, Year also has an option list) plus a trailing calendar icon button
 * that opens a month grid.
 *
 * Self-contained: ported by reference from the design-system `CompactDateInput`
 * / Leapfrog compact date picker, but authored in LP conventions with no import
 * from the design-system or any prototype package. The visual tokens are LP
 * `--lp-*` variables (see DataGrid.styles.ts), and Font Awesome glyphs follow
 * the same `::before` convention as the rest of the DataGrid.
 *
 * @since 0.2.22
 */

/** Gregorian date-only value serialized as YYYY-MM-DD. */
export type ISODate = `${number}-${number}-${number}`;

const monthNames = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

const weekdayNames = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
] as const;

/** Joins truthy class-name parts. */
function classes(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

function padDatePart(value: number): string {
  return String(value).padStart(2, '0');
}

function parseDateParts(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  return { year, month, day };
}

/** True only for real Gregorian YYYY-MM-DD date strings. */
export function isISODate(value: unknown): value is ISODate {
  if (typeof value !== 'string') return false;
  const parts = parseDateParts(value);
  if (!parts) return false;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return (
    date.getUTCFullYear() === parts.year &&
    date.getUTCMonth() === parts.month - 1 &&
    date.getUTCDate() === parts.day
  );
}

/** Builds a canonical ISO date from numeric Gregorian parts, or null. */
export function toISODateFromParts(year: number, month: number, day: number): ISODate | null {
  const candidate = `${year}-${padDatePart(month)}-${padDatePart(day)}` as ISODate;
  return isISODate(candidate) ? candidate : null;
}

/** Converts a canonical ISO date to a UTC Date for calendar math. */
function toUTCDateFromISODate(value: ISODate): Date {
  const parts = parseDateParts(value);
  return new Date(Date.UTC(parts?.year ?? 1970, (parts?.month ?? 1) - 1, parts?.day ?? 1));
}

function todayISODate(): ISODate {
  const now = new Date();
  return toISODateFromParts(now.getFullYear(), now.getMonth() + 1, now.getDate()) ?? ('1970-01-01' as ISODate);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

type DateParts = { day?: number; month?: number; year?: number };
type DatePart = keyof DateParts;

function getDateParts(value: ISODate | null): DateParts {
  if (!value || !isISODate(value)) return {};
  const date = toUTCDateFromISODate(value);
  return { day: date.getUTCDate(), month: date.getUTCMonth(), year: date.getUTCFullYear() };
}

function getPartText(part: DatePart, parts: DateParts): string {
  if (part === 'month') return parts.month == null ? '' : monthNames[parts.month];
  return parts[part]?.toString() ?? '';
}

function parsePart(part: DatePart, rawValue: string): number | undefined {
  const normalized = rawValue.trim();
  if (!normalized) return undefined;
  if (part === 'month') {
    const numericMonth = Number(normalized);
    if (Number.isInteger(numericMonth) && numericMonth >= 1 && numericMonth <= 12) return numericMonth - 1;
    const monthIndex = monthNames.findIndex((month) => month.toLowerCase().startsWith(normalized.toLowerCase()));
    return monthIndex >= 0 ? monthIndex : undefined;
  }
  const numericValue = Number(normalized);
  if (!Number.isInteger(numericValue)) return undefined;
  if (part === 'day') return numericValue >= 1 && numericValue <= 31 ? numericValue : undefined;
  return numericValue >= 1000 && numericValue <= 9999 ? numericValue : undefined;
}

/** Props for the compact Month / Day / Year input. */
export interface CompactDateInputProps {
  id?: string;
  /** Visible row label (e.g. Start, End). */
  label: string;
  /** Accessible name when the visible label omits the word date. */
  accessibilityLabel?: string;
  /** Controlled canonical value (YYYY-MM-DD) or null. */
  value: ISODate | null;
  disabled?: boolean;
  readOnly?: boolean;
  /** Called with the next canonical value whenever a complete valid date is entered or picked. */
  onValueChange: (value: ISODate) => void;
  /** Called when the value is committed via Enter or a calendar selection. */
  onValueCommit?: (value: ISODate, trigger: 'enter' | 'calendar-select') => void;
  onCalendarOpenChange?: (open: boolean) => void;
  /** Called when a segment of a previously complete date is emptied, so the date is no longer valid. */
  onValueClear?: () => void;
  onFocusIn?: () => void;
  className?: string;
  containerRef?: Ref<HTMLDivElement>;
}

/** Scrolling surfaces where an absolutely positioned popup would be clipped. */
const CLIPPING_HOST_SELECTOR = '.lp-datagrid-filter-panel__host';
const LAYER_GAP = 4;
const VIEWPORT_MARGIN = 8;

/**
 * Inside a scrolling, clipping surface (the floating Filters dialog) the option list and the
 * calendar would open INSIDE it and be cut off. There they are placed with `position: fixed`
 * against the field, so they open over the dialog, as in the design system. Below the field by
 * default, above when there is no room below, kept inside the viewport and re-placed on scroll
 * and resize. Elsewhere (the column filter popup) the stylesheet's absolute placement is kept.
 *
 * The layer stays in the component's DOM (no portal), so focus and blur handling are unchanged.
 */
function useOverlayPlacement(open: boolean, layerRef: RefObject<HTMLDivElement | null>, align: 'start' | 'end'): void {
  useLayoutEffect(() => {
    const layer = layerRef.current;
    const anchor = layer?.parentElement;
    if (!open || !layer || !anchor?.closest(CLIPPING_HOST_SELECTOR)) return undefined;
    // Written straight to the layer (React does not own its style), so re-placing on every scroll
    // frame needs no re-render.
    const place = () => {
      const field = anchor.getBoundingClientRect();
      const height = layer.offsetHeight;
      const width = Math.max(field.width, layer.offsetWidth);
      const below = field.bottom + LAYER_GAP;
      const above = field.top - LAYER_GAP - height;
      const fitsBelow = below + height <= window.innerHeight - VIEWPORT_MARGIN;
      const top = fitsBelow || above < VIEWPORT_MARGIN ? below : above;
      const preferredLeft = align === 'end' ? field.right - width : field.left;
      const left = Math.min(
        Math.max(VIEWPORT_MARGIN, preferredLeft),
        Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN),
      );
      Object.assign(layer.style, {
        position: 'fixed',
        top: `${top}px`,
        left: `${left}px`,
        right: 'auto',
        bottom: 'auto',
        width: `${field.width}px`,
      });
    };
    place();
    window.addEventListener('resize', place);
    // Capture: the dialog's own filter list scrolls, not the window.
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, layerRef, align]);
}
/** Compact Month / Day / Year input with a popup calendar grid. */
export function CompactDateInput({
  id: providedId,
  label,
  accessibilityLabel = label.toLowerCase().includes('date') ? label : `${label} date`,
  value,
  disabled,
  readOnly,
  onValueChange,
  onValueCommit,
  onCalendarOpenChange,
  onValueClear,
  onFocusIn,
  className,
  containerRef,
}: Readonly<CompactDateInputProps>) {
  const generatedId = useId();
  const instanceId = providedId ?? generatedId;
  const today = todayISODate();
  const todayParts = getDateParts(today);

  const initialParts = getDateParts(value);
  const [dateParts, setDateParts] = useState<DateParts>(initialParts);
  const [partText, setPartText] = useState<Record<DatePart, string>>({
    month: getPartText('month', initialParts),
    day: getPartText('day', initialParts),
    year: getPartText('year', initialParts),
  });
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(initialParts.month ?? todayParts.month ?? 0);
  const [calendarYear, setCalendarYear] = useState(initialParts.year ?? todayParts.year ?? 1970);
  const [focusedDay, setFocusedDay] = useState<number | null>(initialParts.day ?? null);

  // Which segment's option list (Month / Year) is open, and the keyboard-highlighted option.
  const [listOpen, setListOpen] = useState<'month' | 'year' | null>(null);
  const [activeOption, setActiveOption] = useState(-1);
  const listRef = useRef<HTMLDivElement>(null);
  // True after a segment was emptied: the next `value -> null` sync must keep the other segments.
  const clearedRef = useRef(false);
  const calendarButtonRef = useRef<HTMLButtonElement>(null);
  const calendarPanelRef = useRef<HTMLDivElement>(null);
  const dayButtonRefs = useRef(new Map<number, HTMLButtonElement>());
  const pendingCommitTriggerRef = useRef<'blur' | 'tab'>('blur');
  const calendarId = `${instanceId}-calendar`;
  // Year's list aligns to the field's right edge (as in the stylesheet); Month's to its left.
  useOverlayPlacement(listOpen !== null, listRef, listOpen === 'year' ? 'end' : 'start');
  useOverlayPlacement(calendarOpen, calendarPanelRef, 'start');

  const yearCenter = dateParts.year ?? todayParts.year ?? 1970;
  const years = useMemo(
    () => Array.from({ length: 41 }, (_, index) => yearCenter - 20 + index),
    [yearCenter],
  );

  const firstWeekday = (new Date(Date.UTC(calendarYear, calendarMonth, 1)).getUTCDay() + 6) % 7;
  const calendarDays = useMemo(() => {
    const days: Array<number | null> = [
      ...Array.from({ length: firstWeekday }, () => null),
      ...Array.from({ length: daysInMonth(calendarYear, calendarMonth) }, (_, index) => index + 1),
    ];
    return [...days, ...Array.from({ length: 42 - days.length }, () => null)];
  }, [calendarMonth, calendarYear, firstWeekday]);

  // Sync local segments when the controlled value changes.
  useEffect(() => {
    if (value === null && clearedRef.current) {
      clearedRef.current = false;
      return;
    }
    const nextParts = getDateParts(value);
    setDateParts(nextParts);
    setPartText({
      month: getPartText('month', nextParts),
      day: getPartText('day', nextParts),
      year: getPartText('year', nextParts),
    });
  }, [value]);

  useEffect(() => {
    if (dateParts.month != null) setCalendarMonth(dateParts.month);
    if (dateParts.year != null) setCalendarYear(dateParts.year);
  }, [dateParts.month, dateParts.year]);

  const optionsFor = (part: 'month' | 'year'): string[] =>
    part === 'month' ? [...monthNames] : years.map(String);

  const openList = (part: 'month' | 'year') => {
    if (disabled || readOnly) return;
    if (calendarOpen) closeCalendar(false);
    setListOpen(part);
    setActiveOption(optionsFor(part).indexOf(partText[part]));
  };

  // Scroll the highlighted / selected option into view when the list opens or moves.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const target =
      list.querySelector<HTMLElement>('[data-active="true"]') ??
      list.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!target) return;
    list.scrollTop = target.offsetTop - list.clientHeight / 2 + target.offsetHeight / 2;
  }, [listOpen, activeOption]);

  const openCalendar = () => {
    if (disabled || readOnly || calendarOpen) return;
    // Segments the user already chose win over the committed value, so picking a Day after choosing
    // Month and Year (no full date yet) keeps them instead of jumping to today's month and year.
    const parts = { ...getDateParts(value), ...dateParts };
    setCalendarMonth(parts.month ?? todayParts.month ?? 0);
    setCalendarYear(parts.year ?? todayParts.year ?? 1970);
    setFocusedDay(parts.day ?? todayParts.day ?? 1);
    setListOpen(null);
    setCalendarOpen(true);
    onCalendarOpenChange?.(true);
  };

  const closeCalendar = (restoreTriggerFocus = false) => {
    if (!calendarOpen) return;
    setCalendarOpen(false);
    onCalendarOpenChange?.(false);
    if (restoreTriggerFocus) {
      window.requestAnimationFrame(() => calendarButtonRef.current?.focus());
    }
  };

  const emitDate = (parts: Required<DateParts>, trigger?: 'enter' | 'calendar-select'): boolean => {
    if (disabled || readOnly) return false;
    const nextValue = toISODateFromParts(parts.year, parts.month + 1, parts.day);
    if (!nextValue) return false;
    if (nextValue !== value) onValueChange(nextValue);
    if (trigger) onValueCommit?.(nextValue, trigger);
    return true;
  };

  const commitPart = (part: DatePart, rawValue: string, trigger: 'blur' | 'enter' | 'tab') => {
    if (rawValue.trim() === '') {
      // An emptied segment is a deliberate clear, not a typo: keep it empty and
      // invalidate the date instead of restoring the previous value.
      const { [part]: _removed, ...remaining } = dateParts;
      setDateParts(remaining);
      setPartText((current) => ({ ...current, [part]: '' }));
      if (value !== null && !readOnly && !disabled) {
        clearedRef.current = true;
        onValueClear?.();
      }
      return;
    }
    const parsedValue = parsePart(part, rawValue);
    if (parsedValue == null) {
      // Restore the last valid segment text; do not erase the whole draft.
      setDateParts((current) => ({ ...current }));
      setPartText((current) => ({ ...current, [part]: getPartText(part, dateParts) }));
      return;
    }
    const nextParts = { ...dateParts, [part]: parsedValue };
    if (
      nextParts.year != null &&
      nextParts.month != null &&
      nextParts.day != null &&
      nextParts.day > daysInMonth(nextParts.year, nextParts.month)
    ) {
      setPartText((current) => ({ ...current, [part]: getPartText(part, dateParts) }));
      return;
    }
    setDateParts(nextParts);
    setPartText((current) => ({ ...current, [part]: getPartText(part, nextParts) }));
    if (part === 'month') setCalendarMonth(parsedValue);
    if (part === 'year') setCalendarYear(parsedValue);
    if (nextParts.year != null && nextParts.month != null && nextParts.day != null) {
      emitDate(nextParts as Required<DateParts>, trigger === 'enter' ? 'enter' : undefined);
    }
  };

  const selectCalendarDay = (day: number) => {
    if (disabled || readOnly) return;
    setFocusedDay(day);
    emitDate({ year: calendarYear, month: calendarMonth, day });
    // Picking a day dismisses only the calendar popover; the surrounding filter
    // panel stays open so the user can still review and press Apply.
    closeCalendar(true);
  };

  const commitCalendarSelection = (day: number | null = focusedDay) => {
    if (day == null || disabled || readOnly) return;
    if (emitDate({ year: calendarYear, month: calendarMonth, day }, 'calendar-select')) {
      closeCalendar(true);
    }
  };

  const moveCalendarFocus = (day: number, key: string, shiftKey: boolean) => {
    if (disabled || readOnly) return;
    const current = new Date(Date.UTC(calendarYear, calendarMonth, day));
    if (key === 'PageUp' || key === 'PageDown') {
      const requestedDay = current.getUTCDate();
      current.setUTCDate(1);
      current.setUTCMonth(current.getUTCMonth() + (key === 'PageUp' ? -1 : 1) * (shiftKey ? 12 : 1));
      current.setUTCDate(Math.min(requestedDay, daysInMonth(current.getUTCFullYear(), current.getUTCMonth())));
    } else if (key === 'Home' || key === 'End') {
      const mondayIndex = (current.getUTCDay() + 6) % 7;
      current.setUTCDate(current.getUTCDate() + (key === 'Home' ? -mondayIndex : 6 - mondayIndex));
    } else {
      const movement: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
      if (movement[key] == null) return;
      current.setUTCDate(current.getUTCDate() + movement[key]);
    }
    const next = toISODateFromParts(current.getUTCFullYear(), current.getUTCMonth() + 1, current.getUTCDate());
    if (!next) return;
    const parts = getDateParts(next);
    if (parts.month == null || parts.year == null || parts.day == null) return;
    setCalendarMonth(parts.month);
    setCalendarYear(parts.year);
    setFocusedDay(parts.day);
    window.requestAnimationFrame(() => dayButtonRefs.current.get(parts.day!)?.focus());
  };

  const selectOption = (part: 'month' | 'year', text: string) => {
    setListOpen(null);
    setActiveOption(-1);
    commitPart(part, text, 'blur');
  };

  const renderOptionList = (part: 'month' | 'year') => {
    const options = optionsFor(part);
    return (
      <div
        ref={listRef}
        id={`${instanceId}-${part}-listbox`}
        className="lp-compact-date__options"
        role="listbox"
        // Focus stays in the combobox input (aria-activedescendant); the listbox is
        // programmatically focusable so assistive tech can still land on it.
        tabIndex={-1}
        aria-label={`${accessibilityLabel}: ${part} options`}
        // Keep focus in the text input while picking an option with the mouse.
        onMouseDown={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          // Keyboard counterpart: Escape closes the list if focus ever lands on it.
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          setListOpen(null);
        }}
      >
        {options.map((text, index) => (
          <div
            key={text}
            id={`${instanceId}-${part}-option-${index}`}
            role="option"
            className="lp-compact-date__option"
            aria-selected={partText[part] === text}
            data-active={index === activeOption ? 'true' : undefined}
            tabIndex={-1}
            onClick={(event) => {
              // The list lives inside the field's <label>; stop its activation click
              // from reaching the input and re-opening the list.
              event.preventDefault();
              selectOption(part, text);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              event.stopPropagation();
              selectOption(part, text);
            }}
          >
            {text}
          </div>
        ))}
      </div>
    );
  };

  /** ARIA combobox wiring for the Month / Year inputs (the Day input has none). */
  const comboboxAttributes = (part: DatePart) => {
    if (part === 'day') return {};
    const activeId =
      listOpen === part && activeOption >= 0 ? `${instanceId}-${part}-option-${activeOption}` : undefined;
    return {
      role: 'combobox' as const,
      'aria-expanded': listOpen === part,
      'aria-controls': `${instanceId}-${part}-listbox`,
      'aria-autocomplete': 'none' as const,
      'aria-activedescendant': activeId,
    };
  };

  /** ArrowUp/Down, Escape and Enter for a Month / Year list. Returns true when the key was handled. */
  const handleListKeyDown = (part: 'month' | 'year', event: ReactKeyboardEvent<HTMLInputElement>): boolean => {
    const options = optionsFor(part);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (listOpen !== part) {
        openList(part);
        return true;
      }
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveOption((current) => Math.min(options.length - 1, Math.max(0, current + step)));
      return true;
    }
    if (listOpen !== part) return false;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setListOpen(null);
      return true;
    }
    if (event.key === 'Enter' && activeOption >= 0) {
      event.preventDefault();
      event.stopPropagation();
      selectOption(part, options[activeOption]);
      return true;
    }
    return false;
  };

  const handleKeyDown = (part: DatePart, event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (part !== 'day' && handleListKeyDown(part, event)) return;
    if (event.key === 'Escape' && calendarOpen) {
      event.preventDefault();
      closeCalendar(true);
      return;
    }
    if (event.key === 'Tab' && !readOnly) {
      pendingCommitTriggerRef.current = 'tab';
      return;
    }
    if (event.key !== 'Enter' || readOnly) return;
    event.preventDefault();
    event.stopPropagation();
    commitPart(part, event.currentTarget.value, 'enter');
  };

  const renderDatePart = (part: DatePart, placeholder: string) => (
    <label
      className={classes('lp-compact-date__field', `lp-compact-date__field--${part}`)}
      key={part}
    >
      <span className="lp-visually-hidden">{`${accessibilityLabel}: ${part}`}</span>
      <input
        aria-label={`${accessibilityLabel}: ${part}`}
        inputMode={part === 'month' ? 'text' : 'numeric'}
        {...comboboxAttributes(part)}
        placeholder={placeholder}
        disabled={disabled}
        readOnly={readOnly}
        value={partText[part]}
        onClick={() => {
          if (part !== 'day' && listOpen !== part) openList(part);
        }}
        onChange={(event) => {
          const nextText = event.currentTarget.value;
          setPartText((current) => ({ ...current, [part]: nextText }));
          if (part !== 'day' && listOpen !== part) openList(part);
        }}
        onBlur={(event) => {
          if (part !== 'day') setListOpen((current) => (current === part ? null : current));
          if (readOnly) return;
          const trigger = pendingCommitTriggerRef.current;
          pendingCommitTriggerRef.current = 'blur';
          commitPart(part, event.currentTarget.value, trigger);
        }}
        onFocus={(event) => {
          pendingCommitTriggerRef.current = 'blur';
          onFocusIn?.();
          if (part === 'day') closeCalendar(false);
          // The option list opens on click / typing / ArrowDown, not on focus: AG Grid
          // auto-focuses the first field when the filter popup opens, and the Month
          // list must not pop open by itself.
          if (part === 'day') setListOpen(null);
          event.currentTarget.select();
        }}
        onKeyDown={(event) => handleKeyDown(part, event)}
      />
      {part === 'day' ? (
        <button
          ref={calendarButtonRef}
          type="button"
          className="lp-compact-date__field-icon lp-compact-date__calendar"
          aria-label={
            calendarOpen
              ? `Apply ${accessibilityLabel.toLowerCase()} and close calendar`
              : `Open ${accessibilityLabel.toLowerCase()} calendar`
          }
          aria-expanded={calendarOpen}
          aria-controls={calendarId}
          aria-haspopup="grid"
          disabled={disabled || readOnly}
          onClick={(event) => {
            event.preventDefault();
            if (calendarOpen) {
              commitCalendarSelection();
              return;
            }
            openCalendar();
          }}
        />
      ) : (
        <span className="lp-compact-date__field-icon lp-compact-date__chevron" aria-hidden="true" />
      )}
      {part !== 'day' && listOpen === part ? renderOptionList(part) : null}
    </label>
  );

  return (
    <div
      ref={containerRef}
      className={classes('lp-compact-date', calendarOpen && 'is-calendar-open', className)}
      aria-label={accessibilityLabel}
      onBlur={(event) => {
        const nextTarget = event.relatedTarget;
        if (nextTarget instanceof Element && event.currentTarget.contains(nextTarget)) {
          if (nextTarget.closest('.lp-compact-date__month, .lp-compact-date__field')) return;
        }
        closeCalendar(false);
      }}
    >
      <span className="lp-compact-date__label">{label}</span>
      {renderDatePart('month', 'Month')}
      {renderDatePart('day', 'Day')}
      {renderDatePart('year', 'Year')}
      {calendarOpen ? (
        <div
          ref={calendarPanelRef}
          id={calendarId}
          className="lp-compact-date__month"
          role="grid"
          // Programmatically focusable (not in the tab order): the day cells own
          // roving tabindex/arrow-key navigation, but the grid container itself
          // must be focusable to satisfy the interactive-role a11y rule.
          tabIndex={-1}
          aria-label={`${monthNames[calendarMonth]} ${calendarYear}`}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            closeCalendar(true);
          }}
        >
          <div className="lp-compact-date__weekdays" role="row">
            {(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const).map((day) => (
              <span role="columnheader" key={day}>{day}</span>
            ))}
          </div>
          <div className="lp-compact-date__days">
            {Array.from({ length: 6 }, (_, weekIndex) => {
              const weekDays = calendarDays.slice(weekIndex * 7, weekIndex * 7 + 7);
              if (weekDays.every((day) => day == null)) return null;
              return (
                <div className="lp-compact-date__week" role="row" key={weekIndex}>
                  {weekDays.map((day, dayIndex) => {
                    if (day == null) {
                      return <span role="gridcell" key={`empty-${weekIndex}-${dayIndex}`} aria-hidden="true" />;
                    }
                    const interactionDisabled = Boolean(disabled || readOnly);
                    const isToday =
                      todayParts.year === calendarYear &&
                      todayParts.month === calendarMonth &&
                      todayParts.day === day;
                    const isSelected =
                      dateParts.year === calendarYear &&
                      dateParts.month === calendarMonth &&
                      dateParts.day === day;
                    const weekday = weekdayNames[new Date(Date.UTC(calendarYear, calendarMonth, day)).getUTCDay()];
                    return (
                      <button
                        ref={(node) => {
                          if (node) dayButtonRefs.current.set(day, node);
                          else dayButtonRefs.current.delete(day);
                        }}
                        key={day}
                        type="button"
                        role="gridcell"
                        className={classes(
                          'lp-compact-date__day',
                          isSelected && 'is-selected',
                          isToday && 'is-today',
                        )}
                        aria-label={`${weekday}, ${monthNames[calendarMonth]} ${day}, ${calendarYear}${isToday ? ', today' : ''}`}
                        aria-current={isToday ? 'date' : undefined}
                        aria-selected={isSelected}
                        disabled={interactionDisabled}
                        tabIndex={!interactionDisabled && focusedDay === day ? 0 : -1}
                        onClick={() => selectCalendarDay(day)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            event.stopPropagation();
                            commitCalendarSelection(day);
                            return;
                          }
                          if (
                            !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(
                              event.key,
                            )
                          ) {
                            return;
                          }
                          event.preventDefault();
                          moveCalendarFocus(day, event.key, event.shiftKey);
                        }}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
