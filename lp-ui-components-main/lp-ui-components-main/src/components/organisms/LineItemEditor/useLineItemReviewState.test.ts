import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  useLineItemReviewState,
  lineItemReviewReducer,
  type LineItemReviewAction,
} from './useLineItemReviewState';
import { cellKey, EMPTY_REVIEW_STATE } from './lineItemReview';
import type { LineItemReviewState } from './types';

function freshState(): LineItemReviewState {
  return {
    confirmedRows: new Set(),
    verifiedCells: new Set(),
    edits: new Map(),
    removedRows: new Set(),
    addedRows: [],
  };
}

describe('lineItemReviewReducer identity', () => {
  it('each action returns a new top-level identity', () => {
    const actions: LineItemReviewAction[] = [
      { type: 'confirmRow', rowId: 'a' },
      { type: 'unconfirmRow', rowId: 'a' },
      { type: 'editCell', rowId: 'a', field: 'quantity', value: '2' },
      { type: 'removeRow', rowId: 'a' },
      { type: 'undoRemoveRow', rowId: 'a' },
      {
        type: 'addRow',
        row: {
          rowId: 'added:1',
          itemNumber: '',
          description: 'x',
          quantity: null,
          uom: '',
          unitPrice: null,
          extendedPrice: null,
          glCode: '',
        },
      },
    ];
    for (const action of actions) {
      const before = freshState();
      const after = lineItemReviewReducer(before, action);
      expect(after).not.toBe(before);
    }
  });

  it('confirmRow adds to a new Set, not mutating the prior', () => {
    const before = freshState();
    const after = lineItemReviewReducer(before, { type: 'confirmRow', rowId: 'a' });
    expect(after.confirmedRows).not.toBe(before.confirmedRows);
    expect(after.confirmedRows.has('a')).toBe(true);
    expect(before.confirmedRows.has('a')).toBe(false);
  });

  it('editCell writes a new Map and verifies the cell', () => {
    const before = freshState();
    const after = lineItemReviewReducer(before, {
      type: 'editCell',
      rowId: 'a',
      field: 'unitPrice',
      value: '9',
    });
    expect(after.edits).not.toBe(before.edits);
    expect(after.edits.get(cellKey('a', 'unitPrice'))).toBe('9');
    expect(after.verifiedCells.has(cellKey('a', 'unitPrice'))).toBe(true);
  });
});

describe('useLineItemReviewState', () => {
  it('never mutates the shared EMPTY_REVIEW_STATE', () => {
    const { result } = renderHook(() => useLineItemReviewState());
    act(() => result.current.confirmRow('a'));
    expect(EMPTY_REVIEW_STATE.confirmedRows.size).toBe(0);
  });

  it('confirmRow / unconfirmRow round-trips', () => {
    const { result } = renderHook(() => useLineItemReviewState());
    act(() => result.current.confirmRow('a'));
    expect(result.current.state.confirmedRows.has('a')).toBe(true);
    act(() => result.current.unconfirmRow('a'));
    expect(result.current.state.confirmedRows.has('a')).toBe(false);
  });

  it('removeRow / undoRemoveRow round-trips', () => {
    const { result } = renderHook(() => useLineItemReviewState());
    act(() => result.current.removeRow('a'));
    expect(result.current.state.removedRows.has('a')).toBe(true);
    act(() => result.current.undoRemoveRow('a'));
    expect(result.current.state.removedRows.has('a')).toBe(false);
  });

  it('editCell records the raw string', () => {
    const { result } = renderHook(() => useLineItemReviewState());
    act(() => result.current.editCell('a', 'quantity', '5'));
    expect(result.current.state.edits.get(cellKey('a', 'quantity'))).toBe('5');
  });

  it('addRow assigns a stable unique rowId and appends', () => {
    const { result } = renderHook(() => useLineItemReviewState());
    act(() =>
      result.current.addRow({
        itemNumber: '',
        description: 'A',
        quantity: null,
        uom: '',
        unitPrice: null,
        extendedPrice: null,
        glCode: '',
      }),
    );
    act(() =>
      result.current.addRow({
        itemNumber: '',
        description: 'B',
        quantity: null,
        uom: '',
        unitPrice: null,
        extendedPrice: null,
        glCode: '',
      }),
    );
    const rows = result.current.state.addedRows;
    expect(rows).toHaveLength(2);
    expect(rows[0].rowId).not.toBe(rows[1].rowId);
    expect(rows[0].description).toBe('A');
  });

  it('callbacks are stable across renders', () => {
    const { result, rerender } = renderHook(() => useLineItemReviewState());
    const first = result.current.confirmRow;
    rerender();
    expect(result.current.confirmRow).toBe(first);
  });
});
