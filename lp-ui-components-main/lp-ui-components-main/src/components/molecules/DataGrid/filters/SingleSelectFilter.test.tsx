import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, within } from '@testing-library/react';
import { SingleSelectFilter } from './SingleSelectFilter';
import { createSingleSelectFilterHandler } from './singleSelectFilterHandler';
import type { SingleSelectFilterModel } from './singleSelectFilterHandler';
import type { CustomFilterDisplayProps } from 'ag-grid-react';
import type {
  CreateFilterHandlerFuncParams,
  DoesFilterPassParams,
} from 'ag-grid-community';

/**
 * Under AG Grid v36 `enableFilterHandlers`, the single-select filter is split:
 *  - a stateless HANDLER that owns doesFilterPass (row matching), and
 *  - a controlled DISPLAY component that reads `model` and reports via
 *    `onModelChange` — holding NO local state.
 *
 * Because the display and the floating filter are both controlled by the same
 * grid-owned model, they cannot show different values. These tests verify each
 * piece in isolation (jsdom cannot open the header-menu popup end-to-end).
 */

type DisplayProps = CustomFilterDisplayProps<
  unknown,
  unknown,
  SingleSelectFilterModel
> & {
  options?: { value: string; label?: string }[];
  allOptionLabel?: string;
};

const FILTER_PARAMS = {
  options: [
    { value: 'North', label: 'North Region' },
    { value: 'South', label: 'South Region' },
  ],
  allOptionLabel: 'All regions',
};

function renderDisplay(
  model: SingleSelectFilterModel | null,
  onModelChange: (m: SingleSelectFilterModel | null) => void,
) {
  const props = {
    model,
    onModelChange,
    // Config lives on colDef.filterParams (matches how DataGrid wires it).
    colDef: {
      field: 'region',
      headerName: 'Region',
      filterParams: FILTER_PARAMS,
    },
  } as unknown as DisplayProps;

  return render(<SingleSelectFilter {...props} />);
}

const rowParams = (
  region: string,
  model: SingleSelectFilterModel | null,
): DoesFilterPassParams<unknown, unknown, SingleSelectFilterModel> =>
  ({ data: { region }, model }) as unknown as DoesFilterPassParams<
    unknown,
    unknown,
    SingleSelectFilterModel
  >;

function makeHandler() {
  return createSingleSelectFilterHandler({
    colDef: { field: 'region' },
    column: { getColId: () => 'region' },
  } as unknown as CreateFilterHandlerFuncParams);
}

/** Handler for a virtual filter: no colDef.field, only a colId. */
function makeVirtualHandler() {
  return createSingleSelectFilterHandler({
    colDef: {},
    column: { getColId: () => 'region' },
  } as unknown as CreateFilterHandlerFuncParams);
}

describe('SingleSelectFilter — controlled display component', () => {
  it('renders the value from the model prop (no local state)', () => {
    const { getByRole, rerender } = renderDisplay(
      { filterType: 'singleSelect', value: 'South' },
      vi.fn(),
    );
    expect(getByRole('combobox').textContent).toContain('South Region');

    // Changing the model prop updates the display — proving it is controlled.
    const props = {
      model: { filterType: 'singleSelect', value: 'North' },
      onModelChange: vi.fn(),
      colDef: {
        field: 'region',
        headerName: 'Region',
        filterParams: FILTER_PARAMS,
      },
    } as unknown as DisplayProps;
    rerender(<SingleSelectFilter {...props} />);
    expect(getByRole('combobox').textContent).toContain('North Region');
  });

  it('shows the All-option placeholder when model is null', () => {
    const { getByRole } = renderDisplay(null, vi.fn());
    expect(getByRole('combobox').textContent).toContain('All regions');
  });

  it('reports a model via onModelChange when an option is picked', () => {
    const onModelChange = vi.fn();
    const { getByRole } = renderDisplay(null, onModelChange);

    fireEvent.click(getByRole('combobox'));
    const listbox = document.querySelector('[role="listbox"]');
    if (!listbox) throw new Error('listbox did not open');
    const north = within(listbox as HTMLElement)
      .getAllByRole('option')
      .find(
        (o) =>
          o
            .querySelector('.lp-single-select__option-label')
            ?.textContent?.trim() === 'North Region',
      );
    if (!north) throw new Error('North option not found');
    fireEvent.click(north);

    expect(onModelChange).toHaveBeenCalledWith({
      filterType: 'singleSelect',
      value: 'North',
    });
  });

  it('reports null (clears filter) when the All option is picked', () => {
    const onModelChange = vi.fn();
    const { getByRole } = renderDisplay(
      { filterType: 'singleSelect', value: 'North' },
      onModelChange,
    );

    fireEvent.click(getByRole('combobox'));
    const listbox = document.querySelector('[role="listbox"]');
    if (!listbox) throw new Error('listbox did not open');
    const all = within(listbox as HTMLElement)
      .getAllByRole('option')
      .find(
        (o) =>
          o
            .querySelector('.lp-single-select__option-label')
            ?.textContent?.trim() === 'All regions',
      );
    if (!all) throw new Error('All option not found');
    fireEvent.click(all);

    expect(onModelChange).toHaveBeenCalledWith(null);
  });
});

describe('createSingleSelectFilterHandler — row matching', () => {
  it('passes every row when the model is null (inactive)', () => {
    const handler = makeHandler();
    expect(handler.doesFilterPass(rowParams('North', null))).toBe(true);
    expect(handler.doesFilterPass(rowParams('South', null))).toBe(true);
  });

  it('passes only rows matching the model value', () => {
    const handler = makeHandler();
    const model: SingleSelectFilterModel = {
      filterType: 'singleSelect',
      value: 'North',
    };
    expect(handler.doesFilterPass(rowParams('North', model))).toBe(true);
    expect(handler.doesFilterPass(rowParams('South', model))).toBe(false);
  });

  it('serialises the model to a string for the tool panel / read-only display', () => {
    const handler = makeHandler();
    expect(
      handler.getModelAsString?.({ filterType: 'singleSelect', value: 'North' }),
    ).toBe('North');
    expect(handler.getModelAsString?.(null)).toBe('');
  });

  it('matches rows via colId when the column has no field (virtual/sidebar filter)', () => {
    // Regression: virtual filters in the Filters Tool Panel have no colDef.field,
    // only a colId. Without the colId fallback, doesFilterPass returned true for
    // every row and the sidebar single-select filter did nothing.
    const handler = makeVirtualHandler();
    const model: SingleSelectFilterModel = {
      filterType: 'singleSelect',
      value: 'North',
    };
    expect(handler.doesFilterPass(rowParams('North', model))).toBe(true);
    expect(handler.doesFilterPass(rowParams('South', model))).toBe(false);
  });
});
