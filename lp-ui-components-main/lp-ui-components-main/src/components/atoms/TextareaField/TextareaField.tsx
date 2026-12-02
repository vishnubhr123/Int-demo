import React, { useId, useCallback } from 'react';
import type { TextareaFieldProps } from './types';


/** Component CSS injected into the rendering root (works in both light DOM and Shadow DOM). */
const TEXTAREA_FIELD_STYLES = `
.lp-textarea-field {
  display: block;
}

/* ─── Label ─── */
.lp-textarea-field__label {
  display: block;
  margin: 0 0 5px 6px;
  color: var(--lp-color-control-off, #3e465b);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.49;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
.lp-textarea-field__required {
  color: var(--lp-color-input-error, #b81800);
  margin-left: 2px;
}

/* ─── Textarea ─── */
.lp-textarea-field__textarea {
  width: 100%;
  border: 1px solid var(--lp-color-border-input, #9fa6bc);
  border-radius: var(--lp-radius, 6px);
  padding: 10px;
  color: var(--lp-color-control-off, #3e465b);
  font-size: 14px;
  font-weight: 300;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  background: var(--lp-color-surface, #ffffff);
  box-sizing: border-box;
  resize: var(--lp-textarea-resize, vertical);
  line-height: 1.49;
  transition: border-color 120ms ease, box-shadow 120ms ease, background-color 120ms ease;
  outline: none;
}
.lp-textarea-field__textarea:hover:not(:disabled) {
  background: var(--lp-color-hover, #f3f8fc);
}
.lp-textarea-field__textarea:focus:not(:disabled) {
  border-color: var(--lp-color-primary, #005390);
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
  background: var(--lp-color-surface, #ffffff);
}

/* ─── State variants ─── */
.lp-textarea-field__textarea--error {
  border-color: var(--lp-color-input-error, #b81800);
  box-shadow: 0 0 0 4px var(--lp-color-input-error-ring, #fabcb3);
}
.lp-textarea-field__textarea--error:focus {
  border-color: var(--lp-color-input-error, #b81800);
  box-shadow: 0 0 0 4px var(--lp-color-input-error-ring, #fabcb3);
}
.lp-textarea-field__textarea:disabled {
  background: var(--lp-color-input-disabled-bg, #f5f7fa);
  color: var(--lp-color-input-disabled-text, #8a94ad);
  border-color: var(--lp-color-border-input, #9fa6bc);
  cursor: not-allowed;
  resize: none;
}

/* ─── Footer ─── */
.lp-textarea-field__footer {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

/* ─── Messages ─── */
.lp-textarea-field__message {
  display: block;
  font-size: 13px;
  font-weight: 400;
  margin: 4px 0 0 12px;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
.lp-textarea-field__message--error { color: var(--lp-color-input-error-text, #8e1300); }
.lp-textarea-field__message--helper { color: var(--lp-color-text-muted, #525b75); }

/* ─── Char count ─── */
.lp-textarea-field__char-count {
  display: block;
  color: var(--lp-color-text-muted, #525b75);
  font-size: 13px;
  font-weight: 400;
  margin: 4px 12px 0 0;
  font-variant-numeric: tabular-nums;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
`;

/**
 * TextareaField – Multi-line text input with label and validation.
 *
 * Design-system alignment (`textarea-field.yaml`):
 * - 6px border radius
 * - 12px bold label with 6px left inset
 * - 14px light-weight input value
 * - Focus: primary-blue border + 4px ring (via :focus)
 * - Error ring + error text
 * - Disabled styling with reduced contrast
 * - Vertical resize by default
 *
 * Styling is CSS-class-based. Override via `className`:
 * ```css
 * .my-textarea .lp-textarea-field__textarea { border-color: hotpink; }
 * ```
 *
 * @example
 * ```tsx
 * <TextareaField label="Notes" placeholder="Add your notes..." />
 * <TextareaField label="Description" value={desc} onChange={setDesc} maxLength={500} />
 * <TextareaField label="Comments" errorText="Required" />
 * ```
 *
 * @see design-system/components/atoms/textarea-field.yaml
 * @since 0.4.0
 */
export const TextareaField: React.FC<TextareaFieldProps> = ({
  label,
  value,
  placeholder,
  state = 'default',
  helperText,
  errorText,
  rows = 4,
  resize = 'vertical',
  disabled = false,
  readOnly = false,
  required = false,
  name,
  maxLength,
  onChange,
  onBlur,
  onFocus,
  className = '',
  id,
}) => {
  const generatedId = useId();
  const textareaId = id ?? generatedId;
  const helperId = `${textareaId}-helper`;
  const errorMsgId = `${textareaId}-error`;

  const isDisabled = disabled || state === 'disabled';
  const isError = state === 'error' || Boolean(errorText);

  const describedBy =
    [isError ? errorMsgId : null, helperText && !isError ? helperId : null].filter(Boolean).join(' ') || undefined;

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      onChange?.(e.target.value);
    },
    [onChange],
  );

  // Build textarea classes
  const textareaClasses = ['lp-textarea-field__textarea', isError ? 'lp-textarea-field__textarea--error' : '']
    .filter(Boolean)
    .join(' ');

  // Only CSS custom property for dynamic resize
  const cssVars = {
    '--lp-textarea-resize': isDisabled ? 'none' : resize,
  } as React.CSSProperties;

  const charCount = value?.length ?? 0;

  return (
    <>
      <style>{TEXTAREA_FIELD_STYLES}</style>
      <div className={`lp-textarea-field ${className}`.trim()} style={cssVars}>
        <label htmlFor={textareaId} className="lp-textarea-field__label">
          {label}
          {required && (
            <span aria-hidden="true" className="lp-textarea-field__required">
              *
            </span>
          )}
        </label>

        <textarea
          id={textareaId}
          name={name}
          rows={rows}
          value={value}
          placeholder={placeholder}
          disabled={isDisabled}
          readOnly={readOnly}
          required={required}
          maxLength={maxLength}
          aria-invalid={isError || undefined}
          aria-describedby={describedBy}
          aria-required={required || undefined}
          onChange={handleChange}
          onFocus={onFocus}
          onBlur={onBlur}
          className={textareaClasses}
        />

        <div className="lp-textarea-field__footer">
          <div>
            {errorText && (
              <span
                id={errorMsgId}
                className="lp-textarea-field__message lp-textarea-field__message--error"
                role="alert"
              >
                {errorText}
              </span>
            )}
            {helperText && !errorText && (
              <span id={helperId} className="lp-textarea-field__message lp-textarea-field__message--helper">
                {helperText}
              </span>
            )}
          </div>
          {maxLength != null && (
            <span className="lp-textarea-field__char-count">
              {charCount}/{maxLength}
            </span>
          )}
        </div>
      </div>
    </>
  );
};

TextareaField.displayName = 'LPTextareaField';
