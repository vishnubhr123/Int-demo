import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  BLANK_CHART_LABEL,
  DEFAULT_CHART_DATE_FORMAT,
  formatChartCategory,
  formatChartDate,
  isBlankCategory,
  resolveChartDateFormat,
  unwrapCategoryValue,
} from './chartLabels';

/** AG Grid's cartesian category wrapper (`transformCategoryData`). */
const wrapped = (value: unknown) => ({ id: 0, value, toString: () => String(value ?? '') });

describe('chartLabels — dates (GRID-209)', () => {
  it('formats ISO dates in the default MM/DD/YYYY format', () => {
    expect(formatChartDate('2026-11-19', DEFAULT_CHART_DATE_FORMAT)).toBe('11/19/2026');
    expect(formatChartDate('2026-01-05T00:00:00', DEFAULT_CHART_DATE_FORMAT)).toBe('01/05/2026');
    expect(formatChartDate('2026-01-05 13:45:10', DEFAULT_CHART_DATE_FORMAT)).toBe('01/05/2026');
    expect(formatChartDate('2026-01-05T13:45:10.123Z', DEFAULT_CHART_DATE_FORMAT)).toBe('01/05/2026');
  });

  it('keeps the calendar date of an ISO string, with no time-zone shift', () => {
    expect(formatChartDate('2026-12-31T23:30:00-08:00', DEFAULT_CHART_DATE_FORMAT)).toBe('12/31/2026');
  });

  it('supports the YYYY / YY / MM / M / DD / D tokens and keeps other characters', () => {
    expect(formatChartDate('2026-03-07', 'DD/MM/YYYY')).toBe('07/03/2026');
    expect(formatChartDate('2026-03-07', 'D.M.YY')).toBe('7.3.26');
    expect(formatChartDate('2026-03-07', 'YYYY-MM-DD')).toBe('2026-03-07');
  });

  it('formats Date values by their local calendar date', () => {
    expect(formatChartDate(new Date(2026, 10, 19, 15, 0), DEFAULT_CHART_DATE_FORMAT)).toBe('11/19/2026');
    expect(formatChartDate(new Date(Number.NaN), DEFAULT_CHART_DATE_FORMAT)).toBeNull();
  });

  it('returns null for values that are not dates, so the chart keeps its default text', () => {
    for (const value of ['Babloo', '2026-13-01', '2026-11-32', '2026-02-31', '2026-11-19x', '11/19/2026', '20261119', 42, true, null, {}]) {
      expect(formatChartDate(value, DEFAULT_CHART_DATE_FORMAT)).toBeNull();
    }
  });

  it('resolves charts.dateFormat to a trimmed non-blank string, else the default', () => {
    expect(resolveChartDateFormat(undefined)).toBe(DEFAULT_CHART_DATE_FORMAT);
    expect(resolveChartDateFormat('   ')).toBe(DEFAULT_CHART_DATE_FORMAT);
    expect(resolveChartDateFormat(12)).toBe(DEFAULT_CHART_DATE_FORMAT);
    expect(resolveChartDateFormat(' DD/MM/YYYY ')).toBe('DD/MM/YYYY');
  });
});

describe('chartLabels — blanks and category values (GRID-209)', () => {
  it('treats null, undefined and blank strings as blank', () => {
    expect([null, undefined, '', '   '].every(isBlankCategory)).toBe(true);
    expect([0, 'a', ' a ', false].some(isBlankCategory)).toBe(false);
  });

  it('unwraps AG Grid cartesian category objects and leaves raw pie values as they are', () => {
    expect(unwrapCategoryValue(wrapped('2026-11-19'))).toBe('2026-11-19');
    expect(unwrapCategoryValue(wrapped(null))).toBeNull();
    expect(unwrapCategoryValue('B')).toBe('B');
    const date = new Date(2026, 0, 1);
    expect(unwrapCategoryValue(date)).toBe(date);
  });

  it('labels blanks "-", formats dates, and leaves other values to the chart default', () => {
    expect(formatChartCategory(null, DEFAULT_CHART_DATE_FORMAT)).toBe(BLANK_CHART_LABEL);
    expect(formatChartCategory('', DEFAULT_CHART_DATE_FORMAT)).toBe(BLANK_CHART_LABEL);
    expect(formatChartCategory(wrapped(null), DEFAULT_CHART_DATE_FORMAT)).toBe(BLANK_CHART_LABEL);
    expect(formatChartCategory('2026-11-19', DEFAULT_CHART_DATE_FORMAT)).toBe('11/19/2026');
    expect(formatChartCategory(wrapped('2026-11-19'), 'DD/MM/YYYY')).toBe('19/11/2026');
    expect(formatChartCategory('Babloo', DEFAULT_CHART_DATE_FORMAT)).toBeUndefined();
    expect(formatChartCategory(wrapped(42), DEFAULT_CHART_DATE_FORMAT)).toBeUndefined();
  });

  it('P: any valid calendar date round-trips through the YYYY-MM-DD format', () => {
    fc.assert(
      fc.property(fc.date({ min: new Date(1000, 0, 1), max: new Date(9999, 11, 31), noInvalidDate: true }), (date) => {
        const pad = (n: number, len = 2) => String(n).padStart(len, '0');
        const iso = `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
        expect(formatChartDate(iso, 'YYYY-MM-DD')).toBe(iso);
        expect(formatChartDate(date, 'YYYY-MM-DD')).toBe(iso);
      }),
    );
  });

  it('P: a non-blank value that is not a date always keeps the chart default (undefined)', () => {
    fc.assert(
      fc.property(
        fc.string().filter((s) => s.trim() !== '' && !/^\d{4}-\d{2}-\d{2}/.test(s.trim())),
        (text) => {
          expect(formatChartCategory(text, DEFAULT_CHART_DATE_FORMAT)).toBeUndefined();
          expect(formatChartCategory(wrapped(text), DEFAULT_CHART_DATE_FORMAT)).toBeUndefined();
        },
      ),
    );
  });
});
