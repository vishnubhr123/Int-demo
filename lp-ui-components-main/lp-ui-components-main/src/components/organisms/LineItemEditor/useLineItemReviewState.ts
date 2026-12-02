/**
 * Session review-state hook for the Line-Item Editor.
 *
 * Holds copy-on-write {@link LineItemReviewState} behind a `useReducer`. Every
 * action returns a brand-new state identity (new Set/Map/array), so consumers
 * can rely on referential equality to detect change. There is no persistence —
 * this is purely in-session review scratch state.
 *
 * @since 0.3.0
 */
import { useCallback, useMemo, useReducer } from 'react';
import { EMPTY_REVIEW_STATE, cellKey } from './lineItemReview';
import type {
  AddedLineItem,
  EditableLineItemField,
  LineItemReviewState,
} from './types';

/** Discriminated union of every review action. */
export type LineItemReviewAction =
  | { type: 'confirmRow'; rowId: string }
  | { type: 'unconfirmRow'; rowId: string }
  | { type: 'editCell'; rowId: string; field: EditableLineItemField; value: string }
  | { type: 'removeRow'; rowId: string }
  | { type: 'undoRemoveRow'; rowId: string }
  | { type: 'addRow'; row: AddedLineItem }
  | { type: 'reset' };

let addedRowSeq = 0;
/** Generate a stable, unique rowId for a reviewer-added row. */
function nextAddedRowId(): string {
  addedRowSeq += 1;
  return `added:${addedRowSeq}:${Date.now().toString(36)}`;
}

/** Copy a readonly Set with one member added. */
function setWith(src: ReadonlySet<string>, value: string): Set<string> {
  const next = new Set(src);
  next.add(value);
  return next;
}

/** Copy a readonly Set with one member removed. */
function setWithout(src: ReadonlySet<string>, value: string): Set<string> {
  const next = new Set(src);
  next.delete(value);
  return next;
}

/**
 * Pure reducer. Exported for direct unit testing without React.
 * @since 0.3.0
 */
export function lineItemReviewReducer(
  state: LineItemReviewState,
  action: LineItemReviewAction,
): LineItemReviewState {
  switch (action.type) {
    case 'confirmRow':
      return { ...state, confirmedRows: setWith(state.confirmedRows, action.rowId) };

    case 'unconfirmRow':
      return { ...state, confirmedRows: setWithout(state.confirmedRows, action.rowId) };

    case 'editCell': {
      const key = cellKey(action.rowId, action.field);
      const edits = new Map(state.edits);
      edits.set(key, action.value);
      // Editing a cell also re-verifies it (the reviewer touched it).
      const verifiedCells = setWith(state.verifiedCells, key);
      return { ...state, edits, verifiedCells };
    }

    case 'removeRow':
      return { ...state, removedRows: setWith(state.removedRows, action.rowId) };

    case 'undoRemoveRow':
      return { ...state, removedRows: setWithout(state.removedRows, action.rowId) };

    case 'addRow':
      return { ...state, addedRows: [...state.addedRows, action.row] };

    case 'reset':
      return freshState();

    default:
      return state;
  }
}

/** A fresh, independent empty state (never shares EMPTY_REVIEW_STATE's collections). */
function freshState(): LineItemReviewState {
  return {
    confirmedRows: new Set(),
    verifiedCells: new Set(),
    edits: new Map(),
    removedRows: new Set(),
    addedRows: [],
  };
}

/** Dispatch helpers returned by {@link useLineItemReviewState}. */
export interface UseLineItemReviewStateReturn {
  /** The current session review state. */
  state: LineItemReviewState;
  /** Mark a row confirmed (quiets its cell + math flags). */
  confirmRow: (rowId: string) => void;
  /** Undo a row confirmation. */
  unconfirmRow: (rowId: string) => void;
  /** Record a raw string edit for a cell (also verifies that cell). */
  editCell: (rowId: string, field: EditableLineItemField, value: string) => void;
  /** Soft-remove a row (stays in the list for strikethrough). */
  removeRow: (rowId: string) => void;
  /** Undo a soft-removal. */
  undoRemoveRow: (rowId: string) => void;
  /** Append a reviewer-added row; a stable rowId is assigned here. */
  addRow: (row: Omit<AddedLineItem, 'rowId'>) => void;
  /** Reset all session state. */
  reset: () => void;
}

/**
 * Session review-state hook. All updates are copy-on-write; the returned
 * callbacks are stable across renders.
 *
 * @param initialState optional seed; defaults to a fresh empty state.
 * @since 0.3.0
 */
export function useLineItemReviewState(
  initialState: LineItemReviewState = EMPTY_REVIEW_STATE,
): UseLineItemReviewStateReturn {
  // Seed from a fresh clone so the shared frozen EMPTY_REVIEW_STATE is never mutated.
  const [state, dispatch] = useReducer(
    lineItemReviewReducer,
    initialState,
    (seed) =>
      seed === EMPTY_REVIEW_STATE
        ? freshState()
        : {
            confirmedRows: new Set(seed.confirmedRows),
            verifiedCells: new Set(seed.verifiedCells),
            edits: new Map(seed.edits),
            removedRows: new Set(seed.removedRows),
            addedRows: [...seed.addedRows],
          },
  );

  const confirmRow = useCallback((rowId: string) => dispatch({ type: 'confirmRow', rowId }), []);
  const unconfirmRow = useCallback(
    (rowId: string) => dispatch({ type: 'unconfirmRow', rowId }),
    [],
  );
  const editCell = useCallback(
    (rowId: string, field: EditableLineItemField, value: string) =>
      dispatch({ type: 'editCell', rowId, field, value }),
    [],
  );
  const removeRow = useCallback((rowId: string) => dispatch({ type: 'removeRow', rowId }), []);
  const undoRemoveRow = useCallback(
    (rowId: string) => dispatch({ type: 'undoRemoveRow', rowId }),
    [],
  );
  const addRow = useCallback(
    (row: Omit<AddedLineItem, 'rowId'>) =>
      dispatch({ type: 'addRow', row: { ...row, rowId: nextAddedRowId() } }),
    [],
  );
  const reset = useCallback(() => dispatch({ type: 'reset' }), []);

  return useMemo(
    () => ({ state, confirmRow, unconfirmRow, editCell, removeRow, undoRemoveRow, addRow, reset }),
    [state, confirmRow, unconfirmRow, editCell, removeRow, undoRemoveRow, addRow, reset],
  );
}
