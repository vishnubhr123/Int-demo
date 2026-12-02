import React, { useId, useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { SingleSelectProps, SelectOption } from './types';
import { resolveControlHeight } from '../../../tokens';
import { Icon } from '../Icon';

/** Component CSS injected into the rendering root (works in both light DOM and Shadow DOM). */
const SINGLE_SELECT_STYLES = `
.lp-single-select {
  display: block;
}

/* ─── Label ─── */
.lp-single-select__label {
  display: block;
  margin: 0 0 5px 6px;
  color: var(--lp-color-control-off, #3e465b);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.49;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
.lp-single-select__required {
  color: var(--lp-color-input-error, #b81800);
  margin-left: 2px;
}

/* ─── Trigger ─── */
.lp-single-select__trigger {
  width: 100%;
  height: var(--lp-select-height, var(--lp-control-height-md, 40px));
  border: 1px solid var(--lp-color-border-input, #9fa6bc);
  border-radius: var(--lp-radius, 6px);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 0 10px;
  font-size: 14px;
  font-weight: 300;
  background: var(--lp-color-surface, #ffffff);
  cursor: pointer;
  box-sizing: border-box;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  text-align: left;
  transition: border-color 120ms ease, box-shadow 120ms ease;
  color: var(--lp-color-control-off, #3e465b);
  outline: none;
}
.lp-single-select__trigger--placeholder {
  color: var(--lp-color-text-muted, #525b75);
  font-weight: 400;
}
.lp-single-select__trigger:focus-visible:not(:disabled) {
  border-color: var(--lp-color-primary, #005390);
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}
.lp-single-select__trigger--open {
  border-color: var(--lp-color-primary, #005390);
}
.lp-single-select__trigger--error {
  border-color: var(--lp-color-input-error, #b81800);
  box-shadow: 0 0 0 4px var(--lp-color-input-error-ring, #fabcb3);
}
.lp-single-select__trigger:disabled {
  background: var(--lp-color-input-disabled-bg, #f5f7fa);
  color: var(--lp-color-input-disabled-text, #8a94ad);
  cursor: not-allowed;
}
.lp-single-select__trigger-text {
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lp-single-select__trigger-icon {
  flex: 0 0 auto;
  color: var(--lp-color-primary, #005390);
  font-size: 12px;
  margin-left: auto;
  display: inline-flex;
  align-items: center;
}

/* ─── Inline SVG icons (chevron, check) ─── */
.lp-single-select__svg {
  width: 12px;
  height: 12px;
  display: block;
  color: currentColor;
}

/* ─── Dropdown wrapper ─── */
.lp-single-select__wrapper {
  position: relative;
}

/* ─── Listbox ─── */
.lp-single-select__listbox {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 40;
  display: grid;
  gap: 2px;
  border: 1px solid var(--lp-color-border, #e3e6ed);
  border-radius: var(--lp-radius, 6px);
  padding: 8px;
  background: var(--lp-color-surface, #ffffff);
  box-shadow: 0 8px 18px rgba(49, 55, 74, 0.12);
  max-height: 240px;
  overflow-y: auto;
}
.lp-single-select__listbox--portal {
  position: fixed;
  z-index: 70;
}

/* ─── Option ─── */
.lp-single-select__option {
  width: 100%;
  min-height: 32px;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  border: 0;
  border-radius: var(--lp-radius, 6px);
  padding: 0 8px;
  background: transparent;
  color: var(--lp-color-text, #31374a);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 14px;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
  box-sizing: border-box;
}
.lp-single-select__option--active,
.lp-single-select__option--selected {
  background: var(--lp-color-primary-highlight, #d8eaf6);
  color: var(--lp-color-primary, #005390);
}
.lp-single-select__option--disabled {
  color: var(--lp-color-input-disabled-text, #8a94ad);
  cursor: default;
}
.lp-single-select__option-check {
  width: 14px;
  min-width: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--lp-color-primary, #005390);
  font-size: 12px;
}
.lp-single-select__option-label {
  flex: 1 1 auto;
}

/* ─── Messages ─── */
.lp-single-select__message {
  display: block;
  font-size: 13px;
  font-weight: 400;
  margin: 4px 0 0 12px;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
.lp-single-select__message--error { color: var(--lp-color-input-error-text, #8e1300); }
.lp-single-select__message--helper { color: var(--lp-color-text-muted, #525b75); }

/* ─── Hidden native select ─── */
.lp-single-select__native {
  position: absolute;
  opacity: 0;
  pointer-events: none;
  width: 0;
  height: 0;
}
`;

/**
 * SingleSelect – Choose one value from a compact option set.
 *
 * Design-system alignment (`single-select.yaml`):
 * - 40px control height, 6px border radius
 * - 12px bold label, 14px light value
 * - Right-side chevron icon
 * - Listbox overlay (no layout shift)
 * - Focus ring, error ring, disabled state
 * - Selected option with primary highlight + check
 * - Keyboard: Enter/Space open, arrows navigate, Escape closes
 *
 * Styling is CSS-class-based with global token references. Override via `className`:
 * ```css
 * .my-select { --lp-select-height: 48px; }
 * .my-select .lp-single-select__trigger { border-color: hotpink; }
 * ```
 *
 * @example
 * ```tsx
 * <SingleSelect
 *   label="Department"
 *   options={[
 *     { value: 'eng', label: 'Engineering' },
 *     { value: 'sales', label: 'Sales' },
 *   ]}
 *   value="eng"
 *   onChange={(val) => setDept(val)}
 * />
 * ```
 *
 * @see design-system/components/atoms/single-select.yaml
 * @since 0.3.0
 */
export const SingleSelect: React.FC<SingleSelectProps> = ({
  label,
  value,
  placeholder = 'Select',
  options,
  onChange,
  helperText,
  errorText,
  disabled = false,
  required = false,
  name,
  className = '',
  id,
  ariaLabel,
  size,
  portal = false,
}) => {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const labelId = `${triggerId}-label`;
  const listboxId = `${triggerId}-listbox`;
  const helperId = `${triggerId}-helper`;
  const errorId = `${triggerId}-error`;

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 0,
  });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);

  const isError = Boolean(errorText);
  const selectedOption = options.find((o) => o.value === value);
  const displayValue = selectedOption?.label ?? placeholder;
  const isPlaceholder = !selectedOption;

  const describedBy = [isError ? errorId : null, helperText ? helperId : null].filter(Boolean).join(' ') || undefined;

  // Close on outside click — uses composedPath() to correctly handle Shadow DOM boundaries
  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      // composedPath() crosses shadow boundaries; fallback to e.target for older browsers
      const path = e.composedPath ? e.composedPath() : [e.target as Node];
      const clickedInsideTrigger = triggerRef.current && path.includes(triggerRef.current);
      const clickedInsideListbox = listboxRef.current && path.includes(listboxRef.current);
      if (!clickedInsideTrigger && !clickedInsideListbox) {
        setOpen(false);
      }
    };
    // Use capture phase to ensure we see the event even if a sibling calls stopPropagation
    document.addEventListener('mousedown', handleClickOutside, true);
    return () => document.removeEventListener('mousedown', handleClickOutside, true);
  }, [open]);

  // Recompute the portal dropdown position from the trigger's current viewport
  // rect. Because the listbox is `position: fixed`, getBoundingClientRect()
  // (viewport coords) is exactly what we need.
  const updateDropdownPos = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    setDropdownPos({ top: rect.bottom + 6, left: rect.left, width: rect.width });
  }, []);

  // Position the dropdown relative to the trigger (portal-rendered), and keep it
  // anchored while open: any ancestor scroll or a window resize moves the
  // trigger, so the fixed-position listbox must follow or it appears detached.
  useEffect(() => {
    if (!open || !portal) return;
    updateDropdownPos();
    // `true` = capture phase, so scrolls on ANY ancestor (not just window) are
    // caught — AG Grid filter popups and modals scroll inner containers.
    window.addEventListener('scroll', updateDropdownPos, true);
    window.addEventListener('resize', updateDropdownPos);
    return () => {
      window.removeEventListener('scroll', updateDropdownPos, true);
      window.removeEventListener('resize', updateDropdownPos);
    };
  }, [open, portal, updateDropdownPos]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [open]);

  const selectOption = useCallback(
    (option: SelectOption) => {
      if (option.disabled) return;
      onChange?.(option.value);
      setOpen(false);
      triggerRef.current?.focus();
    },
    [onChange],
  );

  const handleTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        const selectedIdx = options.findIndex((o) => o.value === value);
        setActiveIndex(Math.max(selectedIdx, 0));
      }
    }
  };

  const handleListboxKeyDown = (e: React.KeyboardEvent) => {
    const enabledOptions = options.map((o, i) => ({ ...o, index: i })).filter((o) => !o.disabled);
    if (!enabledOptions.length) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const currentEnabledIdx = enabledOptions.findIndex((o) => o.index === activeIndex);
      const nextIdx = currentEnabledIdx < enabledOptions.length - 1 ? currentEnabledIdx + 1 : 0;
      setActiveIndex(enabledOptions[nextIdx].index);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const currentEnabledIdx = enabledOptions.findIndex((o) => o.index === activeIndex);
      const prevIdx = currentEnabledIdx > 0 ? currentEnabledIdx - 1 : enabledOptions.length - 1;
      setActiveIndex(enabledOptions[prevIdx].index);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (activeIndex >= 0 && !options[activeIndex].disabled) {
        selectOption(options[activeIndex]);
      }
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(enabledOptions[0].index);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(enabledOptions[enabledOptions.length - 1].index);
    }
  };

  // Build trigger classes
  const triggerClasses = [
    'lp-single-select__trigger',
    isPlaceholder ? 'lp-single-select__trigger--placeholder' : '',
    open ? 'lp-single-select__trigger--open' : '',
    isError && !open ? 'lp-single-select__trigger--error' : '',
  ]
    .filter(Boolean)
    .join(' ');

  // Build option classes
  const getOptionClasses = (option: SelectOption, index: number) => {
    const isSelected = option.value === value;
    const isActive = index === activeIndex;
    return [
      'lp-single-select__option',
      isSelected ? 'lp-single-select__option--selected' : '',
      isActive && !isSelected ? 'lp-single-select__option--active' : '',
      option.disabled ? 'lp-single-select__option--disabled' : '',
    ]
      .filter(Boolean)
      .join(' ');
  };

  // CSS custom property for dynamic height
  const cssVars = {
    '--lp-select-height': resolveControlHeight(size),
  } as React.CSSProperties;

  // Portal listbox needs inline positioning (runtime-computed from DOM)
  const portalStyle: React.CSSProperties | undefined = portal
    ? { top: dropdownPos.top, left: dropdownPos.left, width: dropdownPos.width }
    : undefined;

  const listboxClasses = ['lp-single-select__listbox', portal ? 'lp-single-select__listbox--portal' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <style>{SINGLE_SELECT_STYLES}</style>
      <div className={`lp-single-select ${className}`.trim()} style={cssVars}>
        {label && (
          <span id={labelId} className="lp-single-select__label">
            {label}
            {required && (
              <span aria-hidden="true" className="lp-single-select__required">
                *
              </span>
            )}
          </span>
        )}

        <div className="lp-single-select__wrapper">
          {/* eslint-disable-next-line jsx-a11y/role-has-required-aria-props -- WAI-ARIA 1.2 combobox pattern for custom styled select */}
          <button
            ref={triggerRef}
            id={triggerId}
            type="button"
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? listboxId : undefined}
            aria-labelledby={label ? labelId : undefined}
            aria-label={!label ? ariaLabel : undefined}
            aria-describedby={describedBy}
            aria-invalid={isError || undefined}
            aria-required={required || undefined}
            disabled={disabled}
            className={triggerClasses}
            onClick={() => {
              if (!disabled) setOpen(!open);
            }}
            onKeyDown={handleTriggerKeyDown}
          >
            <span className="lp-single-select__trigger-text">{displayValue}</span>
            <span aria-hidden="true" className="lp-single-select__trigger-icon">
              <Icon name="chevron-down" size="sm" />
            </span>
          </button>

          {/* eslint-disable-next-line jsx-a11y/role-has-required-aria-props -- WAI-ARIA 1.2 listbox pattern for custom styled dropdown */}
          {open &&
            (() => {
              const listboxElement = (
                <div
                  ref={listboxRef}
                  id={listboxId}
                  role="listbox" // NOSONAR — intentional WAI-ARIA listbox, native <select> cannot support custom styling
                  aria-labelledby={label ? labelId : undefined}
                  aria-label={!label ? ariaLabel : undefined}
                  className={listboxClasses}
                  style={portalStyle}
                  onKeyDown={handleListboxKeyDown}
                  tabIndex={-1}
                >
                  {options.map((option, index) => (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={option.value === value}
                      aria-disabled={option.disabled || undefined}
                      className={getOptionClasses(option, index)}
                      onClick={() => selectOption(option)}
                      onMouseEnter={() => setActiveIndex(index)}
                      tabIndex={index === activeIndex ? 0 : -1}
                    >
                      <span aria-hidden="true" className="lp-single-select__option-check">
                        {option.value === value && <Icon name="check" size="sm" />}
                      </span>
                      <span className="lp-single-select__option-label">{option.label}</span>
                    </button>
                  ))}
                </div>
              );
              // When portaling to document.body, the scoped <style> block above
              // stays behind in the component's original DOM location. If that
              // location is inside a clipped/removed subtree (e.g. an AG Grid
              // floating-filter row), the portaled listbox renders unstyled and
              // collapses. Co-portal the styles so they always travel with it.
              return portal
                ? createPortal(
                    <>
                      <style>{SINGLE_SELECT_STYLES}</style>
                      {listboxElement}
                    </>,
                    document.body,
                  )
                : listboxElement;
            })()}
        </div>

        {/* Hidden native select for form submission */}
        {name && (
          <select
            name={name}
            value={value ?? ''}
            tabIndex={-1}
            aria-hidden="true"
            className="lp-single-select__native"
            onChange={() => {}}
          >
            <option value="">{placeholder}</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}

        {errorText && (
          <span id={errorId} className="lp-single-select__message lp-single-select__message--error" role="alert">
            {errorText}
          </span>
        )}
        {helperText && !errorText && (
          <span id={helperId} className="lp-single-select__message lp-single-select__message--helper">
            {helperText}
          </span>
        )}
      </div>
    </>
  );
};

SingleSelect.displayName = 'LPSingleSelect';
