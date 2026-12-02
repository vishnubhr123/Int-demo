/**
 * EditableGridCellSelect — a dense, staged single-select editor for a grid cell renderer or editor.
 *
 * Unlike the immediate-selection {@link QuietGridCellSelectEditor}, this one stages the choice:
 * picking an option only changes a draft; the value is written when the user presses Save and is
 * discarded on Cancel. It carries explicit status so a host can show the full save lifecycle in
 * the cell: `idle`, `editing`, `saving` (controls disabled, `aria-busy`), `saved` (a polite
 * "Saved" confirmation) and `error` (the select shows the error and `errorText`, keeping the draft
 * so the user can retry).
 *
 * Ported from the design system (`EditableGridCellSelect`), composed from lp-ui-components'
 * `SingleSelect` and `Button`. DS class names are kept; styles are injected inline once per
 * document/shadow root.
 *
 * @since 0.2.32
 */
import React, { useRef, useState } from 'react';
import { Button } from '../../atoms/Button';
import { SingleSelect } from '../../atoms/SingleSelect';
import type { SelectOption } from '../../atoms/SingleSelect';
import { useInjectStyles } from './useInjectStyles';

/** Explicit edit, save, success, and recovery states for the cell editor. */
export type EditableGridCellSelectStatus = 'idle' | 'editing' | 'saving' | 'saved' | 'error';

/** Props for the staged single-select grid cell editor. */
export interface EditableGridCellSelectProps {
  /** Accessible and visible name of the edited column or value. */
  label: string;
  /** The committed value. Resets the draft whenever it changes. */
  value?: string;
  /** Available options. */
  options: SelectOption[];
  /** Current edit lifecycle state. @default 'editing' */
  status?: EditableGridCellSelectStatus;
  /** Recovery text shown when `status` is `error`. */
  errorText?: string;
  /** Disables the whole editor. */
  disabled?: boolean;
  /** Called with the staged value when Save is pressed. */
  onCommit?: (value: string) => void | Promise<void>;
  /** Called when Cancel is pressed (the draft is reset first). */
  onCancel?: () => void;
}

const STYLE_ID = 'editable-grid-cell-select';

const EDITABLE_GRID_CELL_SELECT_STYLES = `
.editable-grid-cell-select {
  display: grid;
  gap: 8px;
  min-width: 220px;
  padding: 8px;
  background: var(--lp-color-surface, #ffffff);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  color: var(--lp-color-text, #31374a);
}
.editable-grid-cell-select-actions {
  display: flex;
  min-width: 0;
  margin: 0;
  border: 0;
  padding: 0;
  justify-content: flex-end;
  gap: 8px;
}
.editable-grid-cell-select-actions button {
  min-height: 32px;
  padding-block: 4px;
}
.editable-grid-cell-select-feedback {
  color: var(--lp-color-success, #0f7b4f);
  font-size: 12px;
}
`;

const ERROR_FALLBACK = 'The value could not be saved.';

/**
 * Dense, staged single-select editor for a grid cell.
 * @since 0.2.32
 */
export function EditableGridCellSelect({
  label,
  value,
  options,
  status = 'editing',
  errorText,
  disabled,
  onCommit,
  onCancel,
}: Readonly<EditableGridCellSelectProps>): React.ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  useInjectStyles(rootRef, STYLE_ID, EDITABLE_GRID_CELL_SELECT_STYLES);

  // The draft resets whenever the committed value changes. Done by adjusting state during render
  // (React's recommended "reset state on prop change" pattern) rather than in an effect, which
  // would paint one frame with the stale draft.
  const [draftValue, setDraftValue] = useState(value);
  const [committedValue, setCommittedValue] = useState(value);
  if (value !== committedValue) {
    setCommittedValue(value);
    setDraftValue(value);
  }

  const isSaving = status === 'saving';
  const isDisabled = Boolean(disabled) || isSaving;

  return (
    <div
      ref={rootRef}
      className={`editable-grid-cell-select status-${status}`}
      aria-busy={isSaving || undefined}
    >
      <SingleSelect
        label={label}
        value={draftValue}
        options={options}
        disabled={isDisabled}
        errorText={status === 'error' ? (errorText ?? ERROR_FALLBACK) : undefined}
        onChange={setDraftValue}
      />
      <fieldset className="editable-grid-cell-select-actions" aria-label={`${label} edit actions`}>
        <Button
          variant="secondary"
          disabled={isDisabled}
          onClick={() => {
            setDraftValue(value);
            onCancel?.();
          }}
        >
          Cancel
        </Button>
        <Button
          disabled={isDisabled || !draftValue || draftValue === value}
          onClick={() => {
            if (draftValue) void onCommit?.(draftValue);
          }}
        >
          {isSaving ? 'Saving' : 'Save'}
        </Button>
      </fieldset>
      {status === 'saved' ? (
        <output className="editable-grid-cell-select-feedback">Saved</output>
      ) : null}
    </div>
  );
}
