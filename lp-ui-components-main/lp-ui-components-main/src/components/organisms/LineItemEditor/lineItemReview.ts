/**
 * Pure derivation engine for the Line-Item Editor.
 *
 * Overlays {@link LineItemReviewState} (session edits/confirms/removals/adds)
 * onto an {@link InvoiceLineItemSource} to produce the {@link ReviewLineItem}
 * rows the table renders, plus flag, rollup, math-mismatch, and subtotal data.
 *
 * This module is intentionally free of React. Every function is pure: given the
 * same invoice, state, and options it returns structurally-equal output.
 *
 * @since 0.3.0
 */
import {
  GL_CODE_SENTINEL,
  REVIEWABLE_FIELDS,
  type AddedLineItem,
  type DeriveOptions,
  type EditableLineItemField,
  type InvoiceLineItemSource,
  type LineItemDerivation,
  type LineItemFieldId,
  type LineItemPatch,
  type LineItemReviewState,
  type OcrConfidence,
  type OcrLineItemGroup,
  type ReviewLineItem,
  type StructuredLineItem,
} from './types';

import { normalizeSchema, type GenericGridRow, type ResolvedColumn } from './schema';
import { invoiceSchema, invoiceSemantics } from './invoiceSchema';
import { computeSubtotal, hasDerivedMismatch } from './semantics';

// Re-export the value constants that logically belong to the engine's surface.
export { GL_CODE_SENTINEL, REVIEWABLE_FIELDS } from './types';

/**
 * The invoice columns resolved once, used to drive the shared semantics helpers
 * (subtotal, derived check). This is the SAME schema the grid renders from, so
 * the derivation and the UI agree on which field is the subtotal source and how
 * the arithmetic check is configured.
 */
const INVOICE_COLUMNS: ResolvedColumn[] = normalizeSchema(invoiceSchema);

/** Numeric fields that take money/quantity parsing during overlay. */
const NUMERIC_FIELDS: ReadonlyArray<LineItemFieldId> = [
  'quantity',
  'catchweightQuantity',
  'unitPrice',
  'extendedPrice',
];

/**
 * The key used to address a single cell in {@link LineItemReviewState} maps/sets.
 * @since 0.3.0
 */
export function cellKey(rowId: string, field: EditableLineItemField): string {
  return `${rowId}:${field}`;
}

/**
 * The canonical empty session state. Shared frozen identity so an un-touched
 * reducer never allocates.
 * @since 0.3.0
 */
export const EMPTY_REVIEW_STATE: LineItemReviewState = Object.freeze({
  confirmedRows: new Set<string>(),
  verifiedCells: new Set<string>(),
  edits: new Map<string, string>(),
  removedRows: new Set<string>(),
  addedRows: [] as ReadonlyArray<AddedLineItem>,
});

/**
 * Parse a numeric cell string. Blank/whitespace parses to `null` (never `0` —
 * JS `Number("") === 0` is explicitly guarded). Handles thousands grouping and
 * accounting-style negatives written as parentheses, e.g. `(1,234.50)`.
 *
 * @returns the parsed number, or `null` for blank; `undefined` when the string
 * is non-blank but unparseable (so callers can DROP the edit).
 * @since 0.3.0
 */
export function parseMoney(raw: string): number | null | undefined {
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (trimmed === '') return null;

  // Accounting negative: wrapped in parentheses.
  const isAccountingNegative = /^\(.*\)$/.test(trimmed);
  let body = isAccountingNegative ? trimmed.slice(1, -1) : trimmed;

  // Strip currency symbols and grouping separators (commas, spaces).
  body = body.replace(/[,\s$]/g, '');

  if (body === '' || body === '-' || body === '.') return undefined;
  // Allow a single leading sign, digits, and one decimal point. The two
  // alternatives are disjoint (one starts with a digit, the other with '.'),
  // so there is no ambiguous overlap between quantifiers and therefore no
  // super-linear backtracking on non-matching input.
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(body)) return undefined;

  const value = Number(body);
  if (!Number.isFinite(value)) return undefined;
  return isAccountingNegative ? -Math.abs(value) : value;
}

/**
 * Resolve a raw string value for a numeric field, applying the drop/null rules.
 * - Unparseable → DROP the edit and keep the prior value.
 * - Blank → `null` (every numeric field accepts an explicit blank → null).
 */
function resolveNumericEdit(raw: string, prior: number | null): number | null {
  const parsed = parseMoney(raw);
  if (parsed === undefined) return prior;
  return parsed; // null (blank) or a finite number.
}

/** Build the base ReviewLineItem list from the invoice, before overlay. */
function buildBaseRows(
  invoice: InvoiceLineItemSource,
  options: DeriveOptions,
): ReviewLineItem[] {
  const structured = invoice.lineItems ?? [];
  const ocr = invoice.ocrGroups ?? [];

  // Rule 1: structured line items are the display rows.
  if (structured.length > 0) {
    return structured.map((item) => structuredToRow(item, ocr));
  }

  // Rule 3 (pinned): structuredOnly means deleted structured rows must not
  // resurrect from OCR. Render empty.
  if (options.structuredOnly) {
    return [];
  }

  // Rule 2: each OCR group IS a display row.
  if (ocr.length > 0) {
    return ocr.map((group, index) => ocrGroupToRow(group, index));
  }

  // Else: never synthesize rows.
  return [];
}

/** Join an OCR group's confidence marks onto a structured row BY LINE NUMBER. */
function structuredToRow(
  item: StructuredLineItem,
  ocr: ReadonlyArray<OcrLineItemGroup>,
): ReviewLineItem {
  // Join by line number (lineNumber-1 index), NOT by array position, so
  // deleting a row cannot slide later rows' marks.
  const ocrIdx = item.lineNumber - 1;
  const group = ocrIdx >= 0 && ocrIdx < ocr.length ? ocr[ocrIdx] : undefined;
  const itemName = item.itemName ?? '';

  return {
    rowId: item.rowId,
    lineNumber: item.lineNumber,
    itemName,
    itemNumber: item.itemNumber ?? '',
    // Description authority is itemName (mirror rule).
    description: itemName,
    uom: item.uom ?? '',
    quantity: item.quantity ?? null,
    catchweightQuantity: item.catchweightQuantity ?? null,
    unitPrice: item.unitPrice ?? null,
    extendedPrice: item.extendedPrice ?? null,
    glCode: item.glCode ?? GL_CODE_SENTINEL,
    added: false,
    removed: false,
    cellConfidence: group?.confidence ? { ...group.confidence } : {},
    ocrIndex: group ? ocrIdx : null,
  };
}

/** Turn an OCR group into a display row, parsing every value from strings. */
function ocrGroupToRow(group: OcrLineItemGroup, index: number): ReviewLineItem {
  const parse = (raw?: string): number | null => {
    const v = parseMoney(raw ?? '');
    return v === undefined ? null : v;
  };
  const itemName = group.itemName ?? '';
  return {
    rowId: `ocr:${index}`,
    lineNumber: index + 1,
    itemName,
    itemNumber: group.itemNumber ?? '',
    description: itemName,
    uom: group.uom ?? '',
    quantity: parse(group.quantity),
    catchweightQuantity: parse(group.catchweightQuantity),
    unitPrice: parse(group.unitPrice),
    extendedPrice: parse(group.extendedPrice),
    // OCR never extracts GL.
    glCode: GL_CODE_SENTINEL,
    added: false,
    removed: false,
    cellConfidence: group.confidence ? { ...group.confidence } : {},
    ocrIndex: index,
  };
}

/** Apply a single raw edit to a row, respecting parse/drop/null + mirror rules. */
function applyEditToRow(row: ReviewLineItem, field: EditableLineItemField, raw: string): void {
  if (field === 'glCode') {
    row.glCode = raw;
    return;
  }
  if ((NUMERIC_FIELDS as ReadonlyArray<string>).includes(field)) {
    const numField = field as LineItemFieldId;
    row[numField as 'quantity'] = resolveNumericEdit(raw, row[numField as 'quantity']);
    return;
  }
  // String extraction fields.
  if (field === 'itemName') {
    row.itemName = raw;
    // Mirror rule: editing itemName mirrors into description.
    row.description = raw;
    return;
  }
  if (field === 'itemNumber') {
    row.itemNumber = raw;
    return;
  }
  if (field === 'uom') {
    row.uom = raw;
  }
}

/** Convert an AddedLineItem to a ReviewLineItem (no marks, calculated extension). */
function addedToRow(added: AddedLineItem): ReviewLineItem {
  return {
    rowId: added.rowId,
    // lineNumber for added rows is assigned later, once appended.
    lineNumber: 0,
    itemName: added.description,
    itemNumber: added.itemNumber,
    description: added.description,
    uom: added.uom,
    quantity: added.quantity,
    catchweightQuantity: null,
    unitPrice: added.unitPrice,
    // Added rows use calculated extension (qty × price) so they never mismatch.
    extendedPrice: computeExpectedExtension(added.quantity, null, added.unitPrice),
    glCode: added.glCode,
    added: true,
    removed: false,
    cellConfidence: {},
    ocrIndex: null,
  };
}

/**
 * Expected extended price = (catchweightQuantity ?? quantity) × unitPrice.
 * Returns `null` when a required input is missing.
 * @since 0.3.0
 */
export function computeExpectedExtension(
  quantity: number | null,
  catchweightQuantity: number | null,
  unitPrice: number | null,
): number | null {
  const qty = catchweightQuantity ?? quantity;
  if (qty == null || unitPrice == null) return null;
  return qty * unitPrice;
}

/** Worst-of two confidence tiers: `low` beats `medium` beats `high`. */
function worseTier(a: OcrConfidence | undefined, b: OcrConfidence): OcrConfidence {
  if (a === 'low' || b === 'low') return 'low';
  if (a === 'medium' || b === 'medium') return 'medium';
  return a ?? b;
}

/**
 * Derive the full set of table rows and metadata by overlaying session state
 * onto the invoice.
 *
 * Overlay order (precise):
 * 1. Build base rows from the invoice (structured → OCR → empty).
 * 2. Apply `edits` (numeric parsed/dropped/nulled; mirror itemName→description).
 * 3. Mark `removedRows` — removed rows STAY in the list for strikethrough but
 *    are excluded from flags/math/count/subtotal.
 * 4. Append `addedRows` as rows with `added:true` and no marks; added rows also
 *    receive edits and use calculated extension.
 *
 * @since 0.3.0
 */
export function deriveLineItemReview(
  invoice: InvoiceLineItemSource,
  state: LineItemReviewState,
  options: DeriveOptions = {},
): LineItemDerivation {
  const rows = buildBaseRows(invoice, options);

  // Step 4a: append added rows (they also receive edits below).
  for (const added of state.addedRows) {
    rows.push(addedToRow(added));
  }

  // Step 2 + 4: apply edits to every row (base and added).
  for (const row of rows) {
    applyEditsToRow(row, state);
  }

  // Step 3: mark removed rows (they stay in the list for strikethrough).
  for (const row of rows) {
    if (state.removedRows.has(row.rowId)) {
      row.removed = true;
    }
  }

  assignLineNumbers(rows);

  return computeDerivedMetadata(rows, state);
}

/**
 * Apply every session edit for a single row (Step 2 + 4). Added rows keep their
 * calculated extension unless an edit explicitly overrode it.
 */
function applyEditsToRow(row: ReviewLineItem, state: LineItemReviewState): void {
  for (const field of ALL_EDITABLE_FIELDS) {
    const edit = state.edits.get(cellKey(row.rowId, field));
    if (edit !== undefined) {
      applyEditToRow(row, field, edit);
    }
  }

  if (row.added && state.edits.get(cellKey(row.rowId, 'extendedPrice')) === undefined) {
    row.extendedPrice = computeExpectedExtension(
      row.quantity,
      row.catchweightQuantity,
      row.unitPrice,
    );
  }
}

/** Assign sequential line numbers to appended (added) rows after structured rows. */
function assignLineNumbers(rows: ReviewLineItem[]): void {
  let maxLine = 0;
  for (const row of rows) {
    if (!row.added) maxLine = Math.max(maxLine, row.lineNumber);
  }
  for (const row of rows) {
    if (row.added) row.lineNumber = ++maxLine;
  }
}

/** All editable fields, used to scan edits per row. */
const ALL_EDITABLE_FIELDS: ReadonlyArray<EditableLineItemField> = [
  ...REVIEWABLE_FIELDS,
  'glCode',
];

/** Compute flags, rollups, math mismatches, count, and subtotal over final rows. */
function computeDerivedMetadata(
  rows: ReviewLineItem[],
  state: LineItemReviewState,
): LineItemDerivation {
  const flaggedCells = new Set<string>();
  const rowRollup = new Map<string, OcrConfidence>();
  const mathMismatchRows = new Set<string>();

  for (const row of rows) {
    // Removed and confirmed rows contribute no flags/math.
    if (row.removed || state.confirmedRows.has(row.rowId)) continue;
    collectRowFlags(row, state, flaggedCells, rowRollup);
    if (hasMathMismatch(row)) {
      mathMismatchRows.add(row.rowId);
    }
  }

  // flaggedRowCount: rows with any live flag (cell rollup OR math mismatch).
  const flaggedRowIds = new Set<string>([...rowRollup.keys(), ...mathMismatchRows]);

  return {
    rows,
    flaggedCells,
    rowRollup,
    mathMismatchRows,
    flaggedRowCount: flaggedRowIds.size,
    itemsSubtotal: computeItemsSubtotal(rows),
  };
}

/**
 * Flag a row's reviewable cells: a cell is flagged when its confidence is
 * low/medium AND it has not been verified. Mutates `flaggedCells`/`rowRollup`.
 */
function collectRowFlags(
  row: ReviewLineItem,
  state: LineItemReviewState,
  flaggedCells: Set<string>,
  rowRollup: Map<string, OcrConfidence>,
): void {
  for (const field of REVIEWABLE_FIELDS) {
    const tier = row.cellConfidence[field];
    if (tier !== 'low' && tier !== 'medium') continue;
    if (state.verifiedCells.has(cellKey(row.rowId, field))) continue;
    flaggedCells.add(cellKey(row.rowId, field));
    rowRollup.set(row.rowId, worseTier(rowRollup.get(row.rowId), tier));
  }
}

/**
 * True when a row's stated extended price disagrees with the calculated one by
 * more than a penny. Added rows never mismatch.
 *
 * Delegates to the shared, schema-driven {@link hasDerivedMismatch} using the
 * invoice `derivedCheck` (`(catchweightQuantity ?? quantity) × unitPrice` vs
 * `extendedPrice`, 1¢ tolerance) so the invoice and generic grids share one
 * implementation.
 */
function hasMathMismatch(row: ReviewLineItem): boolean {
  return hasDerivedMismatch(row as unknown as GenericGridRow, invoiceSemantics.derivedCheck!);
}

/**
 * Sum of live (non-removed) rows' extended prices. Null when there are no live
 * rows, or when any live row's extended price can't be determined.
 *
 * Delegates to the shared {@link computeSubtotal}, which sums the field tagged
 * `role: 'subtotalSource'` (the invoice schema tags `extendedPrice`).
 */
function computeItemsSubtotal(rows: ReviewLineItem[]): number | null {
  return computeSubtotal(rows as unknown as GenericGridRow[], INVOICE_COLUMNS);
}

/**
 * Build a server-write patch for a single cell edit.
 *
 * - Numeric fields parse with the null guard (blank/unparseable → the raw is
 *   still mirrored into the patch as `null` for blanks; unparseable is dropped).
 * - `itemName` mirrors into `description` (both written together).
 *
 * @since 0.3.0
 */
export function lineItemPatchForEdit(
  field: EditableLineItemField,
  value: string,
): LineItemPatch {
  if (field === 'glCode') {
    return { glCode: value };
  }
  if ((NUMERIC_FIELDS as ReadonlyArray<string>).includes(field)) {
    const parsed = parseMoney(value);
    if (parsed === undefined) {
      // Unparseable: nothing to write.
      return {};
    }
    return { [field]: parsed } as LineItemPatch;
  }
  if (field === 'itemName') {
    // Mirror into description.
    return { itemName: value, description: value };
  }
  return { [field]: value } as LineItemPatch;
}

/**
 * Build a server-write patch for a newly-added row.
 *
 * - Numeric fields parse with the null guard.
 * - `description` is the itemName authority and is always present.
 * - Empty optional strings are omitted.
 *
 * @since 0.3.0
 */
export function lineItemPatchForAdd(row: Omit<AddedLineItem, 'rowId'>): LineItemPatch {
  const patch: LineItemPatch = {};

  // Description authority: always write both itemName and description.
  patch.itemName = row.description;
  patch.description = row.description;

  if (row.itemNumber.trim() !== '') patch.itemNumber = row.itemNumber;
  if (row.uom.trim() !== '') patch.uom = row.uom;
  if (row.glCode.trim() !== '' && row.glCode !== GL_CODE_SENTINEL) {
    patch.glCode = row.glCode;
  }

  patch.quantity = row.quantity;
  patch.unitPrice = row.unitPrice;
  // Added rows use calculated extension.
  patch.extendedPrice = computeExpectedExtension(row.quantity, null, row.unitPrice);

  return patch;
}
