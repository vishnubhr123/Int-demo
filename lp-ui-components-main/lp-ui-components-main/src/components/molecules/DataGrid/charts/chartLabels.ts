/**
 * Category labels for DataGrid Integrated Charts (GRID-209).
 *
 * AG Grid charts read raw cell values, never the column's `valueFormatter`. So a date column
 * shown as `11/19/2026` in the grid is labelled `2026-11-19` in its chart, and a pie chart drops
 * any row whose label is blank. These pure helpers give every chart the same display rules:
 * ISO dates use the grid's date format, and blank values show as `-`.
 *
 * @internal
 */

/** Default display format for dates in chart labels. */
export const DEFAULT_CHART_DATE_FORMAT = 'MM/DD/YYYY';

/** Label shown for a blank category value. */
export const BLANK_CHART_LABEL = '-';

/** `YYYY-MM-DD` at the start of the value. */
const ISO_DATE_PREFIX = /^(\d{4})-(\d{2})-(\d{2})/;

/** What may follow the date: nothing, or a time introduced by `T` or a space (`T00:00:00`). */
const TIME_SUFFIX = /^[T ]\d{2}:\d{2}/;

/** Format tokens, longest first so `YYYY` wins over `YY` and `MM` over `M`. */
const DATE_TOKENS = /YYYY|YY|MM|M|DD|D/g;

/** Resolves `charts.dateFormat`: a non-blank string, otherwise the default. */
export function resolveChartDateFormat(format: unknown): string {
  return typeof format === 'string' && format.trim().length > 0 ? format.trim() : DEFAULT_CHART_DATE_FORMAT;
}

/** Formats calendar parts with `YYYY`, `YY`, `MM`, `M`, `DD` and `D`; other characters are kept. */
function applyDateFormat(year: number, month: number, day: number, format: string): string {
  const parts: Record<string, string> = {
    YYYY: String(year).padStart(4, '0'),
    YY: String(year % 100).padStart(2, '0'),
    MM: String(month).padStart(2, '0'),
    M: String(month),
    DD: String(day).padStart(2, '0'),
    D: String(day),
  };
  return format.replaceAll(DATE_TOKENS, (token) => parts[token]);
}

/**
 * Formats an ISO date string (`2026-11-19`, `2026-11-19T00:00:00`, `2026-11-19 00:00:00`) or a
 * `Date`. Returns `null` for anything else, so non-date values keep the chart's default text.
 * The calendar date is taken as written; no time-zone shift is applied to an ISO string.
 */
export function formatChartDate(value: unknown, format: string): string | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return applyDateFormat(value.getFullYear(), value.getMonth() + 1, value.getDate(), format);
  }
  if (typeof value !== 'string') return null;
  const text = value.trim();
  const match = ISO_DATE_PREFIX.exec(text);
  if (!match) return null;
  const rest = text.slice(match[0].length);
  if (rest !== '' && !TIME_SUFFIX.test(rest)) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isCalendarDate(year, month, day)) return null;
  return applyDateFormat(year, month, day, format);
}

/** True for a real calendar date (rejects `2026-02-31`, `2026-13-01`). */
function isCalendarDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * AG Grid wraps cartesian chart categories as `{ id, value, toString }`; pie charts receive the
 * raw value. Returns the raw value in both cases.
 */
export function unwrapCategoryValue(value: unknown): unknown {
  if (value !== null && typeof value === 'object' && !(value instanceof Date) && 'value' in value) {
    return (value as { value: unknown }).value;
  }
  return value;
}

/** True for `null`, `undefined` and empty or whitespace-only strings. */
export function isBlankCategory(value: unknown): boolean {
  return value == null || (typeof value === 'string' && value.trim() === '');
}

/**
 * The label for a chart category: `-` when blank, the formatted date for an ISO date or `Date`,
 * otherwise `undefined`, which tells AG Charts to keep its default text.
 */
export function formatChartCategory(value: unknown, dateFormat: string): string | undefined {
  const raw = unwrapCategoryValue(value);
  if (isBlankCategory(raw)) return BLANK_CHART_LABEL;
  return formatChartDate(raw, dateFormat) ?? undefined;
}
