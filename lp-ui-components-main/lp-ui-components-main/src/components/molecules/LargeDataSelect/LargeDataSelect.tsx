import React, { useId, useRef, useEffect, useCallback, useMemo, useState } from 'react';
import { Icon } from '../../atoms/Icon';
import type {
  LargeDataSelectProps,
  LargeDataSelectOption,
  LargeDataSelectMenuStatus,
  LargeDataCountAction,
} from './types';

/** Component CSS injected into the rendering root (works in both light DOM and Shadow DOM). */
const LARGE_DATA_SELECT_STYLES = `
.lp-large-data-select {
  position: relative;
  display: inline-grid;
  gap: 5px;
}
.lp-large-data-select--fit {
  display: grid;
  width: 100%;
}

/* ─── Label ─── */
.lp-large-data-select__label {
  display: block;
  margin: 0 0 0 6px;
  color: var(--lp-color-control-off, #3e465b);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.49;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}

/* ─── Trigger shell ─── */
.lp-large-data-select__shell {
  height: var(--lp-control-height-md, 40px);
  width: var(--lp-lds-width, 250px);
  display: flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
  border: 1px solid var(--lp-color-border-input, #9fa6bc);
  border-radius: var(--lp-radius, 6px);
  padding: 0 5px 0 10px;
  color: var(--lp-color-control-off, #3e465b);
  background: var(--lp-color-surface, #ffffff);
  box-sizing: border-box;
  transition: border-color 120ms ease, box-shadow 120ms ease;
}
.lp-large-data-select--fit .lp-large-data-select__shell {
  width: 100%;
}
.lp-large-data-select__shell--open,
.lp-large-data-select__shell--focused {
  border-color: var(--lp-color-primary, #005390);
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}
.lp-large-data-select__shell--error {
  border-color: var(--lp-color-input-error, #b81800);
  color: var(--lp-color-input-error-text, #8e1300);
  box-shadow: 0 0 0 4px var(--lp-color-input-error-ring, #fabcb3);
}
.lp-large-data-select__shell--disabled {
  border-color: var(--lp-color-border, #e3e6ed);
  color: var(--lp-color-input-disabled-text, #8a94ad);
  background: var(--lp-color-input-disabled-bg, #f5f7fa);
}
.lp-large-data-select__shell--filled {
  color: var(--lp-color-primary, #005390);
  font-weight: 700;
}

/* ─── Trigger button ─── */
.lp-large-data-select__trigger {
  min-width: 0;
  height: 100%;
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  gap: 6px;
  border: 0;
  padding: 0;
  color: inherit;
  background: transparent;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 14px;
  font-weight: inherit;
  line-height: 1.2;
  text-align: left;
  cursor: pointer;
  outline: none;
}
.lp-large-data-select__trigger:disabled {
  cursor: not-allowed;
}
.lp-large-data-select__trigger-text {
  display: block;
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ─── Chevron ─── */
.lp-large-data-select__chevron {
  width: 30px;
  min-width: 30px;
  height: 30px;
  display: inline-flex;
  flex: 0 0 30px;
  align-items: center;
  justify-content: center;
  color: var(--lp-color-primary, #005390);
  background: transparent;
  font-size: 14px;
  line-height: 1;
}

/* ─── Count badge / action ─── */
.lp-large-data-select__count-badge {
  width: 30px;
  min-width: 30px;
  height: 30px;
  display: inline-flex;
  flex: 0 0 30px;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--lp-radius, 6px);
  padding: 0;
  color: var(--lp-color-text-inverse, #ffffff);
  background: var(--lp-color-primary, #005390);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 13px;
  font-weight: 800;
  line-height: 1;
  cursor: pointer;
}
.lp-large-data-select__count-badge:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}
/* The badge shows the selected count while the menu is open, and its action icon
   (reset / clear) while closed. Darken on hover / focus to signal it is actionable. */
.lp-large-data-select__count-badge:hover,
.lp-large-data-select__count-badge:focus-visible {
  background: var(--lp-color-primary-hover, #032843);
}
.lp-large-data-select__count-badge-num,
.lp-large-data-select__count-badge-icon-static {
  display: inline-flex;
}
/* Static badge: a plain count indicator, not actionable. */
.lp-large-data-select__count-badge--static {
  cursor: default;
}
.lp-large-data-select__count-badge--static:hover,
.lp-large-data-select__count-badge--static:focus-visible {
  background: var(--lp-color-primary, #005390);
}

/* ─── Menu ─── */
.lp-large-data-select__menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 40;
  width: var(--lp-lds-width, 250px);
  overflow: hidden;
  border: 1px solid var(--lp-color-primary, #005390);
  border-radius: var(--lp-radius, 6px);
  background: var(--lp-color-surface, #ffffff);
  box-shadow: 4px 4px 4px rgba(0, 0, 0, 0.1);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
.lp-large-data-select--fit .lp-large-data-select__menu {
  width: 100%;
  right: 0;
}

/* ─── Search row ─── */
.lp-large-data-select__search {
  height: var(--lp-control-height-md, 40px);
  display: flex;
  align-items: center;
  gap: 6px;
  border-bottom: 1px solid var(--lp-color-border-input, #9fa6bc);
  padding: 0 10px;
  color: var(--lp-color-text-muted, #525b75);
  background: var(--lp-color-surface, #ffffff);
}
.lp-large-data-select__search--active {
  color: var(--lp-color-text, #31374a);
}
.lp-large-data-select__search-input {
  appearance: textfield;
  min-width: 0;
  width: 100%;
  flex: 1 1 auto;
  border: 0;
  outline: 0;
  padding: 0;
  color: inherit;
  background: transparent;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 14px;
  font-weight: 300;
  line-height: 1.2;
}
.lp-large-data-select__search-input::-webkit-search-cancel-button { display: none; }
.lp-large-data-select__search-icon {
  width: 20px;
  height: 20px;
  display: inline-flex;
  flex: 0 0 20px;
  align-items: center;
  justify-content: center;
  color: var(--lp-color-primary, #005390);
  border: 0;
  border-radius: var(--lp-radius-full, 9999px);
  padding: 0;
  background: transparent;
  cursor: pointer;
}

/* ─── Select all row ─── */
.lp-large-data-select__select-all {
  min-height: 36px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 15px;
  color: var(--lp-color-text, #31374a);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  border: 0;
  border-bottom: 1px solid var(--lp-color-border, #e3e6ed);
  width: 100%;
  text-align: left;
  cursor: pointer;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  background: transparent;
  box-sizing: border-box;
}

/* ─── Options container ─── */
.lp-large-data-select__options {
  display: grid;
  max-height: var(--lp-lds-max-height, 252px);
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--lp-color-primary, #005390) var(--lp-color-subtle, #f8fafc);
}
.lp-large-data-select--compact .lp-large-data-select__options {
  max-height: none;
  overflow-y: visible;
}

/* ─── Option ─── */
.lp-large-data-select__option {
  min-height: 32px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 15px;
  color: var(--lp-color-text, #31374a);
  background: transparent;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  border: 0;
  width: 100%;
  text-align: left;
  cursor: pointer;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  box-sizing: border-box;
}
.lp-large-data-select__option--depth-1 { padding-left: 31px; }
.lp-large-data-select__option--depth-2 { padding-left: 47px; }
/* Selected: the primary signal is blue bold label + check/checkbox. The row gets a
   light brand tint (not a heavy grey band). */
/* Selected: NO background fill. The selected signal is the blue bold label plus the
   check (single) / green checkbox (multi) — never a filled row. */
.lp-large-data-select__option--selected {
  color: var(--lp-color-primary, #005390);
  background: transparent;
}
.lp-large-data-select__option--selected .lp-large-data-select__option-label {
  font-weight: 800;
}
/* Hover / keyboard-active: a subtle surface tint. Applies to selected rows too, so a
   selected row still shows hover feedback (but no persistent selected fill). */
.lp-large-data-select__option--active {
  background: var(--lp-color-subtle, #f8fafc);
}
.lp-large-data-select__option--disabled {
  color: var(--lp-color-input-disabled-text, #8a94ad);
  cursor: default;
}
.lp-large-data-select__option-body {
  min-width: 0;
  flex: 1 1 auto;
  display: grid;
  gap: 2px;
}
.lp-large-data-select__option-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lp-large-data-select__option-supporting {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--lp-color-text-muted, #525b75);
  font-size: 12px;
  font-weight: 400;
}

/* ─── Checkbox indicator ─── */
.lp-large-data-select__checkbox {
  display: inline-flex;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  border: 2px solid var(--lp-color-control-off-border, #9fa6bc);
  background: var(--lp-color-surface, #ffffff);
  color: #ffffff;
  font-size: 10px;
  line-height: 1;
}
.lp-large-data-select__checkbox--checked,
.lp-large-data-select__checkbox--indeterminate {
  border-color: var(--lp-color-control-selected, #23890b);
  background: var(--lp-color-control-selected, #23890b);
}

/* ─── Menu status (loading / empty / error / minimum-query) ─── */
.lp-large-data-select__status {
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 15px;
  font-size: 13px;
  font-weight: 600;
  color: var(--lp-color-text-muted, #525b75);
}
.lp-large-data-select__status--error { color: var(--lp-color-input-error-text, #8e1300); }

/* ─── Footer ─── */
.lp-large-data-select__footer {
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--lp-color-border-input, #9fa6bc);
  padding: 0 14px;
}
.lp-large-data-select__footer-action {
  border: 0;
  padding: 0;
  color: var(--lp-color-primary, #005390);
  background: transparent;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 13px;
  font-weight: 800;
  line-height: 1.2;
  cursor: pointer;
}
`;

const DEFAULT_MENU_WIDTH = 250;

/** Assigns a node to a React ref (callback or object form). No-op when unset. */
function assignRef<T>(ref: React.Ref<T> | undefined, node: T | null): void {
  if (!ref) return;
  if (typeof ref === 'function') ref(node);
  else (ref as React.MutableRefObject<T | null>).current = node;
}

/** Normalize a CSS width value: numbers become `px`, strings pass through, undefined stays undefined. */
function toCssLength(value: React.CSSProperties['width'] | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'number') return `${value}px`;
  return value;
}

/**
 * Find the next non-disabled option index when stepping `delta` from `from`, wrapping at
 * the ends. Returns `from` unchanged when every option is disabled. Iterating over the
 * options (rather than a bare counter) reads each candidate's `disabled` flag directly.
 */
function nextEnabledIndex(options: LargeDataSelectOption[], from: number, delta: number): number {
  const len = options.length;
  let next = from;
  let attempts = 0;
  while (attempts < len) {
    next = (((next + delta) % len) + len) % len;
    if (!options[next]?.disabled) return next;
    attempts += 1;
  }
  return from;
}

/** Build the root element's CSS custom properties (menu width + clamped list height). */
function buildCssVars(
  fitToContainer: boolean,
  menuWidth: LargeDataSelectProps['menuWidth'],
  preferredOptionsMaxHeight: number | undefined,
): React.CSSProperties {
  const resolvedMenuWidth = fitToContainer ? undefined : (menuWidth ?? DEFAULT_MENU_WIDTH);
  const maxHeightVar =
    typeof preferredOptionsMaxHeight === 'number' ? `min(${preferredOptionsMaxHeight}px, 60vh)` : 'min(252px, 60vh)';
  return {
    '--lp-lds-width': toCssLength(resolvedMenuWidth),
    '--lp-lds-max-height': maxHeightVar,
  } as React.CSSProperties;
}

/** Join truthy class names, dropping empties. */
function cx(...classes: Array<string | false | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

/** Build the root wrapper class list. */
function buildRootClasses(fitToContainer: boolean, compactList: boolean, className: string): string {
  return cx(
    'lp-large-data-select',
    fitToContainer && 'lp-large-data-select--fit',
    compactList && 'lp-large-data-select--compact',
    className,
  );
}

/** Build the trigger shell class list from the current visual state. */
function buildShellClasses(s: {
  open: boolean;
  state: string;
  isError: boolean;
  disabled: boolean;
  filled: boolean;
}): string {
  return cx(
    'lp-large-data-select__shell',
    s.open && 'lp-large-data-select__shell--open',
    s.state === 'focused' && 'lp-large-data-select__shell--focused',
    s.isError && 'lp-large-data-select__shell--error',
    s.disabled && 'lp-large-data-select__shell--disabled',
    s.filled && !s.disabled && 'lp-large-data-select__shell--filled',
  );
}

/** Build the accessible label for the count action badge. */
function buildCountActionLabel(countAction: LargeDataCountAction, override: string | undefined, count: number): string {
  if (override) return override;
  return countAction === 'reset' ? `Reset ${count} selected items` : `Clear ${count} selected items`;
}

const DEFAULT_STATUS_MESSAGE: Record<LargeDataSelectMenuStatus['kind'], string> = {
  loading: 'Loading…',
  empty: 'No matching options',
  error: 'Something went wrong',
  'minimum-query': 'Type at least 2 characters',
};

/** Builds the CSS classes for an option row. */
function buildOptionClasses(option: LargeDataSelectOption, isSelected: boolean, isActive: boolean): string {
  return [
    'lp-large-data-select__option',
    option.depth === 1 ? 'lp-large-data-select__option--depth-1' : '',
    option.depth === 2 ? 'lp-large-data-select__option--depth-2' : '',
    isSelected ? 'lp-large-data-select__option--selected' : '',
    isActive ? 'lp-large-data-select__option--active' : '',
    option.disabled ? 'lp-large-data-select__option--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Builds the trigger summary text from the current selection. */
function summaryText(selected: LargeDataSelectOption[], mode: string, placeholder: string): string {
  if (selected.length === 0) return placeholder;
  if (mode === 'single' || selected.length === 1) return selected[0].label;
  // Multiple selected: show the first option's label followed by an ellipsis so the
  // user sees a real value and knows more than one is selected (e.g. "Ready…").
  return `${selected[0].label}…`;
}

/** Renders a non-option menu status row. */
function LargeDataSelectStatus({ status }: Readonly<{ status: LargeDataSelectMenuStatus }>) {
  const message = status.message ?? DEFAULT_STATUS_MESSAGE[status.kind];
  const isError = status.kind === 'error';
  return (
    <div
      className={`lp-large-data-select__status${isError ? ' lp-large-data-select__status--error' : ''}`}
      role={isError ? 'alert' : 'status'}
      data-kind={status.kind}
    >
      {status.kind === 'loading' && <Icon name="spinner" size="sm" />}
      {status.kind === 'error' && <Icon name="triangle-exclamation" size="sm" />}
      <span>{message}</span>
    </div>
  );
}

/** Renders a single option row (checkbox for multi, check for single). */
function LargeDataSelectOptionItem({
  option,
  optionId,
  mode,
  isSelected,
  isActive,
  onOptionClick,
  onMouseEnter,
}: Readonly<{
  option: LargeDataSelectOption;
  optionId: string;
  mode: string;
  isSelected: boolean;
  isActive: boolean;
  onOptionClick: (option: LargeDataSelectOption) => void;
  onMouseEnter: () => void;
}>) {
  return (
    // role="option" is correct here: these rows are direct children of role="listbox"
    // (the valid composite-widget pattern) and carry a checkbox, supporting text, and
    // depth indentation that a native <option> cannot render.
    <button
      type="button"
      role="option"
      id={optionId}
      aria-selected={isSelected}
      aria-disabled={option.disabled || undefined}
      className={buildOptionClasses(option, isSelected, isActive)}
      onClick={() => onOptionClick(option)}
      onMouseEnter={onMouseEnter}
      tabIndex={-1}
    >
      {mode === 'multi' && (
        <span
          className={`lp-large-data-select__checkbox${isSelected ? ' lp-large-data-select__checkbox--checked' : ''}`}
          aria-hidden="true"
        >
          {isSelected && <Icon name="check" size="sm" />}
        </span>
      )}
      <span className="lp-large-data-select__option-body">
        <span className="lp-large-data-select__option-label">{option.label}</span>
        {option.supportingText && (
          <span className="lp-large-data-select__option-supporting">{option.supportingText}</span>
        )}
      </span>
      {mode === 'single' && isSelected && (
        <span aria-hidden="true" style={{ color: 'var(--lp-color-primary, #005390)' }}>
          <Icon name="check" size="sm" />
        </span>
      )}
    </button>
  );
}

/**
 * The trigger's right-hand affordance: a chevron (no count action), a static count
 * indicator, or the interactive clear/reset count badge.
 */
function TriggerAffordance({
  hasCountAction,
  staticCountBadge,
  count,
  open,
  countAction,
  countActionLabel,
  disabled,
  onCountAction,
}: Readonly<{
  hasCountAction: boolean;
  staticCountBadge: boolean;
  count: number;
  open: boolean;
  countAction: LargeDataCountAction;
  countActionLabel: string;
  disabled: boolean;
  onCountAction?: () => void;
}>) {
  if (!hasCountAction) {
    return (
      <span className="lp-large-data-select__chevron" aria-hidden="true">
        <Icon name="chevron-down" size="sm" />
      </span>
    );
  }

  if (staticCountBadge) {
    // A plain, non-interactive count indicator; the clear/reset affordance lives elsewhere.
    return (
      <span
        className="lp-large-data-select__count-badge lp-large-data-select__count-badge--static"
        aria-label={`${count} selected`}
      >
        <span className="lp-large-data-select__count-badge-num" aria-hidden="true">
          {count}
        </span>
      </span>
    );
  }

  return (
    <button
      type="button"
      className="lp-large-data-select__count-badge"
      aria-label={countActionLabel}
      title={countActionLabel}
      disabled={disabled}
      // Prevent the mousedown from moving focus to / activating the trigger, so running
      // the count action never opens (or closes) the dropdown.
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onCountAction?.();
      }}
    >
      {open ? (
        // Menu OPEN: show the selected count for both actions.
        <span className="lp-large-data-select__count-badge-num" aria-hidden="true">
          {count}
        </span>
      ) : (
        // Menu CLOSED: show the action icon — reset (reload) or clear (xmark).
        <span className="lp-large-data-select__count-badge-icon-static" aria-hidden="true">
          <Icon name={countAction === 'reset' ? 'rotate-left' : 'xmark'} size="sm" />
        </span>
      )}
    </button>
  );
}

/** The in-menu search field with a clear / search-icon affordance. */
function LargeDataSelectSearchRow({
  searchRef,
  value,
  placeholder,
  label,
  listboxId,
  onChange,
  onClear,
  onKeyDown,
}: Readonly<{
  searchRef: React.RefObject<HTMLInputElement | null>;
  value: string;
  placeholder: string;
  label: string;
  listboxId: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onClear: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
}>) {
  return (
    <div className={`lp-large-data-select__search${value ? ' lp-large-data-select__search--active' : ''}`}>
      <input
        ref={searchRef}
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={`Search ${label}`}
        aria-controls={listboxId}
        onChange={onChange}
        onKeyDown={onKeyDown}
        className="lp-large-data-select__search-input"
      />
      {value ? (
        <button type="button" onClick={onClear} className="lp-large-data-select__search-icon" aria-label="Clear search">
          <Icon name="xmark" size="sm" />
        </button>
      ) : (
        <span className="lp-large-data-select__search-icon" style={{ cursor: 'default' }} aria-hidden="true">
          <Icon name="search" size="sm" />
        </span>
      )}
    </div>
  );
}

/** The "Select All" (multi) / "All" (single) row. */
function SelectAllRow({
  mode,
  selectAllState,
  onClick,
}: Readonly<{
  mode: string;
  selectAllState: 'checked' | 'unchecked' | 'indeterminate';
  onClick: () => void;
}>) {
  return (
    <button type="button" onClick={onClick} className="lp-large-data-select__select-all">
      {mode === 'multi' ? (
        <>
          <span
            className={`lp-large-data-select__checkbox${
              selectAllState === 'checked' ? ' lp-large-data-select__checkbox--checked' : ''
            }${selectAllState === 'indeterminate' ? ' lp-large-data-select__checkbox--indeterminate' : ''}`}
            aria-hidden="true"
          >
            {selectAllState === 'checked' && <Icon name="check" size="sm" />}
            {selectAllState === 'indeterminate' && <Icon name="minus" size="sm" />}
          </span>
          <span>Select All</span>
        </>
      ) : (
        // Single mode: a plain "All" row (no checkbox).
        <span>All</span>
      )}
    </button>
  );
}

/** The listbox of option rows (or an empty status when there are no visible options). */
function LargeDataSelectListbox({
  listboxId,
  labelId,
  mode,
  componentId,
  visibleOptions,
  selectedValues,
  clampedActiveIndex,
  onOptionClick,
  onOptionHover,
}: Readonly<{
  listboxId: string;
  labelId: string;
  mode: LargeDataSelectProps['mode'];
  componentId: string;
  visibleOptions: LargeDataSelectOption[];
  selectedValues: string[];
  clampedActiveIndex: number;
  onOptionClick: (option: LargeDataSelectOption) => void;
  onOptionHover: (index: number) => void;
}>) {
  // Empty state is not an option, so render it outside the listbox (keeping the listbox's
  // only children role="option", which satisfies the composite-widget ARIA pattern).
  if (visibleOptions.length === 0) {
    return <LargeDataSelectStatus status={{ kind: 'empty' }} />;
  }

  // The role="listbox" element directly contains its role="option" children (no wrapper),
  // which is the valid composite-widget pattern and the reason a native <select> can't be
  // used — the options carry checkboxes, supporting text, and depth indentation.
  return (
    <div
      role="listbox"
      id={listboxId}
      aria-labelledby={labelId}
      aria-multiselectable={mode === 'multi' || undefined}
      className="lp-large-data-select__options"
    >
      {visibleOptions.map((option, index) => (
        <LargeDataSelectOptionItem
          key={option.value}
          option={option}
          optionId={`${componentId}-option-${index}`}
          mode={mode}
          isSelected={selectedValues.includes(option.value)}
          isActive={index === clampedActiveIndex}
          onOptionClick={onOptionClick}
          onMouseEnter={() => onOptionHover(index)}
        />
      ))}
    </div>
  );
}

/**
 * The open dropdown popup: search row, Select All row, the listbox (or a menu status),
 * and the footer. Extracted so the main component stays simple; keyboard navigation for
 * the focused descendants is handled here.
 */
function LargeDataSelectMenu({
  menuRef,
  searchRef,
  onKeyDown,
  showSearch,
  searchValue,
  searchPlaceholder,
  onSearchChange,
  onClearSearch,
  showSelectAll,
  selectAllState,
  onSelectAll,
  menuStatus,
  listboxId,
  labelId,
  label,
  mode,
  componentId,
  visibleOptions,
  selectedValues,
  clampedActiveIndex,
  onOptionClick,
  onOptionHover,
  showFooter,
  clearLabel,
  doneLabel,
  onClearSelection,
  onDone,
}: Readonly<{
  menuRef: React.RefObject<HTMLDivElement | null>;
  searchRef: React.RefObject<HTMLInputElement | null>;
  onKeyDown: (e: React.KeyboardEvent) => void;
  showSearch: boolean;
  searchValue: string;
  searchPlaceholder: string;
  onSearchChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onClearSearch: () => void;
  showSelectAll: boolean;
  selectAllState: 'checked' | 'unchecked' | 'indeterminate';
  onSelectAll: () => void;
  menuStatus?: LargeDataSelectMenuStatus;
  listboxId: string;
  labelId: string;
  label: string;
  mode: LargeDataSelectProps['mode'];
  componentId: string;
  visibleOptions: LargeDataSelectOption[];
  selectedValues: string[];
  clampedActiveIndex: number;
  onOptionClick: (option: LargeDataSelectOption) => void;
  onOptionHover: (index: number) => void;
  showFooter: boolean;
  clearLabel: string;
  doneLabel: string;
  onClearSelection?: () => void;
  onDone: () => void;
}>) {
  return (
    // Plain container — no interactive handlers. Keyboard navigation lives on the native
    // interactive elements: the trigger button and (when present) the search input.
    <div ref={menuRef} className="lp-large-data-select__menu">
      {showSearch && (
        <LargeDataSelectSearchRow
          searchRef={searchRef}
          value={searchValue}
          placeholder={searchPlaceholder}
          label={label}
          listboxId={listboxId}
          onChange={onSearchChange}
          onClear={onClearSearch}
          onKeyDown={onKeyDown}
        />
      )}

      {showSelectAll && <SelectAllRow mode={mode} selectAllState={selectAllState} onClick={onSelectAll} />}

      {menuStatus ? (
        <LargeDataSelectStatus status={menuStatus} />
      ) : (
        <LargeDataSelectListbox
          listboxId={listboxId}
          labelId={labelId}
          mode={mode}
          componentId={componentId}
          visibleOptions={visibleOptions}
          selectedValues={selectedValues}
          clampedActiveIndex={clampedActiveIndex}
          onOptionClick={onOptionClick}
          onOptionHover={onOptionHover}
        />
      )}

      {showFooter && (
        <div className="lp-large-data-select__footer">
          <button type="button" onClick={() => onClearSelection?.()} className="lp-large-data-select__footer-action">
            {clearLabel}
          </button>
          <button type="button" onClick={onDone} className="lp-large-data-select__footer-action">
            {doneLabel}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * LargeDataSelect – fully controlled searchable single / multi-select for large data sets.
 *
 * The parent owns selection, search query, and open state; the component renders
 * from props and emits every change through the `on*` callbacks. Styling is
 * CSS-class-based with global token references and works inside Shadow DOM.
 *
 * ```tsx
 * <LargeDataSelect
 *   label="Facility"
 *   mode="multi"
 *   options={options}
 *   selectedValues={values}
 *   state={open ? 'open' : 'default'}
 *   searchValue={query}
 *   onOpenChange={setOpen}
 *   onSearchChange={setQuery}
 *   onOptionSelect={toggle}
 * />
 * ```
 *
 * @since 0.6.0
 */
export function LargeDataSelect(props: Readonly<LargeDataSelectProps>): React.JSX.Element {
  const {
    id,
    label,
    mode,
    countAction = 'clear',
    countActionLabel,
    staticCountBadge = false,
    placeholder,
    options,
    selectedValues = [],
    selectedOptionSnapshots,
    state = 'default',
    searchValue = '',
    searchPlaceholder,
    includeSearch = true,
    includeSelectAll,
    showFooter,
    compactList = false,
    filterOptions = true,
    menuStatus,
    clearLabel = 'Clear Selection',
    doneLabel = 'Done',
    disabled: disabledProp,
    className = '',
    fitToContainer = false,
    menuWidth,
    preferredOptionsMaxHeight,
    triggerRef: forwardedTriggerRef,
    ariaDescribedBy,
    onOpenChange,
    onSearchChange,
    onClearSearch,
    onOptionSelect,
    onSelectAll,
    onCountAction,
    onClearSelection,
    onDone,
  } = props;

  const generatedId = useId();
  const componentId = id ?? generatedId;
  const labelId = `${componentId}-label`;
  const listboxId = `${componentId}-listbox`;

  const disabled = disabledProp || state === 'disabled';
  const open = state === 'open' && !disabled;
  const isError = state === 'error';

  const resolvedIncludeSelectAll = includeSelectAll ?? mode === 'multi';
  const resolvedShowFooter = showFooter ?? mode === 'multi';
  const resolvedPlaceholder = placeholder ?? (mode === 'multi' ? 'Select items...' : 'Select one...');
  const resolvedSearchPlaceholder = searchPlaceholder ?? 'Search…';
  const resolvedIncludeSearch = includeSearch && !compactList;

  // Refs. The trigger ref is merged with any forwarded ref.
  const internalTriggerRef = useRef<HTMLButtonElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // DOM callback ref that records the node internally and forwards it to the
  // consumer's ref. Callback refs run during commit (not render), so forwarding
  // the node here never mutates a prop mid-render.
  const setTriggerNode = useCallback(
    (node: HTMLButtonElement | null) => {
      internalTriggerRef.current = node;
      assignRef(forwardedTriggerRef, node);
    },
    [forwardedTriggerRef],
  );

  // Active (keyboard-highlighted) option index.
  const [activeIndex, setActiveIndex] = useState(-1);

  // Visible options — filtered locally only when filterOptions is true.
  const visibleOptions = useMemo(() => {
    if (!filterOptions || !searchValue.trim()) return options;
    const q = searchValue.trim().toLowerCase();
    return options.filter((o) => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q));
  }, [filterOptions, options, searchValue]);

  const selectableOptions = useMemo(() => visibleOptions.filter((o) => !o.disabled), [visibleOptions]);

  // Resolve selected option objects, preferring snapshots so labels survive remote filtering.
  const selectedOpts = useMemo(() => {
    const byValue = new Map<string, LargeDataSelectOption>();
    for (const o of options) byValue.set(o.value, o);
    for (const o of selectedOptionSnapshots ?? []) if (!byValue.has(o.value)) byValue.set(o.value, o);
    return selectedValues
      .map((v) => byValue.get(v) ?? { value: v, label: v })
      .filter(Boolean) as LargeDataSelectOption[];
  }, [options, selectedOptionSnapshots, selectedValues]);

  // The count badge / count action only appears once there are multiple selections.
  // With 0 or 1 selected, the trigger shows the chevron (the single label is already
  // visible in the trigger text), in both the open and closed states.
  const hasCountAction = mode === 'multi' && selectedOpts.length > 1;

  const selectAllState = useMemo(() => {
    if (selectableOptions.length === 0) return 'unchecked';
    const count = selectableOptions.filter((o) => selectedValues.includes(o.value)).length;
    if (count === 0) return 'unchecked';
    if (count === selectableOptions.length) return 'checked';
    return 'indeterminate';
  }, [selectableOptions, selectedValues]);

  // ── Open/close requests (parent owns the actual open state) ──
  const requestOpen = useCallback(() => {
    if (disabled || open) return;
    setActiveIndex(-1);
    onOpenChange?.(true);
  }, [disabled, open, onOpenChange]);

  const requestClose = useCallback(
    (returnFocus = true) => {
      if (!open) return;
      setActiveIndex(-1);
      onOpenChange?.(false);
      if (returnFocus) internalTriggerRef.current?.focus();
    },
    [open, onOpenChange],
  );

  const toggleOpen = useCallback(() => {
    if (disabled) return;
    if (open) requestClose();
    else requestOpen();
  }, [disabled, open, requestOpen, requestClose]);

  // Clamp the active index to the current visible set at render time instead of
  // syncing it through an effect. A stale index (e.g. after the search query
  // shrinks the list) is treated as "no active option".
  const clampedActiveIndex = open && activeIndex < visibleOptions.length ? activeIndex : -1;

  // On open, focus the search field when present so typing is immediate. With no search,
  // focus stays on the trigger button — it carries the keyboard handler for arrow / enter
  // / escape navigation, so the menu container needs no interactive handlers of its own.
  useEffect(() => {
    if (!open || !resolvedIncludeSearch) return;
    const t = setTimeout(() => searchRef.current?.focus(), 0);
    return () => clearTimeout(t);
  }, [open, resolvedIncludeSearch]);

  // Outside-click dismissal. composedPath() crosses shadow boundaries.
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      const path = e.composedPath ? e.composedPath() : [e.target as Node];
      // Treat the whole trigger shell (trigger button + count/clear badge) and the menu
      // as "inside" — clicking the badge must not count as an outside click that closes
      // the menu.
      const inShell = shellRef.current && path.includes(shellRef.current);
      const inMenu = menuRef.current && path.includes(menuRef.current);
      if (!inShell && !inMenu) requestClose(false);
    };
    document.addEventListener('mousedown', handler, true);
    return () => document.removeEventListener('mousedown', handler, true);
  }, [open, requestClose]);

  // ── Selection handlers ──
  const handleOptionClick = useCallback(
    (option: LargeDataSelectOption) => {
      if (option.disabled) return;
      onOptionSelect?.(option);
      if (mode === 'single') requestClose();
    },
    [mode, onOptionSelect, requestClose],
  );

  const handleSelectAll = useCallback(() => {
    onSelectAll?.(selectableOptions, selectAllState !== 'checked');
  }, [onSelectAll, selectableOptions, selectAllState]);

  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onSearchChange?.(e.target.value);
    },
    [onSearchChange],
  );

  const handleClearSearch = useCallback(() => {
    onClearSearch?.();
    searchRef.current?.focus();
  }, [onClearSearch]);

  const handleDone = useCallback(() => {
    onDone?.();
    requestClose();
  }, [onDone, requestClose]);

  // Move the active option by a delta, skipping disabled options, wrapping at ends.
  const moveActive = useCallback(
    (delta: number) => {
      if (visibleOptions.length === 0) return;
      setActiveIndex((prev) => nextEnabledIndex(visibleOptions, prev, delta));
    },
    [visibleOptions],
  );

  // Activate the current keyboard-active option, if any.
  const activateHighlighted = useCallback(() => {
    if (clampedActiveIndex >= 0 && clampedActiveIndex < visibleOptions.length) {
      handleOptionClick(visibleOptions[clampedActiveIndex]);
      return true;
    }
    return false;
  }, [clampedActiveIndex, visibleOptions, handleOptionClick]);

  // Enter / Space: open when closed, otherwise select the active option. Space must not
  // hijack typing inside the search field.
  const handleSelectKey = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === ' ' && resolvedIncludeSearch && e.target === searchRef.current) return;
      if (!open) {
        requestOpen();
        e.preventDefault();
        return;
      }
      if (activateHighlighted()) e.preventDefault();
    },
    [open, requestOpen, activateHighlighted, resolvedIncludeSearch],
  );

  // Keyboard handling shared across the trigger, search field, and menu. Each branch
  // delegates to a small helper to keep this dispatcher's complexity low.
  const handleMenuKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (disabled) return;
      switch (e.key) {
        case 'ArrowDown':
          if (open) moveActive(1);
          else requestOpen();
          e.preventDefault();
          break;
        case 'ArrowUp':
          if (!open) break;
          moveActive(-1);
          e.preventDefault();
          break;
        case 'Enter':
        case ' ':
          handleSelectKey(e);
          break;
        case 'Escape':
          if (!open) break;
          requestClose();
          e.preventDefault();
          break;
        case 'Tab':
          if (open) requestClose(false);
          break;
        default:
          break;
      }
    },
    [disabled, open, requestOpen, requestClose, moveActive, handleSelectKey],
  );

  // ── Derived CSS / labels (branch-heavy computations extracted to module helpers) ──
  const cssVars = buildCssVars(fitToContainer, menuWidth, preferredOptionsMaxHeight);
  const rootClasses = buildRootClasses(fitToContainer, compactList, className);
  const shellClasses = buildShellClasses({ open, state, isError, disabled, filled: selectedOpts.length > 0 });
  const resolvedCountActionLabel = buildCountActionLabel(countAction, countActionLabel, selectedOpts.length);
  const activeDescendantId = clampedActiveIndex >= 0 ? `${componentId}-option-${clampedActiveIndex}` : undefined;
  const showOptionList = !menuStatus;

  return (
    <>
      <style>{LARGE_DATA_SELECT_STYLES}</style>
      <div className={rootClasses} style={cssVars}>
        <span id={labelId} className="lp-large-data-select__label">
          {label}
        </span>

        {/* Trigger shell */}
        <div ref={shellRef} className={shellClasses}>
          <button
            ref={setTriggerNode}
            id={componentId}
            type="button"
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? listboxId : undefined}
            aria-labelledby={`${labelId} ${componentId}`}
            aria-describedby={ariaDescribedBy}
            aria-invalid={isError || undefined}
            aria-activedescendant={activeDescendantId}
            disabled={disabled}
            className="lp-large-data-select__trigger"
            onClick={toggleOpen}
            onKeyDown={handleMenuKeyDown}
          >
            <span className="lp-large-data-select__trigger-text">
              {summaryText(selectedOpts, mode, resolvedPlaceholder)}
            </span>
          </button>

          <TriggerAffordance
            hasCountAction={hasCountAction}
            staticCountBadge={staticCountBadge}
            count={selectedOpts.length}
            open={open}
            countAction={countAction}
            countActionLabel={resolvedCountActionLabel}
            disabled={disabled}
            onCountAction={onCountAction}
          />
        </div>

        {/* Menu */}
        {open && (
          <LargeDataSelectMenu
            menuRef={menuRef}
            searchRef={searchRef}
            onKeyDown={handleMenuKeyDown}
            showSearch={resolvedIncludeSearch}
            searchValue={searchValue}
            searchPlaceholder={resolvedSearchPlaceholder}
            onSearchChange={handleSearchChange}
            onClearSearch={handleClearSearch}
            showSelectAll={resolvedIncludeSelectAll && showOptionList && visibleOptions.length > 0}
            selectAllState={selectAllState}
            onSelectAll={handleSelectAll}
            menuStatus={menuStatus}
            listboxId={listboxId}
            labelId={labelId}
            label={label}
            mode={mode}
            componentId={componentId}
            visibleOptions={visibleOptions}
            selectedValues={selectedValues}
            clampedActiveIndex={clampedActiveIndex}
            onOptionClick={handleOptionClick}
            onOptionHover={setActiveIndex}
            showFooter={resolvedShowFooter}
            clearLabel={clearLabel}
            doneLabel={doneLabel}
            onClearSelection={onClearSelection}
            onDone={handleDone}
          />
        )}
      </div>
    </>
  );
}

LargeDataSelect.displayName = 'LPLargeDataSelect';
