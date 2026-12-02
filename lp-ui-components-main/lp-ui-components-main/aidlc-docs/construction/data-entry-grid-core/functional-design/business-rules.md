# Business Rules — Unit 1 `data-entry-grid-core`

> Each rule traces to an FR and, where relevant, to the existing behavior it preserves.

| ID | Rule | Source |
|----|------|--------|
| BR-C01 | A row MUST carry a unique `rowId`; it is the React key and identity for edit/remove tracking. | FR-1 |
| BR-C02 | A schema field `id` equal to a reserved key (`rowId`/`lineNumber`) MUST throw a developer-facing error at render (fail loud). | FR-1, NFR-5, Q3 |
| BR-C03 | Column headers, short headers, and stacked chip labels MUST come from `label`/`shortLabel`; never from hardcoded field names. | FR-3 |
| BR-C04 | `shortLabel` defaults to `label`; it is used only at solver rung ≥ 2 (tight widths), exactly as today. | FR-3, FR-10 |
| BR-C05 | A cell is editable iff the grid is in edit mode AND the field's `editable !== false`. Read-only mode renders quiet text with no inputs, buttons, or actions column. | FR-8, Q7 |
| BR-C06 | Edit mode is active when an edit callback (`onEditCell`/callbacks ref) is supplied; its absence = read-only. | FR-8, Q7 |
| BR-C07 | A field with `selectOptions` edits via a searchable select; every other editable field edits via a text input with `inputMode` = decimal when `kind='number'`. | FR-9 |
| BR-C08 | Emptiness: `number` empty ⇔ `null`; `text` empty ⇔ `null` or whitespace-only. | FR-4, E5 |
| BR-C09 | Required-empty attention applies only when `required === true` and the value is empty (BR-C08). No hardcoded required list. | FR-4 |
| BR-C10 | Numeric fields render right-aligned with tabular numerals; `align` overrides the kind default. | FR-10 |
| BR-C11 | The solver sizes columns from each descriptor's `width`/`floor` and schema order; omitted widths use per-kind defaults (text 160/120, number 100/80). | FR-10, Q4 |
| BR-C12 | Exactly one flex column absorbs surplus width, resolved per E4; it never shrinks below its floor. | FR-10, Q5 |
| BR-C13 | The degradation ladder (floors → short headers → stacked) and `forceStacked`/hysteresis/stackBoundary behavior MUST match the existing solver exactly. | FR-10, Q6 |
| BR-C14 | Narrowing MUST NOT introduce a horizontal scrollbar where stacking applies; when declared widths exceed the container above the stack boundary, the table keeps full width and the viewport scrolls (existing behavior). | FR-10 |
| BR-C15 | Activatable (double-click-to-edit) cells MUST render as native `<button>` (not `role="button"`), and card grouping as `<fieldset>` with `aria-label`, preserving the current accessibility posture. | NFR-6 |
| BR-C16 | The primary render path MUST fail loud on schema/row programming errors (e.g., reserved-key collision, missing `rowId`) rather than rendering empty. | NFR-7 |
| BR-C17 | Consumer-supplied `label`/`shortLabel`/`selectOptions` text MUST be rendered as text (no HTML injection). | NFR-5 |

## Preserved-behavior invariants (for property tests, NFR-4)
- **P-C1**: For any schema + width ≥ stackBoundary, every candidate field appears as a visible column (nothing silently dropped).
- **P-C2**: For any schema + width in the stacked range (or `forceStacked`), `stacked === true` and no horizontal overflow is produced.
- **P-C3**: Emptiness(value, kind) is total and matches E5 for all `string | number | null` inputs.
- **P-C4**: Column allocation total width ≥ sum of floors; flex column ≥ its floor.
