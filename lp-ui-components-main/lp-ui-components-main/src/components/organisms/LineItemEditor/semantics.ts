/**
 * Pure, schema-driven domain semantics for the grid: subtotal, derived
 * arithmetic check, OCR confidence flagging, stacked grouping, and merged cells.
 *
 * This is the SINGLE implementation of these behaviors. The invoice derivation
 * (`lineItemReview.ts`) delegates to it, so the invoice and any other platform
 * share one definition. Every function is pure and DOM-free (unit- and
 * property-testable). All behaviors are opt-in: with no `subtotalSource` field,
 * no `derivedCheck`, and no `confidence` fields/data, the grid is a plain table.
 *
 * @since 0.4.0
 */
import type {
  CellConfidence,
  CellValue,
  Confidence,
  DerivedCheck,
  GenericGridRow,
  ResolvedColumn,
} from './schema';

/** Default penny tolerance for the derived check. */
const DEFAULT_TOLERANCE = 0.01;

/** Read a numeric cell value as a number, or null when absent/non-numeric. */
function numericValue(row: GenericGridRow, fieldId: string): number | null {
  const v = row[fieldId] as CellValue | undefined;
  return typeof v === 'number' ? v : null;
}

/**
 * M1 — Sum the single `role: 'subtotalSource'` field across non-removed rows.
 * Returns `null` when no such field exists, there are no live rows, or any live
 * row's value is missing. Generalizes the invoice `computeItemsSubtotal`.
 */
export function computeSubtotal(
  rows: ReadonlyArray<GenericGridRow>,
  columns: ReadonlyArray<ResolvedColumn>,
): number | null {
  const source = columns.find((c) => c.role === 'subtotalSource');
  if (!source) return null;

  let subtotal = 0;
  let live = 0;
  let computable = true;
  for (const row of rows) {
    if (row.removed) continue;
    live++;
    const v = numericValue(row, source.id);
    if (v == null) computable = false;
    else subtotal += v;
  }
  return live > 0 && computable ? subtotal : null;
}

/**
 * M2 — Resolve a derived-check factor to a number or null. A string reads that
 * field; an array returns the first non-null field value (preserves the invoice
 * `catchweightQuantity ?? quantity` nuance).
 */
export function resolveFactor(
  row: GenericGridRow,
  factor: string | string[],
): number | null {
  if (typeof factor === 'string') return numericValue(row, factor);
  for (const id of factor) {
    const v = numericValue(row, id);
    if (v != null) return v;
  }
  return null;
}

/**
 * M3 — True when a row's factor product disagrees with its `equals` field beyond
 * tolerance. Inconclusive (returns false) when any factor or the equals value is
 * null. `added` rows never mismatch. Generalizes `hasMathMismatch`.
 */
export function hasDerivedMismatch(
  row: GenericGridRow,
  check: DerivedCheck,
): boolean {
  if (row.added) return false;
  let product = 1;
  for (const factor of check.factors) {
    const v = resolveFactor(row, factor);
    if (v == null) return false; // inconclusive → no flag
    product *= v;
  }
  const equals = numericValue(row, check.equals);
  if (equals == null) return false;
  const tolerance = check.tolerance ?? DEFAULT_TOLERANCE;
  return Math.abs(product - equals) > tolerance;
}

/** Worst-of two confidence tiers (`low` beats `medium` beats `high`). */
function worseTier(a: Confidence | undefined, b: Confidence): Confidence {
  if (a === 'low' || b === 'low') return 'low';
  if (a === 'medium' || b === 'medium') return 'medium';
  return a ?? b;
}

/** Result of {@link collectFlags}: flagged cells and the per-row rollup tier. */
export interface FlagResult {
  /** Flagged cell keys `"rowId:fieldId"`. */
  flaggedCells: Set<string>;
  /** Worst flagged tier per rowId. */
  rowRollup: Map<string, Confidence>;
}

/**
 * M4 — Flag low/medium unverified cells on `confidence: true` fields across live,
 * unconfirmed rows. Generalizes `collectRowFlags` + `REVIEWABLE_FIELDS`.
 */
export function collectFlags(
  rows: ReadonlyArray<GenericGridRow>,
  columns: ReadonlyArray<ResolvedColumn>,
  confidence: CellConfidence | undefined,
  confirmedRows: ReadonlySet<string>,
  verifiedCells: ReadonlySet<string>,
): FlagResult {
  const flaggedCells = new Set<string>();
  const rowRollup = new Map<string, Confidence>();
  if (!confidence) return { flaggedCells, rowRollup };

  const confidenceFields = columns.filter((c) => c.confidence);
  for (const row of rows) {
    if (row.removed || confirmedRows.has(row.rowId)) continue;
    const rowConf = confidence[row.rowId];
    if (!rowConf) continue;
    for (const col of confidenceFields) {
      const tier = rowConf[col.id];
      if (tier !== 'low' && tier !== 'medium') continue;
      const key = `${row.rowId}:${col.id}`;
      if (verifiedCells.has(key)) continue;
      flaggedCells.add(key);
      rowRollup.set(row.rowId, worseTier(rowRollup.get(row.rowId), tier));
    }
  }
  return { flaggedCells, rowRollup };
}

/**
 * M5 — Whether a row shows the attention marker: it has a live flag (M4) OR a
 * derived mismatch (M3), and is not confirmed/removed. Generalizes the invoice
 * `FlagMark` condition.
 */
export function rowNeedsAttention(
  row: GenericGridRow,
  opts: {
    hasFlag: boolean;
    check?: DerivedCheck;
    confirmed?: boolean;
  },
): boolean {
  if (row.removed || opts.confirmed) return false;
  if (opts.hasFlag) return true;
  return opts.check ? hasDerivedMismatch(row, opts.check) : false;
}

/**
 * M6 — Resolve stacked chip groups: the supplied `stackGroups` (validated against
 * known field ids), else one group per field in schema order.
 *
 * @throws Error when a group references a field id not in the schema.
 */
export function resolveStackGroups(
  columns: ReadonlyArray<ResolvedColumn>,
  stackGroups?: string[][],
): string[][] {
  if (!stackGroups) return columns.map((c) => [c.id]);
  const known = new Set(columns.map((c) => c.id));
  for (const group of stackGroups) {
    for (const id of group) {
      if (!known.has(id)) {
        throw new Error(`DataEntryGrid: stackGroups references unknown field id "${id}".`);
      }
    }
  }
  return stackGroups;
}

/**
 * M7 — Resolve merged cell groups (field-id pairs merged at tight rungs). Empty
 * when none configured.
 *
 * @throws Error when a merge references a field id not in the schema.
 */
export function resolveMerges(
  columns: ReadonlyArray<ResolvedColumn>,
  mergeFields?: string[][],
): string[][] {
  if (!mergeFields) return [];
  const known = new Set(columns.map((c) => c.id));
  for (const group of mergeFields) {
    for (const id of group) {
      if (!known.has(id)) {
        throw new Error(`DataEntryGrid: mergeFields references unknown field id "${id}".`);
      }
    }
  }
  return mergeFields;
}
