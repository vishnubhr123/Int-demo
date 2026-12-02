import { describe, expect, it } from 'vitest';
import { INVOICE_PLAN_SPEC, lineItemGridDefaultFloor, solveLineItemGridColumnPlan } from './columnPlan';
import type { LineItemGridPlanSpec } from './columnPlan';
import { invoiceRecordLayout } from '../invoiceSchema';

const FULL_BOUNDARY = lineItemGridDefaultFloor(INVOICE_PLAN_SPEC, {
  present: ['catchweightQuantity'],
  selection: false,
});
const RECORD_SPEC: LineItemGridPlanSpec = {
  ...INVOICE_PLAN_SPEC,
  boundaryFloor: FULL_BOUNDARY,
  record: invoiceRecordLayout(true),
};
const NO_GL: LineItemGridPlanSpec = {
  ...INVOICE_PLAN_SPEC,
  columns: INVOICE_PLAN_SPEC.columns.filter((column) => column.id !== 'glCode'),
  smallOrder: INVOICE_PLAN_SPEC.smallOrder.filter((id) => id !== 'glCode'),
  pop: INVOICE_PLAN_SPEC.pop.filter((id) => id !== 'glCode'),
  chipOrder: INVOICE_PLAN_SPEC.chipOrder.filter((id) => id !== 'glCode'),
};

const solve = (spec: LineItemGridPlanSpec, width: number, extra: { work?: string[]; mismatch?: boolean } = {}) =>
  solveLineItemGridColumnPlan({
    spec,
    containerWidth: width,
    work: extra.work ?? [],
    mismatch: extra.mismatch ?? false,
    present: ['catchweightQuantity'],
    options: { selection: false },
  });

describe('line-item planner: reading-order record (ap-prototype parity)', () => {
  it('stacks identity then billing as one gutter and one full-width column below the boundary', () => {
    const plan = solve(RECORD_SPEC, FULL_BOUNDARY - 60);
    expect(plan.record).toBe(true);
    expect(plan.labelled).toBe(true);
    expect(plan.gutterActions).toBe(true);
    expect(plan.visible).toEqual(['line', 'itemName']);
    expect(plan.chipLines).toEqual([
      ['itemNumber', 'itemName', 'glCode'],
      ['quantity', 'catchweightQuantity', 'unitPrice', 'extendedPrice'],
    ]);
    expect(plan.rowHeight).toBeGreaterThanOrEqual(104);
  });

  it('wraps a narrow pane by band, keeping the two prices together', () => {
    const plan = solve(RECORD_SPEC, 420);
    expect(plan.chipLines).toEqual([
      ['itemNumber', 'itemName'],
      ['glCode'],
      ['quantity', 'catchweightQuantity'],
      ['unitPrice', 'extendedPrice'],
    ]);
  });

  it('never moves a field because of outstanding work or a mismatch', () => {
    const clean = solve(RECORD_SPEC, 600);
    const busy = solve(RECORD_SPEC, 600, { work: ['itemNumber', 'extendedPrice'], mismatch: true });
    expect(busy.chipLines).toEqual(clean.chipLines);
  });

  it('gives the spare width of a line to its flexible fields only', () => {
    const plan = solve(RECORD_SPEC, FULL_BOUNDARY - 60);
    expect(plan.widths.itemNumber).toBe(113 + 8);
    expect(plan.widths.itemName).toBeGreaterThan(240 + 8);
    expect(plan.widths.itemName).toBeCloseTo(plan.widths.glCode, 5);
  });

  it('keeps the default table above the boundary', () => {
    const plan = solve(RECORD_SPEC, FULL_BOUNDARY + 40);
    expect(plan.record).toBeUndefined();
    expect(plan.dsDefault).toBe(true);
  });
});

describe('line-item planner: boundaryFloor', () => {
  it('stacks a reduced schema at the full schema boundary, where it would otherwise stay a table', () => {
    const width = FULL_BOUNDARY - 40;
    expect(width).toBeGreaterThan(lineItemGridDefaultFloor(NO_GL, { present: [], selection: false }));
    expect(solve(NO_GL, width).dsDefault).toBe(true);
    expect(solve({ ...NO_GL, boundaryFloor: FULL_BOUNDARY }, width).dsDefault).toBe(false);
  });
});
