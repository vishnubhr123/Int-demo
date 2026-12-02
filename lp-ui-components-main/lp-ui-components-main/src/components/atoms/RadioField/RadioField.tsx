import React, { useId, useCallback } from 'react';
import type { RadioFieldProps } from './types';


const RADIO_FIELD_STYLES = `
.lp-radio-field {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 32px;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  color: var(--lp-color-text, #31374a);
  font-size: 13px;
  font-weight: 400;
  cursor: pointer;
}
.lp-radio-field--with-explainer { align-items: flex-start; }
.lp-radio-field--disabled {
  color: var(--lp-color-input-disabled-text, #8a94ad);
  cursor: not-allowed;
}

/* ─── Visually hidden native input ─── */
.lp-radio-field__input {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

/* ─── Indicator ─── */
.lp-radio-indicator {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  min-width: 20px;
  border-radius: 50%;
  border: 1px solid var(--lp-color-control-off-border, #9fa6bc);
  background: var(--lp-color-surface, #ffffff);
  transition: border-color 150ms ease, box-shadow 150ms ease;
  flex-shrink: 0;
}
.lp-radio-indicator--checked {
  border-color: var(--lp-color-control-selected, #23890b);
}
.lp-radio-indicator--error {
  border-color: var(--lp-color-control-error, #ec1f00);
}
.lp-radio-indicator--disabled {
  background: var(--lp-color-input-disabled-bg, #f5f7fa);
  border-color: var(--lp-color-input-disabled-text, #8a94ad);
}

/* ─── Focus ring ─── */
.lp-radio-field__input:focus-visible + .lp-radio-indicator {
  box-shadow: 0 0 0 3px var(--lp-color-control-selected-ring, #bee8b4);
  outline: none;
}

/* ─── Dot ─── */
.lp-radio-indicator__dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--lp-color-control-selected, #23890b);
  opacity: 0;
  transition: opacity 150ms ease;
}
.lp-radio-indicator__dot--visible { opacity: 1; }
.lp-radio-indicator__dot--error { background: var(--lp-color-control-error, #ec1f00); }
.lp-radio-indicator__dot--disabled { background: var(--lp-color-input-disabled-text, #8a94ad); }

/* ─── Text ─── */
.lp-radio-field__text { line-height: 1.4; }
.lp-radio-field__text-wrap { display: grid; gap: 0; }
.lp-radio-field__explainer {
  color: var(--lp-color-text-muted, #525b75);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.3;
  margin-top: 2px;
}
.lp-radio-field--disabled .lp-radio-field__explainer {
  color: var(--lp-color-input-disabled-text, #8a94ad);
}

`;

/**
 * RadioField – One option in a mutually exclusive choice set.
 * @since 0.5.0
 */
export const RadioField: React.FC<RadioFieldProps> = ({
  label,
  value,
  name,
  checked,
  defaultChecked = false,
  onChange,
  explainer,
  disabled = false,
  error = false,
  className = '',
  id,
}) => {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const explainerId = explainer ? `${inputId}-explainer` : undefined;

  const handleChange = useCallback(() => {
    if (!disabled) onChange?.(value);
  }, [disabled, onChange, value]);

  const containerClasses = [
    'lp-radio-field',
    explainer ? 'lp-radio-field--with-explainer' : '',
    disabled ? 'lp-radio-field--disabled' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const indicatorClasses = [
    'lp-radio-indicator',
    checked ? 'lp-radio-indicator--checked' : '',
    error ? 'lp-radio-indicator--error' : '',
    disabled ? 'lp-radio-indicator--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const dotClasses = [
    'lp-radio-indicator__dot',
    checked ? 'lp-radio-indicator__dot--visible' : '',
    error ? 'lp-radio-indicator__dot--error' : '',
    disabled && checked ? 'lp-radio-indicator__dot--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <style>{RADIO_FIELD_STYLES}</style>
      <label className={containerClasses}>
        <input
          id={inputId}
          type="radio"
          name={name}
          value={value}
          checked={checked}
          defaultChecked={!checked && defaultChecked ? true : undefined}
          onChange={handleChange}
          disabled={disabled}
          aria-describedby={explainerId}
          className="lp-radio-field__input"
        />
        <span className={indicatorClasses} aria-hidden="true">
          <span className={dotClasses} />
        </span>
        {explainer ? (
          <span className="lp-radio-field__text-wrap">
            <span className="lp-radio-field__text">{label}</span>
            <span id={explainerId} className="lp-radio-field__explainer">
              {explainer}
            </span>
          </span>
        ) : (
          <span className="lp-radio-field__text">{label}</span>
        )}
      </label>
    </>
  );
};

RadioField.displayName = 'LPRadioField';
