import { describe, it, expect } from 'vitest';
import {
  computeSubtotal,
  resolveFactor,
  hasDerivedMismatch,
  collectFlags,
  rowNeedsAttention,
  resolveStackGroups,
  resolveMerges,
} from './semantics';
import { normalizeSchema, type FieldDescriptor, type GenericGridRow } from './schema';

const schema: FieldDescriptor[] = [
  { id: 'name', label: 'Name', kind: 'text', flex: true },
  { id: 'qty', label: 'Qty', kind: 'number', confidence: true },
  { id: 'cwt', label: 'Catch Wt', kind: 'number' },
  { id: 'price', label: 'Price', kind: 'number', confidence: true },
  { id: 'total', label: 'Total', kind: 'number', role: 'subtotalSource', confidence: true },
];
const columns = normalizeSchema(schema);

const check = {
  factors: [['cwt', 'qty'], 'price'] as Array<string | string[]>,
  equals: 'total',
  tolerance: 0.01,
};

function row(over: Partial<GenericGridRow> = {}): GenericGridRow {
  return { rowId: 'r1', qty: 2, cwt: null, price: 10, total: 20, name: 'X', ...over };
}

describe('computeSubtotal (M1)', () => {
  it('sums the subtotalSource field over live rows', () => {
    expect(computeSubtotal([row({ rowId: 'a', total: 20 }), row({ rowId: 'b', total: 5 })], columns)).toBe(25);
  });
  it('ignores removed rows', () => {
    expect(computeSubtotal([row({ total: 20 }), row({ rowId: 'b', total: 5, removed: true })], columns)).toBe(20);
  });
  it('null when a live row is missing the value', () => {
    expect(computeSubtotal([row({ total: null })], columns)).toBeNull();
  });
  it('null when no subtotalSource field exists', () => {
    const noRole = normalizeSchema([{ id: 'a', label: 'A', kind: 'number' }]);
    expect(computeSubtotal([{ rowId: 'r', a: 5 }], noRole)).toBeNull();
  });
  it('null when there are no live rows', () => {
    expect(computeSubtotal([], columns)).toBeNull();
  });
});

describe('resolveFactor (M2)', () => {
  it('reads a string field', () => {
    expect(resolveFactor(row({ qty: 7 }), 'qty')).toBe(7);
  });
  it('fallback list returns the first non-null', () => {
    expect(resolveFactor(row({ cwt: null, qty: 3 }), ['cwt', 'qty'])).toBe(3);
    expect(resolveFactor(row({ cwt: 9, qty: 3 }), ['cwt', 'qty'])).toBe(9);
  });
  it('null when all fallbacks are null', () => {
    expect(resolveFactor(row({ cwt: null, qty: null }), ['cwt', 'qty'])).toBeNull();
  });
});

describe('hasDerivedMismatch (M3)', () => {
  it('flags when product != equals beyond tolerance', () => {
    expect(hasDerivedMismatch(row({ qty: 2, price: 10, total: 25 }), check)).toBe(true);
  });
  it('no flag within tolerance', () => {
    expect(hasDerivedMismatch(row({ qty: 2, price: 10, total: 20.005 }), check)).toBe(false);
  });
  it('catch weight overrides quantity in the product', () => {
    // cwt 3 × price 10 = 30; total 20 → mismatch (would be fine if qty 2 were used)
    expect(hasDerivedMismatch(row({ cwt: 3, qty: 2, price: 10, total: 30 }), check)).toBe(false);
    expect(hasDerivedMismatch(row({ cwt: 3, qty: 2, price: 10, total: 20 }), check)).toBe(true);
  });
  it('inconclusive (no flag) when a factor is null', () => {
    expect(hasDerivedMismatch(row({ qty: null, cwt: null, price: 10, total: 20 }), check)).toBe(false);
  });
  it('added rows never mismatch', () => {
    expect(hasDerivedMismatch(row({ added: true, qty: 2, price: 10, total: 999 }), check)).toBe(false);
  });
});

describe('collectFlags (M4)', () => {
  const confidence = { r1: { qty: 'low' as const, price: 'high' as const, total: 'medium' as const } };

  it('flags low/medium confidence cells on confidence fields', () => {
    const { flaggedCells, rowRollup } = collectFlags([row()], columns, confidence, new Set(), new Set());
    expect(flaggedCells.has('r1:qty')).toBe(true);
    expect(flaggedCells.has('r1:total')).toBe(true);
    expect(flaggedCells.has('r1:price')).toBe(false); // high not flagged
    expect(rowRollup.get('r1')).toBe('low'); // worst tier
  });
  it('verified cells are not flagged', () => {
    const { flaggedCells } = collectFlags([row()], columns, confidence, new Set(), new Set(['r1:qty']));
    expect(flaggedCells.has('r1:qty')).toBe(false);
  });
  it('confirmed rows contribute no flags', () => {
    const { flaggedCells } = collectFlags([row()], columns, confidence, new Set(['r1']), new Set());
    expect(flaggedCells.size).toBe(0);
  });
  it('no confidence data → no flags', () => {
    const { flaggedCells } = collectFlags([row()], columns, undefined, new Set(), new Set());
    expect(flaggedCells.size).toBe(0);
  });
});

describe('rowNeedsAttention (M5)', () => {
  it('true on a live flag', () => {
    expect(rowNeedsAttention(row(), { hasFlag: true })).toBe(true);
  });
  it('true on a derived mismatch', () => {
    expect(rowNeedsAttention(row({ total: 999 }), { hasFlag: false, check })).toBe(true);
  });
  it('false when confirmed or removed', () => {
    expect(rowNeedsAttention(row(), { hasFlag: true, confirmed: true })).toBe(false);
    expect(rowNeedsAttention(row({ removed: true }), { hasFlag: true })).toBe(false);
  });
});

describe('resolveStackGroups (M6) / resolveMerges (M7)', () => {
  it('defaults to one chip per field in order', () => {
    expect(resolveStackGroups(columns)).toEqual([['name'], ['qty'], ['cwt'], ['price'], ['total']]);
  });
  it('returns supplied groups', () => {
    const groups = [['name', 'total'], ['qty', 'price']];
    expect(resolveStackGroups(columns, groups)).toEqual(groups);
  });
  it('throws on unknown field id in stackGroups', () => {
    expect(() => resolveStackGroups(columns, [['nope']])).toThrow(/unknown field id "nope"/);
  });
  it('merges default to empty, honor config, and validate ids', () => {
    expect(resolveMerges(columns)).toEqual([]);
    expect(resolveMerges(columns, [['qty', 'cwt']])).toEqual([['qty', 'cwt']]);
    expect(() => resolveMerges(columns, [['bad']])).toThrow(/unknown field id "bad"/);
  });
});
