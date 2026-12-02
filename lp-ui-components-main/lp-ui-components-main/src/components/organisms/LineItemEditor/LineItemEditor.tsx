/**
 * LineItemEditor: the line-item review component.
 *
 * Takes the invoice plus an OPTIONAL `review` object:
 * - When `review` is absent, renders read-only (no inputs, menus or footer actions).
 * - When present, renders editable cells driven by the derivation output, with OCR confidence flags, a per-line
 *   menu (confirm, remove, undo), "Add a line" and the bulk-delete footer.
 *
 * Layout is the plan-driven AG Grid line-item grid: it measures its own container and degrades through the width
 * continuum (short headers, merged cells, chips under the description, stacked records), so the component simply
 * fills whatever width its parent gives it.
 *
 * Columns come from the invoice preset by default. A custom `fields` schema (with optional `semantics`) renders any
 * platform's line-item shape; rows are then read generically by field id from `invoice.lineItems`.
 *
 * @since 0.2.32
 */
import type { LineItemRowExtensions } from './rowExtensions';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useInjectStyles } from '../../molecules/GridCellEditors/useInjectStyles';
import type { LargeDataSelectOption } from '../../molecules/LargeDataSelect/types';
import type { SelectOption } from '../../atoms/SingleSelect';
import { deriveLineItemReview } from './lineItemReview';
import {
  normalizeSchema,
  type CellValue,
  type FieldDescriptor,
  type GenericGridRow,
  type ResolvedColumn,
  type SemanticsConfig,
} from './schema';
import { computeSubtotal, hasDerivedMismatch } from './semantics';
import { invoiceRecordLayout, invoiceSchema, invoiceSemantics } from './invoiceSchema';
import { lineItemGridDefaultFloor } from './grid/columnPlan';
import { buildPlanSpec } from './grid/planSpec';
import {
  LineItemGrid,
  type LineItemGridBulkDelete,
  type LineItemGridProps,
  type LineItemGridRow,
} from './grid/LineItemGrid';
import { ItemsEmptyState } from './ItemsEmptyState';
import type { UseLineItemReviewStateReturn } from './useLineItemReviewState';
import type {
  AddedLineItem,
  DeriveOptions,
  EditableLineItemField,
  InvoiceLineItemSource,
  LineItemReviewState,
} from './types';

/**
 * Which control triggered a {@link BulkRemove.removeRows} call.
 * - `'row'`: the row menu's single-line delete.
 * - `'all'`: "Delete all lines".
 * - `'zero'`: "Delete zero lines".
 * @since 0.2.45
 */
export type BulkRemoveAction = 'row' | 'all' | 'zero';

/** Shape of the optional bulk-remove transport. */
export interface BulkRemove {
  /**
   * Remove many rows in a single aggregate call. `action` says which control triggered it; hosts that ignore the
   * second argument keep working.
   */
  removeRows: (rowIds: string[], action: BulkRemoveAction) => void;
}

/**
 * The "Delete zero lines" rule. `isZeroLine` and `zeroLineHint` come as a pair: set both or neither.
 *
 * `isZeroLine` decides which rows "Delete zero lines" targets, and so its count and enabled state. It is called only
 * for rows that are not removed, with the grid row (reviewer edits applied, reviewer-added rows included), and it
 * replaces the default rule in both the invoice preset and custom `fields` mode. `zeroLineHint` is the hint text for
 * that rule. When `isZeroLine` is set without a hint (JavaScript callers), no hint is shown.
 *
 * Neither set: the invoice preset targets `quantity === 0` or `extendedPrice === 0`; a custom schema targets the
 * `subtotalSource` column `=== 0`; the hint text is unchanged.
 * @since 0.2.45
 */
export type ZeroLineRule =
  | { isZeroLine?: undefined; zeroLineHint?: undefined }
  | { isZeroLine: (row: GenericGridRow) => boolean; zeroLineHint: string };

/** A session-lived ghost row for a durably hard-deleted structured row. */
export interface GhostRow {
  rowId: string;
  lineNumber: number;
  itemNumber: string;
  description: string;
  uom: string;
  quantity: number | null;
  unitPrice: number | null;
  extendedPrice: number | null;
  glCode: string;
}

/** Props for {@link LineItemEditor} other than the zero-line rule. */
export interface LineItemEditorBaseProps {
  /** The invoice whose line items are reviewed. */
  invoice: InvoiceLineItemSource;
  /** Review controls from `useLineItemReviewState`. When omitted, the editor renders read-only. */
  review?: UseLineItemReviewStateReturn;
  /** Derivation options (e.g. `structuredOnly`). Invoice preset only. */
  deriveOptions?: DeriveOptions;
  /** UOM options for the select cell. */
  uomOptions?: SelectOption[];
  /** GL code options for the select cell. */
  glCodeOptions?: SelectOption[];
  /** Session-lived strikethrough ghost rows for durably hard-deleted structured rows. Invoice preset only. */
  ghostRows?: ReadonlyArray<GhostRow>;
  /** Optional aggregate bulk-remove transport; falls back to per-row `removeRow`. */
  bulkRemove?: BulkRemove;
  /**
   * Async persistence for an added line. When it rejects, no phantom row is rendered and an inline error tells the
   * reviewer the line was not added. When omitted, the add is applied to session state synchronously. Invoice preset
   * only.
   */
  onAddLine?: (row: Omit<AddedLineItem, 'rowId'>) => Promise<void> | void;
  /** Heading text. @default 'Line items' */
  heading?: string;
  /** Currency formatter for the subtotal. */
  formatCurrency?: (value: number) => string;
  /** When false, the GL Code column is never rendered. Invoice preset only. @default true */
  showGlCode?: boolean;
  /**
   * When false, "Add a line" and the bulk-delete footer are not offered. "Add a line" is offered for the invoice preset
   * only (an added line has the invoice shape); a custom `fields` schema gets the bulk-delete footer but no add action.
   * For a custom schema, "Delete zero lines" targets lines whose `subtotalSource` field is 0, so it stays disabled when
   * no field has that role. @default true
   */
  allowAddLine?: boolean;
  /** Custom field schema. When omitted, the invoice preset is used. */
  fields?: FieldDescriptor[];
  /** Domain semantics paired with `fields`: subtotal source, derived check, merges, layout hints. */
  semantics?: SemanticsConfig;
  /** Render the heading and subtotal row. @default true */
  showHeader?: boolean;
  /** Render the subtotal inside the header. @default true */
  showSubtotal?: boolean;
  /** Offer the column-header menu (auto-size) in the tabular presentation. @default true */
  columnMenu?: boolean;
  /**
   * Host row extensions: extra row-menu items (with icons), indicator icons beside the line number, and a strip
   * rendered under a line. Lets a host add per-line behavior without new editor props. See {@link LineItemRowExtensions}.
   * @since 0.2.34
   */
  rowExtensions?: LineItemRowExtensions;
  /**
   * Shows the Catch Weight column even when no line carries a value (ap-prototype always shows it). Invoice preset
   * only. @default false (the column exists only while some line has a value) @since 0.2.34
   */
  showCatchweight?: boolean;
  /**
   * Display-only confidence marks by row id, then field id, with the tooltip text as the value, for example
   * `{ 'row-1': { extendedPrice: 'Confidence 82%, below the 90% threshold.' } }`. A marked cell gets the warning
   * outline (the same tone as the header field indicator) and the tooltip. A mark never adds the row Confirm action and
   * is not quieted by Confirm: Confirm stays tied to `mathMismatch` and to the built-in `cellConfidence` flags, and
   * `confirmRow` / `confirmedRows` behave as before. Removed rows show no marks. Unknown row or field ids are ignored.
   * @since 0.2.46
   */
  confidenceMarks?: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

/** Props for {@link LineItemEditor}. */
export type LineItemEditorProps = LineItemEditorBaseProps & ZeroLineRule;

const STYLE_ID = 'lp-line-item-editor';
const EDITOR_CSS = `
.lp-line-item-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  min-width: 0;
  font-family: var(--lp-font-family, "Nunito Sans", Arial, sans-serif);
  color: var(--lp-color-text, #31374a);
}
.lp-line-item-editor__header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.lp-line-item-editor__heading {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.2;
}
.lp-line-item-editor__subtotal {
  font-size: 16px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.lp-line-item-editor__error {
  margin: 0;
  color: var(--lp-color-danger, #b42318);
  font-size: 13px;
}
.lp-line-item-editor__subtotal--na {
  color: var(--lp-color-text-muted, #525b75);
  font-weight: 400;
}
`;

const defaultCurrency = (value: number): string =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);

const BLANK_LINE: Omit<AddedLineItem, 'rowId'> = {
  itemNumber: '',
  description: '',
  uom: '',
  quantity: null,
  unitPrice: null,
  extendedPrice: null,
  glCode: '',
};

/** The invoice semantics with one field removed from every grouping and layout hint. */
function withoutField(source: SemanticsConfig, fieldId: string): SemanticsConfig {
  const drop = (ids: string[] | undefined) => ids?.filter((id) => id !== fieldId);
  const layout = source.layout;
  return {
    ...source,
    stackGroups: source.stackGroups?.map((group) => group.filter((id) => id !== fieldId)),
    mergeFields: source.mergeFields?.filter((group) => !group.includes(fieldId)),
    layout: layout && {
      ...layout,
      smallOrder: drop(layout.smallOrder),
      pop: drop(layout.pop),
      stack: drop(layout.stack),
      chipOrder: drop(layout.chipOrder),
      pairs: layout.pairs?.filter((pair) => !pair.includes(fieldId)),
    },
  };
}

/** An empty review snapshot for read-only derivation (no session state). */
function emptyReviewSnapshotValue(): LineItemReviewState {
  return {
    confirmedRows: new Set<string>(),
    verifiedCells: new Set<string>(),
    edits: new Map<string, string>(),
    removedRows: new Set<string>(),
    addedRows: [],
  };
}

function toSelectOptions(options: ReadonlyArray<SelectOption> | undefined): LargeDataSelectOption[] | undefined {
  return options?.map((option) => ({ value: option.value, label: option.label, disabled: option.disabled }));
}

/** Rows of the invoice preset: derivation output plus ghost rows. */
function invoiceRows(
  invoice: InvoiceLineItemSource,
  state: LineItemReviewState,
  deriveOptions: DeriveOptions,
  ghostRows: ReadonlyArray<GhostRow>,
): { rows: LineItemGridRow[]; subtotal: number | null } {
  const derivation = deriveLineItemReview(invoice, state, deriveOptions);
  const flagsByRow = new Map<string, Set<string>>();
  for (const key of derivation.flaggedCells) {
    const split = key.indexOf(':');
    const rowId = key.slice(0, split);
    const set = flagsByRow.get(rowId) ?? new Set<string>();
    set.add(key.slice(split + 1));
    flagsByRow.set(rowId, set);
  }
  const rows: LineItemGridRow[] = derivation.rows.map((row) => ({
    rowId: row.rowId,
    lineNumber: row.lineNumber,
    itemNumber: row.itemNumber,
    itemName: row.itemName,
    quantity: row.quantity,
    uom: row.uom,
    catchweightQuantity: row.catchweightQuantity,
    unitPrice: row.unitPrice,
    extendedPrice: row.extendedPrice,
    glCode: row.glCode,
    removed: row.removed,
    added: row.added,
    mathMismatch: derivation.mathMismatchRows.has(row.rowId),
    confirmed: state.confirmedRows.has(row.rowId),
    flags: flagsByRow.get(row.rowId),
  }));
  for (const ghost of ghostRows) {
    rows.push({
      rowId: ghost.rowId,
      lineNumber: ghost.lineNumber,
      itemNumber: ghost.itemNumber,
      itemName: ghost.description,
      quantity: ghost.quantity,
      uom: ghost.uom,
      catchweightQuantity: null,
      unitPrice: ghost.unitPrice,
      extendedPrice: ghost.extendedPrice,
      glCode: ghost.glCode,
      removed: true,
    });
  }
  return { rows, subtotal: derivation.itemsSubtotal };
}

/** A cell's value: the reviewer's edit when there is one, else the source value when it is text or a number. */
function cellValue(edited: string | undefined, original: unknown): CellValue {
  const source = typeof original === 'string' || typeof original === 'number' ? original : null;
  return edited ?? source;
}

/** Shared empty defaults, so the row memo keeps its cache across renders that pass no ghost rows or no review. */
const EMPTY_GHOST_ROWS: ReadonlyArray<GhostRow> = [];
const EMPTY_REVIEW_STATE_SNAPSHOT: LineItemReviewState = emptyReviewSnapshotValue();

/** Inline copy shown when the host's `onAddLine` persistence rejects. */
const ADD_LINE_ERROR = 'Could not add a line. Check the invoice before trying again.';

/** The invoice columns without GL Code, for `showGlCode={false}`. */
const INVOICE_FIELDS_WITHOUT_GL: FieldDescriptor[] = invoiceSchema.filter((field) => field.id !== 'glCode');

/** The invoice semantics with GL Code removed from every grouping and layout hint, for `showGlCode={false}`. */
const INVOICE_SEMANTICS_WITHOUT_GL: SemanticsConfig = withoutField(invoiceSemantics, 'glCode');

/**
 * ap-prototype parity for the invoice preset: the small-view boundary is the FULL preset's (GL Code and catch weight
 * included), so hiding a column never keeps the table at a width where the full invoice would stack; below it the
 * fields follow the fixed reading-order record.
 */
const INVOICE_BOUNDARY_FLOOR = lineItemGridDefaultFloor(
  buildPlanSpec(normalizeSchema(invoiceSchema), invoiceSemantics),
  {
    present: ['catchweightQuantity'],
    selection: false,
  },
);

function withRecord(base: SemanticsConfig, includeGlCode: boolean): SemanticsConfig {
  return {
    ...base,
    layout: { ...base.layout, boundaryFloor: INVOICE_BOUNDARY_FLOOR, record: invoiceRecordLayout(includeGlCode) },
  };
}

const INVOICE_EDITOR_SEMANTICS = withRecord(invoiceSemantics, true);
const INVOICE_EDITOR_SEMANTICS_WITHOUT_GL = withRecord(INVOICE_SEMANTICS_WITHOUT_GL, false);
const CATCHWEIGHT_ALWAYS: ReadonlyArray<string> = ['catchweightQuantity'];

/** Rows and subtotal for the editor: generic records for a custom schema, the derivation output for the invoice preset. */
function buildEditorRows(
  args: Readonly<{
    invoice: InvoiceLineItemSource;
    state: LineItemReviewState;
    fields: FieldDescriptor[] | undefined;
    columns: ReadonlyArray<ResolvedColumn>;
    semantics: SemanticsConfig | undefined;
    deriveOptions: DeriveOptions | undefined;
    ghostRows: ReadonlyArray<GhostRow>;
  }>,
): { rows: LineItemGridRow[]; subtotal: number | null } {
  const { invoice, state, fields, columns, semantics, deriveOptions, ghostRows } = args;
  if (!fields) return invoiceRows(invoice, state, deriveOptions ?? {}, ghostRows);
  const generic = schemaRows(
    invoice,
    state,
    columns.map((column) => column.id),
    semantics,
  );
  return { rows: generic, subtotal: computeSubtotal(generic as unknown as GenericGridRow[], columns) };
}

/** Applies a host-supplied mismatch check (`rowExtensions.mathMismatch`) in place of the built-in one. */
function withHostMismatch(
  row: LineItemGridRow,
  check: NonNullable<LineItemRowExtensions['mathMismatch']>,
  columns: ReadonlyArray<ResolvedColumn>,
): LineItemGridRow {
  if (row.removed || row.confirmed) return row.mathMismatch ? { ...row, mathMismatch: false } : row;
  const record = row as unknown as Record<string, CellValue>;
  const values = Object.fromEntries(columns.map((column) => [column.id, record[column.id]])) as Record<
    string,
    CellValue
  >;
  const mathMismatch = check({
    rowId: row.rowId,
    lineNumber: row.lineNumber,
    removed: Boolean(row.removed),
    added: Boolean(row.added),
    values,
  });
  return mathMismatch === Boolean(row.mathMismatch) ? row : { ...row, mathMismatch };
}

/** The review callbacks the grid needs, or none when the editor is read-only. */
function useReviewHandlers(
  review: UseLineItemReviewStateReturn | undefined,
  bulkRemove: BulkRemove | undefined,
): Pick<LineItemGridProps, 'onEdit' | 'onRemove' | 'onRestore' | 'onConfirm'> {
  const onEdit = useCallback(
    (rowId: string, fieldId: string, value: string) => review?.editCell(rowId, fieldId as EditableLineItemField, value),
    [review],
  );
  const onRemove = useCallback(
    (rowId: string) => (bulkRemove ? bulkRemove.removeRows([rowId], 'row') : review?.removeRow(rowId)),
    [bulkRemove, review],
  );
  const onRestore = useCallback((rowId: string) => review?.undoRemoveRow(rowId), [review]);
  const onConfirm = useCallback((rowId: string) => review?.confirmRow(rowId), [review]);
  return useMemo(
    () => (review ? { onEdit, onRemove, onRestore, onConfirm } : {}),
    [review, onEdit, onRemove, onRestore, onConfirm],
  );
}

/**
 * Bulk-delete targets and handler. With a host `isZeroLine`, the zero targets are the live lines it accepts, in both
 * modes. Otherwise, invoice preset: live lines whose quantity or extended price is 0; custom schema: live lines whose
 * subtotal-source value is 0.
 */
function useBulkDelete(
  rows: ReadonlyArray<LineItemGridRow>,
  columns: ReadonlyArray<ResolvedColumn>,
  customSchema: boolean,
  bulkRemove: BulkRemove | undefined,
  review: UseLineItemReviewStateReturn | undefined,
  zeroRule: ZeroLineRule,
) {
  const { isZeroLine, zeroLineHint } = zeroRule;
  const targets = useMemo(() => {
    const live = rows.filter((row) => !row.removed);
    if (isZeroLine) {
      return {
        all: live.map((row) => row.rowId),
        zero: live.filter((row) => isZeroLine(row as GenericGridRow)).map((row) => row.rowId),
      };
    }
    const zeroFields = customSchema
      ? columns.filter((column) => column.role === 'subtotalSource').map((column) => column.id)
      : ['quantity', 'extendedPrice'];
    return {
      all: live.map((row) => row.rowId),
      zero: live.filter((row) => zeroFields.some((id) => row[id] === 0)).map((row) => row.rowId),
    };
  }, [rows, columns, customSchema, isZeroLine]);
  const counts = useMemo(() => ({ all: targets.all.length, zero: targets.zero.length }), [targets]);
  const zeroHint = useMemo(() => {
    // A host rule replaces the default, so the default text would describe the wrong rule: show the host's or none.
    if (isZeroLine) return zeroLineHint || undefined;
    if (!customSchema) return 'quantity or extended price of 0';
    const source = columns.find((column) => column.role === 'subtotalSource');
    return source ? `${source.label} of 0` : undefined;
  }, [columns, customSchema, isZeroLine, zeroLineHint]);
  const onBulkDelete = useCallback(
    (kind: LineItemGridBulkDelete) => {
      const ids = targets[kind];
      if (ids.length === 0) return;
      if (bulkRemove) bulkRemove.removeRows(ids, kind);
      else ids.forEach((rowId) => review?.removeRow(rowId));
    },
    [targets, bulkRemove, review],
  );
  return { counts, zeroHint, onBulkDelete };
}

/**
 * Adds a blank line after the optional async persistence resolves. A rejected add leaves no phantom row and sets
 * `addError` until the next attempt.
 */
function useAddLine(review: UseLineItemReviewStateReturn | undefined, onAddLine: LineItemEditorProps['onAddLine']) {
  const inFlight = useRef(false);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const addLine = useCallback(async () => {
    if (inFlight.current || !review) return;
    inFlight.current = true;
    setAdding(true);
    setAddError(null);
    try {
      if (onAddLine) await onAddLine(BLANK_LINE);
      review.addRow(BLANK_LINE);
    } catch {
      // Rejected add: no phantom row, and the reviewer is told the line was not added.
      setAddError(ADD_LINE_ERROR);
    } finally {
      inFlight.current = false;
      setAdding(false);
    }
  }, [onAddLine, review]);
  return { adding, addError, addLine };
}

/** The editor's heading row with the items subtotal. */
function EditorHeader({
  heading,
  showSubtotal,
  subtotal,
  formatCurrency,
}: Readonly<{
  heading: string;
  showSubtotal: boolean;
  subtotal: number | null;
  formatCurrency: (value: number) => string;
}>) {
  const unavailable = subtotal == null;
  return (
    <div className="lp-line-item-editor__header">
      <h2 className="lp-line-item-editor__heading">{heading}</h2>
      {showSubtotal && (
        <span
          className={`lp-line-item-editor__subtotal${unavailable ? ' lp-line-item-editor__subtotal--na' : ''}`}
          data-testid="lp-line-item-editor-subtotal"
        >
          {unavailable ? 'N/A' : formatCurrency(subtotal)}
        </span>
      )}
    </div>
  );
}

/** Rows of a custom schema: generic records with session edits, removals and confirmations overlaid. */
function schemaRows(
  invoice: InvoiceLineItemSource,
  state: LineItemReviewState,
  fieldIds: ReadonlyArray<string>,
  semantics: SemanticsConfig | undefined,
): LineItemGridRow[] {
  const source = (invoice.lineItems ?? []) as unknown as ReadonlyArray<Record<string, unknown>>;
  return source.map((record, index) => {
    const rowId =
      typeof record.rowId === 'string' || typeof record.rowId === 'number' ? String(record.rowId) : `row-${index}`;
    const row: GenericGridRow = {
      rowId,
      lineNumber: typeof record.lineNumber === 'number' ? record.lineNumber : index + 1,
      removed: Boolean(record.removed) || state.removedRows.has(rowId),
      added: Boolean(record.added),
    };
    for (const id of fieldIds) {
      const edited = state.edits.get(`${rowId}:${id}`);
      const original = record[id];
      row[id] = cellValue(edited, original);
    }
    return {
      ...row,
      mathMismatch: semantics?.derivedCheck ? hasDerivedMismatch(row, semantics.derivedCheck) : false,
      confirmed: state.confirmedRows.has(rowId),
    } as LineItemGridRow;
  });
}

/**
 * The line-item review component. See the file header for behavior.
 *
 * @since 0.2.32
 */
export const LineItemEditor: React.FC<LineItemEditorProps> = ({
  invoice,
  review,
  deriveOptions,
  uomOptions,
  glCodeOptions,
  ghostRows = EMPTY_GHOST_ROWS,
  bulkRemove,
  onAddLine,
  heading = 'Line items',
  formatCurrency = defaultCurrency,
  showGlCode = true,
  allowAddLine = true,
  fields,
  semantics,
  showHeader = true,
  showSubtotal = true,
  columnMenu = true,
  rowExtensions,
  showCatchweight = false,
  confidenceMarks,
  isZeroLine,
  zeroLineHint,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  useInjectStyles(rootRef, STYLE_ID, EDITOR_CSS);
  const reviewMode = Boolean(review);
  const state = review?.state ?? EMPTY_REVIEW_STATE_SNAPSHOT;

  // The invoice preset can drop GL; a custom schema is rendered as given.
  const gridFields = useMemo(() => {
    if (fields) return fields;
    return showGlCode ? invoiceSchema : INVOICE_FIELDS_WITHOUT_GL;
  }, [fields, showGlCode]);
  const gridSemantics = useMemo(() => {
    if (fields) return semantics;
    return showGlCode ? INVOICE_EDITOR_SEMANTICS : INVOICE_EDITOR_SEMANTICS_WITHOUT_GL;
  }, [fields, semantics, showGlCode]);
  const columns = useMemo(() => normalizeSchema(gridFields), [gridFields]);
  const { rows: builtRows, subtotal } = useMemo(
    () => buildEditorRows({ invoice, state, fields, columns, semantics, deriveOptions, ghostRows }),
    [invoice, state, fields, columns, semantics, deriveOptions, ghostRows],
  );
  const hostMismatch = rowExtensions?.mathMismatch;
  const rows = useMemo(() => {
    const checked = hostMismatch ? builtRows.map((row) => withHostMismatch(row, hostMismatch, columns)) : builtRows;
    if (!confidenceMarks) return checked;
    return checked.map((row) =>
      confidenceMarks[row.rowId] ? { ...row, confidenceMarks: confidenceMarks[row.rowId] } : row,
    );
  }, [builtRows, hostMismatch, columns, confidenceMarks]);
  const selectOptions = useMemo(
    () => ({
      ...(uomOptions && { uom: toSelectOptions(uomOptions)! }),
      ...(glCodeOptions && { glCode: toSelectOptions(glCodeOptions)! }),
    }),
    [uomOptions, glCodeOptions],
  );

  const handlers = useReviewHandlers(review, bulkRemove);
  const bulk = useBulkDelete(rows, columns, fields !== undefined, bulkRemove, review, {
    isZeroLine,
    zeroLineHint,
  } as ZeroLineRule);
  const { adding, addError, addLine } = useAddLine(review, onAddLine);

  // Adding a line needs the invoice-shaped added row, so it is offered for the invoice preset only.
  const canAdd = reviewMode && allowAddLine && !fields;
  const addLineAction = canAdd ? () => void addLine() : undefined;
  const bulkDeleteAction = reviewMode && allowAddLine ? bulk.onBulkDelete : undefined;

  return (
    <div ref={rootRef} className="lp-line-item-editor" data-testid="lp-line-item-editor">
      {showHeader && (
        <EditorHeader
          heading={heading}
          showSubtotal={showSubtotal}
          subtotal={subtotal}
          formatCurrency={formatCurrency}
        />
      )}
      {rows.length === 0 ? (
        <ItemsEmptyState onAddLine={addLineAction} addLineLabel="Add a line" />
      ) : (
        <LineItemGrid
          rows={rows}
          fields={gridFields}
          semantics={gridSemantics}
          ariaLabel={heading}
          editable={reviewMode}
          selectOptions={selectOptions}
          {...handlers}
          onAddLine={addLineAction}
          onBulkDelete={bulkDeleteAction}
          bulkDeleteCounts={bulk.counts}
          zeroLineHint={bulk.zeroHint}
          adding={adding}
          columnMenu={columnMenu}
          rowExtensions={rowExtensions}
          alwaysPresent={!fields && showCatchweight ? CATCHWEIGHT_ALWAYS : undefined}
        />
      )}
      {addError && (
        <p className="lp-line-item-editor__error" role="alert">
          {addError}
        </p>
      )}
    </div>
  );
};
LineItemEditor.displayName = 'LPLineItemEditor';
