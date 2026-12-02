# Functional Design Plan — Unit 1 `data-entry-grid-core`

> Unit: `#[[file:aidlc-docs/inception/application-design/line-item-editor-schema-unit-of-work.md]]`
> Requirements: FR-1, FR-2, FR-3, FR-4, FR-8, FR-9, FR-10.
> Governing constraint: the invoice UI must remain pixel-identical (FR-13 / NFR-1), so this unit's engine must be a faithful generalization of the existing `ItemsGrid` + `lineItemLayout` behavior.

## Scope of this Unit
The generic grid foundation: render + edit arbitrary rows from a `FieldDescriptor[]` schema, with the existing wide-table / chip-band / stacked layouts, responsive solver, read-only mode, select fields, and schema-driven emptiness/required — all behavior-preserving.

## Design Questions

> These resolve the remaining shape decisions. Defaults are chosen to reproduce today's behavior exactly; answer to confirm or override.

### Q1 — `FieldDescriptor` exact shape
Confirm the descriptor interface (derived from Q3=C in requirements). Proposed:
```ts
interface FieldDescriptor {
  id: string;                 // row data key + layout field id
  label: string;              // header + chip label
  kind: 'text' | 'number';    // alignment, input mode, emptiness rule
  required?: boolean;         // default false
  width?: number;             // declared width (solver); default by kind
  floor?: number;             // min width (solver); default = width
  shortLabel?: string;        // header used at tight rungs; default = label
  align?: 'left' | 'right';   // default: 'right' if kind==='number', else 'left'
  editable?: boolean;         // default true
  selectOptions?: SelectOption[]; // present → edits via searchable select
  // role / validate / format / confidence are consumed in Unit 2 but declared here
}
```
A) Accept this shape as the Unit 1 descriptor (role/validate/format/confidence declared now, consumed in Unit 2) [recommended]
B) Keep Unit 1 descriptor minimal; add role/validate/format/confidence to the type in Unit 2
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q2 — Reserved row keys
Confirm the reserved system keys on a row (FR-1, Q2=B in requirements).
A) `rowId: string` (required) + `lineNumber?: number` (optional); all other keys are schema fields [recommended]
B) `rowId` only (no `lineNumber`; consumers who want a line number define it as a normal field)
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q3 — Reserved-key collision handling (NFR-5 security)
If a consumer's schema declares a field `id` equal to a reserved key (`rowId`/`lineNumber`), what happens?
A) Throw a developer-facing error at render (fail loud; reserved keys cannot be shadowed) [recommended]
B) Silently ignore the colliding field
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q4 — Default widths per `kind` when `width` omitted
To preserve today's look, the invoice preset will pass explicit widths. But for consumers who omit them, what defaults?
A) Reuse today's constants as defaults: text ≈ 113–220, number ≈ 90–105, with a sensible per-kind fallback (text 160/floor 120, number 100/floor 80) [recommended]
B) Single universal default for all fields regardless of kind
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q5 — Flex column (which field absorbs surplus width)
Today `itemName` (Description) is the flex column that grows to fill surplus. Generically:
A) The first field with `kind: 'text'` and no `selectOptions` is the flex column; consumer can override via an explicit `flex: true` on a descriptor [recommended]
B) Always the first field in schema order
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q6 — Keep the exact degradation ladder
The current solver stacks below a boundary and otherwise lays out all columns (scrolling horizontally when they exceed the container), with the `forceStacked` floor we added. Confirm:
A) Preserve the existing solver behavior exactly, generalized to arbitrary fields (same stackBoundary, floors, forceStacked, hysteresis config) [recommended]
B) Redesign the solver
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q7 — Read-only vs editable detection
Today review mode = presence of `callbacksRef`. Generically:
A) Grid is editable when an `onEditCell` callback (or callbacks object) is provided AND the field's `editable !== false`; read-only otherwise [recommended]
B) An explicit `readOnly` boolean prop controls it
C) Other (please describe after [Answer]: tag below)

[Answer]: A
