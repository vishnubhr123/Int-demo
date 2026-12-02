import type { CustomFilterDisplayProps } from 'ag-grid-react';
import { SingleSelect } from '../../../atoms/SingleSelect/SingleSelect';
import type { SelectOption } from '../../../atoms/SingleSelect/types';
import type { SingleSelectFilterModel } from './singleSelectFilterHandler';

export interface SingleSelectFilterOption {
  value: string;
  label?: string;
}

/** Custom params supplied via `colDef.filterParams` for the single-select filter. */
export interface SingleSelectFilterCustomParams {
  /** Available options. */
  options?: SingleSelectFilterOption[];
  /** Placeholder text. @default 'Select…' */
  placeholder?: string;
  /** Show an "All" option that clears the filter. @default true */
  showAllOption?: boolean;
  /** Label for the All option. @default 'All' */
  allOptionLabel?: string;
  /**
   * Minimum width (px) of the filter popup in the column header menu, so the
   * dropdown does not collapse to a narrow trigger. @default 200
   */
  minWidth?: number;
}

type SingleSelectFilterProps = CustomFilterDisplayProps<
  unknown,
  unknown,
  SingleSelectFilterModel
>;

/**
 * Single-select column filter — the header-menu display component
 * (AG Grid v36 `enableFilterHandlers` API).
 *
 * This is a **controlled component**: it renders whatever `props.model` says and
 * reports changes via `props.onModelChange`. It holds NO local copy of the value.
 * Because the floating filter is controlled by the same grid-owned model, the two
 * can never show different values.
 *
 * The filter's configuration (options, placeholder, …) lives on
 * `colDef.filterParams`. Under `enableFilterHandlers`, the grid does NOT spread
 * those keys onto the display component's props, so we read them from `colDef`.
 */
export function SingleSelectFilter(props: SingleSelectFilterProps) {
  const { model, onModelChange, colDef } = props;
  const {
    options = [],
    placeholder = 'Select…',
    showAllOption = true,
    allOptionLabel = 'All',
    minWidth = 200,
  } = (colDef.filterParams as SingleSelectFilterCustomParams | undefined) ?? {};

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
    <div style={{ padding: '12px', minWidth }}>
      <SingleSelect
        options={selectOptions}
        value={selected}
        onChange={handleChange}
        placeholder={placeholder}
        size="sm"
        portal
        ariaLabel={colDef.headerName || 'Select filter'}
      />
    </div>
  );
}
