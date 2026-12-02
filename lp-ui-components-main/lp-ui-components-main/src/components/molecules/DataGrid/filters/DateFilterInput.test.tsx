import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/react';
import type { CustomDateProps } from 'ag-grid-react';
import { DateFilterInput } from './DateFilterInput';

/**
 * DateFilterInput is the `agDateInput` adapter for AG Grid's native date
 * filter. jsdom cannot mount the full native filter, so these tests render the
 * adapter inside a stub `.ag-filter` DOM that mimics the parts it reads:
 *  - the operator option text it relabels (Equals -> Single Day, Between -> Date Range),
 *  - the `.ag-filter-date-from` wrapper it uses to resolve the "Start" label,
 *  - the `onDateChange` callback that carries the native Date model.
 *
 * Plain DOM assertions are used (no jest-dom matchers): this project's test
 * setup does not register @testing-library/jest-dom.
 */

function stubProps(overrides?: Partial<CustomDateProps>): CustomDateProps {
  return {
    date: null,
    onDateChange: vi.fn(),
    onFocusIn: vi.fn(),
    ...overrides,
  } as unknown as CustomDateProps;
}

/** Renders the adapter inside a stub native-filter DOM scaffold. */
function renderInFilter(props: CustomDateProps) {
  const result = render(
    <div className="ag-filter">
      <div className="ag-filter-body-wrapper">
        <div className="ag-filter-body">
          <div className="ag-filter-date-from">
            <DateFilterInput {...props} />
          </div>
        </div>
      </div>
      <div className="ag-filter-apply-panel">
        <button type="button" className="ag-filter-apply-panel-apply-button">
          Apply
        </button>
      </div>
    </div>,
  );
  const input = (part: 'month' | 'day' | 'year') =>
    result.container.querySelector<HTMLInputElement>(`input[aria-label$=": ${part}"]`)!;
  return { ...result, input };
}

describe('DateFilterInput — Start label resolution', () => {
  it('labels the input "Start" when hosted in .ag-filter-date-from', async () => {
    const { container } = renderInFilter(stubProps());
    await waitFor(() => {
      const label = container.querySelector('.lp-compact-date__label')?.textContent;
      expect(label).toBe('Start');
    });
  });
});

describe('DateFilterInput — value conversion', () => {
  it('seeds segments from the native Date model', () => {
    const { input } = renderInFilter(stubProps({ date: new Date(2020, 2, 5) }));
    expect(input('month').value).toBe('March');
    expect(input('day').value).toBe('5');
    expect(input('year').value).toBe('2020');
  });

  it('calls onDateChange with a Date when a complete date is entered', () => {
    const onDateChange = vi.fn();
    const { input } = renderInFilter(stubProps({ onDateChange }));

    fireEvent.change(input('month'), { target: { value: 'March' } });
    fireEvent.blur(input('month'));
    fireEvent.change(input('day'), { target: { value: '5' } });
    fireEvent.blur(input('day'));
    fireEvent.change(input('year'), { target: { value: '2020' } });
    fireEvent.blur(input('year'));

    expect(onDateChange).toHaveBeenCalled();
    const arg = onDateChange.mock.calls.at(-1)?.[0] as Date;
    expect(arg).toBeInstanceOf(Date);
    expect(arg.getFullYear()).toBe(2020);
    expect(arg.getMonth()).toBe(2); // March (0-based)
    expect(arg.getDate()).toBe(5);
  });
});
