import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type {
  GridApi,
  ICellRendererParams,
  IRowNode,
  RowClassParams,
  RowHeightParams,
  SuppressKeyboardEventParams,
} from 'ag-grid-community';
import type { LPColDef } from '../../../molecules/DataGrid';
import { DataGrid } from '../../../molecules/DataGrid';
import {
  QuietEditableGridCell,
  QuietGridCellSelectEditor,
  QuietGridCellSelectTrigger,
} from '../../../molecules/GridCellEditors';
import { useInjectStyles } from '../../../molecules/GridCellEditors/useInjectStyles';
import { PopoverDropdownMenu } from '../../../molecules/PopoverDropdownMenu';
import type { PopoverDropdownMenuEntry, PopoverDropdownMenuItem } from '../../../molecules/PopoverDropdownMenu';
import type { LargeDataSelectOption } from '../../../molecules/LargeDataSelect/types';
import { Icon } from '../../../atoms/Icon';
import { Modal } from '../../../molecules/Modal';
import { useContainerWidth } from '../useContainerWidth';
import { invoiceSchema, invoiceSemantics } from '../invoiceSchema';
import {
  isValueEmpty,
  normalizeSchema,
  type CellValue,
  type FieldDescriptor,
  type ResolvedColumn,
  type SemanticsConfig,
} from '../schema';
import {
  LINE_ITEM_GRID_ACTIONS,
  LINE_ITEM_GRID_LINE,
  LINE_ITEM_GRID_SELECT,
  lineItemGridRowMetrics,
  solveLineItemGridColumnPlan,
  type LineItemGridColumnPlan,
} from './columnPlan';
import { buildPlanSpec } from './planSpec';
import { RESERVED_ROW_ACTION_IDS, type LineItemRowContext, type LineItemRowExtensions } from '../rowExtensions';
import { LINE_ITEM_GRID_CSS, LINE_ITEM_GRID_STYLE_ID } from './lineItemGridStyles';

/**
 * One line of the grid: values keyed by schema field id, plus the presentation flags the host derives.
 *
 * @since 0.2.32
 */
export interface LineItemGridRow {
  /** Stable identity. */
  rowId: string;
  /** 1-based line number shown in the gutter. */
  lineNumber: number;
  /** Soft-removed line: struck through, not editable, offers Undo. */
  removed?: boolean;
  /** Reviewer-added line. */
  added?: boolean;
  /** The row's derived arithmetic check fails; marked on the attention field. */
  mathMismatch?: boolean;
  /** The reviewer confirmed the line; its flags are quiet. */
  confirmed?: boolean;
  /** Field ids flagged for review on this row (low or medium OCR confidence, unverified). */
  flags?: ReadonlySet<string>;
  /**
   * Display-only confidence marks: field id to tooltip text (for example "Confidence 82%, below the 90% threshold.").
   * A marked cell gets the warning outline and the tooltip. Unlike `flags`, a mark never makes the row need attention,
   * never offers Confirm, and is not quieted by confirming the row. Removed rows show no marks. @since 0.2.46
   */
  confidenceMarks?: Readonly<Record<string, string>>;
  /** Per-field error text. A field with an error counts as outstanding work. */
  errors?: Readonly<Record<string, string>>;
  /** Field values, keyed by field id. */
  [fieldId: string]: unknown;
}

/** Bulk delete variants offered by the footer. */
export type LineItemGridBulkDelete = 'zero' | 'all';

/** Props for {@link LineItemGrid}. */
export interface LineItemGridProps {
  /** Rows to render. */
  rows: ReadonlyArray<LineItemGridRow>;
  /** Column schema. @default the invoice preset */
  fields?: FieldDescriptor[];
  /** Domain semantics paired with `fields` (attention field, merges, width-continuum hints). @default the invoice preset when `fields` is omitted */
  semantics?: SemanticsConfig;
  /** Accessible name of the grid region. @default 'Line items' */
  ariaLabel?: string;
  /** Renders inputs instead of read-only values. Needs `onEdit`. */
  editable?: boolean;
  /** Select options per field id, for `select` fields without static options. */
  selectOptions?: Readonly<Record<string, ReadonlyArray<LargeDataSelectOption>>>;
  /** Called when a field's value is committed (blur, or a select pick) with the raw text. */
  onEdit?: (rowId: string, fieldId: string, value: string) => void;
  /** Soft-remove a line. Adds "Delete line" to the row menu. */
  onRemove?: (rowId: string) => void;
  /** Restore a soft-removed line. Adds "Undo delete" on removed rows. */
  onRestore?: (rowId: string) => void;
  /** Confirm a flagged line. Adds "Confirm line" while a row needs attention. */
  onConfirm?: (rowId: string) => void;
  /** Shows the "Add a line" footer action. */
  onAddLine?: () => void;
  /**
   * Shows the bulk-delete footer actions. Each opens a confirm dialog; this is called only after the reviewer confirms.
   */
  onBulkDelete?: (kind: LineItemGridBulkDelete) => void;
  /**
   * How many live lines each bulk delete would remove. A variant with zero targets is disabled. When omitted, "all"
   * counts every live line and "zero" counts live lines whose numeric fields include a 0.
   */
  bulkDeleteCounts?: Readonly<Record<LineItemGridBulkDelete, number>>;
  /** Disables "Add a line" while an add is in flight. */
  adding?: boolean;
  /**
   * What makes a line a "zero line", shown in the bulk-delete confirmation (e.g. "quantity or extended price of 0").
   * Omitted: the confirmation names no rule.
   */
  zeroLineHint?: string;
  /** Shows the governed column-header menu (auto-size) above the small-view boundary. @default true */
  columnMenu?: boolean;
  /** Host row extensions: extra row-menu items, line indicators and strips below lines. @since 0.2.34 */
  rowExtensions?: LineItemRowExtensions;
  /** Optional columns shown even when no row carries a value (e.g. catch weight). @since 0.2.34 */
  alwaysPresent?: ReadonlyArray<string>;
}

const MENU_CAPABILITIES = {
  pinning: false,
  sizing: true,
  columnManagement: false,
  gridSettings: false,
  resetColumn: false,
  resetColumns: false,
  resetView: false,
} as const;

const OWNED = new Set<string>([LINE_ITEM_GRID_SELECT, LINE_ITEM_GRID_LINE, LINE_ITEM_GRID_ACTIONS]);

/** Everything the renderers need, carried in the grid context so renderer identity never changes. */
interface GridContext {
  plan: LineItemGridColumnPlan;
  columns: ReadonlyMap<string, ResolvedColumn>;
  merges: ReadonlyMap<string, string[]>;
  attentionField?: string;
  editable: boolean;
  selectOptions: Readonly<Record<string, ReadonlyArray<LargeDataSelectOption>>>;
  onEdit: LineItemGridProps['onEdit'];
  onRemove: LineItemGridProps['onRemove'];
  onRestore: LineItemGridProps['onRestore'];
  onConfirm: LineItemGridProps['onConfirm'];
  /** The latest host extensions; renderers subscribe so they update in place (no remount, focus kept). */
  extensions: ExtensionStore;
  /** Measured strip heights by strip row id; read by `getRowHeight`. */
  stripHeights: Map<string, number>;
  /** Builds the extension context for a line. */
  rowContext: (row: LineItemGridRow) => LineItemRowContext;
  /**
   * Remembers the field that should hold focus after a value is applied (Enter keeps the same field, Tab or a click
   * moves to the next one). Applying a value re-renders the line and can replace the focused input, so the grid puts
   * focus back on that field if it fell to the page.
   */
  keepFocus: (rowId: string, fieldId: string) => void;
}

/** Builds a line's values record once per row object, so repeated context requests in a render share it. */
function cachedValues(
  cache: WeakMap<LineItemGridRow, LineItemRowContext['values']>,
  row: LineItemGridRow,
  fieldIds: readonly string[],
): LineItemRowContext['values'] {
  const known = cache.get(row);
  if (known) return known;
  const built = Object.fromEntries(fieldIds.map((id) => [id, rawOf(row, id)]));
  cache.set(row, built);
  return built;
}
/** Holds the latest `rowExtensions` so cell and strip renderers re-render when the host's callbacks change. */
interface ExtensionStore {
  get: () => LineItemRowExtensions | undefined;
  set: (next: LineItemRowExtensions | undefined) => void;
  subscribe: (listener: () => void) => () => void;
}

function createExtensionStore(initial: LineItemRowExtensions | undefined): ExtensionStore {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: (next) => {
      if (next === current) return;
      current = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function useRowExtensions(context: GridContext): LineItemRowExtensions | undefined {
  return useSyncExternalStore(context.extensions.subscribe, context.extensions.get, context.extensions.get);
}

/** Prefix of the synthetic full-width row that carries a line's strip. */
const STRIP_ROW_PREFIX = 'lp-strip:';
/** Height a strip row starts at before it is measured. */
const STRIP_DEFAULT_HEIGHT = 40;

/** A synthetic full-width grid row rendering the host strip for `parent`. */
interface StripGridRow extends LineItemGridRow {
  stripFor: LineItemGridRow;
}

function isStripRow(row: LineItemGridRow | undefined): row is StripGridRow {
  return Boolean(row && typeof row.rowId === 'string' && row.rowId.startsWith(STRIP_ROW_PREFIX) && 'stripFor' in row);
}

function rawOf(row: LineItemGridRow, fieldId: string): CellValue {
  const value = row[fieldId];
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

function textOf(row: LineItemGridRow, fieldId: string): string {
  const value = rawOf(row, fieldId);
  return value === null ? '' : String(value);
}

function displayOf(row: LineItemGridRow, column: ResolvedColumn): string {
  const value = rawOf(row, column.id);
  if (column.format) return column.format(value);
  return value === null ? '' : String(value);
}

function rowNeedsAttention(row: LineItemGridRow): boolean {
  if (row.removed || row.confirmed) return false;
  return Boolean(row.mathMismatch) || (row.flags?.size ?? 0) > 0;
}

/** Work is the union over live rows: an error, a live flag, a mismatch on the attention field, or a blank required value. */
function outstandingWork(
  rows: ReadonlyArray<LineItemGridRow>,
  columns: ReadonlyArray<ResolvedColumn>,
  attentionField: string | undefined,
): string[] {
  return columns
    .filter((column) =>
      rows.some(
        (row) =>
          !row.removed &&
          (Boolean(row.errors?.[column.id]) ||
            (!row.confirmed && row.flags?.has(column.id) === true) ||
            (column.id === attentionField && row.mathMismatch === true) ||
            (column.required && isValueEmpty(rawOf(row, column.id), column.kind))),
      ),
    )
    .map((column) => column.id);
}

/** Optional columns that currently carry a value on some row. */
function presentOptional(rows: ReadonlyArray<LineItemGridRow>, columns: ReadonlyArray<ResolvedColumn>): string[] {
  return columns
    .filter((column) => column.optional && rows.some((row) => !isValueEmpty(rawOf(row, column.id), column.kind)))
    .map((column) => column.id);
}

function SelectCell({
  row,
  column,
  value,
  options,
  onCommit,
}: Readonly<{
  row: LineItemGridRow;
  column: ResolvedColumn;
  value: string;
  options: ReadonlyArray<LargeDataSelectOption>;
  onCommit: (next: string) => void;
}>) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  // Render the popup in the trigger's own root: inside <lp-line-item-editor> that is the shadow root, so the popup
  // keeps the component's injected styles and any --lp-* tokens themed on the host.
  const [portalTarget, setPortalTarget] = useState<Element | ShadowRoot>(document.body);
  const open = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const root = trigger.getRootNode();
    setPortalTarget(root instanceof ShadowRoot ? root : document.body);
    setAnchor(trigger.getBoundingClientRect());
  };
  const label = `${column.label}, line ${row.lineNumber}`;
  const close = () => {
    setAnchor(null);
    triggerRef.current?.focus();
  };
  return (
    <>
      <QuietGridCellSelectTrigger
        ref={triggerRef}
        label={label}
        value={value}
        placeholder="Select"
        expanded={anchor !== null}
        onClick={open}
      />
      {anchor &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              top: anchor.bottom + 2,
              left: anchor.left,
              minWidth: Math.max(anchor.width, 220),
              zIndex: 10000,
            }}
          >
            <QuietGridCellSelectEditor
              label={label}
              options={options as LargeDataSelectOption[]}
              selectedValues={value ? [value] : []}
              onCommit={(option) => {
                onCommit(option.value);
                close();
              }}
              onDismiss={close}
            />
          </div>,
          portalTarget,
        )}
    </>
  );
}

/** The "!" attention mark on a line's attention field. */
function MismatchMark({ row }: Readonly<{ row: LineItemGridRow }>) {
  return (
    <span
      className="leapfrog-line-item-mismatch"
      role="img"
      aria-label={row.mathMismatch ? 'Line arithmetic does not match' : 'Line needs review'}
    >
      !
    </span>
  );
}
/** A field shown as text (read-only editor, removed line, or a non-editable column such as Extended). */
function ReadOnlyFieldValue({
  row,
  column,
  fieldId,
  fieldActive,
  prefix,
  showMismatch,
  markText,
}: Readonly<{
  row: LineItemGridRow;
  column: ResolvedColumn;
  fieldId: string;
  fieldActive: 'true' | undefined;
  prefix: React.ReactNode;
  showMismatch: boolean;
  markText: string | undefined;
}>) {
  const shown = displayOf(row, column);
  return (
    <span
      className="leapfrog-line-item-row2 leapfrog-line-item-value"
      data-field-id={fieldId}
      data-active={fieldActive}
      data-confidence-mark={markText === undefined ? undefined : 'true'}
      title={markText ?? shown}
      data-numeric={column.kind === 'number' ? 'true' : undefined}
      data-removed={row.removed ? 'true' : undefined}
    >
      <span className="leapfrog-line-item-assistive">{column.label}: </span>
      {prefix}
      {shown || '-'}
      {markText !== undefined && <span className="leapfrog-line-item-assistive">{` (${markText})`}</span>}
      {showMismatch && <MismatchMark row={row} />}
    </span>
  );
}
function FieldValue({
  row,
  fieldId,
  context,
}: Readonly<{ row: LineItemGridRow; fieldId: string; context: GridContext }>) {
  const extensions = useRowExtensions(context);
  const markId = useId();
  const column = context.columns.get(fieldId);
  if (!column) return null;
  const value = textOf(row, fieldId);
  // A confidence mark is display-only: outline and tooltip, never a flag, so it adds no Confirm.
  const markText = row.removed ? undefined : row.confidenceMarks?.[fieldId];
  const error = row.errors?.[fieldId];
  const flagged = !row.confirmed && row.flags?.has(fieldId) === true;
  const numeric = column.kind === 'number';
  const showMismatch = fieldId === context.attentionField && rowNeedsAttention(row);
  const readOnly = !context.editable || row.removed || !context.onEdit || !column.editable;
  const prefixText = extensions?.fieldPrefix?.(context.rowContext(row), fieldId);
  const fieldActive = extensions?.isFieldActive?.(context.rowContext(row), fieldId) === true ? 'true' : undefined;
  const prefix = prefixText ? (
    <span className="leapfrog-line-item-prefix" data-prefix-for={fieldId}>
      {prefixText}
    </span>
  ) : null;

  if (readOnly) {
    return (
      <ReadOnlyFieldValue
        row={row}
        column={column}
        fieldId={fieldId}
        fieldActive={fieldActive}
        prefix={prefix}
        showMismatch={showMismatch}
        markText={markText}
      />
    );
  }

  const options = column.selectOptions ?? context.selectOptions[fieldId];
  if (column.select && options) {
    return (
      <div
        className="leapfrog-line-item-row2 leapfrog-line-item-field"
        data-field-id={fieldId}
        data-active={fieldActive}
      >
        <SelectCell
          row={row}
          column={column}
          value={value}
          options={options}
          onCommit={(next) => context.onEdit?.(row.rowId, fieldId, next)}
        />
      </div>
    );
  }

  const commit = (event: React.SyntheticEvent<HTMLInputElement>) => {
    if (event.currentTarget.value === value) return;
    // Tab or a click: the field focus is moving to must keep focus when this line re-renders.
    const destination = fieldOfElement((event as React.FocusEvent<HTMLInputElement>).relatedTarget);
    if (destination) context.keepFocus(destination.rowId, destination.fieldId);
    context.onEdit?.(row.rowId, fieldId, event.currentTarget.value);
  };
  // Enter applies the typed value right away (as blur does) and keeps focus in the cell. It does not move focus.
  // IME composition (e.g. CJK input) and key repeat are left alone.
  const commitOnEnter = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isPlainEnter(event)) return;
    event.preventDefault();
    if (event.currentTarget.value !== value) context.keepFocus(row.rowId, fieldId);
    commit(event);
  };
  return (
    <div
      className="leapfrog-line-item-row2 leapfrog-line-item-field"
      data-field-id={fieldId}
      data-active={fieldActive}
      data-confidence-mark={markText === undefined ? undefined : 'true'}
      title={markText}
    >
      {prefix}
      <QuietEditableGridCell
        key={`${row.rowId}:${fieldId}:${value}`}
        label={`${column.label}, line ${row.lineNumber}`}
        defaultValue={value}
        numeric={numeric}
        invalid={Boolean(error)}
        errorText={error}
        stroke={flagged || markText !== undefined ? 'warning' : undefined}
        aria-describedby={markText === undefined ? undefined : markId}
        selectValueOnFocus
        reserveIndicatorSpace={false}
        onBlur={commit}
        onKeyDown={commitOnEnter}
      />
      {markText !== undefined && (
        <span id={markId} className="leapfrog-line-item-assistive">
          {markText}
        </span>
      )}
      {showMismatch && <MismatchMark row={row} />}
    </div>
  );
}

/** Enter with no IME composition in progress and not a held-down repeat. */
const isPlainEnter = (event: React.KeyboardEvent<HTMLInputElement>): boolean =>
  event.key === 'Enter' && !event.nativeEvent.isComposing && !event.repeat;
/** How long after a value is applied the grid may put focus back on the intended field. */
const REFOCUS_WINDOW_MS = 1000;
/** The line and field a control belongs to, read from the grid DOM (`.ag-row[row-id]` and `[data-field-id]`). */
/** `.ag-row` and its `row-id` attribute are AG Grid's documented row markup; `data-field-id` is ours. */
function fieldOfElement(target: EventTarget | null): { rowId: string; fieldId: string } | null {
  if (!(target instanceof HTMLElement)) return null;
  const element = target;
  const rowId = element.closest('.ag-row')?.getAttribute('row-id');
  const fieldId = element.closest<HTMLElement>('[data-field-id]')?.dataset.fieldId;
  return rowId && fieldId ? { rowId, fieldId } : null;
}
const attributeValue = (value: string) => value.replace(/["\\]/g, String.raw`\$&`);
/**
 * Keeps keyboard focus on the intended field while lines re-render. Applying a value replaces the line's cells, so
 * the focused input can disappear and focus falls to the page. When that happens within a short window, focus is
 * put on the remembered field. Focus the reviewer has moved somewhere else is never taken back.
 */
function useFocusKeeper(rootRef: React.RefObject<HTMLElement | null>): (rowId: string, fieldId: string) => void {
  const pending = useRef<{ rowId: string; fieldId: string; at: number } | null>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof MutationObserver === 'undefined') return undefined;
    const restore = () => {
      const target = pending.current;
      if (!target) return;
      if (Date.now() - target.at >= REFOCUS_WINDOW_MS) {
        pending.current = null;
        return;
      }
      const active = root.ownerDocument.activeElement;
      if (active && active !== root.ownerDocument.body) return;
      const field = root.querySelector(
        `.ag-row[row-id="${attributeValue(target.rowId)}"] [data-field-id="${attributeValue(target.fieldId)}"]`,
      );
      const control = field?.querySelector<HTMLElement>('input, button, [tabindex]:not([tabindex="-1"])');
      control?.focus();
    };
    // Nothing to restore unless a keyboard move or Enter is pending, so scroll, hover and ordinary re-renders
    // do not schedule a frame.
    const observer = new MutationObserver(() => {
      if (pending.current) requestAnimationFrame(restore);
    });
    observer.observe(root, { childList: true, subtree: true });
    // A pointer press means the reviewer chose where focus goes (even blank page space): never take it back.
    const forgetPending = () => {
      pending.current = null;
    };
    root.ownerDocument.addEventListener('pointerdown', forgetPending, true);
    return () => {
      observer.disconnect();
      root.ownerDocument.removeEventListener('pointerdown', forgetPending, true);
    };
  }, [rootRef]);
  return useCallback((rowId: string, fieldId: string) => {
    pending.current = { rowId, fieldId, at: Date.now() };
  }, []);
}
/** Field ids a column shows: itself, or its whole group while merged. */
function fieldsOf(column: string, context: GridContext): string[] {
  if (context.plan.merged) {
    const group = context.merges.get(column);
    if (group) return group;
  }
  return context.columns.has(column) ? [column] : [];
}

function labelOf(column: string, context: GridContext): string {
  return fieldsOf(column, context)
    .map((fieldId) => context.columns.get(fieldId)?.label ?? fieldId)
    .join(' · ');
}

function ColumnBody({
  row,
  column,
  context,
}: Readonly<{ row: LineItemGridRow; column: string; context: GridContext }>) {
  return (
    <div className="leapfrog-line-item-cellwrap">
      {context.plan.labelled && (
        <span className="leapfrog-line-item-field-label" aria-hidden="true">
          {labelOf(column, context)}
        </span>
      )}
      <div className="leapfrog-line-item-row2">
        {fieldsOf(column, context).map((fieldId) => (
          <FieldValue key={fieldId} row={row} fieldId={fieldId} context={context} />
        ))}
      </div>
    </div>
  );
}

/** One labelled chip in the band: its label over its field(s). */
function Chip({
  row,
  chip,
  context,
  style,
  fill = false,
}: Readonly<{ row: LineItemGridRow; chip: string; context: GridContext; style: React.CSSProperties; fill?: boolean }>) {
  return (
    <div
      className={`leapfrog-line-item-chip${fill ? ' leapfrog-line-item-chip-fill' : ''}`}
      style={style}
      data-chip={chip}
    >
      <span className="leapfrog-line-item-chip-label">{labelOf(chip, context)}</span>
      <div className="leapfrog-line-item-row2">
        {fieldsOf(chip, context).map((fieldId) => (
          <FieldValue key={fieldId} row={row} fieldId={fieldId} context={context} />
        ))}
      </div>
    </div>
  );
}

/** The reading-order record (`plan.record`): every field is a chip, line by line, at its planned width. */
function RecordBody({ row, context }: Readonly<{ row: LineItemGridRow; context: GridContext }>) {
  const { plan } = context;
  return (
    <div className="leapfrog-line-item-cellwrap leapfrog-line-item-record">
      <div className="leapfrog-line-item-chips">
        {plan.chipLines.map((line) => (
          <div key={line.join('-')} className="leapfrog-line-item-chiprow">
            {line.map((chip) => {
              const width = plan.widths[chip] - lineItemGridRowMetrics.chipInset;
              return <Chip key={chip} row={row} chip={chip} context={context} style={{ width, minWidth: width }} />;
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function FlexBody({ row, column, context }: Readonly<{ row: LineItemGridRow; column: string; context: GridContext }>) {
  const { plan } = context;
  if (plan.record) return <RecordBody row={row} context={context} />;
  return (
    <div className="leapfrog-line-item-cellwrap">
      {plan.labelled && (
        <span className="leapfrog-line-item-field-label" aria-hidden="true">
          {labelOf(column, context)}
        </span>
      )}
      <div className="leapfrog-line-item-row2">
        <FieldValue row={row} fieldId={column} context={context} />
      </div>
      {plan.chipLines.length > 0 && (
        <div className="leapfrog-line-item-chips">
          {plan.chipLines.map((line) => (
            <div key={line.join('-')} className="leapfrog-line-item-chiprow">
              {line.map((chip) => {
                // Only a text chip (the GL select in the invoice preset) grows into the slack at the end of its line.
                // Its planned width is the flex basis; a numeric chip keeps exactly its planned width.
                const planned = plan.widths[chip] - 8;
                const fill = chip === line.at(-1) && line.length > 1 && context.columns.get(chip)?.kind === 'text';
                return (
                  <Chip
                    key={chip}
                    row={row}
                    chip={chip}
                    context={context}
                    fill={fill}
                    style={fill ? { flexBasis: planned, minWidth: planned } : { width: planned, minWidth: planned }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RowMenu({ row, context }: Readonly<{ row: LineItemGridRow; context: GridContext }>) {
  const items: PopoverDropdownMenuEntry[] = [];
  const extensions = useRowExtensions(context);
  const rowContext = context.rowContext(row);
  // Host items first; the reserved built-in ids cannot be shadowed.
  const extra = (extensions?.actions?.(rowContext) ?? []).filter((action) => !RESERVED_ROW_ACTION_IDS.has(action.id));
  for (const action of extra) {
    items.push({
      id: action.id,
      label: action.label,
      icon: action.icon,
      description: action.description,
      destructive: action.destructive,
      disabled: action.disabled,
    });
  }
  // The built-in line action follows the host items after a separator (ap-prototype row menu).
  let builtIn: PopoverDropdownMenuItem | null = null;
  if (context.onRemove && !row.removed) builtIn = { id: 'remove', label: 'Delete line', icon: 'trash-can' };
  else if (context.onRestore && row.removed)
    builtIn = { id: 'restore', label: 'Undo delete', icon: 'arrow-rotate-left' };
  if (builtIn) {
    if (items.length > 0) items.push({ type: 'separator' });
    items.push(builtIn);
  }
  if (items.length === 0) return null;
  const select = (id: string) => {
    if (id === 'remove') context.onRemove?.(row.rowId);
    else if (id === 'restore') context.onRestore?.(row.rowId);
    else extra.find((action) => action.id === id)?.onSelect(rowContext);
  };
  return (
    <PopoverDropdownMenu
      ariaLabel={`Line ${row.lineNumber} actions`}
      triggerType="icon"
      portal
      align="bottom-end"
      items={items}
      onSelect={select}
    />
  );
}

/** Host indicator icons shown beside the line number. */
function RowIndicators({ row, context }: Readonly<{ row: LineItemGridRow; context: GridContext }>) {
  const extensions = useRowExtensions(context);
  const indicators = extensions?.indicators?.(context.rowContext(row)) ?? [];
  if (indicators.length === 0) return null;
  // Sits after the line number, before the status icon and row menu (design-system line cell), so the number
  // never moves and a row without an indicator simply has nothing there.
  return (
    <span className="leapfrog-line-item-indicators">
      {indicators.map((indicator) => (
        <span
          key={indicator.id}
          className={`leapfrog-line-item-indicator leapfrog-line-item-indicator-${indicator.tone ?? 'neutral'}`}
          role="img"
          aria-label={`Line ${row.lineNumber}: ${indicator.label}`}
          title={indicator.label}
          data-indicator={indicator.id}
        >
          <Icon name={indicator.icon} size="sm" decorative />
        </span>
      ))}
    </span>
  );
}

/**
 * The full-width strip under a line. It measures its own content and tells AG Grid the row height, so host content of
 * any height fits and re-measures when it changes.
 */
function StripRenderer(params: ICellRendererParams<LineItemGridRow>) {
  const row = params.data;
  const context = params.context as GridContext;
  const extensions = useRowExtensions(context);
  const ref = useRef<HTMLDivElement | null>(null);
  const node = params.node as IRowNode<LineItemGridRow>;
  useEffect(() => {
    const element = ref.current;
    if (!element || !isStripRow(row)) return undefined;
    const measure = () => {
      const height = Math.ceil(element.getBoundingClientRect().height);
      if (height <= 0 || context.stripHeights.get(row.rowId) === height) return;
      context.stripHeights.set(row.rowId, height);
      node.setRowHeight(height);
      params.api.onRowHeightChanged();
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [row, context, node, params.api]);
  if (!isStripRow(row)) return null;
  return (
    <div ref={ref} className="leapfrog-line-item-strip" data-strip-for={row.stripFor.rowId}>
      {extensions?.strip?.(context.rowContext(row.stripFor))}
    </div>
  );
}

/**
 * Row class rules for the grid. The host-active line is tinted edge to edge (pinned and centre parts) from the
 * extension store, so AG Grid owns the class and re-applies it if it re-creates the row element.
 */
const ROW_CLASS_RULES = {
  'leapfrog-line-item-row-active': (params: RowClassParams<LineItemGridRow>) => {
    const row = params.data;
    if (!row || isStripRow(row)) return false;
    const context = params.context as GridContext;
    return context.extensions.get()?.isRowActive?.(context.rowContext(row)) === true;
  },
};
/**
 * The leading gutter: the line number at the top, then any host indicators, then (in review mode) the status icon that confirms a line needing
 * attention, then the row menu when the actions ride in the gutter. Confirmation is owned by the status icon, not the
 * row menu, matching the design-system line cell.
 */
function LineCell({ row, context }: Readonly<{ row: LineItemGridRow; context: GridContext }>) {
  const extensions = useRowExtensions(context);
  const active = extensions?.isRowActive?.(context.rowContext(row)) === true;
  const needsReview = rowNeedsAttention(row);
  const confirmed = !row.removed && row.confirmed === true && !needsReview;
  const canConfirm = needsReview && Boolean(context.onConfirm);
  const message = row.mathMismatch
    ? 'Line amounts do not match. Select to confirm correctness.'
    : 'Low confidence. Select to confirm correctness.';
  return (
    <div
      className="leapfrog-line-item-linestack"
      data-active={active ? 'true' : undefined}
      // One-row table layout (row menu on the right): the gutter is one line tall, so the number and the
      // status icon sit side by side. Stacked layout (row menu in the gutter): they stack.
      data-layout={context.plan.gutterActions ? 'stack' : 'inline'}
    >
      <span className="leapfrog-line-item-numberline">
        <span className="leapfrog-line-item-number" data-removed={row.removed ? 'true' : undefined}>
          {row.lineNumber}
        </span>
      </span>
      <RowIndicators row={row} context={context} />
      {context.editable && needsReview && (
        <button
          type="button"
          className="leapfrog-line-item-status"
          aria-label={`Confirm line ${row.lineNumber} correctness`}
          aria-disabled={!canConfirm}
          title={message}
          onClick={() => {
            if (canConfirm) context.onConfirm?.(row.rowId);
          }}
        >
          <Icon name="circle-exclamation" size="sm" decorative />
        </button>
      )}
      {context.editable && confirmed && (
        <span
          className="leapfrog-line-item-status leapfrog-line-item-status-done"
          role="img"
          aria-label={`Line ${row.lineNumber} confirmed`}
          title="Line confirmed"
        >
          <Icon name="circle-check" size="sm" decorative />
        </span>
      )}
      {context.plan.gutterActions && (
        <div className="leapfrog-line-item-gutter-actions">
          <RowMenu row={row} context={context} />
        </div>
      )}
    </div>
  );
}

function CellRenderer(params: ICellRendererParams<LineItemGridRow>) {
  const row = params.data;
  const context = params.context as GridContext;
  const column = params.column?.getColId();
  if (!row || !column) return null;
  if (column === LINE_ITEM_GRID_LINE) return <LineCell row={row} context={context} />;
  if (column === LINE_ITEM_GRID_ACTIONS) {
    return (
      <div className="leapfrog-line-item-actions">
        <RowMenu row={row} context={context} />
      </div>
    );
  }
  if (context.columns.get(column)?.flex) return <FlexBody row={row} column={column} context={context} />;
  return <ColumnBody row={row} column={column} context={context} />;
}

/** True for Tab and Shift+Tab, so AG Grid leaves them to the browser (see `buildColumnDefs`). */
const suppressTabForGrid = (params: SuppressKeyboardEventParams<LineItemGridRow>): boolean =>
  params.event.key === 'Tab';
/** AG Grid's own opt-out marker: full-width rows (the line strips) honour it for Tab, while column cells use
 * `suppressKeyboardEvent`. */
const AG_GRID_STOP_PROPAGATION = '__ag_Grid_Stop_Propagation';
/** Where Tab belongs to the browser: line cells and line strips. Headers and floating filters keep AG Grid's own keys. */
const NATIVE_TAB_TARGETS = '.ag-cell, .ag-full-width-row';
/** Leaves Tab inside line cells and strips to the browser (strips have no column to suppress it on). */
function useNativeTab(rootRef: React.RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !(event.target as Element | null)?.closest?.(NATIVE_TAB_TARGETS)) return;
      (event as unknown as Record<string, unknown>)[AG_GRID_STOP_PROPAGATION] = true;
    };
    root.addEventListener('keydown', onKeyDown, true);
    return () => root.removeEventListener('keydown', onKeyDown, true);
  }, [rootRef]);
}
function buildColumnDefs(
  plan: LineItemGridColumnPlan,
  columns: ReadonlyMap<string, ResolvedColumn>,
  merges: ReadonlyMap<string, string[]>,
  columnMenu: boolean,
): LPColDef<LineItemGridRow>[] {
  const headerOf = (id: string): string => {
    if (id === LINE_ITEM_GRID_LINE) return '#';
    if (id === LINE_ITEM_GRID_ACTIONS) return '';
    const ids = plan.merged ? (merges.get(id) ?? [id]) : [id];
    return ids
      .map((fieldId) => {
        const column = columns.get(fieldId);
        if (!column) return fieldId;
        return plan.headers === 'short' ? column.shortLabel : column.label;
      })
      .join(' · ');
  };
  return plan.order
    .filter((id) => id !== LINE_ITEM_GRID_SELECT)
    .map((id) => ({
      colId: id,
      headerName: headerOf(id),
      width: plan.applied[id],
      hide: !plan.visible.includes(id),
      pinned: plan.pins[id] ?? null,
      sortable: false,
      suppressMovable: true,
      suppressHeaderMenuButton: !columnMenu || OWNED.has(id),
      columnFilterType: 'none',
      cellRenderer: CellRenderer,
      // Cells hold real inputs and buttons (cell focus is suppressed), so Tab must move through them in the
      // browser's order. Left to AG Grid, Tab would jump grid cells and swallow the key.
      suppressKeyboardEvent: suppressTabForGrid,
      // Right-align numeric cells only: AG Grid's `rightAligned` type also reverses the header, which puts the
      // column menu before the label. ap-prototype keeps every header label first, menu after.
      cellClass: columns.get(id)?.kind === 'number' ? 'ag-right-aligned-cell' : undefined,
    }));
}

/**
 * Plan-driven, AG Grid based line-item grid.
 *
 * The container width feeds the pure column planner, which decides which columns stay tabular, which pop into a
 * band under the flex column and how tall each row is. Every column fact comes from the field schema (`fields`,
 * defaulting to the invoice preset), so any platform's line-item shape works without code changes. With
 * `editable`, fields render as quiet inputs (or select cells) and commit through `onEdit`. The consumer owns row data,
 * validation and persistence.
 *
 * @since 0.2.32
 */
export function LineItemGrid({
  rows,
  fields,
  semantics,
  ariaLabel = 'Line items',
  editable = false,
  selectOptions,
  onEdit,
  onRemove,
  onRestore,
  onConfirm,
  onAddLine,
  onBulkDelete,
  bulkDeleteCounts,
  adding = false,
  zeroLineHint,
  columnMenu = true,
  rowExtensions,
  alwaysPresent,
}: Readonly<LineItemGridProps>) {
  const [bulk, setBulk] = useState<LineItemGridBulkDelete | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const { ref: measureRef, width } = useContainerWidth();
  const setRefs = useCallback(
    (node: HTMLDivElement | null) => {
      wrapperRef.current = node;
      measureRef(node);
    },
    [measureRef],
  );
  useInjectStyles(wrapperRef, LINE_ITEM_GRID_STYLE_ID, LINE_ITEM_GRID_CSS);

  const resolvedSemantics = semantics ?? (fields ? undefined : invoiceSemantics);
  const resolved = useMemo(() => normalizeSchema(fields ?? invoiceSchema), [fields]);
  const spec = useMemo(() => buildPlanSpec(resolved, resolvedSemantics), [resolved, resolvedSemantics]);
  const columnMap = useMemo(() => new Map(resolved.map((column) => [column.id, column])), [resolved]);
  const mergeMap = useMemo(
    () => new Map(spec.merges.map((merge) => [merge.primary, [merge.primary, ...merge.members]])),
    [spec],
  );
  const attentionField =
    resolvedSemantics?.attentionField ?? resolved.find((column) => column.role === 'subtotalSource')?.id;

  const work = useMemo(() => outstandingWork(rows, resolved, attentionField), [rows, resolved, attentionField]);
  const present = useMemo(
    () => [...new Set([...presentOptional(rows, resolved), ...(alwaysPresent ?? [])])],
    [rows, resolved, alwaysPresent],
  );
  const mismatch = rows.some((row) => !row.removed && row.mathMismatch);
  const counts = useMemo<Record<LineItemGridBulkDelete, number>>(() => {
    if (bulkDeleteCounts) return { ...bulkDeleteCounts };
    const live = rows.filter((row) => !row.removed);
    const numeric = resolved.filter((column) => column.kind === 'number');
    return {
      all: live.length,
      zero: live.filter((row) => numeric.some((column) => rawOf(row, column.id) === 0)).length,
    };
  }, [bulkDeleteCounts, rows, resolved]);

  const plan = useMemo(
    () =>
      width
        ? solveLineItemGridColumnPlan({
            spec,
            containerWidth: width,
            work,
            mismatch,
            present,
            options: { selection: false },
          })
        : null,
    [spec, width, work, mismatch, present],
  );

  // AG Grid receives its column definitions and row height once; every later plan is applied through its API, so a
  // width change re-orders, re-hides, re-pins and re-sizes columns and re-measures rows without remounting the grid
  // (which would drop focus from a cell being edited).
  const apiRef = useRef<GridApi<LineItemGridRow> | null>(null);
  const planRef = useRef<LineItemGridColumnPlan | null>(null);
  const applyPlan = useCallback((api: GridApi<LineItemGridRow>, next: LineItemGridColumnPlan) => {
    api.applyColumnState({
      state: next.order
        .filter((id) => id !== LINE_ITEM_GRID_SELECT)
        .map((id) => ({
          colId: id,
          hide: !next.visible.includes(id),
          pinned: next.pins[id] ?? null,
          width: next.applied[id],
          flex: null,
        })),
      applyOrder: true,
    });
    api.setGridOption('headerHeight', next.labelled ? 0 : 36);
    api.resetRowHeights();
    api.refreshCells({ force: true });
  }, []);
  useEffect(() => {
    planRef.current = plan;
    if (plan && apiRef.current) applyPlan(apiRef.current, plan);
  }, [plan, applyPlan]);
  const handleGridReady = useCallback(
    (api: unknown) => {
      const gridApi = api as GridApi<LineItemGridRow>;
      apiRef.current = gridApi;
      if (planRef.current) applyPlan(gridApi, planRef.current);
    },
    [applyPlan],
  );
  const [stripHeights] = useState(() => new Map<string, number>());
  const keepFocus = useFocusKeeper(wrapperRef);
  useNativeTab(wrapperRef);
  const [extensionStore] = useState(() => createExtensionStore(rowExtensions));
  // A layout effect, so cells never paint once with the previous callbacks.
  useLayoutEffect(() => extensionStore.set(rowExtensions), [extensionStore, rowExtensions]);
  const getRowHeight = useCallback(
    (params: RowHeightParams<LineItemGridRow>) => {
      if (isStripRow(params.data)) return stripHeights.get(params.data.rowId) ?? STRIP_DEFAULT_HEIGHT;
      return planRef.current?.rowHeight ?? lineItemGridRowMetrics.rowBaseDefault;
    },
    [stripHeights],
  );

  const fieldIds = useMemo(() => resolved.map((column) => column.id), [resolved]);
  // Several callbacks ask for the same line's context per render, so the values record is built once per row object.
  const rowContext = useMemo(() => {
    const valuesByRow = new WeakMap<LineItemGridRow, LineItemRowContext['values']>();
    return (row: LineItemGridRow): LineItemRowContext => {
      const values = cachedValues(valuesByRow, row, fieldIds);
      return {
        rowId: row.rowId,
        lineNumber: row.lineNumber,
        removed: Boolean(row.removed),
        added: Boolean(row.added),
        values,
      };
    };
  }, [fieldIds]);
  // Keyed on the strip callback alone, so other inline extension callbacks do not rebuild every row.
  const stripCallback = rowExtensions?.strip;
  // Each line with strip content is followed by a synthetic full-width row; counts and work still use `rows`.
  const rowData = useMemo<LineItemGridRow[]>(() => {
    // Heights of lines that no longer exist are dropped, so the map cannot grow across a long review session.
    const liveIds = new Set(rows.map((row) => row.rowId));
    stripHeights.forEach((_height, rowId) => {
      if (!liveIds.has(rowId.slice(STRIP_ROW_PREFIX.length))) stripHeights.delete(rowId);
    });
    if (!stripCallback) return rows as LineItemGridRow[];
    return rows.flatMap((row) => {
      const content = stripCallback(rowContext(row));
      if (content === null || content === undefined || content === false) return [row];
      const stripRow: StripGridRow = {
        rowId: `${STRIP_ROW_PREFIX}${row.rowId}`,
        lineNumber: row.lineNumber,
        stripFor: row,
      };
      return [row, stripRow];
    });
  }, [rows, stripCallback, rowContext, stripHeights]);

  // Focus entering a line (any of its controls) is reported to the host; the strip row is excluded.
  const rowsById = useMemo(() => new Map(rows.map((row) => [row.rowId, row])), [rows]);
  const handleFocusIn = useCallback(
    (event: React.FocusEvent<HTMLElement>) => {
      const onRowFocus = extensionStore.get()?.onRowFocus;
      if (!onRowFocus) return;
      const rowElement = (event.target as HTMLElement).closest?.('[row-id]');
      const row = rowElement ? rowsById.get(rowElement.getAttribute('row-id') ?? '') : undefined;
      const fieldId =
        (event.target as HTMLElement).closest?.<HTMLElement>('[data-field-id]')?.dataset.fieldId ?? undefined;
      if (row) onRowFocus(rowContext(row), fieldId);
    },
    [extensionStore, rowsById, rowContext],
  );

  // AG Grid applies the row class rule when it creates a row element; this keeps already-created rows in step when
  // the host's `isRowActive` changes. Redrawing rows instead would drop focus from the line being edited.
  const syncActiveRows = useCallback(() => {
    const isRowActive = extensionStore.get()?.isRowActive;
    wrapperRef.current?.querySelectorAll<HTMLElement>('.ag-row[row-id]').forEach((element) => {
      const row = rowsById.get(element.getAttribute('row-id') ?? '');
      const active = row !== undefined && isRowActive?.(rowContext(row)) === true;
      element.classList.toggle('leapfrog-line-item-row-active', active);
    });
  }, [extensionStore, rowsById, rowContext]);
  useLayoutEffect(() => {
    syncActiveRows();
    return extensionStore.subscribe(syncActiveRows);
  }, [extensionStore, syncActiveRows]);
  const showColumnMenu = columnMenu && plan !== null && !plan.labelled;
  const columnDefs = useMemo(
    () => (plan ? buildColumnDefs(plan, columnMap, mergeMap, showColumnMenu) : []),
    [plan, columnMap, mergeMap, showColumnMenu],
  );
  const context = useMemo<GridContext | null>(
    () =>
      plan
        ? {
            plan,
            columns: columnMap,
            merges: mergeMap,
            attentionField,
            editable,
            selectOptions: selectOptions ?? {},
            onEdit,
            onRemove,
            onRestore,
            onConfirm,
            extensions: extensionStore,
            stripHeights,
            rowContext,
            keepFocus,
          }
        : null,
    [
      plan,
      columnMap,
      mergeMap,
      attentionField,
      editable,
      selectOptions,
      onEdit,
      onRemove,
      onRestore,
      onConfirm,
      extensionStore,
      stripHeights,
      rowContext,
      keepFocus,
    ],
  );

  const rootClass = [
    'leapfrog-line-item-grid',
    plan?.labelled ? 'leapfrog-line-item-grid-labelled' : '',
    plan?.dsDefault ? 'leapfrog-line-item-grid-default' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section
      ref={setRefs}
      data-line-item-grid
      aria-label={ariaLabel}
      style={{ width: '100%', minWidth: 0 }}
      onFocus={handleFocusIn}
    >
      <div
        className={rootClass}
        data-tier={plan?.tier}
        data-rung={plan?.rung}
        style={{ ['--leapfrog-line-item-chip-strip-w' as string]: `${plan?.chipStripW ?? 0}px` }}
      >
        {plan && context && (
          <DataGrid<LineItemGridRow>
            columnDefs={columnDefs}
            height="auto"
            minHeight={0}
            enableColumnMenu={showColumnMenu}
            columnMenuActions={showColumnMenu ? {} : undefined}
            columnMenuCapabilities={MENU_CAPABILITIES}
            rowData={rowData}
            horizontalScrubber={false}
            onGridReady={handleGridReady}
            gridOptions={{
              domLayout: 'autoHeight',
              context,
              headerHeight: plan.labelled ? 0 : 36,
              getRowId: (params) => params.data.rowId,
              getRowHeight,
              rowClassRules: ROW_CLASS_RULES,
              isFullWidthRow: (params) => isStripRow(params.rowNode.data),
              fullWidthCellRenderer: StripRenderer,
              // Keep the DOM in column order after a re-plan, so Tab order and screen readers follow the visual order.
              ensureDomOrder: true,
              suppressRowVirtualisation: true,
              suppressColumnVirtualisation: true,
              suppressCellFocus: true,
              animateRows: false,
              pagination: false,
            }}
          />
        )}
      </div>
      {(onAddLine || onBulkDelete) && (
        <fieldset className="leapfrog-line-item-footer" aria-label="Line item actions">
          <div className="leapfrog-line-item-footer-group">
            {onBulkDelete && (
              <>
                <button
                  type="button"
                  className="leapfrog-line-item-footer-action"
                  disabled={counts.zero === 0}
                  onClick={() => setBulk('zero')}
                >
                  Delete zero lines…
                </button>
                <button
                  type="button"
                  className="leapfrog-line-item-footer-action"
                  disabled={counts.all === 0}
                  onClick={() => setBulk('all')}
                >
                  Delete all lines…
                </button>
              </>
            )}
          </div>
          {onAddLine && (
            <button
              type="button"
              className="leapfrog-line-item-footer-action leapfrog-line-item-footer-add"
              disabled={adding}
              aria-busy={adding || undefined}
              onClick={onAddLine}
            >
              Add a line
            </button>
          )}
        </fieldset>
      )}
      {onBulkDelete && bulk && (
        <Modal
          open
          variant="destructive"
          title={bulk === 'zero' ? 'Delete zero lines' : 'Delete all lines'}
          onClose={() => setBulk(null)}
          secondaryAction="Cancel"
          onSecondaryAction={() => setBulk(null)}
          primaryAction={`Delete ${counts[bulk]} ${counts[bulk] === 1 ? 'line' : 'lines'}`}
          onPrimaryAction={() => {
            onBulkDelete(bulk);
            setBulk(null);
          }}
        >
          <p style={{ margin: 0, fontSize: 14 }}>
            This removes {counts[bulk]} {counts[bulk] === 1 ? 'line' : 'lines'} from the invoice
            {bulk === 'zero' && zeroLineHint ? ` (${zeroLineHint})` : ''}.
            {onRestore ? ' A deleted line can be restored with Undo delete from its line menu.' : ''}
          </p>
        </Modal>
      )}
    </section>
  );
}
