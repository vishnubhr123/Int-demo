import React, { useId, useState, useCallback, useRef, useEffect } from 'react';
import type { CheckboxFieldProps } from './types';
import { Icon } from '../Icon';


const CHECKBOX_STYLES = `
.lp-checkbox-field {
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
.lp-checkbox-field--with-explainer {
  align-items: flex-start;
}
.lp-checkbox-field--disabled {
  color: var(--lp-color-input-disabled-text, #8a94ad);
  cursor: not-allowed;
}

/* ─── Visually hidden native input ─── */
.lp-checkbox-field__input {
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

/* ─── Label ─── */
.lp-checkbox-field__label {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: inherit;
}
.lp-checkbox-field--with-explainer .lp-checkbox-field__label {
  align-items: flex-start;
}

/* ─── Indicator ─── */
.lp-checkbox-indicator {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  min-width: 16px;
  border-radius: 4px;
  border: 1px solid var(--lp-color-control-off-border, #9fa6bc);
  background: var(--lp-color-surface, #ffffff);
  transition: background 150ms ease, border-color 150ms ease;
  flex-shrink: 0;
}
.lp-checkbox-indicator--active {
  border-color: var(--lp-color-control-selected, #23890b);
  background: var(--lp-color-control-selected, #23890b);
}
.lp-checkbox-indicator--disabled {
  border-color: var(--lp-color-input-disabled-text, #8a94ad);
  background: var(--lp-color-input-disabled-bg, #f5f7fa);
}
.lp-checkbox-indicator--disabled.lp-checkbox-indicator--active {
  background: var(--lp-color-input-disabled-text, #8a94ad);
}

/* ─── Focus ring ─── */
.lp-checkbox-field__input:focus-visible + .lp-checkbox-field__label .lp-checkbox-indicator {
  box-shadow: 0 0 0 3px var(--lp-color-control-selected-ring, #bee8b4);
  outline: none;
}

/* ─── Glyph ─── */
.lp-checkbox-indicator__glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 150ms ease;
}
.lp-checkbox-indicator__glyph--visible {
  opacity: 1;
}

/* ─── Text ─── */
.lp-checkbox-field__text {
  line-height: 1.4;
}
.lp-checkbox-field__text-wrap {
  display: grid;
  gap: 0;
}
.lp-checkbox-field__explainer {
  color: var(--lp-color-text-muted, #525b75);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.3;
  margin-top: 2px;
}
.lp-checkbox-field--disabled .lp-checkbox-field__explainer {
  color: var(--lp-color-input-disabled-text, #8a94ad);
}

`;

/**
 * CheckboxField – Independent binary or tri-state selection.
 *
 * @since 0.5.0
 */
export const CheckboxField: React.FC<CheckboxFieldProps> = ({
  label,
  checked,
  defaultChecked = false,
  indeterminate = false,
  onChange,
  explainer,
  disabled = false,
  name,
  value,
  className = '',
  id,
}) => {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const explainerId = explainer ? `${inputId}-explainer` : undefined;
  const inputRef = useRef<HTMLInputElement>(null);

  const isControlled = checked !== undefined;
  const [uncontrolled, setUncontrolled] = useState(defaultChecked);
  const isChecked = isControlled ? checked : uncontrolled;

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = e.target.checked;
      if (!isControlled) setUncontrolled(val);
      onChange?.(val);
    },
    [isControlled, onChange],
  );

  const isActive = isChecked || indeterminate;

  const containerClasses = [
    'lp-checkbox-field',
    explainer ? 'lp-checkbox-field--with-explainer' : '',
    disabled ? 'lp-checkbox-field--disabled' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const indicatorClasses = [
    'lp-checkbox-indicator',
    isActive ? 'lp-checkbox-indicator--active' : '',
    disabled ? 'lp-checkbox-indicator--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <style>{CHECKBOX_STYLES}</style>
      <div className={containerClasses}>
        <input
          ref={inputRef}
          id={inputId}
          type="checkbox"
          name={name}
          value={value}
          checked={isChecked}
          onChange={handleChange}
          disabled={disabled}
          aria-describedby={explainerId}
          className="lp-checkbox-field__input"
        />
        <label htmlFor={inputId} className="lp-checkbox-field__label">
          <span className={indicatorClasses} aria-hidden="true">
            {indeterminate ? (
              <span
                className={`lp-checkbox-indicator__glyph ${isActive ? 'lp-checkbox-indicator__glyph--visible' : ''}`}
              >
                <Icon name="minus" size="sm" color="#ffffff" />
              </span>
            ) : (
              <span
                className={`lp-checkbox-indicator__glyph ${isActive && !indeterminate ? 'lp-checkbox-indicator__glyph--visible' : ''}`}
              >
                <Icon name="check" size="sm" color="#ffffff" />
              </span>
            )}
          </span>
          {explainer ? (
            <span className="lp-checkbox-field__text-wrap">
              <span className="lp-checkbox-field__text">{label}</span>
              <span id={explainerId} className="lp-checkbox-field__explainer">
                {explainer}
              </span>
            </span>
          ) : (
            <span className="lp-checkbox-field__text">{label}</span>
          )}
        </label>
      </div>
    </>
  );
};

CheckboxField.displayName = 'LPCheckboxField';
