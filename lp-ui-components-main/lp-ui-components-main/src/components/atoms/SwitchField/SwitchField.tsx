import React, { useId, useState, useCallback } from 'react';
import type { SwitchFieldProps } from './types';


const SWITCH_STYLES = `
.lp-switch-field {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  color: var(--lp-color-text, #31374a);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.lp-switch-field--with-explainer {
  align-items: flex-start;
  min-height: 52px;
}
.lp-switch-field--disabled {
  color: var(--lp-color-input-disabled-text, #8a94ad);
  cursor: not-allowed;
}
.lp-switch-field__input {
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
.lp-switch-track {
  position: relative;
  width: 40px;
  height: 20px;
  min-width: 40px;
  border-radius: 9999px;
  border: 1px solid var(--lp-color-control-off, #3e465b);
  background: var(--lp-color-surface, #ffffff);
  transition: background 150ms ease, border-color 150ms ease;
  flex-shrink: 0;
}
.lp-switch-track--checked {
  border-color: var(--lp-color-control-selected, #23890b);
  background: var(--lp-color-control-selected, #23890b);
}
.lp-switch-track--disabled {
  border-color: var(--lp-color-input-disabled-text, #8a94ad);
  background: var(--lp-color-input-disabled-bg, #f5f7fa);
}
.lp-switch-track--disabled.lp-switch-track--checked {
  background: #90d67f;
}
.lp-switch-field__input:focus-visible + .lp-switch-track {
  box-shadow: 0 0 0 3px var(--lp-color-control-selected-ring, #bee8b4);
  outline: none;
}
.lp-switch-thumb {
  position: absolute;
  top: 2px;
  left: 3px;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: var(--lp-color-control-off, #3e465b);
  transition: left 150ms ease, background 150ms ease;
}
.lp-switch-thumb--checked {
  left: 22px;
  background: #ffffff;
}
.lp-switch-thumb--disabled {
  background: var(--lp-color-input-disabled-text, #8a94ad);
}
.lp-switch-thumb--disabled.lp-switch-thumb--checked {
  background: #ffffff;
}
.lp-switch-field__label { line-height: 1.2; }
.lp-switch-field__text-wrap { display: grid; gap: 0; padding-top: 2px; }
.lp-switch-field__explainer {
  color: var(--lp-color-text, #31374a);
  font-size: 13px;
  font-weight: 400;
  line-height: 1;
  margin-top: 8px;
}
.lp-switch-field--disabled .lp-switch-field__explainer {
  color: var(--lp-color-input-disabled-text, #8a94ad);
}

`;

/**
 * SwitchField – Toggle a setting on or off.
 * @since 0.3.0
 */
export const SwitchField: React.FC<SwitchFieldProps> = ({
  label,
  checked,
  defaultChecked = false,
  onChange,
  explainer,
  disabled = false,
  name,
  className = '',
  id,
}) => {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const explainerId = explainer ? `${inputId}-explainer` : undefined;

  const isControlled = checked !== undefined;
  const [uncontrolled, setUncontrolled] = useState(defaultChecked);
  const isChecked = isControlled ? checked : uncontrolled;

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = e.target.checked;
      if (!isControlled) setUncontrolled(val);
      onChange?.(val);
    },
    [isControlled, onChange],
  );

  const containerClasses = [
    'lp-switch-field',
    explainer ? 'lp-switch-field--with-explainer' : '',
    disabled ? 'lp-switch-field--disabled' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const trackClasses = [
    'lp-switch-track',
    isChecked ? 'lp-switch-track--checked' : '',
    disabled ? 'lp-switch-track--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const thumbClasses = [
    'lp-switch-thumb',
    isChecked ? 'lp-switch-thumb--checked' : '',
    disabled ? 'lp-switch-thumb--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <style>{SWITCH_STYLES}</style>
      <label className={containerClasses}>
        <input
          id={inputId}
          name={name}
          type="checkbox"
          role="switch"
          checked={isChecked}
          onChange={handleChange}
          disabled={disabled}
          aria-checked={isChecked}
          aria-describedby={explainerId}
          className="lp-switch-field__input"
        />
        <span className={trackClasses} aria-hidden="true">
          <span className={thumbClasses} />
        </span>
        {explainer ? (
          <span className="lp-switch-field__text-wrap">
            <span className="lp-switch-field__label">{label}</span>
            <span id={explainerId} className="lp-switch-field__explainer">
              {explainer}
            </span>
          </span>
        ) : (
          <span className="lp-switch-field__label">{label}</span>
        )}
      </label>
    </>
  );
};

SwitchField.displayName = 'LPSwitchField';
