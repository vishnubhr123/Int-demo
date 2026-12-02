import React, { useId, useCallback } from 'react';
import type { DateRangePickerProps, DateRangePickerState } from './types';
import { resolveControlHeight } from '../../../tokens';


const DATE_RANGE_PICKER_STYLES = `
.lp-date-range-picker {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
.lp-date-range-picker__group {
  display: flex;
  align-items: flex-end;
  gap: 10px;
}
.lp-date-range-picker__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.lp-date-range-picker__label {
  display: block;
  margin-left: 6px;
  color: var(--lp-color-control-off, #3e465b);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.49;
}
.lp-date-range-picker__wrapper {
  height: var(--lp-input-height, var(--lp-control-height-md, 40px));
  border: 1px solid var(--lp-color-border-input, #9fa6bc);
  border-radius: var(--lp-radius, 6px);
  display: flex;
  align-items: center;
  padding: 0 10px;
  color: var(--lp-color-control-off, #3e465b);
  font-size: 14px;
  font-weight: 300;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  background: var(--lp-color-surface, #ffffff);
  box-sizing: border-box;
  transition: border-color 120ms ease, box-shadow 120ms ease, background-color 120ms ease;
}
.lp-date-range-picker__wrapper:hover:not(.lp-date-range-picker__wrapper--disabled) {
  background: var(--lp-color-hover, #f3f8fc);
}
.lp-date-range-picker__wrapper:focus-within:not(.lp-date-range-picker__wrapper--disabled) {
  border-color: var(--lp-color-primary, #005390);
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
  outline: none;
  background: var(--lp-color-surface, #ffffff);
}
.lp-date-range-picker__wrapper--error {
  border-color: var(--lp-color-input-error, #b81800);
  box-shadow: 0 0 0 4px var(--lp-color-input-error-ring, #fabcb3);
}
.lp-date-range-picker__wrapper--error:focus-within {
  border-color: var(--lp-color-input-error, #b81800);
  box-shadow: 0 0 0 4px var(--lp-color-input-error-ring, #fabcb3);
}
.lp-date-range-picker__wrapper--disabled {
  background: var(--lp-color-input-disabled-bg, #f5f7fa);
  color: var(--lp-color-input-disabled-text, #8a94ad);
  border-color: var(--lp-color-border-input, #9fa6bc);
  cursor: not-allowed;
}
.lp-date-range-picker__input {
  min-width: 0;
  width: 100%;
  flex: 1 1 auto;
  border: 0;
  outline: 0;
  padding: 0;
  color: inherit;
  background: transparent;
  font: inherit;
}
.lp-date-range-picker__input:disabled {
  cursor: not-allowed;
}
.lp-date-range-picker__helper {
  display: block;
  font-size: 13px;
  font-weight: 400;
  margin: 4px 0 0 12px;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
.lp-date-range-picker__helper--error {
  color: var(--lp-color-input-error-text, #8e1300);
}
.lp-date-range-picker__helper--default {
  color: var(--lp-color-text-muted, #525b75);
}

`;

/**
 * DateRangePicker – Two native date inputs (From / To) with cross-bounding.
 * @since 0.6.0
 */
export const DateRangePicker: React.FC<DateRangePickerProps> = ({
  label,
  fromValue,
  toValue,
  onFromChange,
  onToChange,
  fromLabel = 'From',
  toLabel = 'To',
  minDate,
  maxDate,
  state = 'default',
  disabled = false,
  helperText,
  className = '',
  size,
}) => {
  const generatedId = useId();
  const fromId = `${generatedId}-from`;
  const toId = `${generatedId}-to`;
  const helperId = `${generatedId}-helper`;

  const effectiveState: DateRangePickerState = disabled ? 'disabled' : state;
  const isError = effectiveState === 'error';
  const isDisabled = effectiveState === 'disabled';
  const describedBy = helperText ? helperId : undefined;

  const handleFromChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onFromChange(e.target.value);
    },
    [onFromChange],
  );

  const handleToChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onToChange(e.target.value);
    },
    [onToChange],
  );

  const wrapperClasses = [
    'lp-date-range-picker__wrapper',
    isError ? 'lp-date-range-picker__wrapper--error' : '',
    isDisabled ? 'lp-date-range-picker__wrapper--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const cssVars = {
    '--lp-input-height': resolveControlHeight(size),
  } as React.CSSProperties;

  return (
    <>
      <style>{DATE_RANGE_PICKER_STYLES}</style>
      <div className={`lp-date-range-picker ${className}`.trim()} style={cssVars}>
        <div role="group" aria-label={label} className="lp-date-range-picker__group">
          {/* From field */}
          <div className="lp-date-range-picker__field">
            <label htmlFor={fromId} className="lp-date-range-picker__label">
              {fromLabel}
            </label>
            <span className={wrapperClasses}>
              <input
                id={fromId}
                type="date"
                value={fromValue}
                min={minDate}
                max={toValue || maxDate}
                disabled={isDisabled}
                aria-invalid={isError || undefined}
                aria-describedby={describedBy}
                onChange={handleFromChange}
                className="lp-date-range-picker__input"
              />
            </span>
          </div>

          {/* To field */}
          <div className="lp-date-range-picker__field">
            <label htmlFor={toId} className="lp-date-range-picker__label">
              {toLabel}
            </label>
            <span className={wrapperClasses}>
              <input
                id={toId}
                type="date"
                value={toValue}
                min={fromValue || minDate}
                max={maxDate}
                disabled={isDisabled}
                aria-invalid={isError || undefined}
                aria-describedby={describedBy}
                onChange={handleToChange}
                className="lp-date-range-picker__input"
              />
            </span>
          </div>
        </div>

        {helperText && (
          <span
            id={helperId}
            className={`lp-date-range-picker__helper ${isError ? 'lp-date-range-picker__helper--error' : 'lp-date-range-picker__helper--default'}`}
            role={isError ? 'alert' : undefined}
          >
            {helperText}
          </span>
        )}
      </div>
    </>
  );
};

DateRangePicker.displayName = 'LPDateRangePicker';
