import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { resolveSelectionAggregation } from './selectionAggregation';

describe('resolveSelectionAggregation', () => {
  it('true → status bar aggregation, cell selection and the three modules (BR-70..BR-73)', () => {
    const r = resolveSelectionAggregation(true);
    if (!r.on) throw new Error('expected on');
    expect(r.modules).toHaveLength(3);
    expect(r.gridOptions).toEqual({
      cellSelection: true,
      suppressCellFocus: false,
      enableCellTextSelection: false,
      statusBar: { statusPanels: [{ statusPanel: 'agAggregationComponent', align: 'right' }] },
    });
  });

  it('only exactly true turns it on (property)', () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        expect(resolveSelectionAggregation(value).on).toBe(value === true);
      }),
    );
  });
});
