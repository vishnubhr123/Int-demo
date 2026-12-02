/**
 * SchemaAddRow — a schema-generated add-line form for the generic DataEntryGrid.
 *
 * Mirrors the invoice `AddLineRow`, but generates its inputs from the field
 * schema instead of hardcoded invoice fields: each editable field becomes a
 * text/number `InputField` or a searchable `SingleSelect` (when `select`), with
 * required gating on the submit button. Emits a generic draft keyed by field id.
 *
 * @since 0.4.0
 */
import React, { useState } from 'react';
import { Button } from '../../atoms/Button';
import { InputField } from '../../atoms/InputField';
import { SingleSelect, type SelectOption } from '../../atoms/SingleSelect';
import type { ResolvedColumn } from './schema';

const ADDROW_STYLES = `
.lp-deg-addline { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; }
.lp-deg-addline__field { min-width: 120px; }
`;

/** Props for {@link SchemaAddRow}. */
export interface SchemaAddRowProps {
  /** Resolved columns (editable fields become inputs). */
  columns: ResolvedColumn[];
  /** Runtime select options keyed by field id. */
  selectOptions?: Record<string, SelectOption[]>;
  /** Called with the draft (keyed by field id) on submit. */
  onSubmit: (draft: Record<string, string>) => void | Promise<void>;
  /** Submit button label. @default 'Add line' */
  submitLabel?: string;
}

/**
 * The schema-generated add-line form.
 * @since 0.4.0
 */
export const SchemaAddRow: React.FC<SchemaAddRowProps> = ({
  columns,
  selectOptions,
  onSubmit,
  submitLabel = 'Add line',
}) => {
  const editable = columns.filter((c) => c.editable);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);

  const set = (id: string, value: string) => setDraft((d) => ({ ...d, [id]: value }));

  // Submit is enabled only when every required editable field has a value.
  const requiredIds = editable.filter((c) => c.required).map((c) => c.id);
  const canSubmit = requiredIds.every((id) => (draft[id] ?? '').trim() !== '');

  const submit = async () => {
    if (!canSubmit || adding) return;
    setAdding(true);
    try {
      await onSubmit(draft);
      setDraft({});
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="lp-deg-addline" data-testid="lp-deg-addline">
      <style>{ADDROW_STYLES}</style>
      {editable.map((col) => (
        <div className="lp-deg-addline__field" key={col.id}>
          {col.select ? (
            <SingleSelect
              label={col.label}
              size="sm"
              portal
              options={selectOptions?.[col.id] ?? col.selectOptions ?? []}
              value={draft[col.id] ?? ''}
              onChange={(v) => set(col.id, v)}
            />
          ) : (
            <InputField
              label={col.label}
              size="sm"
              numeric={col.kind === 'number'}
              inputMode={col.kind === 'number' ? 'decimal' : undefined}
              value={draft[col.id] ?? ''}
              onChange={(v) => set(col.id, v)}
            />
          )}
        </div>
      ))}
      <Button
        variant="primary"
        size="sm"
        loading={adding}
        disabled={adding || !canSubmit}
        onClick={() => void submit()}
      >
        {submitLabel}
      </Button>
    </div>
  );
};

SchemaAddRow.displayName = 'LPSchemaAddRow';
