/**
 * CalendarPopover: the single-day date picker opened from a date row's calendar icon, matching the ap-prototype
 * compact date picker: title, month select / day input / year select, a Monday-first month grid with previous and
 * next month, and a footer with "Single Day", Clear and Apply. Browsing does not change the value; only Apply and
 * Clear do.
 *
 * @since 0.2.34
 * @internal
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from '../../atoms/Icon';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
/** Width and approximate height of the popover, for placement. */
export const CALENDAR_WIDTH = 260;
export const CALENDAR_HEIGHT = 350;

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

export const CALENDAR_CSS = `
.mixed-rw-calendar {
  inset: auto; margin: 0; position: relative; box-sizing: border-box; width: 260px; font-family: "Nunito Sans", Arial, sans-serif;
  padding: 10px 10px 8px; border: 1px solid var(--lp-color-border, #e3e6ed); border-radius: 6px; background: var(--lp-color-surface, #ffffff);
  box-shadow: 0 6px 16px rgba(49, 55, 74, 0.16); color: var(--lp-color-text, #31374a); font-size: 13px; cursor: default;
}
.mixed-rw-calendar-title { margin: 0 0 8px; font-size: 13px; font-weight: 700; }
.mixed-rw-calendar-fields { display: grid; grid-template-columns: minmax(0, 1.5fr) 52px minmax(0, 1fr); gap: 6px; }
.mixed-rw-calendar-fields select, .mixed-rw-calendar-fields input {
  box-sizing: border-box; height: 32px; min-width: 0; padding: 0 6px; border: 1px solid var(--lp-color-border-field, #cbd0dd); border-radius: 6px;
  background: var(--lp-color-surface, #ffffff); color: var(--lp-color-text, #31374a); font: inherit; font-size: 13px;
}
.mixed-rw-calendar-fields input { text-align: center; }
.mixed-rw-calendar-fields select:focus, .mixed-rw-calendar-fields input:focus { outline: 0; border-color: var(--lp-color-primary, #005390); box-shadow: 0 0 0 1px var(--lp-color-primary, #005390); }
.mixed-rw-calendar-nav { display: flex; align-items: center; justify-content: space-between; margin: 10px 0 4px; font-weight: 700; }
.mixed-rw-calendar-nav button, .mixed-rw-calendar-day {
  border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer;
}
.mixed-rw-calendar-nav button { width: 28px; height: 28px; border-radius: 6px; color: var(--lp-color-primary, #005390); }
.mixed-rw-calendar-nav button:hover, .mixed-rw-calendar-day:hover { background: var(--lp-color-hover, #f3f8fc); }
.mixed-rw-calendar-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; text-align: center; }
.mixed-rw-calendar-weekday { padding: 4px 0; color: var(--lp-color-text-muted, #525b75); font-size: 12px; }
.mixed-rw-calendar-day { height: 30px; border-radius: 6px; }
.mixed-rw-calendar-day[data-outside="true"] { color: var(--lp-color-input-disabled-text, #8a94ad); }
.mixed-rw-calendar-day[aria-pressed="true"] { background: var(--lp-color-primary, #005390); color: var(--lp-color-surface, #ffffff); font-weight: 700; }
.mixed-rw-calendar-day:focus-visible, .mixed-rw-calendar-nav button:focus-visible { outline: 2px solid var(--lp-color-primary, #005390); outline-offset: -2px; }
.mixed-rw-calendar-footer {
  display: flex; align-items: center; gap: 8px; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--lp-color-border, #e3e6ed);
}
.mixed-rw-calendar-footer span { flex: 1; color: var(--lp-color-text-muted, #525b75); font-size: 12px; }
.mixed-rw-calendar-clear, .mixed-rw-calendar-apply {
  height: 32px; padding: 0 12px; border-radius: 6px; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer;
}
.mixed-rw-calendar-clear { border: 0; background: transparent; color: var(--lp-color-primary, #005390); }
.mixed-rw-calendar-apply { border: 1px solid var(--lp-color-primary, #005390); background: var(--lp-color-primary, #005390); color: var(--lp-color-surface, #ffffff); }
.mixed-rw-calendar-apply:disabled { border-color: var(--lp-color-disabled-bg, #f3f5f8); background: var(--lp-color-disabled-bg, #f3f5f8); color: var(--lp-color-input-disabled-text, #8a94ad); cursor: default; }
`;

interface Ymd {
  year: number;
  month: number; // 0-11
  day: number;
}

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
const pad = (value: number) => String(value).padStart(2, '0');
const toIso = ({ year, month, day }: Ymd) => `${year}-${pad(month + 1)}-${pad(day)}`;

function parseIso(iso: string | null | undefined): Ymd | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) };
}

function todayYmd(): Ymd {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

/** The 6-week, Monday-first grid around a month. */
function monthGrid(year: number, month: number): Array<Ymd & { outside: boolean }> {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay(); // 0 = Sunday
  const lead = (first + 6) % 7;
  const cells: Array<Ymd & { outside: boolean }> = [];
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(Date.UTC(year, month, 1 - lead + index));
    cells.push({
      year: date.getUTCFullYear(),
      month: date.getUTCMonth(),
      day: date.getUTCDate(),
      outside: date.getUTCMonth() !== month,
    });
  }
  return cells;
}

export interface CalendarPopoverProps {
  /** Title (the field name, e.g. "Due Date"). */
  title: string;
  /** Current ISO value, or null when empty. */
  isoValue: string | null;
  /** Apply the chosen ISO date. */
  onApply: (iso: string) => void;
  /** Clear the value. */
  onClear: () => void;
  /** Close without changing anything (Escape, outside click). */
  onClose: () => void;
}

/** The calendar popover. Focus moves to the selected (or today's) day on open. */
export const CalendarPopover: React.FC<CalendarPopoverProps> = ({ title, isoValue, onApply, onClear, onClose }) => {
  const titleId = useId();
  const initial = useMemo(() => parseIso(isoValue), [isoValue]);
  const [selected, setSelected] = useState<Ymd | null>(initial);
  const [view, setView] = useState<{ year: number; month: number }>(() => {
    const anchor = initial ?? todayYmd();
    return { year: anchor.year, month: anchor.month };
  });
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const target =
      gridRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ??
      gridRef.current?.querySelector<HTMLButtonElement>('[data-outside="false"]');
    target?.focus();
    // Only on open.
  }, []);

  const years = useMemo(() => {
    const centre = view.year;
    return Array.from({ length: 21 }, (_, index) => centre - 10 + index);
  }, [view.year]);

  const move = (step: number) =>
    setView(({ year, month }) => {
      const next = month + step;
      return { year: year + Math.floor(next / 12), month: ((next % 12) + 12) % 12 };
    });

  const choose = (next: Ymd) => {
    setSelected(next);
    setView({ year: next.year, month: next.month });
  };

  const dayText = selected && selected.year === view.year && selected.month === view.month ? String(selected.day) : '';

  return (
    <dialog // NOSONAR: swallows pointer events so the portalled calendar never reaches host click handlers
      open
      className="mixed-rw-calendar"
      aria-labelledby={titleId}
      data-row-calendar
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <p className="mixed-rw-calendar-title" id={titleId}>
        {title}
      </p>
      <div className="mixed-rw-calendar-fields">
        <select
          aria-label="Month"
          value={view.month}
          onChange={(event) => setView((current) => ({ ...current, month: Number(event.target.value) }))}
        >
          {MONTHS.map((name, index) => (
            <option key={name} value={index}>
              {name}
            </option>
          ))}
        </select>
        <input
          aria-label="Day"
          inputMode="numeric"
          value={dayText}
          onChange={(event) => {
            const day = Number(event.target.value.replace(/\D/g, '').slice(0, 2));
            if (day >= 1 && day <= daysIn(view.year, view.month)) choose({ ...view, day });
          }}
        />
        <select
          aria-label="Year"
          value={view.year}
          onChange={(event) => setView((current) => ({ ...current, year: Number(event.target.value) }))}
        >
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
      </div>
      <div className="mixed-rw-calendar-nav">
        <button type="button" aria-label="Previous month" onClick={() => move(-1)}>
          <Icon name="chevron-left" size="sm" decorative />
        </button>
        <span aria-live="polite">
          {MONTHS[view.month]} {view.year}
        </span>
        <button type="button" aria-label="Next month" onClick={() => move(1)}>
          <Icon name="chevron-right" size="sm" decorative />
        </button>
      </div>
      <div className="mixed-rw-calendar-grid" ref={gridRef}>
        {WEEKDAYS.map((weekday) => (
          <span key={weekday} className="mixed-rw-calendar-weekday" aria-hidden="true">
            {weekday}
          </span>
        ))}
        {monthGrid(view.year, view.month).map((cell) => {
          const isSelected =
            selected !== null &&
            selected.year === cell.year &&
            selected.month === cell.month &&
            selected.day === cell.day;
          return (
            <button
              key={toIso(cell)}
              type="button"
              className="mixed-rw-calendar-day"
              data-outside={cell.outside ? 'true' : 'false'}
              aria-pressed={isSelected}
              aria-label={`${cell.day} ${MONTHS[cell.month]} ${cell.year}`}
              onClick={() => choose(cell)}
              onDoubleClick={() => onApply(toIso(cell))}
            >
              {cell.day}
            </button>
          );
        })}
      </div>
      <div className="mixed-rw-calendar-footer">
        <span>Single Day</span>
        <button type="button" className="mixed-rw-calendar-clear" onClick={onClear}>
          Clear
        </button>
        <button
          type="button"
          className="mixed-rw-calendar-apply"
          disabled={!selected}
          onClick={() => {
            if (selected) onApply(toIso(selected));
          }}
        >
          Apply
        </button>
      </div>
    </dialog>
  );
};
