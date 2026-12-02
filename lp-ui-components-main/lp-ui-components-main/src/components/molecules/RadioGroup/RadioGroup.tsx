import React from 'react';
import type { RadioGroupProps } from './types';
import { RadioField } from '../../atoms/RadioField';


const RADIO_GROUP_STYLES = `
.lp-radio-group {
  border: 0;
  margin: 0;
  padding: 0;
}
.lp-radio-group__legend {
  display: block;
  margin: 0 0 8px 0;
  padding: 0;
  color: var(--lp-color-control-off, #3e465b);
  font-size: 12px;
  font-weight: 700;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  line-height: 1.49;
}
.lp-radio-group__items {
  display: flex;
  flex-wrap: wrap;
}
.lp-radio-group__items--vertical {
  flex-direction: column;
  gap: 8px;
}
.lp-radio-group__items--horizontal {
  flex-direction: row;
  gap: 16px;
}
.lp-radio-group__error {
  display: block;
  color: var(--lp-color-input-error-text, #8e1300);
  font-size: 13px;
  font-weight: 400;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  margin: 6px 0 0 0;
}

`;

/**
 * RadioGroup – Groups mutually exclusive radio options under a shared legend.
 * @since 0.5.0
 */
export const RadioGroup: React.FC<RadioGroupProps> = ({
  label,
  name,
  options,
  value,
  onChange,
  direction = 'vertical',
  disabled = false,
  errorText,
  className = '',
  id,
}) => {
  return (
    <>
      <style>{RADIO_GROUP_STYLES}</style>
      <fieldset
        id={id}
        className={`lp-radio-group ${className}`.trim()}
        aria-describedby={errorText ? `${id ?? 'rg'}-error` : undefined}
      >
        <legend className="lp-radio-group__legend">{label}</legend>
        <div
          role="radiogroup"
          aria-label={label}
          className={`lp-radio-group__items lp-radio-group__items--${direction}`}
        >
          {options.map((opt) => (
            <RadioField
              key={opt.value}
              label={opt.label}
              value={opt.value}
              name={name}
              explainer={opt.explainer}
              checked={value === opt.value}
              disabled={disabled || opt.disabled}
              error={Boolean(errorText)}
              onChange={onChange}
            />
          ))}
        </div>
        {errorText && (
          <span id={`${id ?? 'rg'}-error`} role="alert" className="lp-radio-group__error">
            {errorText}
          </span>
        )}
      </fieldset>
    </>
  );
};

RadioGroup.displayName = 'LPRadioGroup';
