import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import type { SetFilterModel } from 'ag-grid-community';
import { CategoryFloatingFilter } from './CategoryFloatingFilter';

/**
 * CategoryFloatingFilter is a controlled, presentational summary button for a
 * bounded-value (Set Filter) column. It renders a summary of the grid-owned
 * Set Filter model and opens the native popup via `showParentFilter`. It holds
 * no local state, so these tests drive it purely through props.
 */

function renderFilter(
  model: SetFilterModel | null,
  showParentFilter = vi.fn(),
  label = 'Region',
) {
  const props = {
    model,
    showParentFilter,
    column: { getColDef: () => ({ headerName: label }) },
    label,
  } as unknown as Parameters<typeof CategoryFloatingFilter>[0];

  return { showParentFilter, ...render(<CategoryFloatingFilter {...props} />) };
}

describe('CategoryFloatingFilter — summary rendering', () => {
  it('shows "All" when the model is null (filter inactive)', () => {
    const { getByRole } = renderFilter(null);
    expect(getByRole('button').textContent).toContain('All');
  });

  it('shows "None" when the model is active but no values are selected', () => {
    const { getByRole } = renderFilter({ filterType: 'set', values: [] });
    expect(getByRole('button').textContent).toContain('None');
  });

  it('shows the single value when exactly one is selected', () => {
    const { getByRole } = renderFilter({ filterType: 'set', values: ['North'] });
    expect(getByRole('button').textContent).toContain('North');
  });

  it('maps a single selected value to its label via formatValue (fallback)', () => {
    const props = {
      model: { filterType: 'set', values: ['16'] },
      showParentFilter: vi.fn(),
      column: { getColDef: () => ({ headerName: 'Practice Type' }) },
      label: 'Practice Type',
      formatValue: (v: string) => (v === '16' ? 'Cardiology' : v),
    } as unknown as Parameters<typeof CategoryFloatingFilter>[0];
    const { getByRole } = render(<CategoryFloatingFilter {...props} />);
    expect(getByRole('button').textContent).toContain('Cardiology');
    expect(getByRole('button').textContent).not.toContain('16');
  });

  it('resolves the label from filterParams.valueFormatter (where set filters put it) over a stale formatValue', () => {
    const props = {
      model: { filterType: 'set', values: ['16'] },
      showParentFilter: vi.fn(),
      column: {
        getColDef: () => ({
          headerName: 'Practice Type',
          // Set filters put the id->label formatter on filterParams, kept current
          // by AG Grid as options load. The passed formatValue is stale here.
          filterParams: {
            valueFormatter: (p: { value: string }) =>
              p.value === '16' ? 'Cardiology' : p.value,
          },
        }),
      },
      label: 'Practice Type',
      formatValue: (v: string) => v, // stale: would show the raw id
    } as unknown as Parameters<typeof CategoryFloatingFilter>[0];
    const { getByRole } = render(<CategoryFloatingFilter {...props} />);
    expect(getByRole('button').textContent).toContain('Cardiology');
    expect(getByRole('button').textContent).not.toContain('16');
  });

  it('shows "N selected" when more than one value is selected', () => {
    const { getByRole } = renderFilter({
      filterType: 'set',
      values: ['North', 'South', 'East'],
    });
    expect(getByRole('button').textContent).toContain('3 selected');
  });
});

describe('CategoryFloatingFilter — active state + interaction', () => {
  it('marks the control active (aria + class) only when the model is set', () => {
    const { getByRole, rerender } = renderFilter(null);
    const button = getByRole('button');
    expect(button.getAttribute('data-filter-active')).toBe('false');
    expect(button.className).not.toContain('ag-runtime-filter-active');

    const props = {
      model: { filterType: 'set', values: ['North'] },
      showParentFilter: vi.fn(),
      column: { getColDef: () => ({ headerName: 'Region' }) },
      label: 'Region',
    } as unknown as Parameters<typeof CategoryFloatingFilter>[0];
    rerender(<CategoryFloatingFilter {...props} />);
    expect(button.getAttribute('data-filter-active')).toBe('true');
    expect(button.className).toContain('ag-runtime-filter-active');
  });

  it('opens the parent Set Filter popup when clicked', () => {
    const { getByRole, showParentFilter } = renderFilter(null);
    fireEvent.click(getByRole('button'));
    expect(showParentFilter).toHaveBeenCalledTimes(1);
  });

  it('builds an accessible label from the column label and summary', () => {
    const { getByRole } = renderFilter({ filterType: 'set', values: ['North'] });
    expect(getByRole('button').getAttribute('aria-label')).toBe(
      'Filter Region: North',
    );
  });
});
