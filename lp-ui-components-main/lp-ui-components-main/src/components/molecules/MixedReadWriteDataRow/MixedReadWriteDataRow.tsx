/**
 * MixedReadWriteDataRow: the design system's minimal read/write data row (label column + value), ported from
 * `@propar-dave/ui-core` `MixedReadWriteDataRow` (ap-prototype `design-system/src/ui/patterns`).
 *
 * A value reads as plain text. An editable value is a borderless native input that looks like text and shows the
 * DS edit affordance (pencil) beside it; the row highlights on hover and focus, so "edit in place" needs no visible
 * box. Clicking anywhere in the value area focuses and selects the input.
 *
 * Supported (the parts LP hosts use): one or more values per row, editable text values, the DS `MM / DD / YYYY`
 * date mask (`dataType: 'date'`), a searchable value select (`selectOptions`), numeric/emphasis/placeholder
 * treatments, an indicator shown as an icon or as a tone outline on the value (`presentation: 'stroke'`, the
 * ap-prototype confidence treatment), a warning/danger message, a trailing value action, a row separator, and a
 * selectable label with an options menu (e.g. choosing a charge type).
 * Not ported: the DS currency mask. Hosts parse committed currency text themselves (`onValueBlur`).
 *
 * Markup and class names match the DS exactly so the DS stylesheet applies unchanged.
 *
 * @since 0.2.34
 */
import React, {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { Icon } from '../../atoms/Icon';
import { useInjectStyles } from '../GridCellEditors/useInjectStyles';
import { createPortal } from 'react-dom';
import { CALENDAR_CSS, CALENDAR_HEIGHT, CALENDAR_WIDTH, CalendarPopover } from './CalendarPopover';
import { isoToDateDisplay, maskDateInput, resolveDateInput, type DateMaskResult } from './dateMask';
import { MIXED_RW_CSS, MIXED_RW_STYLE_ID } from './mixedReadWriteStyles';

/** Row tone. A message's tone wins over the indicator's. */
export type MixedReadWriteDataRowTone = 'default' | 'info' | 'success' | 'warning' | 'danger';

/** Normalized commit of an editable value. */
export type MixedReadWriteDataValueCommit =
  | { dataType: 'text'; value: string }
  | ({ dataType: 'date' } & DateMaskResult);

/** An option of a searchable value select. */
export interface MixedReadWriteDataValueSelectOption {
  value: string;
  label: string;
  selected?: boolean;
  disabled?: boolean;
}

/** One value in the row's value area. */
export interface MixedReadWriteDataValue {
  /** Visible value (read-only text, or the input's text when `inputValue` is omitted). */
  value: ReactNode;
  /** Renders the value as an in-place editable input. */
  editable?: boolean;
  /** Accessible name of the input. @default `${label} value` */
  inputLabel?: string;
  /** Native input type. @default 'text' */
  inputType?: InputHTMLAttributes<HTMLInputElement>['type'];
  /** Native input mode. Numeric values default to `decimal`. */
  inputMode?: InputHTMLAttributes<HTMLInputElement>['inputMode'];
  /** Controlled input text. When omitted the input is uncontrolled and starts from `value`. */
  inputValue?: string;
  /** Placeholder text for an empty editable value. */
  inputPlaceholder?: string;
  /** Called on every change of an editable value. */
  onValueChange?: (value: string) => void;
  /** Called when an editable value loses focus (commit point for parsing/validation). */
  onValueBlur?: (value: string) => void;
  /** Value datatype. `date` applies the `MM / DD / YYYY` mask and commits an ISO date. @default 'text' */
  dataType?: 'text' | 'date';
  /** Normalized commit on blur (`{ dataType: 'date', isoDate, valid, ... }` for dates). */
  onValueCommit?: (commit: MixedReadWriteDataValueCommit) => void;
  /** Options for a searchable single-select opened from the value area (Facility, Vendor, Department...). */
  selectOptions?: MixedReadWriteDataValueSelectOption[];
  /** Accessible name of the select. @default the row label */
  selectLabel?: string;
  /** Placeholder of the select's search box. @default `Search ${selectLabel}...` */
  selectSearchPlaceholder?: string;
  /** Called when an option is chosen. */
  onValueSelect?: (option: MixedReadWriteDataValueSelectOption) => void;
  /**
   * Host-driven search (e.g. a server search over a large catalog). When set, the select opens even with
   * no options, every search keystroke is reported here, and the menu shows `selectOptions` as given
   * instead of filtering them itself. Pair with `selectStatus` for loading / empty / error copy.
   *
   * Also called once with `''` every time the menu opens (the menu remounts on each open, so the search
   * box starts empty). A host that fetches on this callback will fetch on every open; cache or ignore
   * the empty query if that is not wanted.
   * @since 0.2.36
   */
  onSelectSearchChange?: (query: string) => void;
  /**
   * Status line shown in place of the option list (host-driven search): e.g. "Type at least 2
   * characters to search." or "Loading vendors...". It replaces the whole list even when
   * `selectOptions` has items, so clear it once results arrive. `error` is announced as an alert.
   * @since 0.2.36
   */
  selectStatus?: MixedReadWriteDataSelectStatus;
  /** Right-aligns with tabular numerals. */
  numeric?: boolean;
  /** Muted treatment for a missing value. */
  placeholder?: boolean;
  /** Brand-blue extra-bold treatment for totals. */
  emphasis?: boolean;
  /** Test id on the value element (input or text). */
  testId?: string;
}

/** Status of a host-driven value select (see `onSelectSearchChange`). */
export interface MixedReadWriteDataSelectStatus {
  kind: 'loading' | 'empty' | 'error' | 'minimum-query';
  message: string;
}

/** Non-error indicator icon shown before the value. */
export interface MixedReadWriteDataIndicator {
  /** Accessible explanation. */
  label: string;
  /** Font Awesome icon name. @default by tone (check / triangle-exclamation / circle-exclamation) */
  icon?: string;
  /** @default 'info' */
  tone?: Exclude<MixedReadWriteDataRowTone, 'default'>;
  /**
   * `icon` draws the icon before the value; `stroke` outlines the value area in the tone instead (the ap-prototype
   * confidence treatment). A stroke never sets the row's validation tone. @default 'icon'
   */
  presentation?: 'icon' | 'stroke';
  /** Tooltip text explaining the indicator (shown on hover and announced as a description). */
  description?: string;
}

/**
 * Validation, caution or progress copy under the row. `warning` and `danger` frame the row in the tone;
 * `info` (e.g. "Checking facility...") is a plain strip under the row and never frames it.
 */
export interface MixedReadWriteDataRowMessage {
  tone: 'info' | 'warning' | 'danger';
  text: string;
}

/** Trailing value-area action, usually a chevron that opens a selection. */
export interface MixedReadWriteDataRowAction {
  /** Accessible name. */
  label: string;
  /** Font Awesome icon name. @default 'chevron-down' */
  icon?: string;
}

/** An option of a selectable label. */
export interface MixedReadWriteDataLabelOption {
  id: string;
  label: string;
  description?: string;
  disabled?: boolean;
  /** Marks the current choice. @default the option whose label equals the row label */
  selected?: boolean;
}

/** Props for {@link MixedReadWriteDataRow}. */
export interface MixedReadWriteDataRowProps {
  id?: string;
  /** Stable key passed back to callbacks. */
  rowId: string;
  /** Visible label. */
  label: string;
  /** Values in the right-hand area (one or more columns). */
  values: MixedReadWriteDataValue[];
  /** Makes the label a button that opens `labelOptions` (e.g. a charge-type chooser). */
  labelSelectable?: boolean;
  /** Muted label treatment while a selectable label has no choice yet. */
  labelPlaceholder?: boolean;
  /** Accessible name of the label button. @default `Choose ${label} type` */
  labelSelectorLabel?: string;
  /** Options for a selectable label. */
  labelOptions?: MixedReadWriteDataLabelOption[];
  /** Called when a label option is chosen (or the label button is pressed with no options). */
  onLabelSelect?: (rowId: string, option?: MixedReadWriteDataLabelOption) => void;
  /** Indicator icon before the value. */
  indicator?: MixedReadWriteDataIndicator;
  /**
   * Status icon in the slot before the value (e.g. a match check / xmark), independent of `indicator`, so
   * a row can carry a confidence stroke and a match status together. Wins the slot over an icon
   * `indicator`, and never sets the row tone (only `message` frames a row).
   *
   * Icon-only: `presentation: 'stroke'` is ignored here (use `indicator` for a stroke). `label` is the
   * accessible name (`role="img"`); `description` is shown as a tooltip (`title`) and is not wired to
   * `aria-describedby`, so do not put essential information only in `description`.
   * @since 0.2.36
   */
  statusIndicator?: MixedReadWriteDataIndicator;
  /**
   * Extra content rendered inside the row after the message (e.g. a "Don't learn match" checkbox).
   * Sits inside the warning/danger frame when the row is framed.
   * @since 0.2.36
   */
  accessory?: React.ReactNode;
  /**
   * Marks the row as linked to the host's current selection (for example the field of a selected document box). The
   * value area gets a 1px brand stroke, the same treatment as a confidence stroke (ap-prototype). It wins over a
   * confidence stroke while set. @since 0.2.40
   */
  selected?: boolean;
  /** Validation or caution message. */
  message?: MixedReadWriteDataRowMessage;
  /** Trailing value action (e.g. a chevron). Ignored when a value is editable (the pencil shows instead). */
  valueAction?: MixedReadWriteDataRowAction;
  /** Called when the trailing value action is pressed. */
  onValueAction?: (rowId: string) => void;
  /** Dashed divider under the row. */
  separator?: boolean;
  className?: string;
  /** Test id on the row. */
  'data-testid'?: string;
}

const LABEL_MENU_WIDTH = 200;
const LABEL_MENU_MAX_HEIGHT = 320;

const LABEL_MENU_CSS = `
.mixed-rw-label-cell { position: relative; }
.mixed-rw-label-menu {
  width: 200px; max-height: 320px; overflow-y: auto; font-family: "Nunito Sans", Arial, sans-serif;
  box-sizing: border-box; margin: 0; padding: 6px 0; list-style: none;
  border: 1px solid var(--lp-color-border, #e3e6ed); border-radius: 6px; background: var(--lp-color-surface, #ffffff);
  box-shadow: 0 6px 16px rgba(49, 55, 74, 0.16);
}
.mixed-rw-label-menu-item {
  display: grid; grid-template-columns: 20px minmax(0, 1fr); align-items: center; column-gap: 10px;
  width: 100%; box-sizing: border-box; padding: 6px 12px; border: 0; background: transparent; color: var(--lp-color-text, #31374a);
  font: inherit; text-align: left; cursor: pointer;
}
.mixed-rw-label-menu-item:hover, .mixed-rw-label-menu-item:focus-visible { background: var(--lp-color-hover, #f3f8fc); outline: 0; }
.mixed-rw-label-menu-item[aria-disabled="true"] { color: var(--lp-color-input-disabled-text, #8a94ad); cursor: default; background: transparent; }
.mixed-rw-label-menu-radio {
  box-sizing: border-box; width: 18px; height: 18px; border: 1px solid var(--lp-color-border-input, #9fa6bc); border-radius: 50%; background: var(--lp-color-surface, #ffffff);
}
.mixed-rw-label-menu-item[aria-selected="true"] .mixed-rw-label-menu-radio { border: 5px solid var(--lp-color-primary, #005390); }
.mixed-rw-label-menu-copy { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.mixed-rw-label-menu-item-label { font-size: 13px; font-weight: 700; line-height: 1.3; }
.mixed-rw-label-menu-item-description {
  overflow: hidden; font-size: 12px; font-weight: 400; line-height: 1.3; color: var(--lp-color-text-muted, #525b75); text-overflow: ellipsis; white-space: nowrap;
}
/* Design-system card (.minimal-rw-section + h3), from the DS runtime stylesheet, values pinned. */
.minimal-rw-section {
  box-sizing: border-box; min-width: 0; display: grid; align-content: start; gap: 8px;
  border: 1px solid var(--lp-color-border, #e3e6ed); border-radius: 6px; padding: 6px; background: var(--lp-color-surface, #ffffff);
  box-shadow: 0 2px 6px rgba(49, 55, 74, 0.08);
  font-family: "Nunito Sans", "Open Sans", Arial, sans-serif;
}
.minimal-rw-section h3 {
  box-sizing: border-box; margin: 0 0 8px; padding: 4px 10px 10px; border-bottom: 1px solid var(--lp-color-primary, #005390);
  color: var(--lp-color-primary, #005390); font-size: 16px; font-weight: 800; line-height: 1.2;
}
/* Values and in-place inputs use the DS nav size (14px, ap-prototype convergence-ui.css .mixed-rw-value); set in the
   base styles. The 13px override (0.2.33) is removed for prototype parity. */
.mixed-rw-edit-action.calendar-action { border: 0; background: transparent; padding: 0; cursor: pointer; }
.mixed-rw-input-area.mixed-rw-stroke-warning { box-shadow: inset 0 0 0 1px var(--lp-color-warning, #b54708) !important; }
.mixed-rw-input-area.mixed-rw-stroke-danger { box-shadow: inset 0 0 0 1px var(--lp-color-danger, #b42318) !important; }
/* Linked to the host's selection (selected prop): a 1.6px solid brand outline on the value area, no glow (ap-prototype
   selected field, in the DS brand colour). Declared last so it wins over a confidence stroke. */
.mixed-rw-input-area.mixed-rw-selected {
  box-shadow: none !important;
  outline: 1.6px solid var(--lp-color-primary, #005390);
  outline-offset: -1.6px;
}
.mixed-rw-visually-hidden {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden;
  clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
.mixed-rw-input-area.has-value-select { position: relative; cursor: pointer; }
.mixed-rw-value-select-menu {
  position: absolute; top: calc(100% + 2px); left: 0; right: 0; z-index: 60; box-sizing: border-box; padding: 6px;
  border: 1px solid var(--lp-color-border, #e3e6ed); border-radius: 6px; background: var(--lp-color-surface, #ffffff); box-shadow: 0 6px 16px rgba(49, 55, 74, 0.16);
  cursor: default;
}
.mixed-rw-value-select-search { position: relative; display: block; margin-bottom: 4px; }
.mixed-rw-value-select-search input {
  box-sizing: border-box; width: 100%; height: 32px; padding: 0 28px 0 8px; border: 1px solid var(--lp-color-border-field, #cbd0dd);
  border-radius: 6px; font: inherit; font-size: 13px; color: var(--lp-color-text, #31374a); background: var(--lp-color-surface, #ffffff);
}
.mixed-rw-value-select-search input:focus { outline: 0; border-color: var(--lp-color-primary, #005390); box-shadow: 0 0 0 1px var(--lp-color-primary, #005390); }
.mixed-rw-value-select-search .lp-icon { position: absolute; right: 9px; top: 50%; transform: translateY(-50%); color: var(--lp-color-text-muted, #525b75); }
.mixed-rw-value-select-list { max-height: 240px; overflow-y: auto; }
.mixed-rw-value-select-option {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border-radius: 4px;
  font-size: 13px; color: var(--lp-color-text, #31374a); cursor: pointer;
}
.mixed-rw-value-select-option:hover, .mixed-rw-value-select-option:focus-visible { background: var(--lp-color-hover, #f3f8fc); outline: 0; }
.mixed-rw-value-select-option[aria-selected="true"] { color: var(--lp-color-primary, #005390); font-weight: 700; }
.mixed-rw-value-select-option[aria-disabled="true"] { color: var(--lp-color-input-disabled-text, #8a94ad); cursor: default; background: transparent; }
.mixed-rw-value-select-empty { padding: 8px 10px; font-size: 13px; color: var(--lp-color-text-muted, #525b75); }
`;

const TONE_ICON: Record<'info' | 'success' | 'warning' | 'danger', string> = {
  info: 'check',
  success: 'check',
  warning: 'triangle-exclamation',
  danger: 'circle-exclamation',
};

/** Message icons: progress (info) reads as information, not as a success check. */
const MESSAGE_ICON: Record<MixedReadWriteDataRowMessage['tone'], string> = {
  info: 'circle-info',
  warning: TONE_ICON.warning,
  danger: TONE_ICON.danger,
};

/** Danger is announced as an alert; progress (info) politely as a status; warning stays silent. */
const MESSAGE_ROLE: Record<MixedReadWriteDataRowMessage['tone'], 'alert' | 'status' | undefined> = {
  info: 'status',
  warning: undefined,
  danger: 'alert',
};

const cx = (...names: Array<string | false | null | undefined>) => names.filter(Boolean).join(' ');

/** Native input mode: explicit, else numeric for dates, decimal for numbers. */
const inputModeOf = (value: MixedReadWriteDataValue): InputHTMLAttributes<HTMLInputElement>['inputMode'] => {
  if (value.inputMode) return value.inputMode;
  if (value.dataType === 'date') return 'numeric';
  return value.numeric ? 'decimal' : undefined;
};

const textOf = (value: ReactNode): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

const selectAll = (input: HTMLInputElement) => {
  try {
    input.select();
  } catch {
    // Some input types do not support select(); they still receive focus.
  }
};

/** Selectable label with its options menu. Closes on outside click and Escape; returns focus to the label. */
function LabelSelector({
  rowId,
  label,
  labelId,
  selectorLabel,
  options,
  onSelect,
}: Readonly<{
  rowId: string;
  label: string;
  labelId: string;
  selectorLabel?: string;
  options: MixedReadWriteDataLabelOption[];
  onSelect?: NonNullable<MixedReadWriteDataRowProps['onLabelSelect']>;
}>) {
  const [open, setOpen] = useState(false);
  // Fixed position under the label, flipped above when there is no room below. The menu is portalled to the body
  // so later rows, grid rows and scroll containers can neither cover nor clip it.
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const [host, setHost] = useState<Element | DocumentFragment | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionCount = options.length;
  const place = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const height = Math.min(LABEL_MENU_MAX_HEIGHT, 8 + optionCount * 48);
    const below = rect.bottom + 2;
    const top = below + height > window.innerHeight && rect.top - height - 2 >= 8 ? rect.top - height - 2 : below;
    const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - LABEL_MENU_WIDTH - 8));
    setPosition({ top, left });
    setHost(portalHostOf(triggerRef.current));
  }, [optionCount]);
  const menuId = `${labelId}-menu`;
  const hasOptions = options.length > 0;

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = (event.composedPath()[0] ?? event.target) as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    menuRef.current?.querySelector<HTMLElement>(LABEL_OPTION_SELECTOR)?.focus();
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, place]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <button
        ref={triggerRef}
        className="mixed-rw-label-button"
        id={labelId}
        type="button"
        aria-haspopup={hasOptions ? 'listbox' : undefined}
        aria-expanded={hasOptions ? open : undefined}
        aria-controls={open ? menuId : undefined}
        aria-label={selectorLabel ?? `Choose ${label} type`}
        onClick={() => {
          if (!hasOptions) {
            onSelect?.(rowId);
            return;
          }
          place();
          setOpen((value) => !value);
        }}
      >
        <span>{label}</span>
        <Icon name="chevron-down" className="fa-icon" decorative />
      </button>
      {open &&
        position &&
        host &&
        createPortal(
          <div
            ref={menuRef}
            style={{ position: 'fixed', top: position.top, left: position.left, zIndex: 1000 }}
            className="mixed-rw-label-menu"
            id={menuId}
            role="listbox"
            aria-labelledby={labelId}
            tabIndex={-1}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                close();
                return;
              }
              if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
              event.preventDefault();
              const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>(LABEL_OPTION_SELECTOR) ?? []);
              const index = items.indexOf(event.target as HTMLElement);
              const step = event.key === 'ArrowDown' ? 1 : -1;
              items[(index + step + items.length) % items.length]?.focus();
            }}
          >
            {options.map((option) => {
              const choose = () => {
                if (option.disabled) return;
                onSelect?.(rowId, option);
                close();
              };
              return (
                <div
                  key={option.id}
                  role="option"
                  tabIndex={-1}
                  className="mixed-rw-label-menu-item"
                  aria-selected={option.selected ?? option.label === label}
                  aria-disabled={option.disabled || undefined}
                  data-row-label-option={option.id}
                  onClick={choose}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    choose();
                  }}
                >
                  <span className="mixed-rw-label-menu-radio" aria-hidden="true" />
                  <span className="mixed-rw-label-menu-copy">
                    <span className="mixed-rw-label-menu-item-label">{option.label}</span>
                    {option.description && (
                      <span className="mixed-rw-label-menu-item-description" title={option.description}>
                        {option.description}
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>,
          host,
        )}
    </>
  );
}

/** The searchable single-select popover of a value. Focus moves into the search box when it opens. */
function ValueSelectMenu({
  rowId,
  labelId,
  value,
  onClose,
}: Readonly<{
  rowId: string;
  labelId: string;
  value: MixedReadWriteDataValue & { selectLabel: string };
  onClose: () => void;
}>) {
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    searchRef.current?.focus();
    // The menu opens with an empty search box, so tell a host-driven search to start over too.
    value.onSelectSearchChange?.('');
    // Run once per open: the menu remounts on every open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const needle = query.trim().toLocaleLowerCase();
  const hostSearch = Boolean(value.onSelectSearchChange);
  // A host-driven search has already filtered the options server-side; show them as given.
  const options = hostSearch
    ? (value.selectOptions ?? [])
    : (value.selectOptions ?? []).filter(
        (option) =>
          !needle ||
          option.label.toLocaleLowerCase().includes(needle) ||
          option.value.toLocaleLowerCase().includes(needle),
      );
  const current = textOf(value.value);
  // A host status (loading / minimum query / error) or "no matches" replaces the option list.
  const status = value.selectStatus;
  let listNotice: React.ReactNode = null;
  if (status) {
    // An error is announced as an alert; loading / empty / minimum-query copy is a polite status (<output>).
    listNotice =
      status.kind === 'error' ? (
        <div className="mixed-rw-value-select-empty error" role="alert">
          {status.message}
        </div>
      ) : (
        <output className={`mixed-rw-value-select-empty ${status.kind}`}>{status.message}</output>
      );
  } else if (options.length === 0) {
    listNotice = <div className="mixed-rw-value-select-empty">No matching options</div>;
  }
  const choose = (option: MixedReadWriteDataValueSelectOption) => {
    if (option.disabled) return;
    value.onValueSelect?.(option);
    onClose();
  };
  const focusOption = (from: HTMLElement | null, step: number) => {
    const items = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>('[role="option"]:not([aria-disabled="true"])') ?? [],
    );
    if (items.length === 0) return;
    const index = from ? items.indexOf(from) : -1;
    items[(index + step + items.length) % items.length]?.focus();
  };
  return (
    <div // NOSONAR: swallows pointer events so the menu never reaches the row's own handlers
      className="mixed-rw-value-select-menu"
      data-row-value-select-menu={rowId}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <label className="mixed-rw-value-select-search">
        <span className="mixed-rw-visually-hidden">Search {value.selectLabel}</span>
        <input
          ref={searchRef}
          type="search"
          value={query}
          placeholder={value.selectSearchPlaceholder ?? `Search ${value.selectLabel}...`}
          onChange={(event) => {
            setQuery(event.target.value);
            value.onSelectSearchChange?.(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowDown') return;
            event.preventDefault();
            focusOption(null, 1);
          }}
        />
        <Icon name="magnifying-glass" size="sm" decorative />
      </label>
      <div ref={listRef} className="mixed-rw-value-select-list" role="listbox" aria-labelledby={labelId}>
        {listNotice ??
          options.map((option) => {
            const selected = option.selected ?? (option.label === current || option.value === current);
            return (
              <div
                key={option.value}
                role="option"
                className="mixed-rw-value-select-option"
                aria-selected={selected}
                aria-disabled={option.disabled || undefined}
                tabIndex={-1}
                data-row-value-select-option={option.value}
                onClick={() => choose(option)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    focusOption(event.currentTarget, event.key === 'ArrowDown' ? 1 : -1);
                    return;
                  }
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  choose(option);
                }}
              >
                <span>{option.label}</span>
                {selected && <Icon name="check" size="sm" decorative />}
              </div>
            );
          })}
      </div>
    </div>
  );
}

const LABEL_OPTION_SELECTOR = '[role="option"]:not([aria-disabled="true"])';
/** Where a floating layer is portalled: the anchor's shadow root when it lives in one, otherwise the body. */
function portalHostOf(anchor: Element | null): Element | DocumentFragment {
  const root = anchor?.getRootNode?.();
  return typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot ? root : document.body;
}
/** While `active`, reports every pointer-down in the document (its target element) to `onOutside`. */
function useOutsidePointerDismiss(active: boolean, onOutside: (target: Element | null) => void) {
  const handlerRef = useRef(onOutside);
  useEffect(() => {
    handlerRef.current = onOutside;
  });
  useEffect(() => {
    if (!active) return undefined;
    // The first path entry is the real target, even when a shadow root retargets `event.target` to its host.
    const onPointerDown = (event: PointerEvent) =>
      handlerRef.current((event.composedPath()[0] ?? event.target) as Element | null);
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [active]);
}
/** State and behaviour of a date row's floating calendar: placement, dismissal, and writing the chosen date. */
function useCalendarPopover(
  rowRef: React.RefObject<HTMLElement | null>,
  shown: MixedReadWriteDataValue[],
  firstEditable: number,
  getInput: (index: number) => HTMLInputElement | null,
  buttonRef: React.RefObject<HTMLButtonElement | null>,
) {
  const [open, setOpen] = useState(false);
  // ISO value the calendar opens on, read from the input when the icon is pressed.
  const [seed, setSeed] = useState<string | null>(null);
  // The calendar floats above the page (portal + fixed position) so neighbouring rows and scroll containers can
  // neither cover nor clip it. Placed under the icon, right-aligned, flipped above when there is no room below.
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [host, setHost] = useState<Element | DocumentFragment | null>(null);
  const place = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const below = rect.bottom + 4;
    const above = rect.top - CALENDAR_HEIGHT - 4;
    const top = below + CALENDAR_HEIGHT > window.innerHeight && above >= 8 ? above : below;
    const left = Math.min(
      Math.max(8, rect.right - CALENDAR_WIDTH),
      Math.max(8, window.innerWidth - CALENDAR_WIDTH - 8),
    );
    setPos({ top, left });
    setHost(portalHostOf(buttonRef.current));
  }, [buttonRef]);
  useOutsidePointerDismiss(open, (target) => {
    if (rowRef.current?.contains(target) || target?.closest?.('[data-row-calendar]')) return;
    setOpen(false);
  });
  useEffect(() => {
    if (!open) return undefined;
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, place]);
  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };
  /** Writes a calendar choice into the date input and commits it exactly as a typed entry would be. */
  const apply = (iso: string | null) => {
    const value = shown[firstEditable];
    const input = getInput(firstEditable);
    const display = iso ? isoToDateDisplay(iso) : '';
    // The input already committed this exact date on its own blur (the calendar button took focus), so committing
    // again would make a host that saves on commit save twice.
    const alreadyCommitted = (input?.value ?? value?.inputValue) === display;
    if (input && value?.inputValue === undefined) input.value = display;
    if (!alreadyCommitted) {
      const result = resolveDateInput(display);
      value?.onValueChange?.(display);
      value?.onValueBlur?.(result.display);
      value?.onValueCommit?.({ dataType: 'date', ...result });
    }
    close();
  };
  const toggle = () => {
    setSeed(resolveDateInput(getInput(firstEditable)?.value ?? '').isoDate);
    place();
    setOpen((wasOpen) => !wasOpen);
  };
  return { open, seed, pos, host, close, apply, toggle };
}
/**
 * Separates a stroke indicator from an icon indicator and picks the row tone. A stroke never sets the
 * tone, and an `info` message never does either (it is a plain progress strip that must not replace the
 * tone of a warning or danger indicator beside it).
 */
function splitIndicator(indicator?: MixedReadWriteDataIndicator, message?: MixedReadWriteDataRowMessage) {
  const stroke = indicator?.presentation === 'stroke' ? indicator : undefined;
  const iconIndicator = stroke ? undefined : indicator;
  const messageTone = message && message.tone !== 'info' ? message.tone : undefined;
  const tone: MixedReadWriteDataRowTone = messageTone ?? iconIndicator?.tone ?? 'default';
  return { stroke, iconIndicator, tone };
}
/** The icon beside the label that reports a match or validation state. */
/** `'true'` for a set data flag, otherwise no attribute. */
const dataFlag = (on: boolean): 'true' | undefined => (on ? 'true' : undefined);
/** The confidence stroke tone (warning by default), or undefined without a stroke. */
const strokeToneOf = (stroke: { tone?: string } | undefined): string | undefined =>
  stroke ? (stroke.tone ?? 'warning') : undefined;
function IndicatorBadge({ indicator }: Readonly<{ indicator: MixedReadWriteDataIndicator }>) {
  const tone = indicator.tone ?? 'info';
  return (
    <span
      className={cx('mixed-rw-indicator', tone)}
      role="img"
      aria-label={indicator.label}
      title={indicator.description ?? indicator.label}
    >
      <Icon name={indicator.icon ?? TONE_ICON[tone]} className="fa-icon" decorative />
    </span>
  );
}
/** The validation message under the row; danger messages are announced as alerts. */
function RowMessage({ message, id }: Readonly<{ message: MixedReadWriteDataRowMessage; id?: string }>) {
  return (
    <output className={cx('mixed-rw-message', message.tone)} id={id} role={MESSAGE_ROLE[message.tone]}>
      <Icon name={MESSAGE_ICON[message.tone]} className="fa-icon" decorative />
      <span>{message.text}</span>
    </output>
  );
}
/** The floating calendar, portalled to the body at the position the calendar hook computed. */
function CalendarLayer({
  calendar,
  title,
}: Readonly<{ calendar: ReturnType<typeof useCalendarPopover>; title: string }>) {
  if (!calendar.open || !calendar.pos || !calendar.host) return null;
  return createPortal(
    <div
      className="mixed-rw-calendar-layer"
      style={{ position: 'fixed', top: calendar.pos.top, left: calendar.pos.left, zIndex: 1000 }}
    >
      <CalendarPopover
        title={title}
        isoValue={calendar.seed}
        onClose={calendar.close}
        onApply={(iso) => calendar.apply(iso)}
        onClear={() => calendar.apply(null)}
      />
    </div>,
    calendar.host,
  );
}
/** One value of the row: read-only text, or an in-place input that masks and commits dates. */
function ValueControl({
  value,
  index,
  label,
  strokeDescriptionId,
  invalid,
  registerInput,
}: Readonly<{
  value: MixedReadWriteDataValue;
  index: number;
  label: string;
  strokeDescriptionId?: string;
  invalid: boolean;
  registerInput: (index: number, node: HTMLInputElement | null) => void;
}>) {
  const valueClass = cx(
    'mixed-rw-value',
    value.numeric && 'numeric',
    value.placeholder && 'placeholder',
    value.emphasis && 'emphasis',
  );
  const key = `value-${index}`;
  if (!value.editable) {
    return (
      <span className={valueClass} data-testid={value.testId}>
        {value.value}
      </span>
    );
  }
  const controlled = value.inputValue !== undefined;
  return (
    <input
      key={key}
      ref={(node) => registerInput(index, node)}
      className={cx(valueClass, 'mixed-rw-input')}
      aria-label={value.inputLabel ?? `${label} value`}
      type={value.inputType ?? 'text'}
      inputMode={inputModeOf(value)}
      placeholder={value.inputPlaceholder ?? (value.dataType === 'date' ? 'MM / DD / YYYY' : undefined)}
      {...(controlled ? { value: value.inputValue } : { defaultValue: value.placeholder ? '' : textOf(value.value) })}
      data-testid={value.testId}
      aria-describedby={strokeDescriptionId}
      aria-invalid={invalid || undefined}
      onChange={(event) => {
        if (value.dataType === 'date') {
          const masked = maskDateInput(event.target.value);
          if (!controlled && event.target.value !== masked) event.target.value = masked;
          value.onValueChange?.(masked);
          return;
        }
        value.onValueChange?.(event.target.value);
      }}
      onFocus={(event) => selectAll(event.currentTarget)}
      onBlur={(event) => {
        const raw = event.currentTarget.value;
        if (value.dataType === 'date') {
          const result = resolveDateInput(raw);
          if (!controlled) event.currentTarget.value = result.display;
          value.onValueBlur?.(result.display);
          value.onValueCommit?.({ dataType: 'date', ...result });
          return;
        }
        value.onValueBlur?.(raw);
        value.onValueCommit?.({ dataType: 'text', value: raw });
      }}
    />
  );
}
/**
 * A label/value row that reads as text and edits in place (design-system minimal read/write row).
 *
 * @example
 * ```tsx
 * <MixedReadWriteDataRow
 *   rowId="accountNumber"
 *   label="Account #"
 *   values={[{ value: account, editable: true, onValueBlur: saveAccount }]}
 * />
 * ```
 * @since 0.2.34
 */
export const MixedReadWriteDataRow: React.FC<MixedReadWriteDataRowProps> = ({
  id,
  rowId,
  label,
  values,
  labelSelectable = false,
  labelPlaceholder = false,
  labelSelectorLabel,
  labelOptions = [],
  onLabelSelect,
  indicator,
  statusIndicator,
  selected = false,
  accessory,
  message,
  valueAction,
  onValueAction,
  separator = false,
  className,
  'data-testid': testId,
}) => {
  const rowRef = useRef<HTMLFieldSetElement>(null);
  useInjectStyles(rowRef, MIXED_RW_STYLE_ID, MIXED_RW_CSS + LABEL_MENU_CSS + CALENDAR_CSS);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const generatedId = useId();
  const rootId = id ?? `${generatedId}-mixed-rw-row`;
  const labelId = `${rootId}-label`;
  const messageId = message ? `${rootId}-message` : undefined;

  const shown: MixedReadWriteDataValue[] = values.length > 0 ? values : [{ value: '' }];
  // Values are positional (inputs are tracked by slot), so a slot's position is its identity.
  const valueSlots = shown.map((value, index) => ({ slotKey: `value-${index}`, value, index }));
  const valueCount = shown.length;
  const firstEditable = shown.findIndex((value) => value.editable);
  const hasEditable = firstEditable >= 0;
  const selectIndex = shown.findIndex(
    (value) => (value.selectOptions?.length ?? 0) > 0 || Boolean(value.onSelectSearchChange),
  );
  const hasValueSelect = selectIndex >= 0 && !hasEditable;
  const [selectOpen, setSelectOpen] = useState(false);
  const calendarButtonRef = useRef<HTMLButtonElement>(null);
  const getInput = useCallback((index: number) => inputRefs.current[index] ?? null, []);
  const calendar = useCalendarPopover(rowRef, shown, firstEditable, getInput, calendarButtonRef);
  const hasValueAction = (Boolean(valueAction) || hasValueSelect) && !hasEditable;
  const hasRowAction = hasEditable || hasValueAction;
  const { stroke, iconIndicator, tone } = splitIndicator(indicator, message);
  const strokeDescriptionId = stroke?.description ? `${rootId}-stroke-description` : undefined;
  const strokeTone = strokeToneOf(stroke);
  const slotIndicator = statusIndicator ?? iconIndicator;
  const actionRef = useRef<HTMLButtonElement>(null);

  useOutsidePointerDismiss(selectOpen, (target) => {
    if (rowRef.current?.contains(target)) return;
    setSelectOpen(false);
  });
  const closeSelect = () => {
    setSelectOpen(false);
    actionRef.current?.focus();
  };
  const isDateEditable = hasEditable && shown[firstEditable]?.dataType === 'date';

  // The visible label may end in a colon ("Facility:"); derived accessible names drop it.
  const plainLabel = label.replace(/:\s*$/, '');
  const selectLabel = shown[selectIndex]?.selectLabel ?? plainLabel;

  const registerInput = useCallback((index: number, node: HTMLInputElement | null) => {
    inputRefs.current[index] = node;
  }, []);
  const focusEditable = () => {
    const input = inputRefs.current[firstEditable];
    if (!input) return;
    input.focus();
    requestAnimationFrame(() => selectAll(input));
  };

  return (
    <fieldset
      ref={rowRef}
      className={cx(
        'mixed-rw-row',
        tone,
        ...[
          [indicator || statusIndicator, 'has-indicator'],
          [hasRowAction, 'has-row-action'],
          [hasValueAction, 'has-value-action'],
          [hasEditable, 'has-editable-control'],
          [labelPlaceholder, 'label-placeholder'],
          [separator, 'with-separator'],
        ].map(([on, name]) => (on ? (name as string) : null)),
        className,
      )}
      aria-labelledby={labelId}
      aria-describedby={messageId}
      data-row-id={rowId}
      data-editable={hasEditable ? 'true' : 'false'}
      data-testid={testId}
    >
      <div
        className={cx('mixed-rw-row-content', valueCount > 1 && 'multi-value')}
        style={{ '--mixed-rw-value-count': valueCount } as CSSProperties}
      >
        <span className="mixed-rw-label-cell">
          {labelSelectable ? (
            <LabelSelector
              rowId={rowId}
              label={label}
              labelId={labelId}
              selectorLabel={labelSelectorLabel}
              options={labelOptions}
              onSelect={onLabelSelect}
            />
          ) : (
            <span className="mixed-rw-label" id={labelId}>
              {label}
            </span>
          )}
        </span>

        {/* The value area is pointer-only sugar: clicking its padding focuses the input, which is itself focusable. */}
        <div // NOSONAR: pointer-only sugar, the input and buttons inside are the keyboard targets
          className={cx(
            'mixed-rw-input-area',
            valueCount > 1 && 'multi-value',
            hasValueSelect && 'has-value-select',
            strokeTone && `mixed-rw-stroke-${strokeTone}`,
            selected && 'mixed-rw-selected',
          )}
          data-row-input-area={rowId}
          data-selected={dataFlag(selected)}
          data-confidence-stroke={strokeTone}
          title={stroke?.description}
          onMouseDown={(event) => {
            if ((event.target as HTMLElement).closest('a,button,input,select,textarea') || !hasEditable) return;
            event.preventDefault();
            focusEditable();
          }}
          onClick={(event) => {
            if (!hasValueSelect || (event.target as HTMLElement).closest('a,button,input')) return;
            setSelectOpen((open) => !open);
          }}
        >
          {strokeDescriptionId && (
            <span id={strokeDescriptionId} className="mixed-rw-visually-hidden">
              {stroke?.description}
            </span>
          )}
          <span className="mixed-rw-indicator-slot">
            {slotIndicator && <IndicatorBadge indicator={slotIndicator} />}
          </span>

          <span className="mixed-rw-values">
            {valueSlots.map(({ slotKey, value, index }) => (
              <ValueControl
                key={slotKey}
                value={value}
                index={index}
                label={label}
                strokeDescriptionId={strokeDescriptionId}
                invalid={message?.tone === 'danger'}
                registerInput={registerInput}
              />
            ))}
          </span>

          <span className="mixed-rw-action-slot">
            {hasEditable && !isDateEditable && (
              <span className="mixed-rw-edit-action" data-row-edit-affordance={rowId} aria-hidden="true">
                <Icon name="pencil" className="fa-icon" decorative />
              </span>
            )}
            {isDateEditable && (
              <button
                ref={calendarButtonRef}
                type="button"
                className="mixed-rw-edit-action calendar-action"
                data-row-edit-affordance={rowId}
                aria-label={`Open calendar for ${plainLabel}`}
                aria-haspopup="dialog"
                aria-expanded={calendar.open}
                onMouseDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  calendar.toggle();
                }}
              >
                <Icon name="calendar" className="fa-icon" decorative />
              </button>
            )}
            {hasValueAction && (
              <button
                ref={actionRef}
                className="mixed-rw-edit-action value-action"
                data-row-value-action={rowId}
                type="button"
                aria-haspopup={hasValueSelect ? 'listbox' : undefined}
                aria-expanded={hasValueSelect ? selectOpen : undefined}
                aria-label={valueAction?.label ?? `Choose ${selectLabel}`}
                onClick={(event) => {
                  event.stopPropagation();
                  if (hasValueSelect) setSelectOpen((open) => !open);
                  else onValueAction?.(rowId);
                }}
              >
                <Icon name={valueAction?.icon ?? 'chevron-down'} className="fa-icon" decorative />
              </button>
            )}
          </span>
          {isDateEditable && <CalendarLayer calendar={calendar} title={plainLabel} />}
          {hasValueSelect && selectOpen && (
            <ValueSelectMenu
              rowId={rowId}
              labelId={labelId}
              value={{ ...shown[selectIndex], selectLabel }}
              onClose={closeSelect}
            />
          )}
        </div>
      </div>

      {message && <RowMessage message={message} id={messageId} />}
      {accessory}
    </fieldset>
  );
};
MixedReadWriteDataRow.displayName = 'LPMixedReadWriteDataRow';
