import { describe, expect, it } from 'vitest';
import { normalizeSchema, type FieldDescriptor } from '../schema';
import { invoiceSchema, invoiceSemantics } from '../invoiceSchema';
import { INVOICE_PLAN_SPEC, solveLineItemGridColumnPlan } from './columnPlan';
import { buildPlanSpec } from './planSpec';

describe('buildPlanSpec', () => {
  it('builds the design-system invoice spec from the invoice schema preset', () => {
    // The golden tests pin INVOICE_PLAN_SPEC; this pins the schema preset to it.
    expect(buildPlanSpec(normalizeSchema(invoiceSchema), invoiceSemantics)).toEqual(INVOICE_PLAN_SPEC);
  });

  it('derives every ordering from a custom schema with no layout hints', () => {
    const fields: FieldDescriptor[] = [
      { id: 'product', label: 'Product', kind: 'text', flex: true },
      { id: 'department', label: 'Department', kind: 'text' },
      { id: 'cases', label: 'Cases', kind: 'number' },
      { id: 'total', label: 'Total', kind: 'number', role: 'subtotalSource' },
    ];
    const spec = buildPlanSpec(normalizeSchema(fields), { derivedCheck: { factors: ['cases'], equals: 'total' } });
    expect(spec.flexId).toBe('product');
    expect(spec.smallOrder).toEqual(['product', 'department', 'cases', 'total']);
    expect(spec.pop).toEqual(['cases', 'department']);
    expect(spec.stack).toEqual(['total']);
    expect(spec.chipOrder).toEqual(['department', 'cases', 'total']);
    expect(spec.columns.find((column) => column.id === 'total')?.mismatchBump).toBe(true);
  });

  it('plans a custom schema across widths without losing a field', () => {
    const fields: FieldDescriptor[] = [
      { id: 'product', label: 'Product', kind: 'text', flex: true },
      { id: 'department', label: 'Department', kind: 'text' },
      { id: 'cases', label: 'Cases', kind: 'number' },
      { id: 'total', label: 'Total', kind: 'number', role: 'subtotalSource' },
    ];
    const spec = buildPlanSpec(normalizeSchema(fields));
    for (let width = 200; width <= 1400; width += 11) {
      const plan = solveLineItemGridColumnPlan({ spec, containerWidth: width, work: [], mismatch: false });
      for (const id of ['product', 'department', 'cases', 'total']) {
        const places = (plan.visible.includes(id) ? 1 : 0) + (plan.chips.includes(id) ? 1 : 0);
        expect(places, `${id}@${width}`).toBe(1);
      }
    }
  });

  it('sums member floors for a merge without explicit floors', () => {
    const fields: FieldDescriptor[] = [
      { id: 'name', label: 'Name', kind: 'text', flex: true },
      { id: 'qty', label: 'Qty', kind: 'number', floor: 60 },
      { id: 'unit', label: 'Unit', kind: 'text', floor: 70 },
    ];
    const spec = buildPlanSpec(normalizeSchema(fields), { mergeFields: [['qty', 'unit']] });
    expect(spec.merges).toEqual([{ primary: 'qty', members: ['unit'], floor: 130, smallFloor: 130 }]);
  });

  it('fails loud when a layout hint names an unknown field', () => {
    expect(() =>
      buildPlanSpec(normalizeSchema([{ id: 'a', label: 'A', kind: 'text' }]), { layout: { pop: ['nope'] } }),
    ).toThrow(/unknown field id "nope"/);
  });
});
