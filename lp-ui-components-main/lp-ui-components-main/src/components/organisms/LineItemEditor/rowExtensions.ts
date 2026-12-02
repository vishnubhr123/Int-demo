/**
 * Row extensions for {@link LineItemEditor} (and its internal grid).
 *
 * A host adds its own per-line behavior without the component growing a prop per feature:
 * - `actions`: extra items in the line's row menu (the three-dot menu), each with an optional Font Awesome icon.
 * - `indicators`: small icons shown after the line number, between it and the row menu.
 * - `mathMismatch`: the host decides which lines fail the arithmetic check (replaces the built-in check).
 * - `fieldPrefix`: short text before a field's value (e.g. `(-)` before Extended).
 * - `strip`: host content rendered as a full-width strip directly below the line (e.g. a charges editor). The strip
 *   is measured, so any height works and re-measures when its content changes.
 * - `onRowFocus` / `isRowActive`: link a line to something outside the grid (e.g. a document bounding box): the host
 *   hears when focus enters a line, and marks the line it considers active, which the gutter highlights.
 *
 * Memoize the object (and keep `strip` stable): the grid rebuilds its rows when `strip` changes and refreshes cells
 * when the object changes, so an inline object re-renders every cell on each parent render.
 *
 * `mathMismatch` runs once per line whenever the invoice, the columns or the callback itself changes, so keep it
 * stable and cheap. It runs during render: an exception it throws is not caught and fails the editor's render.
 *
 * Every callback receives a {@link LineItemRowContext} and is called during render, so it must be pure and cheap.
 * The host owns the state behind them (which lines are credits, which strips are open) and re-renders the editor with
 * new callbacks when that state changes.
 *
 * @since 0.2.34
 */
import type { ReactNode } from 'react';
import type { CellValue } from './schema';

/** What an extension callback knows about a line. */
export interface LineItemRowContext {
  /** Stable row identity (the `rowId` the host supplied). */
  rowId: string;
  /** 1-based line number as shown in the gutter. */
  lineNumber: number;
  /** The line is soft-removed (struck through). */
  removed: boolean;
  /** The line was added by the reviewer in this session. */
  added: boolean;
  /** Current field values keyed by field id (edits applied). */
  values: Readonly<Record<string, CellValue>>;
}

/** An extra row-menu item. */
export interface LineItemRowAction {
  /** Unique within the row. The built-in ids `remove` and `restore` are reserved. */
  id: string;
  /** Menu label. */
  label: string;
  /** Optional Font Awesome icon name (e.g. `'arrow-rotate-left'`). */
  icon?: string;
  /** Secondary line under the label, e.g. what the action does or why it is unavailable. */
  description?: string;
  /** Renders in the danger color. @default false */
  destructive?: boolean;
  /** Shown but not selectable. @default false */
  disabled?: boolean;
  /** Called when the reviewer picks the item. */
  onSelect: (row: LineItemRowContext) => void;
}

/** Tone of an indicator icon. */
export type LineItemRowIndicatorTone = 'neutral' | 'info' | 'warning' | 'danger';

/** An icon shown next to the line number. */
export interface LineItemRowIndicator {
  /** Unique within the row. */
  id: string;
  /** Font Awesome icon name. */
  icon: string;
  /** Accessible name and tooltip (e.g. "Return / credit line"). */
  label: string;
  /** @default 'neutral' */
  tone?: LineItemRowIndicatorTone;
}

/** The extension points. Each is optional and independent. */
export interface LineItemRowExtensions {
  /** Extra row-menu items for a line, listed before the built-in Delete line / Undo delete. */
  actions?: (row: LineItemRowContext) => ReadonlyArray<LineItemRowAction>;
  /** Indicator icons for a line. */
  indicators?: (row: LineItemRowContext) => ReadonlyArray<LineItemRowIndicator>;
  /** Content for a strip below the line, or `null`/`undefined` for none. */
  strip?: (row: LineItemRowContext) => ReactNode;
  /**
   * Short text shown before a field's value, e.g. `(-)` before Extended on a return line. Return undefined for none.
   */
  fieldPrefix?: (row: LineItemRowContext, fieldId: string) => string | undefined;
  /**
   * Called when keyboard or pointer focus enters any control of a line (not its strip). `fieldId` is the field whose
   * control took focus (for example `quantity`), or undefined for a control that is not a field (the row menu, the
   * confirm button). @since 0.2.40 for `fieldId`.
   */
  onRowFocus?: (row: LineItemRowContext, fieldId?: string) => void;
  /** Marks the line the host considers active; the gutter shows a brand-color bar and `data-active`. */
  isRowActive?: (row: LineItemRowContext) => boolean;
  /**
   * Marks one field of a line as the host's active field (for example the cell linked to a selected document box).
   * The field gets `data-active="true"` and a brand-colour outline. @since 0.2.40
   */
  isFieldActive?: (row: LineItemRowContext, fieldId: string) => boolean;
  /**
   * Host-supplied arithmetic mismatch for a line. When set, it replaces the editor's built-in check (for the invoice
   * preset, `(catchweightQuantity ?? quantity) x unitPrice` against `extendedPrice`). Use it when the shown amount is
   * not the value the check should compare against, for example a host that shows a calculated amount and compares
   * it with the amount read from the document. A mismatched line gets the attention marker and the confirm control,
   * as with the built-in check. Removed and confirmed lines never count as mismatched. Omit it to keep the built-in
   * check. @since 0.2.40
   */
  mathMismatch?: (row: LineItemRowContext) => boolean;
}

/** Reserved built-in row-menu ids. */
export const RESERVED_ROW_ACTION_IDS: ReadonlySet<string> = new Set(['remove', 'restore']);
