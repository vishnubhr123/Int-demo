/**
 * LineItemEditorEditable — an internal, self-contained editable wrapper around
 * {@link LineItemEditor}.
 *
 * It owns a {@link useLineItemReviewState} session so the grid is EDITABLE
 * without the consumer wiring the hook themselves. Used by the Web Component
 * (which cannot call React hooks directly) to provide an editable, dynamic grid
 * out of the box. Every edit is reported through `onEdit` so a non-React host
 * can observe changes (e.g. emit a DOM CustomEvent).
 *
 * Works for both the invoice (omit `fields`) and any dynamic schema (pass
 * `fields` + `semantics`).
 *
 * @since 0.4.0
 */
import React from 'react';
import { LineItemEditor } from './LineItemEditor';
import { useLineItemReviewState } from './useLineItemReviewState';
import type { InvoiceLineItemSource, EditableLineItemField, AddedLineItem } from './types';
import type { FieldDescriptor, SemanticsConfig } from './schema';
import type { SelectOption } from '../../atoms/SingleSelect';

/** Props for {@link LineItemEditorEditable}. */
export interface LineItemEditorEditableProps {
  /** Rows source (invoice shape, or generic rows under `lineItems` in dynamic mode). */
  invoice: InvoiceLineItemSource;
  /** Dynamic field schema; omit for the invoice columns. */
  fields?: FieldDescriptor[];
  /** Opt-in semantics paired with `fields`. */
  semantics?: SemanticsConfig;
  /** Heading text. */
  heading?: string;
  /** UOM options (invoice select). */
  uomOptions?: SelectOption[];
  /** GL code options (invoice select). */
  glCodeOptions?: SelectOption[];
  /** Hide the GL column (invoice). */
  showGlCode?: boolean;
  /** Reported on every cell edit (rowId, fieldId, new value). */
  onEdit?: (rowId: string, fieldId: string, value: string) => void;
  /** Reported on every added row. */
  onAdd?: (row: Omit<AddedLineItem, 'rowId'>) => void;
  /** When false, the inline add-line row is never rendered. @default true */
  allowAddLine?: boolean;
  /** Render the panel's own header (heading + subtotal). @default true */
  showHeader?: boolean;
  /** Render the subtotal figure in the panel header. @default true */
  showSubtotal?: boolean;
}

/**
 * Editable `LineItemEditor` with an internally-owned review session.
 * @since 0.4.0
 */
export const LineItemEditorEditable: React.FC<LineItemEditorEditableProps> = ({
  invoice,
  fields,
  semantics,
  heading,
  uomOptions,
  glCodeOptions,
  showGlCode,
  onEdit,
  onAdd,
  allowAddLine = true,
  showHeader,
  showSubtotal,
}) => {
  const review = useLineItemReviewState();

  // Wrap editCell so the host is notified of every edit while session state
  // still updates (every field is editable by default; per-field `editable:false`
  // in the schema is still honored by the grid).
  const observedReview = React.useMemo(
    () => ({
      ...review,
      editCell: (rowId: string, field: EditableLineItemField, value: string) => {
        review.editCell(rowId, field, value);
        onEdit?.(rowId, field, value);
      },
    }),
    [review, onEdit],
  );

  return (
    <LineItemEditor
      invoice={invoice}
      review={observedReview}
      fields={fields}
      semantics={semantics}
      heading={heading}
      uomOptions={uomOptions}
      glCodeOptions={glCodeOptions}
      showGlCode={showGlCode}
      allowAddLine={allowAddLine}
      showHeader={showHeader}
      showSubtotal={showSubtotal}
      onAddLine={onAdd}
    />
  );
};

LineItemEditorEditable.displayName = 'LPLineItemEditorEditable';
