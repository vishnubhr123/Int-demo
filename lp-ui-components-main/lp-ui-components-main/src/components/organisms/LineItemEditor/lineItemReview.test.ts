import { describe, it, expect } from 'vitest';
import {
  deriveLineItemReview,
  lineItemPatchForEdit,
  lineItemPatchForAdd,
  computeExpectedExtension,
  parseMoney,
  cellKey,
  EMPTY_REVIEW_STATE,
  GL_CODE_SENTINEL,
} from './lineItemReview';
import type {
  AddedLineItem,
  InvoiceLineItemSource,
  LineItemReviewState,
  OcrLineItemGroup,
  StructuredLineItem,
} from './types';

/** Build a session state from partial overrides. */
function makeState(overrides: Partial<LineItemReviewState> = {}): LineItemReviewState {
  return {
    confirmedRows: new Set(),
    verifiedCells: new Set(),
    edits: new Map(),
    removedRows: new Set(),
    addedRows: [],
    ...overrides,
  };
}

function structured(items: StructuredLineItem[]): InvoiceLineItemSource {
  return { lineItems: items };
}

describe('parseMoney', () => {
  it('parses blank/whitespace to null, never 0', () => {
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('   ')).toBeNull();
  });

  it('parses plain and grouped numbers', () => {
    expect(parseMoney('1234.5')).toBe(1234.5);
    expect(parseMoney('1,234.50')).toBe(1234.5);
    expect(parseMoney('$1,000')).toBe(1000);
  });

  it('parses leading-dot and signed decimals', () => {
    // The ".45" (leading-dot) and signed branches of the money regex.
    expect(parseMoney('.5')).toBe(0.5);
    expect(parseMoney('+1.5')).toBe(1.5);
    expect(parseMoney('-0.99')).toBe(-0.99);
  });

  it('handles accounting negatives', () => {
    expect(parseMoney('(1,234.50)')).toBe(-1234.5);
  });

  it('returns undefined for unparseable input', () => {
    expect(parseMoney('abc')).toBeUndefined();
    expect(parseMoney('1.2.3')).toBeUndefined();
    expect(parseMoney('-')).toBeUndefined();
    // Trailing dot with no fractional digits is rejected (requires digits
    // after the point in the money regex).
    expect(parseMoney('123.')).toBeUndefined();
  });
});

describe('row source rules', () => {
  it('rule 1: structured line items are the display rows', () => {
    const invoice = structured([
      { rowId: 'a', lineNumber: 1, itemName: 'Widget', quantity: 2, unitPrice: 3, extendedPrice: 6 },
    ]);
    const { rows } = deriveLineItemReview(invoice, EMPTY_REVIEW_STATE);
    expect(rows).toHaveLength(1);
    expect(rows[0].rowId).toBe('a');
    expect(rows[0].added).toBe(false);
  });

  it('rule 1: joins OCR marks by line number, not array position (delete-safety)', () => {
    const ocr: OcrLineItemGroup[] = [
      { confidence: { itemName: 'low' } }, // line 1
      { confidence: { itemName: 'high' } }, // line 2
      { confidence: { itemName: 'medium' } }, // line 3
    ];
    // Line 1 was deleted upstream; remaining rows keep their ORIGINAL line numbers.
    const invoice: InvoiceLineItemSource = {
      lineItems: [
        { rowId: 'b', lineNumber: 2, itemName: 'B' },
        { rowId: 'c', lineNumber: 3, itemName: 'C' },
      ],
      ocrGroups: ocr,
    };
    const { rows } = deriveLineItemReview(invoice, EMPTY_REVIEW_STATE);
    // Row for line 2 must get OCR index 1 (high), NOT index 0 (low).
    expect(rows[0].ocrIndex).toBe(1);
    expect(rows[0].cellConfidence.itemName).toBe('high');
    expect(rows[1].ocrIndex).toBe(2);
    expect(rows[1].cellConfidence.itemName).toBe('medium');
  });

  it('rule 2: each OCR group is a row when no structured items', () => {
    const invoice: InvoiceLineItemSource = {
      ocrGroups: [{ itemName: 'X', quantity: '2', unitPrice: '3', extendedPrice: '6' }],
    };
    const { rows } = deriveLineItemReview(invoice, EMPTY_REVIEW_STATE);
    expect(rows).toHaveLength(1);
    expect(rows[0].rowId).toBe('ocr:0');
    expect(rows[0].quantity).toBe(2);
    expect(rows[0].glCode).toBe(GL_CODE_SENTINEL);
  });

  it('rule 3: structuredOnly pins empty when lineItems empty despite OCR', () => {
    const invoice: InvoiceLineItemSource = {
      lineItems: [],
      ocrGroups: [{ itemName: 'ghost' }],
    };
    const { rows } = deriveLineItemReview(invoice, EMPTY_REVIEW_STATE, { structuredOnly: true });
    expect(rows).toHaveLength(0);
  });

  it('never synthesizes rows when there is no source', () => {
    const { rows } = deriveLineItemReview({}, EMPTY_REVIEW_STATE);
    expect(rows).toHaveLength(0);
  });
});

describe('edit overlay', () => {
  const invoice = structured([
    { rowId: 'a', lineNumber: 1, itemName: 'Widget', quantity: 2, unitPrice: 3, extendedPrice: 6 },
  ]);

  it('parses numeric edits', () => {
    const state = makeState({ edits: new Map([[cellKey('a', 'unitPrice'), '4']]) });
    const { rows } = deriveLineItemReview(invoice, state);
    expect(rows[0].unitPrice).toBe(4);
  });

  it('DROPS an unparseable numeric edit and keeps the prior value', () => {
    const state = makeState({ edits: new Map([[cellKey('a', 'quantity'), 'abc']]) });
    const { rows } = deriveLineItemReview(invoice, state);
    expect(rows[0].quantity).toBe(2);
  });

  it('clearing a numeric field to blank sets null, not 0', () => {
    const state = makeState({ edits: new Map([[cellKey('a', 'catchweightQuantity'), '']]) });
    const { rows } = deriveLineItemReview(invoice, state);
    expect(rows[0].catchweightQuantity).toBeNull();
  });

  it('mirror rule: editing itemName mirrors into description', () => {
    const state = makeState({ edits: new Map([[cellKey('a', 'itemName'), 'New Name']]) });
    const { rows } = deriveLineItemReview(invoice, state);
    expect(rows[0].itemName).toBe('New Name');
    expect(rows[0].description).toBe('New Name');
  });
});

describe('flagging', () => {
  const invoice: InvoiceLineItemSource = {
    lineItems: [{ rowId: 'a', lineNumber: 1, itemName: 'W', quantity: 1, unitPrice: 1, extendedPrice: 1 }],
    ocrGroups: [{ confidence: { itemName: 'low', uom: 'medium' } }],
  };

  it('flags low/medium cells that are unverified and on an unconfirmed, live row', () => {
    const { flaggedCells } = deriveLineItemReview(invoice, EMPTY_REVIEW_STATE);
    expect(flaggedCells.has(cellKey('a', 'itemName'))).toBe(true);
    expect(flaggedCells.has(cellKey('a', 'uom'))).toBe(true);
  });

  it('verifying a cell suppresses its flag', () => {
    const state = makeState({ verifiedCells: new Set([cellKey('a', 'itemName')]) });
    const { flaggedCells } = deriveLineItemReview(invoice, state);
    expect(flaggedCells.has(cellKey('a', 'itemName'))).toBe(false);
    expect(flaggedCells.has(cellKey('a', 'uom'))).toBe(true);
  });

  it('confirming the row suppresses all flags', () => {
    const state = makeState({ confirmedRows: new Set(['a']) });
    const { flaggedCells, flaggedRowCount } = deriveLineItemReview(invoice, state);
    expect(flaggedCells.size).toBe(0);
    expect(flaggedRowCount).toBe(0);
  });

  it('removing the row suppresses all flags but keeps the row', () => {
    const state = makeState({ removedRows: new Set(['a']) });
    const { rows, flaggedCells } = deriveLineItemReview(invoice, state);
    expect(rows).toHaveLength(1);
    expect(rows[0].removed).toBe(true);
    expect(flaggedCells.size).toBe(0);
  });

  it('rollup takes the worst tier (low beats medium)', () => {
    const inv: InvoiceLineItemSource = {
      lineItems: [{ rowId: 'a', lineNumber: 1, itemName: 'W' }],
      ocrGroups: [{ confidence: { itemName: 'medium', uom: 'low' } }],
    };
    const { rowRollup } = deriveLineItemReview(inv, EMPTY_REVIEW_STATE);
    expect(rowRollup.get('a')).toBe('low');
  });
});

describe('math mismatch', () => {
  it('detects when qty × price differs from extended by > 1 cent', () => {
    const invoice = structured([
      { rowId: 'a', lineNumber: 1, quantity: 2, unitPrice: 3, extendedPrice: 7 },
    ]);
    const { mathMismatchRows } = deriveLineItemReview(invoice, EMPTY_REVIEW_STATE);
    expect(mathMismatchRows.has('a')).toBe(true);
  });

  it('uses catchweight quantity when present', () => {
    const invoice = structured([
      { rowId: 'a', lineNumber: 1, quantity: 2, catchweightQuantity: 5, unitPrice: 3, extendedPrice: 15 },
    ]);
    const { mathMismatchRows } = deriveLineItemReview(invoice, EMPTY_REVIEW_STATE);
    // 5 × 3 = 15 → match (not 2 × 3).
    expect(mathMismatchRows.has('a')).toBe(false);
  });

  it('auto-clears on an edit that restores consistency (re-derive only)', () => {
    const invoice = structured([
      { rowId: 'a', lineNumber: 1, quantity: 2, unitPrice: 3, extendedPrice: 7 },
    ]);
    const state = makeState({ edits: new Map([[cellKey('a', 'extendedPrice'), '6']]) });
    const { mathMismatchRows } = deriveLineItemReview(invoice, state);
    expect(mathMismatchRows.has('a')).toBe(false);
  });

  it('confirm and removal suppress the mismatch', () => {
    const invoice = structured([
      { rowId: 'a', lineNumber: 1, quantity: 2, unitPrice: 3, extendedPrice: 7 },
    ]);
    expect(
      deriveLineItemReview(invoice, makeState({ confirmedRows: new Set(['a']) })).mathMismatchRows
        .size,
    ).toBe(0);
    expect(
      deriveLineItemReview(invoice, makeState({ removedRows: new Set(['a']) })).mathMismatchRows
        .size,
    ).toBe(0);
  });
});

describe('added rows', () => {
  const added: AddedLineItem = {
    rowId: 'added:1',
    itemNumber: 'N1',
    description: 'New',
    quantity: 4,
    uom: 'EA',
    unitPrice: 2,
    extendedPrice: null,
    glCode: '5000',
  };

  it('appends as added:true with calculated extension and no mismatch', () => {
    const state = makeState({ addedRows: [added] });
    const { rows, mathMismatchRows } = deriveLineItemReview({ lineItems: [] }, state);
    const row = rows.find((r) => r.rowId === 'added:1')!;
    expect(row.added).toBe(true);
    expect(row.extendedPrice).toBe(8); // 4 × 2
    expect(mathMismatchRows.has('added:1')).toBe(false);
  });

  it('added rows also receive edits', () => {
    const state = makeState({
      addedRows: [added],
      edits: new Map([[cellKey('added:1', 'unitPrice'), '5']]),
    });
    const { rows } = deriveLineItemReview({ lineItems: [] }, state);
    const row = rows.find((r) => r.rowId === 'added:1')!;
    expect(row.unitPrice).toBe(5);
    expect(row.extendedPrice).toBe(20); // 4 × 5 recalculated
  });
});

describe('itemsSubtotal', () => {
  it('sums live rows + add-ons, excludes removed rows', () => {
    const invoice = structured([
      { rowId: 'a', lineNumber: 1, quantity: 1, unitPrice: 10, extendedPrice: 10 },
      { rowId: 'b', lineNumber: 2, quantity: 1, unitPrice: 20, extendedPrice: 20 },
    ]);
    const added: AddedLineItem = {
      rowId: 'added:1',
      itemNumber: '',
      description: 'extra',
      quantity: 1,
      uom: '',
      unitPrice: 5,
      extendedPrice: null,
      glCode: '',
    };
    const state = makeState({ removedRows: new Set(['b']), addedRows: [added] });
    const { itemsSubtotal } = deriveLineItemReview(invoice, state);
    expect(itemsSubtotal).toBe(15); // a(10) + added(5); b removed
  });

  it('is null when a live row extended price is missing', () => {
    const invoice = structured([{ rowId: 'a', lineNumber: 1, extendedPrice: null }]);
    const { itemsSubtotal } = deriveLineItemReview(invoice, EMPTY_REVIEW_STATE);
    expect(itemsSubtotal).toBeNull();
  });
});

describe('computeExpectedExtension', () => {
  it('returns null when an input is missing', () => {
    expect(computeExpectedExtension(null, null, 3)).toBeNull();
    expect(computeExpectedExtension(2, null, null)).toBeNull();
  });
  it('prefers catchweight over quantity', () => {
    expect(computeExpectedExtension(2, 5, 3)).toBe(15);
  });
});

describe('patch builders', () => {
  it('lineItemPatchForEdit parses numerics with null guard', () => {
    expect(lineItemPatchForEdit('quantity', '3')).toEqual({ quantity: 3 });
    expect(lineItemPatchForEdit('quantity', '')).toEqual({ quantity: null });
    expect(lineItemPatchForEdit('quantity', 'abc')).toEqual({});
  });

  it('lineItemPatchForEdit mirrors itemName into description', () => {
    expect(lineItemPatchForEdit('itemName', 'Foo')).toEqual({
      itemName: 'Foo',
      description: 'Foo',
    });
  });

  it('lineItemPatchForAdd mirrors description and omits empty optional strings', () => {
    const patch = lineItemPatchForAdd({
      itemNumber: '',
      description: 'Thing',
      quantity: 2,
      uom: '',
      unitPrice: 3,
      extendedPrice: null,
      glCode: '',
    });
    expect(patch.itemName).toBe('Thing');
    expect(patch.description).toBe('Thing');
    expect(patch.extendedPrice).toBe(6);
    expect('itemNumber' in patch).toBe(false);
    expect('uom' in patch).toBe(false);
    expect('glCode' in patch).toBe(false);
  });
});
