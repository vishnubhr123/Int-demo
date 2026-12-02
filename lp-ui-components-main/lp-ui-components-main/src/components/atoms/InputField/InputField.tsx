import React, { useId, useCallback } from 'react';
import type { InputFieldProps } from './types';
import { resolveControlHeight } from '../../../tokens';


/** Component CSS injected into the rendering root (works in both light DOM and Shadow DOM). */
const INPUT_FIELD_STYLES = `
.lp-input-field {
  display: block;
}

/* ─── Label ─── */
.lp-input-field__label {
  display: block;
  margin: 0 0 5px 6px;
  color: var(--lp-color-control-off, #3e465b);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.49;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
/* Visually hidden, still the accessible name (0.2.34). */
.lp-input-field__label--hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}
.lp-input-field__required {
  color: var(--lp-color-input-error, #b81800);
  margin-left: 2px;
}

/* ─── Field wrapper ─── */
.lp-input-field__field {
  height: var(--lp-input-height, 40px);
  border: 1px solid var(--lp-color-border-input, #9fa6bc);
  border-radius: var(--lp-radius, 6px);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  color: var(--lp-color-control-off, #3e465b);
  font-size: 14px;
  font-weight: 300;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  background: var(--lp-color-surface, #ffffff);
  box-sizing: border-box;
  transition: border-color 120ms ease, box-shadow 120ms ease, background-color 120ms ease;
}
.lp-input-field__field:hover:not(.lp-input-field__field--disabled) {
  background: var(--lp-color-hover, #f3f8fc);
}
.lp-input-field__field:focus-within:not(.lp-input-field__field--disabled) {
  border-color: var(--lp-color-primary, #005390);
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
  outline: none;
  background: var(--lp-color-surface, #ffffff);
}

/* ─── State variants ─── */
.lp-input-field__field--error {
  border-color: var(--lp-color-input-error, #b81800);
  box-shadow: 0 0 0 4px var(--lp-color-input-error-ring, #fabcb3);
}
.lp-input-field__field--error:focus-within {
  border-color: var(--lp-color-input-error, #b81800);
  box-shadow: 0 0 0 4px var(--lp-color-input-error-ring, #fabcb3);
}
.lp-input-field__field--success {
  border-color: var(--lp-color-success, #0f7b4f);
  box-shadow: 0 0 0 4px var(--lp-color-input-success-ring, #bee8b4);
}
.lp-input-field__field--success:focus-within {
  border-color: var(--lp-color-success, #0f7b4f);
  box-shadow: 0 0 0 4px var(--lp-color-input-success-ring, #bee8b4);
}
.lp-input-field__field--caution {
  border-color: var(--lp-color-caution, #f79352);
  box-shadow: 0 0 0 4px var(--lp-color-input-caution-ring, #fee5b3);
}
.lp-input-field__field--caution:focus-within {
  border-color: var(--lp-color-caution, #f79352);
  box-shadow: 0 0 0 4px var(--lp-color-input-caution-ring, #fee5b3);
}
.lp-input-field__field--disabled {
  background: var(--lp-color-input-disabled-bg, #f5f7fa);
  color: var(--lp-color-input-disabled-text, #8a94ad);
  border-color: var(--lp-color-border-input, #9fa6bc);
  cursor: not-allowed;
}

/* ─── Input ─── */
.lp-input-field__input {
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
.lp-input-field__input--numeric {
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.lp-input-field__input:disabled {
  cursor: not-allowed;
}

/* ─── Prefix / Suffix ─── */
.lp-input-field__indicator {
  flex: 0 0 auto;
  color: var(--lp-color-text-muted, #525b75);
  font-size: 14px;
  font-weight: 400;
  user-select: none;
}

/* ─── Messages ─── */
.lp-input-field__message {
  display: block;
  font-size: 13px;
  font-weight: 400;
  margin: 4px 0 0 12px;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
.lp-input-field__message--error { color: var(--lp-color-input-error-text, #8e1300); }
.lp-input-field__message--success { color: var(--lp-color-success, #0f7b4f); }
.lp-input-field__message--caution { color: var(--lp-color-caution-text, #8b3700); }
.lp-input-field__message--helper { color: var(--lp-color-text-muted, #525b75); }

`;

/**
 * InputField – Single-line text/numeric input with label and validation.
 *
 * Design-system alignment (`input-field.yaml`):
 * - 40px control height with 6px border radius
 * - 12px bold label with 6px left inset
 * - 14px light-weight input value
 * - Focus: primary-blue border + 4px ring (via :focus-within)
 * - Error/success/caution states with color-coded rings and text
 * - Numeric values right-aligned with tabular-nums
 * - Prefix/suffix indicators (non-interactive, muted)
 * - Disabled styling with reduced contrast
 *
 * Styling is CSS-class-based. Override via `className`:
 * ```css
 * .my-input { --lp-input-height: 48px; }
 * .my-input .lp-input-field__field { border-color: hotpink; }
 * ```
 *
 * @example
 * ```tsx
 * <InputField label="Email" placeholder="you@company.com" type="email" />
 * <InputField label="Amount" prefix="$" numeric placeholder="0.00" />
 * <InputField label="Name" value="John" errorText="Name is required" />
 * ```
 *
 * @see design-system/components/atoms/input-field.yaml
 * @since 0.3.0
 */
export const InputField: React.FC<InputFieldProps> = ({
  label,
  value,
  placeholder,
  type = 'text',
  inputMode,
  numeric = false,
  state = 'default',
  helperText,
  errorText,
  successText,
  cautionText,
  prefix,
  suffix,
  disabled = false,
  readOnly = false,
  required = false,
  name,
  autoComplete,
  maxLength,
  onChange,
  onBlur,
  onFocus,
  className = '',
  id,
  size,
  hideLabel = false,
}) => {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;
  const successId = `${inputId}-success`;
  const cautionId = `${inputId}-caution`;

  const isDisabled = disabled || state === 'disabled';
  const isError = state === 'error' || Boolean(errorText);
  const isSuccess = state === 'success' || Boolean(successText);
  const isCaution = state === 'caution' || Boolean(cautionText);

  // Build aria-describedby from available messages
  const describedBy =
    [isError ? errorId : null, isCaution ? cautionId : null, isSuccess ? successId : null, helperText ? helperId : null]
      .filter(Boolean)
      .join(' ') || undefined;

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onChange?.(e.target.value);
    },
    [onChange],
  );

  // Build field wrapper classes
  const fieldClasses = [
    'lp-input-field__field',
    isError ? 'lp-input-field__field--error' : '',
    isSuccess && !isError ? 'lp-input-field__field--success' : '',
    isCaution && !isError && !isSuccess ? 'lp-input-field__field--caution' : '',
    isDisabled ? 'lp-input-field__field--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  // Input classes
  const inputClasses = ['lp-input-field__input', numeric ? 'lp-input-field__input--numeric' : '']
    .filter(Boolean)
    .join(' ');

  // Only CSS custom property for dynamic height
  const cssVars = {
    '--lp-input-height': resolveControlHeight(size),
  } as React.CSSProperties;

  return (
    <>
      <style>{INPUT_FIELD_STYLES}</style>
      <div className={`lp-input-field ${className}`.trim()} style={cssVars}>
        <label
          htmlFor={inputId}
          className={`lp-input-field__label${hideLabel ? ' lp-input-field__label--hidden' : ''}`}
        >
          {label}
          {required && (
            <span aria-hidden="true" className="lp-input-field__required">
              *
            </span>
          )}
        </label>

        <span className={fieldClasses}>
          {prefix && (
            <span className="lp-input-field__indicator" aria-hidden="true">
              {prefix}
            </span>
          )}

          <input
            id={inputId}
            name={name}
            type={type}
            inputMode={inputMode}
            value={value}
            placeholder={placeholder}
            disabled={isDisabled}
            readOnly={readOnly}
            required={required}
            autoComplete={autoComplete}
            maxLength={maxLength}
            aria-invalid={isError || undefined}
            aria-describedby={describedBy}
            aria-required={required || undefined}
            onChange={handleChange}
            onFocus={onFocus}
            onBlur={onBlur}
            className={inputClasses}
          />

          {suffix && (
            <span className="lp-input-field__indicator" aria-hidden="true">
              {suffix}
            </span>
          )}
        </span>

        {errorText && (
          <span id={errorId} className="lp-input-field__message lp-input-field__message--error" role="alert">
            {errorText}
          </span>
        )}
        {cautionText && !errorText && (
          <span id={cautionId} className="lp-input-field__message lp-input-field__message--caution">
            {cautionText}
          </span>
        )}
        {successText && !errorText && !cautionText && (
          <span id={successId} className="lp-input-field__message lp-input-field__message--success">
            {successText}
          </span>
        )}
        {helperText && !errorText && !cautionText && !successText && (
          <span id={helperId} className="lp-input-field__message lp-input-field__message--helper">
            {helperText}
          </span>
        )}
      </div>
    </>
  );
};

InputField.displayName = 'LPInputField';
