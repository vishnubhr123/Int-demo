/**
 * The design-system `MM / DD / YYYY` date typing mask, ported from `@propar-dave/ui-core`
 * (`maskLeapfrogDateInput` / `resolveLeapfrogDateInput`). Pure functions.
 *
 * @since 0.2.34
 */

/** Outcome of resolving a masked date entry. */
export interface DateMaskResult {
  /** Text to show (`MM / DD / YYYY`, or the partial mask while incomplete). */
  display: string;
  /** ISO `yyyy-mm-dd` when the entry is a real date, else null. */
  isoDate: string | null;
  /** All eight digits are present. */
  complete: boolean;
  /** Empty, or a real calendar date. */
  valid: boolean;
  reason?: 'empty' | 'incomplete' | 'invalid-date';
}

/** Applies the `MM / DD / YYYY` typing mask to raw input. */
export function maskDateInput(rawValue: string): string {
  const digits = rawValue.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)} / ${digits.slice(2)}`;
  return `${digits.slice(0, 2)} / ${digits.slice(2, 4)} / ${digits.slice(4)}`;
}

function partsFromDelimited(rawValue: string) {
  const parts = rawValue.trim().split(/\D+/).filter(Boolean);
  if (parts.length !== 3) return null;
  const [month, day, year] = parts;
  if (!month || !day || year?.length !== 4) return null;
  return { month, day, year };
}

function partsFromDigits(rawValue: string) {
  const digits = rawValue.replace(/\D/g, '').slice(0, 8);
  if (digits.length !== 8) return null;
  return { month: digits.slice(0, 2), day: digits.slice(2, 4), year: digits.slice(4, 8) };
}

function isRealDate(month: number, day: number, year: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Resolves a masked date entry to display text and an ISO value. */
export function resolveDateInput(rawValue: string): DateMaskResult {
  if (!rawValue.replace(/\D/g, '')) {
    return { display: '', isoDate: null, complete: false, valid: true, reason: 'empty' };
  }
  const parts = partsFromDelimited(rawValue) ?? partsFromDigits(rawValue);
  if (!parts) {
    return { display: maskDateInput(rawValue), isoDate: null, complete: false, valid: false, reason: 'incomplete' };
  }
  const month = parts.month.padStart(2, '0');
  const day = parts.day.padStart(2, '0');
  const display = `${month} / ${day} / ${parts.year}`;
  if (!isRealDate(Number(month), Number(day), Number(parts.year))) {
    return { display, isoDate: null, complete: true, valid: false, reason: 'invalid-date' };
  }
  return { display, isoDate: `${parts.year}-${month}-${day}`, complete: true, valid: true };
}

/** Formats an ISO `yyyy-mm-dd` (or a longer ISO timestamp) as `MM / DD / YYYY`; anything else returns ''. */
export function isoToDateDisplay(iso: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return match ? `${match[2]} / ${match[3]} / ${match[1]}` : '';
}
