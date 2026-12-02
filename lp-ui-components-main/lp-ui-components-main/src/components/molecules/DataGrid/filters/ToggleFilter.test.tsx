import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { ToggleFilter } from './ToggleFilter';
import { createToggleFilterHandler } from './toggleFilterHandler';
import type { ToggleFilterModel } from './toggleFilterHandler';
import type { CustomFilterDisplayProps } from 'ag-grid-react';
import type {
  CreateFilterHandlerFuncParams,
  DoesFilterPassParams,
} from 'ag-grid-community';

type DisplayProps = CustomFilterDisplayProps<unknown, unknown, ToggleFilterModel>;

function renderToggle(
  model: ToggleFilterModel | null,
  onModelChange: (m: ToggleFilterModel | null) => void,
) {
  const props = {
    model,
    onModelChange,
    // Config lives on colDef.filterParams (matches DataGrid wiring).
    colDef: {
      field: 'status',
      headerName: 'Status',
      filterParams: { trueValue: 'Shipped', label: 'Shipped orders only' },
    },
  } as unknown as DisplayProps;
  return render(<ToggleFilter {...props} />);
}

const rowParams = (
  status: string,
  model: ToggleFilterModel | null,
): DoesFilterPassParams<unknown, unknown, ToggleFilterModel> =>
  ({ data: { status }, model }) as unknown as DoesFilterPassParams<
    unknown,
    unknown,
    ToggleFilterModel
  >;

function makeHandler() {
  return createToggleFilterHandler({
    colDef: { field: 'status' },
    column: { getColId: () => 'status' },
  } as unknown as CreateFilterHandlerFuncParams);
}

/** Handler for a virtual filter: no colDef.field, only a colId. */
function makeVirtualHandler() {
  return createToggleFilterHandler({
    colDef: {},
    column: { getColId: () => 'status' },
  } as unknown as CreateFilterHandlerFuncParams);
}

describe('ToggleFilter — controlled display component', () => {
  it('renders unchecked when model is null and checked when active', () => {
    const { getByRole, rerender } = renderToggle(null, vi.fn());
    expect((getByRole('checkbox') as HTMLInputElement).checked).toBe(false);

    const props = {
      model: { filterType: 'toggle', active: true, trueValue: 'Shipped' },
      onModelChange: vi.fn(),
      colDef: {
        field: 'status',
        headerName: 'Status',
        filterParams: { trueValue: 'Shipped' },
      },
    } as unknown as DisplayProps;
    rerender(<ToggleFilter {...props} />);
    expect((getByRole('checkbox') as HTMLInputElement).checked).toBe(true);
  });

  it('reports an active model carrying trueValue from colDef.filterParams when turned on', () => {
    const onModelChange = vi.fn();
    const { getByRole } = renderToggle(null, onModelChange);
    fireEvent.click(getByRole('checkbox'));
    expect(onModelChange).toHaveBeenCalledWith({
      filterType: 'toggle',
      active: true,
      trueValue: 'Shipped',
    });
  });

  it('reports null (clears) when turned off', () => {
    const onModelChange = vi.fn();
    const { getByRole } = renderToggle(
      { filterType: 'toggle', active: true, trueValue: 'Shipped' },
      onModelChange,
    );
    fireEvent.click(getByRole('checkbox'));
    expect(onModelChange).toHaveBeenCalledWith(null);
  });
});

describe('createToggleFilterHandler — row matching', () => {
  it('passes every row when inactive', () => {
    const handler = makeHandler();
    expect(handler.doesFilterPass(rowParams('Shipped', null))).toBe(true);
    expect(handler.doesFilterPass(rowParams('Pending', null))).toBe(true);
  });

  it('passes only rows matching trueValue when active', () => {
    const handler = makeHandler();
    const model: ToggleFilterModel = {
      filterType: 'toggle',
      active: true,
      trueValue: 'Shipped',
    };
    expect(handler.doesFilterPass(rowParams('Shipped', model))).toBe(true);
    expect(handler.doesFilterPass(rowParams('Pending', model))).toBe(false);
  });

  it('matches rows via colId when the column has no field (virtual/sidebar filter)', () => {
    const handler = makeVirtualHandler();
    const model: ToggleFilterModel = {
      filterType: 'toggle',
      active: true,
      trueValue: 'Shipped',
    };
    expect(handler.doesFilterPass(rowParams('Shipped', model))).toBe(true);
    expect(handler.doesFilterPass(rowParams('Pending', model))).toBe(false);
  });
});
