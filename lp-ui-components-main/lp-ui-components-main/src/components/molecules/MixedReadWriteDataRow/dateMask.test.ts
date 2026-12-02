import { describe, expect, it } from 'vitest';
import { isoToDateDisplay, maskDateInput, resolveDateInput } from './dateMask';

describe('dateMask', () => {
  it.each([
    ['', ''],
    ['1', '1'],
    ['110', '11 / 0'],
    ['11022026', '11 / 02 / 2026'],
    ['11/02/2026x9', '11 / 02 / 2026'],
  ])('masks %j as %j', (raw, masked) => expect(maskDateInput(raw)).toBe(masked));

  it('resolves delimited and digit entries to ISO', () => {
    expect(resolveDateInput('1/2/2026')).toMatchObject({
      isoDate: '2026-01-02',
      display: '01 / 02 / 2026',
      valid: true,
    });
    expect(resolveDateInput('01022026').isoDate).toBe('2026-01-02');
  });

  it('reports empty, incomplete and impossible dates', () => {
    expect(resolveDateInput('  ')).toMatchObject({ valid: true, reason: 'empty', isoDate: null });
    expect(resolveDateInput('1102')).toMatchObject({ valid: false, reason: 'incomplete' });
    expect(resolveDateInput('02/30/2026')).toMatchObject({ valid: false, reason: 'invalid-date', complete: true });
  });

  it('formats ISO for display and rejects anything else', () => {
    expect(isoToDateDisplay('2026-11-02')).toBe('11 / 02 / 2026');
    expect(isoToDateDisplay('2026-11-02T00:00:00Z')).toBe('11 / 02 / 2026');
    expect(isoToDateDisplay('nope')).toBe('');
    expect(isoToDateDisplay(null)).toBe('');
  });
});
