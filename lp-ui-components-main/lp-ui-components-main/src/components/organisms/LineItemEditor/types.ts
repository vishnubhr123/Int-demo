/**
 * Domain and session types for the Line-Item Editor set.
 *
 * The editor renders an invoice's line items as an inline-editable review table
 * with per-cell OCR confidence flags, math-mismatch detection, row confirm,
 * soft-remove/undo, bulk remove, and add-line.
 *
 * Two layers are kept strictly separate:
 * - Session review state ({@link LineItemReviewState}) — copy-on-write, no persistence.
 * - A pure derivation function that overlays session state onto the invoice's
 *   line items to produce the {@link ReviewLineItem} rows the table renders.
 *
 * @see ./lineItemReview.ts
 * @since 0.3.0
 */

/**
 * Extraction field ids that carry OCR confidence and can be flagged.
 *
 * Note that `glCode` is intentionally absent: GL code is never extracted by OCR
 * and therefore never carries confidence and is never flagged.
 *
 * @since 0.3.0
 */
export type LineItemFieldId =
  | 'itemName'
  | 'itemNumber'
  | 'uom'
  | 'quantity'
  | 'catchweightQuantity'
  | 'unitPrice'
  | 'extendedPrice';

/**
 * The full editable vocabulary: every extraction field plus `glCode`.
 * `glCode` is editable but has no confidence and is never flagged.
 *
 * @since 0.3.0
 */
export type EditableLineItemField = LineItemFieldId | 'glCode';

/**
 * OCR confidence tier for a single extracted cell.
 * `low` is worst, `high` is best. `low` beats `medium` when rolling up a row.
 *
 * @since 0.3.0
 */
export type OcrConfidence = 'low' | 'medium' | 'high';

/**
 * A single display row produced by the derivation engine. The UI reads
 * everything it needs off this object; renderers stay pure.
 *
 * @since 0.3.0
 */
export interface ReviewLineItem {
  /** Stable row identity. Structured rows reuse the source id; OCR rows are `"ocr:" + index`. */
  rowId: string;
  /** 1-based line number as it appears on the document. */
  lineNumber: number;
  itemName: string;
  itemNumber: string;
  /** Description column authority is `itemName` — this mirrors it. */
  description: string;
  uom: string;
  quantity: number | null;
  catchweightQuantity: number | null;
  unitPrice: number | null;
  extendedPrice: number | null;
  glCode: string;
  /** True when the row was appended by the reviewer (no OCR marks, calculated extension). */
  added: boolean;
  /** True when the row was soft-removed; stays in the list for strikethrough. */
  removed: boolean;
  /** Per-field OCR confidence. Absent fields have no mark. */
  cellConfidence: Partial<Record<LineItemFieldId, OcrConfidence>>;
  /** Index into the raw OCR groups backing this row's marks; `null` when none. */
  ocrIndex: number | null;
}

/**
 * A reviewer-added line item held in session state.
 *
 * @since 0.3.0
 */
export interface AddedLineItem {
  rowId: string;
  itemNumber: string;
  description: string;
  quantity: number | null;
  uom: string;
  unitPrice: number | null;
  extendedPrice: number | null;
  glCode: string;
}

/**
 * Immutable session review state. Every reducer action returns a new identity.
 *
 * @since 0.3.0
 */
export interface LineItemReviewState {
  /** Row ids the reviewer has confirmed (quiets every cell + math flag on the row). */
  confirmedRows: ReadonlySet<string>;
  /** Individually verified cells, keyed by {@link cellKey}. */
  verifiedCells: ReadonlySet<string>;
  /** Raw string edits, keyed by {@link cellKey} → raw input string. */
  edits: ReadonlyMap<string, string>;
  /** Soft-removed row ids. */
  removedRows: ReadonlySet<string>;
  /** Reviewer-added rows, in insertion order. */
  addedRows: ReadonlyArray<AddedLineItem>;
}

/**
 * Raw OCR group backing a structured row's confidence marks, or standing in as
 * a display row when there are no structured line items.
 *
 * @since 0.3.0
 */
export interface OcrLineItemGroup {
  itemName?: string;
  itemNumber?: string;
  description?: string;
  uom?: string;
  quantity?: string;
  catchweightQuantity?: string;
  unitPrice?: string;
  extendedPrice?: string;
  /** Per-field OCR confidence for this group. */
  confidence?: Partial<Record<LineItemFieldId, OcrConfidence>>;
}

/**
 * A structured line item on the invoice. Values are already typed (not strings).
 *
 * @since 0.3.0
 */
export interface StructuredLineItem {
  rowId: string;
  lineNumber: number;
  itemName?: string;
  itemNumber?: string;
  description?: string;
  uom?: string;
  quantity?: number | null;
  catchweightQuantity?: number | null;
  unitPrice?: number | null;
  extendedPrice?: number | null;
  glCode?: string;
}

/**
 * The invoice shape the derivation engine reads.
 *
 * @since 0.3.0
 */
export interface InvoiceLineItemSource {
  /** Structured line items, when the invoice has them. */
  lineItems?: ReadonlyArray<StructuredLineItem>;
  /** Raw OCR groups. Used to join marks onto structured rows, or as rows themselves. */
  ocrGroups?: ReadonlyArray<OcrLineItemGroup>;
}

/**
 * Options controlling derivation.
 *
 * @since 0.3.0
 */
export interface DeriveOptions {
  /**
   * Pins the empty-rows rule when `lineItems` becomes empty (all deleted) so
   * deleted rows do not resurrect from OCR groups.
   */
  structuredOnly?: boolean;
}

/**
 * Worst-tier-per-row rollup and derived flag/math collections.
 *
 * @since 0.3.0
 */
export interface LineItemDerivation {
  /** Display rows in order (removed rows remain for strikethrough). */
  rows: ReviewLineItem[];
  /** Flagged cell keys ({@link cellKey}). */
  flaggedCells: ReadonlySet<string>;
  /** Worst confidence tier per row id (`low` beats `medium`); only rows with a flag appear. */
  rowRollup: ReadonlyMap<string, OcrConfidence>;
  /** Row ids whose qty×price does not match the extended price. */
  mathMismatchRows: ReadonlySet<string>;
  /** Count of rows carrying any live flag (cell rollup OR math mismatch). */
  flaggedRowCount: number;
  /** Sum of live rows' extended prices + added rows; `null` when it can't be computed. */
  itemsSubtotal: number | null;
}

/**
 * A server-write patch produced by the patch builders. Only the fields that
 * changed are present; `itemName`/`description` are mirrored together.
 *
 * @since 0.3.0
 */
export type LineItemPatch = Partial<
  Record<EditableLineItemField | 'description', string | number | null>
>;

/** The `—` sentinel used for a GL code OCR never extracts. */
export const GL_CODE_SENTINEL = '\u2014';

/** The set of extraction fields that carry confidence and can be flagged. */
export const REVIEWABLE_FIELDS: ReadonlyArray<LineItemFieldId> = [
  'itemName',
  'itemNumber',
  'uom',
  'quantity',
  'catchweightQuantity',
  'unitPrice',
  'extendedPrice',
];
