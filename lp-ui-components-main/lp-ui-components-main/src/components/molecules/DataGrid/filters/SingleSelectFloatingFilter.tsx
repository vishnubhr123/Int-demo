import type { CustomFloatingFilterDisplayProps } from 'ag-grid-react';
import { SingleSelect } from '../../../atoms/SingleSelect/SingleSelect';
import type { SelectOption } from '../../../atoms/SingleSelect/types';
import type { SingleSelectFilterModel } from './singleSelectFilterHandler';
import type { SingleSelectFilterCustomParams } from './SingleSelectFilter';

type SingleSelectFloatingFilterProps = CustomFloatingFilterDisplayProps<
  unknown,
  unknown,
  SingleSelectFilterModel,
  SingleSelectFilterCustomParams
>;

/**
 * Floating filter for the single-select column (AG Grid v36
 * `enableFilterHandlers` API).
 *
 * A **controlled component**: it renders `props.model` and reports changes via
 * `props.onModelChange`. Both this floating filter and the header-menu display
 * are driven by the same grid-owned model, so they always show the same value —
 * there is no separate state to drift.
 */
export function SingleSelectFloatingFilter(
  props: SingleSelectFloatingFilterProps,
) {
  const { model, onModelChange, filterParams, column } = props;
  const {
    options = [],
    placeholder = 'Select…',
    showAllOption = true,
    allOptionLabel = 'All',
  } = filterParams ?? {};

  const selected = model?.value ?? '';

  const selectOptions: SelectOption[] = [
    ...(showAllOption ? [{ value: '', label: allOptionLabel }] : []),
    ...options.map((opt) => ({
      value: opt.value,
      label: opt.label ?? opt.value,
    })),
  ];

  const handleChange = (value: string) => {
    onModelChange(value ? { filterType: 'singleSelect', value } : null);
  };

  return (
    <div style={{ padding: '4px 6px', width: '100%' }}>
      <SingleSelect
        options={selectOptions}
        value={selected}
        onChange={handleChange}
        placeholder={placeholder}
        size="sm"
        portal
        ariaLabel={column.getColDef().headerName || 'Select filter'}
      />
    </div>
  );
}
