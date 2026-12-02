/**
 * Generic, schema-driven grid layer for the Line-Item Editor.
 *
 * This file makes the editor's fields DYNAMIC: instead of the grid hardcoding
 * invoice field names, a consumer (or the built-in invoice preset in
 * `invoiceSchema.ts`) supplies a {@link FieldDescriptor} array describing every
 * column. The grid, layout solver, and emptiness logic all read from the
 * normalized schema, so the same component serves any platform's line-item shape
 * (different fields / labels / values) without code changes.
 *
 * The existing invoice behavior is preserved by feeding the invoice preset as
 * the default schema (see `invoiceSchema.ts` and `grid/LineItemGrid.tsx`). `role`,
 * `validate`, `format`, and `confidence` are declared here but consumed by the
 * domain-semantics work (Unit 2).
 *
 * @since 0.4.0
 */
import type { SelectOption } from '../../atoms/SingleSelect';

/** A cell's data kind. Drives alignment, input mode, and the emptiness rule. */
export type FieldKind = 'text' | 'number';

/** Cell/header horizontal alignment. */
export type FieldAlign = 'left' | 'right';

/**
 * Semantic role tags. Declared in Unit 1; consumed by Unit 2 (domain semantics).
 * - `subtotalSource` — the numeric field the subtotal bar sums.
 */
export type FieldRole = 'subtotalSource';

/** A value a grid cell can hold. */
export type CellValue = string | number | null;

/** Reserved system keys the grid owns; a schema field id MUST NOT equal one. */
export const RESERVED_ROW_KEYS = ['rowId', 'lineNumber', 'removed', 'added'] as const;
export type ReservedRowKey = (typeof RESERVED_ROW_KEYS)[number];

/**
 * A generic grid row: a record keyed by field id, plus reserved system keys and
 * optional host-set presentation flags.
 *
 * @since 0.4.0
 */
export interface GenericGridRow {
  /** Stable identity — React key and edit/remove tracking. Required. */
  rowId: string;
  /** Optional 1-based line number for the leading "#" column. */
  lineNumber?: number;
  /** Host-set: soft-removed (strikethrough). */
  removed?: boolean;
  /** Host-set: reviewer-added row. */
  added?: boolean;
  /** Schema field values, keyed by {@link FieldDescriptor.id}. */
  [fieldId: string]: CellValue | boolean | undefined;
}

/**
 * Describes one column. Only `id`, `label`, and `kind` are mandatory; everything
 * else has a behavior-preserving default resolved by {@link normalizeSchema}.
 *
 * @since 0.4.0
 */
export interface FieldDescriptor {
  /** Row-data key AND layout field id. Must be unique and not a reserved key. */
  id: string;
  /** Header text and stacked-chip label. */
  label: string;
  /** Data kind: drives alignment, input mode, and emptiness. */
  kind: FieldKind;
  /** When true, an empty value counts as needing attention. @default false */
  required?: boolean;
  /** Declared ("comfortable") column width in px. @default per-kind */
  width?: number;
  /** Minimum width before the column is popped/stacked. @default width */
  floor?: number;
  /** Floor once short headers are in force (value-bound rather than header-bound). @default floor */
  shortFloor?: number;
  /** Absolute floor in the small (labelled) view. @default floor minus 4 px of cell padding */
  smallFloor?: number;
  /**
   * When true the column exists only while some row carries a value for it (e.g. catch weight).
   * @default false
   */
  optional?: boolean;
  /** Shorter header used at tight layout rungs. @default label */
  shortLabel?: string;
  /** Label used for this field's chip in the stacked (narrow) layout. @default label */
  stackLabel?: string;
  /** Alignment. @default 'right' when kind==='number', else 'left' */
  align?: FieldAlign;
  /** When false, the cell is always read-only. @default true */
  editable?: boolean;
  /** Marks the surplus-absorbing flex column. One per schema. @default derived */
  flex?: boolean;
  /**
   * When true, the cell edits via a searchable select. Options come from static
   * {@link FieldDescriptor.selectOptions} if present, otherwise from the grid's
   * runtime `selectOptions` map keyed by this field's `id` (lets the invoice
   * preset keep passing `uomOptions`/`glCodeOptions` at runtime).
   */
  select?: boolean;
  /** Static select options. When present, implies `select`. */
  selectOptions?: SelectOption[];
  /** Semantic role (consumed in Unit 2). */
  role?: FieldRole;
  /** Per-field validation (consumed in Unit 2). Returns an error string or null. */
  validate?: (value: CellValue, row: GenericGridRow) => string | null;
  /** Display formatter (consumed in Unit 2). */
  format?: (value: CellValue) => string;
  /** When true, the field can carry OCR confidence (consumed in Unit 2). @default false */
  confidence?: boolean;
}

/** A column after defaults are resolved by {@link normalizeSchema}. */
export interface ResolvedColumn {
  id: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  width: number;
  floor: number;
  shortFloor: number;
  smallFloor?: number;
  optional: boolean;
  shortLabel: string;
  stackLabel: string;
  align: FieldAlign;
  editable: boolean;
  flex: boolean;
  select: boolean;
  selectOptions?: SelectOption[];
  role?: FieldRole;
  validate?: (value: CellValue, row: GenericGridRow) => string | null;
  format?: (value: CellValue) => string;
  confidence: boolean;
}

/** Per-kind default declared/floor widths used when a descriptor omits them. */
const DEFAULT_WIDTH: Record<FieldKind, { width: number; floor: number }> = {
  text: { width: 160, floor: 120 },
  number: { width: 100, floor: 80 },
};

const RESERVED_SET = new Set<string>(RESERVED_ROW_KEYS);

/**
 * Resolve a field schema to fully-defaulted columns. Fails loud on programming
 * errors (duplicate id, reserved-key collision) rather than rendering an empty
 * or silently-wrong grid.
 *
 * Flex resolution (the column that absorbs surplus width): the descriptor with
 * explicit `flex: true`, else the first `text` field without `selectOptions`,
 * else none.
 *
 * @throws Error when a field id duplicates another or collides with a reserved key.
 * @since 0.4.0
 */
export function normalizeSchema(fields: FieldDescriptor[]): ResolvedColumn[] {
  if (!Array.isArray(fields) || fields.length === 0) {
    throw new Error('DataEntryGrid: `fields` schema must be a non-empty array.');
  }

  const seen = new Set<string>();
  for (const f of fields) {
    if (!f.id) throw new Error('DataEntryGrid: every field descriptor needs an `id`.');
    if (RESERVED_SET.has(f.id)) {
      throw new Error(
        `DataEntryGrid: field id "${f.id}" collides with a reserved row key ` +
          `(${RESERVED_ROW_KEYS.join(', ')}). Reserved keys cannot be shadowed.`,
      );
    }
    if (seen.has(f.id)) {
      throw new Error(`DataEntryGrid: duplicate field id "${f.id}".`);
    }
    seen.add(f.id);
  }

  const isSelect = (f: FieldDescriptor): boolean => f.select === true || (f.selectOptions?.length ?? 0) > 0;

  // Resolve the flex column (at most one): explicit `flex`, else first text
  // field that is not a select, else none.
  const explicitFlex = fields.find((f) => f.flex === true);
  const derivedFlex = explicitFlex ?? fields.find((f) => f.kind === 'text' && !isSelect(f));
  const flexId = explicitFlex?.id ?? derivedFlex?.id;

  return fields.map((f) => {
    const defaults = DEFAULT_WIDTH[f.kind];
    const width = f.width ?? defaults.width;
    // Floor: explicit value wins; else the per-kind default floor, capped at the
    // resolved width (a column never floors wider than its declared width).
    const floor = f.floor ?? Math.min(defaults.floor, width);
    return {
      id: f.id,
      label: f.label,
      kind: f.kind,
      required: f.required ?? false,
      width,
      floor,
      shortFloor: f.shortFloor ?? floor,
      smallFloor: f.smallFloor,
      optional: f.optional ?? false,
      shortLabel: f.shortLabel ?? f.label,
      stackLabel: f.stackLabel ?? f.label,
      align: f.align ?? (f.kind === 'number' ? 'right' : 'left'),
      editable: f.editable ?? true,
      flex: f.id === flexId,
      select: isSelect(f),
      selectOptions: f.selectOptions,
      role: f.role,
      validate: f.validate,
      format: f.format,
      confidence: f.confidence ?? false,
    };
  });
}

/**
 * True when a value is empty for its kind: numeric → `null`; text → `null` or
 * blank/whitespace. Generic replacement for the invoice-specific `isFieldEmpty`.
 *
 * @since 0.4.0
 */
export function isValueEmpty(value: CellValue, kind: FieldKind): boolean {
  if (kind === 'number') return value == null;
  return value == null || String(value).trim() === '';
}

/**
 * True when a required column's value on a row is empty.
 *
 * @since 0.4.0
 */
export function isColumnRequiredEmpty(row: GenericGridRow, column: ResolvedColumn): boolean {
  if (!column.required) return false;
  const value = row[column.id];
  // Presentation flags (booleans) never occupy a data column id (reserved keys
  // are rejected by normalizeSchema), so this cast is safe for data fields.
  return isValueEmpty((value ?? null) as CellValue, column.kind);
}

// ─── Domain semantics config (Unit 2) ─────────────────────────────────────
// Opt-in behaviors layered on the schema: subtotal (via the `subtotalSource`
// role), a derived arithmetic check, OCR confidence/flagging, stacked grouping,
// and merged cells. All optional; a grid that configures none renders plain.

/** OCR confidence tier for a cell. `low` worst; `low` beats `medium` on rollup. */
export type Confidence = 'low' | 'medium' | 'high';

/**
 * Per-cell confidence data: `confidence[rowId][fieldId] = tier`. Supplied by the
 * consumer for fields whose descriptor sets `confidence: true`.
 */
export type CellConfidence = Record<string, Record<string, Confidence>>;

/**
 * A derived arithmetic check: the product of `factors` must equal the `equals`
 * field within `tolerance`. A factor entry that is an array resolves to the
 * first non-null field value (e.g. `['catchweightQuantity','quantity']`).
 *
 * @since 0.4.0
 */
export interface DerivedCheck {
  /** Field ids (or fallback lists) whose product is compared. */
  factors: Array<string | string[]>;
  /** Field id the product is compared against. */
  equals: string;
  /** Allowed absolute difference. @default 0.01 */
  tolerance?: number;
}

/**
 * Optional domain-semantics configuration. Every field is inert when absent, so
 * a generic grid stays a plain editable grid; the invoice preset supplies all of
 * them (see `invoiceSemantics`).
 *
 * @since 0.4.0
 */
export interface SemanticsConfig {
  /** Arithmetic consistency check (row-level mismatch flag). */
  derivedCheck?: DerivedCheck;
  /**
   * Field id the row-level attention marker renders on. Defaults to the
   * `subtotalSource` field when omitted.
   */
  attentionField?: string;
  /** Stacked-layout chip groups (field ids per chip row). */
  stackGroups?: string[][];
  /** Field-id groups merged into one cell at tight rungs (e.g. Qty · UOM). */
  mergeFields?: string[][];
  /** Width-continuum hints for the line-item grid planner. Every hint has a schema-derived default. */
  layout?: LayoutHints;
}
/**
 * Width-continuum hints consumed by the line-item grid planner. All optional: omitted hints are derived from the
 * schema (see `buildPlanSpec`).
 *
 * @since 0.2.32
 */
export interface LayoutHints {
  /** Column order below the small-view boundary. @default schema order */
  smallOrder?: string[];
  /** Pop-in eviction order, most expendable first; columns carrying work are kept. @default non-flex columns, last first */
  pop?: string[];
  /** Further stacking order once pop-in is exhausted. @default the attention field */
  stack?: string[];
  /** Columns that leave the table together (e.g. Qty and Unit Price). */
  pairs?: Array<[string, string]>;
  /** Display order of the chips in the band under the flex column. @default schema order */
  chipOrder?: string[];
  /** Column that shares a third of the surplus with the flex column while every declared width fits. */
  surplusSharer?: string;
  /** Floors of a merged group's primary column, keyed by the primary id. @default sum of the members' floors */
  mergeFloors?: Record<string, { floor: number; smallFloor: number }>;
  /**
   * Fixed small-view boundary in CSS px: below it the grid uses the labelled small view. Lets a preset keep the
   * boundary of its full schema when some columns are hidden. @default the shown columns' default floor @since 0.2.34
   */
  boundaryFloor?: number;
  /** Fixed reading-order record for the labelled small view (see {@link RecordLayoutHint}). @since 0.2.34 */
  record?: RecordLayoutHint;
}

/**
 * A fixed reading-order record for the labelled small view: each band is one or more lines of labelled fields, in a
 * fixed order that depends only on the pane width (edits and confidence never move a field). Mirrors the
 * ap-prototype `invoiceItemsRecordLayout`.
 *
 * @since 0.2.34
 */
export interface RecordLayoutHint {
  /** Field bands in reading order. A merge primary stands for its whole group (e.g. `quantity` = Qty · UOM). */
  bands: string[][];
  /** Preferred field width (px, before the chip inset). Fields not listed use their floor. */
  preferred: Record<string, number>;
  /** Compact widths a band may compress to, before wrapping, when every one of its fields lists one. */
  compact?: Record<string, number>;
  /** Fields that share the spare width on their line (e.g. the description). */
  flexible?: string[];
  /** Two fields kept on one line whenever their pair fits (e.g. unit price and extended price). */
  keepTogether?: [string, string];
  /** Minimum row height in the record view. */
  minRowHeight?: number;
}
