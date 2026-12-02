import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import {
  CompactDateInput,
  isISODate,
  toISODateFromParts,
  type ISODate,
} from './CompactDateInput';

/**
 * CompactDateInput is the Month / Day / Year typeable field (plus a calendar
 * popup) used by the native date filter via DateFilterInput. These tests cover
 * the pure ISO helpers, segment parsing / rendering, the complete-date emit,
 * and the calendar popup opening.
 *
 * Plain DOM assertions are used (no jest-dom matchers): this project's test
 * setup does not register @testing-library/jest-dom.
 */

describe('CompactDateInput — ISO helpers', () => {
  it('isISODate accepts real dates and rejects malformed / impossible ones', () => {
    expect(isISODate('2020-02-29')).toBe(true); // leap year
    expect(isISODate('2021-02-29')).toBe(false); // not a leap year
    expect(isISODate('2020-13-01')).toBe(false); // month out of range
    expect(isISODate('2020-1-1')).toBe(false); // not zero-padded
    expect(isISODate('')).toBe(false);
    expect(isISODate(20200101)).toBe(false);
  });

  it('toISODateFromParts zero-pads and validates', () => {
    expect(toISODateFromParts(2020, 3, 5)).toBe('2020-03-05');
    expect(toISODateFromParts(2020, 2, 30)).toBeNull(); // Feb has no 30th
  });
});

function renderInput(overrides?: Partial<Parameters<typeof CompactDateInput>[0]>) {
  const onValueChange = vi.fn();
  const result = render(
    <CompactDateInput
      label="Start"
      value={null}
      onValueChange={onValueChange}
      {...overrides}
    />,
  );
  const input = (part: 'month' | 'day' | 'year') =>
    result.getByLabelText(`Start date: ${part}`) as HTMLInputElement;
  return { onValueChange, ...result, input };
}

describe('CompactDateInput — rendering', () => {
  it('renders the label and three segment inputs', () => {
    const { getByText, input } = renderInput();
    expect(getByText('Start')).toBeTruthy();
    expect(input('month')).toBeTruthy();
    expect(input('day')).toBeTruthy();
    expect(input('year')).toBeTruthy();
  });

  it('seeds the segments from a controlled value', () => {
    const { input } = renderInput({ value: '2020-03-05' as ISODate });
    expect(input('month').value).toBe('March');
    expect(input('day').value).toBe('5');
    expect(input('year').value).toBe('2020');
  });
});

describe('CompactDateInput — emitting', () => {
  it('emits a canonical ISO date once all three segments are valid', () => {
    const { onValueChange, input } = renderInput();
    fireEvent.change(input('month'), { target: { value: 'March' } });
    fireEvent.blur(input('month'));
    fireEvent.change(input('day'), { target: { value: '5' } });
    fireEvent.blur(input('day'));
    fireEvent.change(input('year'), { target: { value: '2020' } });
    fireEvent.blur(input('year'));
    expect(onValueChange).toHaveBeenCalledWith('2020-03-05');
  });

  it('accepts a numeric month and a month-name prefix', () => {
    const { onValueChange, input } = renderInput();
    fireEvent.change(input('month'), { target: { value: 'Dec' } }); // prefix of December
    fireEvent.blur(input('month'));
    fireEvent.change(input('day'), { target: { value: '31' } });
    fireEvent.blur(input('day'));
    fireEvent.change(input('year'), { target: { value: '1999' } });
    fireEvent.blur(input('year'));
    expect(onValueChange).toHaveBeenLastCalledWith('1999-12-31');
  });

  it('does not emit while the date is incomplete', () => {
    const { onValueChange, input } = renderInput();
    fireEvent.change(input('month'), { target: { value: 'March' } });
    fireEvent.blur(input('month'));
    expect(onValueChange).not.toHaveBeenCalled();
  });
});

describe('CompactDateInput — calendar', () => {
  it('opens the calendar grid when the calendar button is clicked', () => {
    const { getByRole } = renderInput({ value: '2020-03-05' as ISODate });
    const calendarButton = getByRole('button', { name: /open start date calendar/i });
    fireEvent.click(calendarButton);
    expect(getByRole('grid', { name: /march 2020/i })).toBeTruthy();
  });

  it('keeps a month segment empty (and clears the date) when it is emptied in one go', () => {
    const onValueClear = vi.fn();
    const { input } = renderInput({ value: '2020-03-05' as ISODate, onValueClear });
    fireEvent.focus(input('month'));
    fireEvent.change(input('month'), { target: { value: '' } });
    fireEvent.blur(input('month'));
    expect(input('month').value).toBe('');
    expect(onValueClear).toHaveBeenCalledTimes(1);
    expect(input('year').value).toBe('2020');
  });

  it('keeps a year segment empty when it is emptied in one go', () => {
    const onValueClear = vi.fn();
    const { input } = renderInput({ value: '2020-03-05' as ISODate, onValueClear });
    fireEvent.focus(input('year'));
    fireEvent.change(input('year'), { target: { value: '' } });
    fireEvent.blur(input('year'));
    expect(input('year').value).toBe('');
    expect(onValueClear).toHaveBeenCalledTimes(1);
  });

  it('shows a scrollable month list and picks an option', () => {
    const { input, getByRole, getAllByRole, queryByRole, onValueChange } = renderInput({
      value: '2020-03-05' as ISODate,
    });
    fireEvent.focus(input('month'));
    expect(queryByRole('listbox')).toBeNull(); // focus alone must not open the list
    fireEvent.click(input('month'));
    expect(getByRole('listbox', { name: /month options/i })).toBeTruthy();
    expect(getAllByRole('option')).toHaveLength(12);
    fireEvent.click(getByRole('option', { name: 'June' }));
    expect(onValueChange).toHaveBeenCalledWith('2020-06-05');
    expect(queryByRole('listbox')).toBeNull();
  });

  it('emits the date and closes the calendar when a day is clicked', () => {
    const { getByRole, queryByRole, onValueChange } = renderInput({ value: '2020-03-05' as ISODate });
    fireEvent.click(getByRole('button', { name: /open start date calendar/i }));
    fireEvent.click(getByRole('gridcell', { name: /march 12, 2020/i }));
    expect(onValueChange).toHaveBeenCalledWith('2020-03-12');
    expect(queryByRole('grid')).toBeNull();
  });
});

describe('CompactDateInput - overlay placement in the floating Filters dialog', () => {
  const renderInHost = (inHost: boolean) => {
    const host = document.createElement('div');
    if (inHost) host.className = 'lp-datagrid-filter-panel__host';
    document.body.appendChild(host);
    const utils = render(<CompactDateInput label="Start" value={null} onValueChange={vi.fn()} />, { container: host });
    const input = (part: string) => utils.getByLabelText(`Start date: ${part}`, { selector: 'input' });
    return { ...utils, input, cleanup: () => host.remove() };
  };

  it('opens the option list over the dialog (fixed), below the field', () => {
    const { input, getByRole, cleanup } = renderInHost(true);
    const field = input('month').closest('label')!;
    field.getBoundingClientRect = () =>
      ({
        left: 20,
        right: 140,
        top: 100,
        bottom: 140,
        width: 120,
        height: 40,
        x: 20,
        y: 100,
        toJSON: () => ({}),
      }) as DOMRect;
    fireEvent.click(input('month'));
    const list = getByRole('listbox', { name: /month options/i });
    expect(list.style.position).toBe('fixed');
    expect(list.style.top).toBe('144px');
    expect(list.style.left).toBe('20px');
    expect(list.style.width).toBe('120px');
    cleanup();
  });

  it('opens the calendar over the dialog (fixed)', () => {
    const { getByRole, cleanup } = renderInHost(true);
    fireEvent.click(getByRole('button', { name: /open start date calendar/i }));
    expect(getByRole('grid').style.position).toBe('fixed');
    cleanup();
  });

  it('keeps the stylesheet placement elsewhere (column filter popup)', () => {
    const { input, getByRole, cleanup } = renderInHost(false);
    fireEvent.click(input('month'));
    expect(getByRole('listbox', { name: /month options/i }).style.position).toBe('');
    cleanup();
  });
});

describe('CompactDateInput - calendar keeps the chosen Month and Year', () => {
  it('picking a Day from the calendar uses the Month and Year already chosen, not today', () => {
    // Arrange: "today" is in a different month and year than the one the user picks
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 1));
    try {
      const { input, onValueChange, getByLabelText, getByRole } = renderInput();
      fireEvent.change(input('month'), { target: { value: 'October' } });
      fireEvent.blur(input('month'), { target: { value: 'October' } });
      fireEvent.change(input('year'), { target: { value: '2025' } });
      fireEvent.blur(input('year'), { target: { value: '2025' } });

      // Act: open the Day calendar and pick the 15th
      fireEvent.click(getByLabelText('Open start date calendar'));
      expect(getByRole('grid').getAttribute('aria-label')).toBe('October 2025');
      fireEvent.click(getByLabelText('Wednesday, October 15, 2025'));

      // Assert
      expect(onValueChange).toHaveBeenLastCalledWith('2025-10-15');
      expect(input('month').value).toBe('October');
      expect(input('year').value).toBe('2025');
    } finally {
      vi.useRealTimers();
    }
  });
});