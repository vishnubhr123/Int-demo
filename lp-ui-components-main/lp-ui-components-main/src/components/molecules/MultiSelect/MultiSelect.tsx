import React, { useId, useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { MultiSelectProps, MultiSelectOption } from './types';
import { resolveControlHeight } from '../../../tokens';
import { Icon } from '../../atoms/Icon';

/**
 * Custom hook encapsulating dropdown open/close state, outside-click dismissal,
 * escape-key handling, focus-on-open, and portal positioning.
 * Extracted to reduce cognitive complexity of the main component.
 */
function useDropdown(opts: {
  disabled: boolean;
  portal: boolean;
  includeSearch: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0, width: 0 });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const toggleOpen = useCallback(() => {
    if (opts.disabled) return;
    const next = !open;
    setOpen(next);
    opts.onOpenChange?.(next);
    if (!next) setSearchQuery('');
  }, [opts.disabled, open, opts.onOpenChange]);

  const closeMenu = useCallback((returnFocus = true) => {
    setOpen(false);
    opts.onOpenChange?.(false);
    setSearchQuery('');
    if (returnFocus) triggerRef.current?.focus();
  }, [opts.onOpenChange]);

  // Focus search on open
  useEffect(() => {
    if (open && opts.includeSearch) {
      setTimeout(() => searchRef.current?.focus(), 0);
    }
  }, [open, opts.includeSearch]);

  // Outside click dismissal — uses composedPath() to correctly handle Shadow DOM boundaries
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      // composedPath() crosses shadow boundaries; fallback to e.target for older browsers
      const path = e.composedPath ? e.composedPath() : [e.target as Node];
      const clickedInsideTrigger = triggerRef.current && path.includes(triggerRef.current);
      const clickedInsideMenu = menuRef.current && path.includes(menuRef.current);
      if (!clickedInsideTrigger && !clickedInsideMenu) {
        closeMenu(false);
      }
    };
    // Use capture phase to ensure we see the event even if a sibling calls stopPropagation
    document.addEventListener('mousedown', handler, true);
    return () => document.removeEventListener('mousedown', handler, true);
  }, [open, closeMenu]);

  // Escape key dismissal
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, closeMenu]);

  // Portal positioning
  useEffect(() => {
    if (!open || !opts.portal || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    setDropdownPos({ top: rect.bottom + 6, left: rect.left, width: Math.max(rect.width, 250) });
  }, [open, opts.portal]);

  return {
    open,
    searchQuery,
    setSearchQuery,
    dropdownPos,
    triggerRef,
    menuRef,
    searchRef,
    toggleOpen,
    closeMenu,
  };
}

/** Builds the CSS classes for the trigger shell. */
function buildShellClasses(open: boolean, isError: boolean, disabled: boolean, hasFilled: boolean): string {
  return [
    'lp-multi-select__shell',
    open ? 'lp-multi-select__shell--open' : '',
    isError ? 'lp-multi-select__shell--error' : '',
    disabled ? 'lp-multi-select__shell--disabled' : '',
    hasFilled ? 'lp-multi-select__shell--filled' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Builds the CSS classes for an option row. */
function buildOptionClasses(option: MultiSelectOption, isSelected: boolean): string {
  return [
    'lp-multi-select__option',
    option.depth === 1 ? 'lp-multi-select__option--depth-1' : '',
    option.depth === 2 ? 'lp-multi-select__option--depth-2' : '',
    isSelected ? 'lp-multi-select__option--selected' : '',
    option.disabled ? 'lp-multi-select__option--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Builds the CSS classes for a checkbox indicator. */
function buildCheckboxClasses(checked: boolean, indeterminate?: boolean, isDisabled?: boolean): string {
  return [
    'lp-multi-select__checkbox',
    checked ? 'lp-multi-select__checkbox--checked' : '',
    indeterminate ? 'lp-multi-select__checkbox--indeterminate' : '',
    isDisabled ? 'lp-multi-select__checkbox--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');
}


/** Component CSS injected into the rendering root (works in both light DOM and Shadow DOM). */
const MULTI_SELECT_STYLES = `
.lp-multi-select {
  position: relative;
  display: grid;
  gap: 5px;
}

/* ─── Label ─── */
.lp-multi-select__label {
  display: block;
  margin: 0 0 0 6px;
  color: var(--lp-color-control-off, #3e465b);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.49;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
.lp-multi-select__required {
  color: var(--lp-color-input-error, #b81800);
  margin-left: 2px;
}

/* ─── Trigger shell ─── */
.lp-multi-select__shell {
  height: var(--lp-select-height, var(--lp-control-height-md, 40px));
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
.lp-multi-select__shell--open {
  border-color: var(--lp-color-primary, #005390);
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}
.lp-multi-select__shell--error {
  border-color: var(--lp-color-input-error, #b81800);
  color: var(--lp-color-input-error-text, #8e1300);
  box-shadow: 0 0 0 4px var(--lp-color-input-error-ring, #fabcb3);
}
.lp-multi-select__shell--disabled {
  border-color: var(--lp-color-border, #e3e6ed);
  color: var(--lp-color-input-disabled-text, #8a94ad);
  background: var(--lp-color-input-disabled-bg, #f5f7fa);
}
.lp-multi-select__shell--filled {
  color: var(--lp-color-primary, #005390);
  font-weight: 700;
}

/* ─── Trigger button ─── */
.lp-multi-select__trigger {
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
.lp-multi-select__trigger:disabled {
  cursor: not-allowed;
}
.lp-multi-select__trigger-text {
  display: block;
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ─── Chevron ─── */
.lp-multi-select__chevron {
  width: var(--lp-ms-badge-size, 30px);
  min-width: var(--lp-ms-badge-size, 30px);
  height: var(--lp-ms-badge-size, 30px);
  display: inline-flex;
  flex: 0 0 var(--lp-ms-badge-size, 30px);
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--lp-radius, 6px);
  padding: 0;
  color: var(--lp-color-primary, #005390);
  background: transparent;
  font-size: 14px;
  font-weight: 900;
  line-height: 1;
}

/* ─── Count badge ─── */
.lp-multi-select__count-badge {
  width: var(--lp-ms-badge-size, 30px);
  min-width: var(--lp-ms-badge-size, 30px);
  height: var(--lp-ms-badge-size, 30px);
  display: inline-flex;
  flex: 0 0 var(--lp-ms-badge-size, 30px);
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--lp-radius, 6px);
  padding: 0;
  color: var(--lp-color-text-inverse, #ffffff);
  background: var(--lp-color-primary, #005390);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: var(--lp-ms-badge-font-size, 13px);
  font-weight: 800;
  line-height: 1;
  cursor: pointer;
}

/* ─── Menu ─── */
.lp-multi-select__menu {
  overflow: hidden;
  border: 1px solid var(--lp-color-primary, #005390);
  border-radius: var(--lp-radius, 6px);
  background: var(--lp-color-surface, #ffffff);
  box-shadow: 4px 4px 4px rgba(0, 0, 0, 0.1);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
.lp-multi-select__menu--inline {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 40;
}
.lp-multi-select__menu--portal {
  position: fixed;
  z-index: 70;
}

/* ─── Search row ─── */
.lp-multi-select__search {
  height: var(--lp-select-height, var(--lp-control-height-md, 40px));
  display: flex;
  align-items: center;
  gap: 6px;
  border-bottom: 1px solid var(--lp-color-border-input, #9fa6bc);
  padding: 0 10px;
  color: var(--lp-color-text-muted, #525b75);
  background: var(--lp-color-surface, #ffffff);
}
.lp-multi-select__search--active {
  color: var(--lp-color-text, #31374a);
}
.lp-multi-select__search-input {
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
.lp-multi-select__search-icon {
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
.lp-multi-select__select-all {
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
.lp-multi-select__options {
  display: grid;
  max-height: 252px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--lp-color-primary, #005390) var(--lp-color-subtle, #f8fafc);
}

/* ─── Option ─── */
.lp-multi-select__option {
  min-height: 32px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 15px;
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
.lp-multi-select__option--depth-1 { padding-left: 31px; }
.lp-multi-select__option--depth-2 { padding-left: 47px; }
.lp-multi-select__option--selected {
  color: var(--lp-color-primary, #005390);
  background: var(--lp-color-primary-highlight, #d8eaf6);
}
.lp-multi-select__option--disabled {
  color: var(--lp-color-input-disabled-text, #8a94ad);
  cursor: default;
}
.lp-multi-select__option-label {
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ─── Checkbox indicator ─── */
.lp-multi-select__checkbox {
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
.lp-multi-select__checkbox--checked,
.lp-multi-select__checkbox--indeterminate {
  border-color: var(--lp-color-control-selected, #23890b);
  background: var(--lp-color-control-selected, #23890b);
}
.lp-multi-select__checkbox--disabled {
  border-color: var(--lp-color-input-disabled-bg, #f5f7fa);
  background: var(--lp-color-input-disabled-bg, #f5f7fa);
  color: var(--lp-color-text-muted, #525b75);
}

/* ─── Empty state ─── */
.lp-multi-select__empty {
  min-height: 44px;
  display: flex;
  align-items: center;
  padding: 0 15px;
  color: var(--lp-color-text-muted, #525b75);
  font-size: 13px;
}

/* ─── Footer ─── */
.lp-multi-select__footer {
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--lp-color-border-input, #9fa6bc);
  padding: 0 14px;
}
.lp-multi-select__footer-action {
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

/* ─── Messages ─── */
.lp-multi-select__message {
  display: block;
  font-size: 13px;
  margin: 0 0 0 6px;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
.lp-multi-select__message--error { color: var(--lp-color-input-error-text, #8e1300); }
.lp-multi-select__message--helper { color: var(--lp-color-text-muted, #525b75); }

`;

function summaryText(selected: MultiSelectOption[], placeholder: string): string {
  if (selected.length === 0) return placeholder;
  if (selected.length === 1) return selected[0].label;
  return `${selected[0].label}...`;
}

/** Extracted search row to reduce cognitive complexity of MultiSelect. */
function MultiSelectSearchRow({
  searchRef,
  searchQuery,
  onSearchChange,
  onClear,
}: {
  searchRef: React.RefObject<HTMLInputElement | null>;
  searchQuery: string;
  onSearchChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onClear: () => void;
}) {
  return (
    <div className={`lp-multi-select__search ${searchQuery ? 'lp-multi-select__search--active' : ''}`}>
      <input
        ref={searchRef}
        type="search"
        value={searchQuery}
        placeholder="Search…"
        onChange={onSearchChange}
        className="lp-multi-select__search-input"
      />
      {searchQuery ? (
        <button
          type="button"
          onClick={onClear}
          className="lp-multi-select__search-icon"
          aria-label="Clear search"
        >
          <Icon name="xmark" size="sm" />
        </button>
      ) : (
        <span className="lp-multi-select__search-icon" style={{ cursor: 'default' }}>
          <Icon name="search" size="sm" />
        </span>
      )}
    </div>
  );
}

/** Extracted option item to reduce cognitive complexity of MultiSelect. */
function MultiSelectOptionItem({
  option,
  mode,
  isSelected,
  onOptionClick,
}: {
  option: MultiSelectOption;
  mode: string;
  isSelected: boolean;
  onOptionClick: (option: MultiSelectOption) => void;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={isSelected}
      aria-disabled={option.disabled || undefined}
      className={buildOptionClasses(option, isSelected)}
      onClick={() => onOptionClick(option)}
    >
      {mode === 'multi' && (
        <span className={buildCheckboxClasses(isSelected, false, option.disabled)}>
          {isSelected && <Icon name="check" size="sm" />}
        </span>
      )}
      <span className="lp-multi-select__option-label">{option.label}</span>
      {mode === 'single' && isSelected && (
        <span style={{ marginLeft: 'auto', color: 'var(--lp-color-primary, #005390)' }}>
          <Icon name="check" size="sm" />
        </span>
      )}
    </button>
  );
}

/** Extracted Select All row. */
function MultiSelectAllRow({
  visible,
  selectAllState,
  onSelectAll,
}: {
  visible: boolean;
  selectAllState: string;
  onSelectAll: () => void;
}) {
  if (!visible) return null;
  return (
    <button type="button" onClick={onSelectAll} className="lp-multi-select__select-all">
      <span className={buildCheckboxClasses(selectAllState === 'checked', selectAllState === 'indeterminate')}>
        {selectAllState === 'checked' && <Icon name="check" size="sm" />}
        {selectAllState === 'indeterminate' && <Icon name="minus" size="sm" />}
      </span>
      <span>Select All</span>
    </button>
  );
}

/** Extracted listbox container. */
function MultiSelectListbox({
  listboxId,
  label,
  labelId,
  ariaLabel,
  mode,
  visibleOptions,
  selectedValues,
  onOptionClick,
}: {
  listboxId: string;
  label?: string;
  labelId: string;
  ariaLabel?: string;
  mode: string;
  visibleOptions: MultiSelectOption[];
  selectedValues: string[];
  onOptionClick: (option: MultiSelectOption) => void;
}) {
  return (
    <div
      role="listbox"
      id={listboxId}
      aria-labelledby={label ? labelId : undefined}
      aria-label={!label ? ariaLabel : undefined}
      aria-multiselectable={mode === 'multi' || undefined}
    >
      {visibleOptions.length === 0 ? (
        <div className="lp-multi-select__empty">No matching options</div>
      ) : (
        <div className="lp-multi-select__options">
          {visibleOptions.map((option) => (
            <MultiSelectOptionItem
              key={option.value}
              option={option}
              mode={mode}
              isSelected={selectedValues.includes(option.value)}
              onOptionClick={onOptionClick}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Extracted footer with clear/done actions. */
function MultiSelectFooter({
  visible,
  clearLabel,
  doneLabel,
  onClear,
  onDone,
}: {
  visible: boolean;
  clearLabel: string;
  doneLabel: string;
  onClear: () => void;
  onDone: () => void;
}) {
  if (!visible) return null;
  return (
    <div className="lp-multi-select__footer">
      <button type="button" onClick={onClear} className="lp-multi-select__footer-action">
        {clearLabel}
      </button>
      <button type="button" onClick={onDone} className="lp-multi-select__footer-action">
        {doneLabel}
      </button>
    </div>
  );
}

/**
 * MultiSelect – Searchable multi-value select with checkboxes and footer actions.
 *
 * Styling is CSS-class-based with global token references. Override via `className`:
 * ```css
 * .my-multi .lp-multi-select__shell { border-color: hotpink; }
 * ```
 *
 * @since 0.5.0
 */
export const MultiSelect: React.FC<MultiSelectProps> = ({
  label,
  mode = 'multi',
  placeholder,
  options,
  selectedValues = [],
  disabled = false,
  includeSearch = true,
  includeSelectAll,
  showFooter,
  clearLabel = 'Clear Selection',
  doneLabel = 'Done',
  filterOptions = true,
  errorText,
  helperText,
  required = false,
  onOptionSelect,
  onSelectAll,
  onClearSelection,
  onDone,
  onSearchChange,
  onOpenChange,
  portal = false,
  size,
  className = '',
  id,
  ariaLabel,
}) => {
  const generatedId = useId();
  const componentId = id ?? generatedId;
  const labelId = `${componentId}-label`;
  const listboxId = `${componentId}-listbox`;
  const helperId = `${componentId}-helper`;
  const errorId = `${componentId}-error`;

  const resolvedIncludeSelectAll = includeSelectAll ?? mode === 'multi';
  const resolvedShowFooter = showFooter ?? mode === 'multi';
  const resolvedPlaceholder = placeholder ?? (mode === 'multi' ? 'Select items...' : 'Select one...');

  const {
    open, searchQuery, setSearchQuery, dropdownPos,
    triggerRef, menuRef, searchRef,
    toggleOpen, closeMenu,
  } = useDropdown({ disabled, portal, includeSearch, onOpenChange });

  const isError = Boolean(errorText);

  // Filtered options
  const visibleOptions = useMemo(() => {
    if (!filterOptions || !searchQuery.trim()) return options;
    const q = searchQuery.trim().toLowerCase();
    return options.filter((o) => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q));
  }, [filterOptions, options, searchQuery]);

  const selectableOptions = visibleOptions.filter((o) => !o.disabled);
  const selectedOpts = options.filter((o) => selectedValues.includes(o.value));
  const hasCountAction = mode === 'multi' && selectedOpts.length > 1;

  // Select All state
  const selectAllState = useMemo(() => {
    if (selectableOptions.length === 0) return 'unchecked';
    const count = selectableOptions.filter((o) => selectedValues.includes(o.value)).length;
    if (count === 0) return 'unchecked';
    if (count === selectableOptions.length) return 'checked';
    return 'indeterminate';
  }, [selectableOptions, selectedValues]);

  const handleOptionClick = (option: MultiSelectOption) => {
    if (option.disabled) return;
    onOptionSelect?.(option);
    if (mode === 'single') closeMenu();
  };

  const handleSelectAll = () => {
    onSelectAll?.(selectableOptions, selectAllState !== 'checked');
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchQuery(val);
    onSearchChange?.(val);
  };

  const handleDone = () => {
    onDone?.();
    closeMenu();
  };

  const shellClasses = buildShellClasses(open, isError, disabled, selectedOpts.length > 0 && !disabled);

  // CSS custom properties
  const badgeSize = size === 'sm' ? '24px' : size === 'lg' ? '34px' : '30px';
  const badgeFontSize = size === 'sm' ? '11px' : '13px';
  const cssVars = {
    '--lp-select-height': resolveControlHeight(size),
    '--lp-ms-badge-size': badgeSize,
    '--lp-ms-badge-font-size': badgeFontSize,
  } as React.CSSProperties;

  // Portal menu needs inline positioning
  const portalStyle: React.CSSProperties | undefined = portal
    ? { top: dropdownPos.top, left: dropdownPos.left, width: dropdownPos.width }
    : undefined;

  const menuClasses = [
    'lp-multi-select__menu',
    portal ? 'lp-multi-select__menu--portal' : 'lp-multi-select__menu--inline',
  ].join(' ');

  const describedBy =
    [isError ? errorId : undefined, helperText ? helperId : undefined].filter(Boolean).join(' ') || undefined;

  const menuContent = open ? (
    <div ref={menuRef} className={menuClasses} style={portalStyle}>
      {includeSearch && (
        <MultiSelectSearchRow
          searchRef={searchRef}
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          onClear={() => {
            setSearchQuery('');
            onSearchChange?.('');
            searchRef.current?.focus();
          }}
        />
      )}
      <MultiSelectAllRow
        visible={resolvedIncludeSelectAll && mode === 'multi' && visibleOptions.length > 0}
        selectAllState={selectAllState}
        onSelectAll={handleSelectAll}
      />
      <MultiSelectListbox
        listboxId={listboxId}
        label={label}
        labelId={labelId}
        ariaLabel={ariaLabel}
        mode={mode}
        visibleOptions={visibleOptions}
        selectedValues={selectedValues}
        onOptionClick={handleOptionClick}
      />
      <MultiSelectFooter
        visible={resolvedShowFooter}
        clearLabel={clearLabel}
        doneLabel={doneLabel}
        onClear={() => onClearSelection?.()}
        onDone={handleDone}
      />
    </div>
  ) : null;

  return (
    <>
      <style>{MULTI_SELECT_STYLES}</style>
      <div className={`lp-multi-select ${className}`.trim()} style={cssVars}>
        {label && (
          <span id={labelId} className="lp-multi-select__label">
            {label}
            {required && (
              <span aria-hidden="true" className="lp-multi-select__required">
                *
              </span>
            )}
          </span>
        )}

        {/* Trigger shell */}
        <div className={shellClasses}>
          <button
            ref={triggerRef}
            id={componentId}
            type="button"
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? listboxId : undefined}
            aria-labelledby={label ? `${labelId} ${componentId}` : undefined}
            aria-label={!label ? ariaLabel : undefined}
            aria-describedby={describedBy}
            aria-invalid={isError || undefined}
            aria-required={required || undefined}
            disabled={disabled}
            className="lp-multi-select__trigger"
            onClick={() => {
              toggleOpen();
            }}
          >
            <span className="lp-multi-select__trigger-text">{summaryText(selectedOpts, resolvedPlaceholder)}</span>
          </button>

          {/* Chevron or count badge */}
          {!hasCountAction ? (
            <span className="lp-multi-select__chevron" aria-hidden="true">
              <Icon name="chevron-down" size="sm" />
            </span>
          ) : (
            <button
              type="button"
              className="lp-multi-select__count-badge"
              aria-label={`Clear ${selectedOpts.length} selected items`}
              onClick={(e) => {
                e.stopPropagation();
                onClearSelection?.();
              }}
            >
              {selectedOpts.length}
            </button>
          )}
        </div>

        {/* Menu (inline or portal) */}
        <div style={{ position: 'relative' }}>
          {portal ? menuContent && createPortal(menuContent, document.body) : menuContent}
        </div>

        {errorText && (
          <span id={errorId} className="lp-multi-select__message lp-multi-select__message--error" role="alert">
            {errorText}
          </span>
        )}
        {helperText && !errorText && (
          <span id={helperId} className="lp-multi-select__message lp-multi-select__message--helper">
            {helperText}
          </span>
        )}
      </div>
    </>
  );
};

MultiSelect.displayName = 'LPMultiSelect';
