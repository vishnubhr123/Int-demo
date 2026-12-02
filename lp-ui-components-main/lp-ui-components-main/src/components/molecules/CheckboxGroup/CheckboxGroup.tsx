import React, { useCallback } from 'react';
import type { CheckboxGroupProps } from './types';
import { CheckboxField } from '../../atoms/CheckboxField';


const CHECKBOX_GROUP_STYLES = `
.lp-checkbox-group {
  border: 0;
  margin: 0;
  padding: 0;
}
.lp-checkbox-group__legend {
  display: block;
  margin: 0 0 8px 0;
  padding: 0;
  color: var(--lp-color-control-off, #3e465b);
  font-size: 12px;
  font-weight: 700;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  line-height: 1.49;
}
.lp-checkbox-group__items {
  display: flex;
  flex-wrap: wrap;
}
.lp-checkbox-group__items--vertical {
  flex-direction: column;
  gap: 8px;
}
.lp-checkbox-group__items--horizontal {
  flex-direction: row;
  gap: 16px;
}
.lp-checkbox-group__error {
  display: block;
  color: var(--lp-color-input-error-text, #8e1300);
  font-size: 13px;
  font-weight: 400;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  margin: 6px 0 0 0;
}

`;

/**
 * CheckboxGroup – Groups multiple independent checkboxes under a shared legend.
 * @since 0.5.0
 */
export const CheckboxGroup: React.FC<CheckboxGroupProps> = ({
  label,
  options,
  value = [],
  onChange,
  direction = 'vertical',
  disabled = false,
  errorText,
  className = '',
  id,
}) => {
  const handleToggle = useCallback(
    (optionValue: string, checked: boolean) => {
      if (!onChange) return;
      const next = checked ? [...value, optionValue] : value.filter((v) => v !== optionValue);
      onChange(next);
    },
    [value, onChange],
  );

  const itemsClasses = ['lp-checkbox-group__items', `lp-checkbox-group__items--${direction}`].join(' ');

  return (
    <>
      <style>{CHECKBOX_GROUP_STYLES}</style>
      <fieldset
        id={id}
        className={`lp-checkbox-group ${className}`.trim()}
        aria-describedby={errorText ? `${id ?? 'cbg'}-error` : undefined}
      >
        <legend className="lp-checkbox-group__legend">{label}</legend>
        <div className={itemsClasses}>
          {options.map((opt) => (
            <CheckboxField
              key={opt.value}
              label={opt.label}
              explainer={opt.explainer}
              checked={value.includes(opt.value)}
              disabled={disabled || opt.disabled}
              onChange={(checked) => handleToggle(opt.value, checked)}
              value={opt.value}
            />
          ))}
        </div>
        {errorText && (
          <span id={`${id ?? 'cbg'}-error`} role="alert" className="lp-checkbox-group__error">
            {errorText}
          </span>
        )}
      </fieldset>
    </>
  );
};

CheckboxGroup.displayName = 'LPCheckboxGroup';
