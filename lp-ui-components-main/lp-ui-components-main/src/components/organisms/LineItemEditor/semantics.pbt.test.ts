import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { computeSubtotal, hasDerivedMismatch, resolveFactor } from './semantics';
import { normalizeSchema, type GenericGridRow } from './schema';

const columns = normalizeSchema([
  { id: 'a', label: 'A', kind: 'number' },
  { id: 'b', label: 'B', kind: 'number' },
  { id: 'total', label: 'Total', kind: 'number', role: 'subtotalSource' },
]);

const check = { factors: ['a', 'b'], equals: 'total', tolerance: 0.01 };

describe('PBT — computeSubtotal (P-S1)', () => {
  it('equals the arithmetic sum of the subtotalSource over live rows; order-independent', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            rowId: fc.string({ minLength: 1, maxLength: 4 }),
            total: fc.integer({ min: -1000, max: 1000 }),
            removed: fc.boolean(),
          }),
          { maxLength: 20 },
        ),
        (raw) => {
          const rows: GenericGridRow[] = raw.map((r, i) => ({ ...r, rowId: `${r.rowId}-${i}` }));
          const live = rows.filter((r) => !r.removed);
          const expected = live.length === 0 ? null : live.reduce((s, r) => s + (r.total as number), 0);
          expect(computeSubtotal(rows, columns)).toBe(expected);
          // Order independence
          expect(computeSubtotal([...rows].reverse(), columns)).toBe(expected);
        },
      ),
    );
  });
});

describe('PBT — hasDerivedMismatch (P-S2)', () => {
  it('never flags within tolerance; always flags beyond it', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -100, max: 100 }),
        fc.integer({ min: -100, max: 100 }),
        fc.float({ min: Math.fround(-5), max: Math.fround(5), noNaN: true }),
        (a, b, delta) => {
          const product = a * b;
          const row: GenericGridRow = { rowId: 'r', a, b, total: product + delta };
          const result = hasDerivedMismatch(row, check);
          expect(result).toBe(Math.abs(delta) > 0.01);
        },
      ),
    );
  });

  it('P-S3: inconclusive (no flag) when a factor is null', () => {
    fc.assert(
      fc.property(fc.integer(), (total) => {
        const row: GenericGridRow = { rowId: 'r', a: null, b: 5, total };
        expect(hasDerivedMismatch(row, check)).toBe(false);
        expect(resolveFactor(row, 'a')).toBeNull();
      }),
    );
  });
});
