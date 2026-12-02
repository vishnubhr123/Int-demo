import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  normalizeSchema,
  isValueEmpty,
  type FieldDescriptor,
  RESERVED_ROW_KEYS,
} from './schema';
import { buildPlanSpec } from './grid/planSpec';
import {
  lineItemGridBaseNeed,
  lineItemGridDefaultFloor,
  solveLineItemGridColumnPlan,
} from './grid/columnPlan';

const RESERVED = new Set<string>(RESERVED_ROW_KEYS);

/** Arbitrary for a single valid field descriptor (id not reserved). */
const fieldArb: fc.Arbitrary<FieldDescriptor> = fc
  .record({
    id: fc.stringMatching(/^[a-z][a-zA-Z0-9]{0,7}$/),
    label: fc.string({ minLength: 1, maxLength: 12 }),
    kind: fc.constantFrom<'text' | 'number'>('text', 'number'),
    required: fc.boolean(),
  })
  .filter((f) => !RESERVED.has(f.id));

/** Arbitrary for a schema with unique, non-reserved ids (1..8 fields). */
const schemaArb: fc.Arbitrary<FieldDescriptor[]> = fc
  .array(fieldArb, { minLength: 1, maxLength: 8 })
  .filter((fields) => new Set(fields.map((f) => f.id)).size === fields.length);

describe('PBT — normalizeSchema invariants', () => {
  it('P: every resolved column has floor <= width and positive widths', () => {
    fc.assert(
      fc.property(schemaArb, (fields) => {
        const cols = normalizeSchema(fields);
        for (const c of cols) {
          expect(c.width).toBeGreaterThan(0);
          expect(c.floor).toBeGreaterThan(0);
          expect(c.floor).toBeLessThanOrEqual(c.width);
        }
      }),
    );
  });

  it('P: at most one flex column', () => {
    fc.assert(
      fc.property(schemaArb, (fields) => {
        const cols = normalizeSchema(fields);
        expect(cols.filter((c) => c.flex).length).toBeLessThanOrEqual(1);
      }),
    );
  });
});

describe('PBT — P-C3 emptiness is total and correct', () => {
  it('numeric empty iff null; text empty iff null/blank', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constant(null), fc.integer(), fc.float(), fc.string()),
        fc.constantFrom<'text' | 'number'>('text', 'number'),
        (value, kind) => {
          const result = isValueEmpty(value as string | number | null, kind);
          if (kind === 'number') {
            expect(result).toBe(value == null);
          } else {
            expect(result).toBe(value == null || String(value).trim() === '');
          }
        },
      ),
    );
  });
});

describe('PBT: line-item grid plan invariants over random schemas', () => {
  const widthArb = fc.integer({ min: 0, max: 2000 });

  it('every field is placed exactly once: tabular or in the band, never both, never neither', () => {
    fc.assert(
      fc.property(schemaArb, widthArb, (fields, width) => {
        const columns = normalizeSchema(fields);
        const spec = buildPlanSpec(columns);
        const plan = solveLineItemGridColumnPlan({ spec, containerWidth: width, work: [], mismatch: false });
        for (const column of columns) {
          const places = (plan.visible.includes(column.id) ? 1 : 0) + (plan.chips.includes(column.id) ? 1 : 0);
          expect(places).toBe(1);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('the default presentation is in force exactly when its own floor fits', () => {
    fc.assert(
      fc.property(schemaArb, widthArb, (fields, width) => {
        const spec = buildPlanSpec(normalizeSchema(fields));
        const plan = solveLineItemGridColumnPlan({ spec, containerWidth: width, work: [], mismatch: false });
        expect(plan.dsDefault).toBe(width >= lineItemGridDefaultFloor(spec));
      }),
      { numRuns: 200 },
    );
  });

  it('applied widths never fall below planned widths, and visible widths sum to need', () => {
    fc.assert(
      fc.property(schemaArb, widthArb, (fields, width) => {
        const spec = buildPlanSpec(normalizeSchema(fields));
        const plan = solveLineItemGridColumnPlan({ spec, containerWidth: width, work: [], mismatch: false });
        const sum = plan.visible.reduce((total, id) => total + plan.widths[id], 0);
        expect(sum).toBe(plan.need);
        for (const id of plan.visible) expect(plan.applied[id]).toBeGreaterThanOrEqual(plan.widths[id]);
      }),
      { numRuns: 200 },
    );
  });

  it('a column carrying work stays tabular through pop-in (only stacking may move it)', () => {
    fc.assert(
      fc.property(schemaArb, widthArb, fc.nat(), (fields, width, pick) => {
        const columns = normalizeSchema(fields);
        const spec = buildPlanSpec(columns);
        const worked = columns[pick % columns.length].id;
        const plan = solveLineItemGridColumnPlan({ spec, containerWidth: width, work: [worked], mismatch: false });
        if (!plan.rung.startsWith('R6')) expect(plan.visible).toContain(worked);
      }),
      { numRuns: 200 },
    );
  });

  it('below the base need the plan says the pane scrolls, never a hidden field', () => {
    fc.assert(
      fc.property(schemaArb, (fields) => {
        const spec = buildPlanSpec(normalizeSchema(fields));
        const width = Math.max(0, lineItemGridBaseNeed(spec) - 1);
        const plan = solveLineItemGridColumnPlan({ spec, containerWidth: width, work: [], mismatch: false });
        expect(plan.tier).toBe('Floor · pane scrolls');
      }),
      { numRuns: 100 },
    );
  });
});
