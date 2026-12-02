import type { CustomFilterDisplayProps } from 'ag-grid-react';
import type { ToggleFilterModel } from './toggleFilterHandler';

/** Custom params supplied via `colDef.filterParams` for the toggle filter. */
export interface ToggleFilterCustomParams {
  /** Value that represents "on". @default true */
  trueValue?: unknown;
  /** Label next to the switch. */
  label?: string;
  /** Whether it starts active. @default false — applied by the grid via initial model. */
  defaultValue?: boolean;
}

type ToggleFilterProps = CustomFilterDisplayProps<
  unknown,
  unknown,
  ToggleFilterModel
>;

const TOGGLE_FILTER_STYLES = `
.lp-toggle-filter {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  font-family: var(--lp-font-family, 'Inter', -apple-system, sans-serif);
  font-size: 13px;
  color: var(--lp-color-text, #31374a);
}

.lp-toggle-filter__switch {
  position: relative;
  width: 36px;
  height: 20px;
  flex-shrink: 0;
}

.lp-toggle-filter__switch input {
  opacity: 0;
  width: 0;
  height: 0;
  position: absolute;
}

.lp-toggle-filter__track {
  position: absolute;
  cursor: pointer;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: var(--lp-color-control-off, #cbd0dd);
  border-radius: 10px;
  transition: background-color 0.2s;
}

.lp-toggle-filter__track::after {
  content: '';
  position: absolute;
  height: 16px;
  width: 16px;
  left: 2px;
  bottom: 2px;
  background-color: var(--lp-color-surface, #ffffff);
  border-radius: 50%;
  transition: transform 0.2s;
}

.lp-toggle-filter__switch input:checked + .lp-toggle-filter__track {
  background-color: var(--lp-color-primary, #005390);
}

.lp-toggle-filter__switch input:checked + .lp-toggle-filter__track::after {
  transform: translateX(16px);
}

.lp-toggle-filter__switch input:focus-visible + .lp-toggle-filter__track {
  box-shadow: 0 0 0 3px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.2));
}

.lp-toggle-filter__label {
  cursor: pointer;
  user-select: none;
}
`;

/**
 * Toggle column filter — controlled display component (AG Grid v36
 * `enableFilterHandlers` API).
 *
 * When ON, rows where the field equals `trueValue` are shown; when OFF, no
 * filter is applied. This is a controlled component: the on/off state is read
 * from `props.model` and changes are reported via `props.onModelChange`, so it
 * shares a single grid-owned model with any floating filter.
 */
export function ToggleFilter(props: ToggleFilterProps) {
  const { model, onModelChange, colDef } = props;
  const { trueValue = true, label } =
    (colDef.filterParams as ToggleFilterCustomParams | undefined) ?? {};
  const active = model?.active ?? false;

  const handleToggle = () => {
    onModelChange(
      active ? null : { filterType: 'toggle', active: true, trueValue },
    );
  };

  const labelText = label || colDef.headerName || 'Active';

  return (
    <>
      <style>{TOGGLE_FILTER_STYLES}</style>
      <label className="lp-toggle-filter">
        <span className="lp-toggle-filter__switch">
          <input
            type="checkbox"
            checked={active}
            onChange={handleToggle}
            aria-label={labelText}
          />
          <span className="lp-toggle-filter__track" />
        </span>
        <span className="lp-toggle-filter__label">{labelText}</span>
      </label>
    </>
  );
}
