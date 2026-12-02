/**
 * Invoice field schema preset for the Line-Item Editor.
 *
 * Expresses the invoice columns as a generic {@link FieldDescriptor} array plus a {@link SemanticsConfig}, so the
 * schema-driven grid reproduces the invoice UI: labels, widths, floors, short headers, alignment, select fields, the
 * Description flex column, the Qty · UOM merge, and the design-system width continuum (pop, stack and chip order).
 * Other platforms pass their own schema instead.
 *
 * Declared widths and floors are the design-system measurements; the plan built from this preset is pinned to the
 * design-system golden plans by `planSpec.test.ts`.
 *
 * @since 0.4.0
 */
import type { FieldDescriptor, SemanticsConfig, RecordLayoutHint } from './schema';

/**
 * The invoice line-item columns, in display order.
 *
 * `uom` and `glCode` are the select fields. `itemName` (Description) is the flex column that absorbs surplus width.
 * Numeric fields: quantity, catchweightQuantity, unitPrice, extendedPrice. Catch weight is optional: the column exists
 * only while some line carries a value.
 *
 * @since 0.4.0
 */
export const invoiceSchema: FieldDescriptor[] = [
  { id: 'itemNumber', label: 'SKU', kind: 'text', width: 110, floor: 113 },
  {
    id: 'itemName',
    label: 'Description',
    kind: 'text',
    width: 160,
    floor: 173,
    smallFloor: 150,
    flex: true,
    required: true,
  },
  { id: 'quantity', label: 'Qty', kind: 'number', width: 96, floor: 67, required: true, confidence: true },
  { id: 'uom', label: 'UOM', kind: 'text', width: 100, floor: 100, select: true },
  {
    id: 'catchweightQuantity',
    label: 'Catch Weight',
    shortLabel: 'Catch Wt',
    stackLabel: 'Catch weight',
    kind: 'number',
    width: 104,
    floor: 103,
    shortFloor: 90,
    optional: true,
    confidence: true,
  },
  {
    id: 'unitPrice',
    label: 'Unit Price',
    shortLabel: 'Price',
    stackLabel: 'Unit price',
    kind: 'number',
    width: 120,
    floor: 105,
    shortFloor: 81,
    required: true,
    confidence: true,
  },
  {
    id: 'extendedPrice',
    label: 'Extended',
    kind: 'number',
    width: 130,
    floor: 103,
    role: 'subtotalSource',
    confidence: true,
    editable: false,
  },
  {
    id: 'glCode',
    label: 'GL Code',
    stackLabel: 'GL',
    kind: 'text',
    width: 110,
    floor: 100,
    required: true,
    select: true,
  },
];

/**
 * The invoice domain-semantics preset:
 * - subtotal sums `extendedPrice` (declared via the field's `subtotalSource` role);
 * - math mismatch: `(catchweightQuantity ?? quantity) × unitPrice` vs `extendedPrice`, 1-cent tolerance;
 * - attention marker on the Extended cell;
 * - the merged Qty · UOM cell at tight widths;
 * - the design-system width continuum: GL and Catch Wt trade places below the boundary; GL, SKU and Catch Wt pop
 *   first; Qty and Price leave together; Extended goes last.
 *
 * @since 0.4.0
 */
export const invoiceSemantics: SemanticsConfig = {
  derivedCheck: {
    factors: [['catchweightQuantity', 'quantity'], 'unitPrice'],
    equals: 'extendedPrice',
    tolerance: 0.01,
  },
  attentionField: 'extendedPrice',
  stackGroups: [
    ['itemName', 'extendedPrice'],
    ['catchweightQuantity', 'itemNumber', 'glCode'],
    ['quantity', 'uom', 'unitPrice'],
  ],
  mergeFields: [['quantity', 'uom']],
  layout: {
    smallOrder: [
      'itemNumber',
      'itemName',
      'quantity',
      'uom',
      'glCode',
      'unitPrice',
      'extendedPrice',
      'catchweightQuantity',
    ],
    pop: ['glCode', 'itemNumber', 'catchweightQuantity'],
    stack: ['quantity', 'unitPrice', 'extendedPrice'],
    pairs: [['quantity', 'unitPrice']],
    chipOrder: ['catchweightQuantity', 'itemNumber', 'glCode', 'quantity', 'unitPrice', 'extendedPrice'],
    surplusSharer: 'itemNumber',
    mergeFloors: { quantity: { floor: 135, smallFloor: 137 } },
  },
};

/**
 * The invoice preset's reading-order record for the labelled small view (ap-prototype `invoiceItemsRecordLayout`):
 * identity first (SKU, Description, GL Code), then billing (Qty · UOM, Catch Weight, Unit Price, Extended). Long text
 * shares the spare width; billing compresses to compact widths before it wraps; the two prices stay together.
 *
 * @param includeGlCode false when the GL column is hidden
 * @since 0.2.34
 */
export function invoiceRecordLayout(includeGlCode = true): RecordLayoutHint {
  const identity = includeGlCode ? ['itemNumber', 'itemName', 'glCode'] : ['itemNumber', 'itemName'];
  return {
    bands: [identity, ['quantity', 'catchweightQuantity', 'unitPrice', 'extendedPrice']],
    preferred: {
      itemNumber: 113,
      itemName: 240,
      glCode: 240,
      quantity: 137,
      catchweightQuantity: 110,
      unitPrice: 120,
      extendedPrice: 125,
    },
    compact: { quantity: 126, catchweightQuantity: 80, unitPrice: 86, extendedPrice: 84 },
    flexible: ['itemName', 'glCode'],
    keepTogether: ['unitPrice', 'extendedPrice'],
    minRowHeight: 104,
  };
}
