# Domain Entities — Unit 1 `data-entry-grid-core`

> Technology-agnostic domain model for the generic grid foundation. Decisions: Q1–Q7 = A (behavior-preserving).

## E1 — FieldDescriptor
Describes one column. Only `id`, `label`, `kind` are mandatory.

| Attribute | Type | Default | Notes |
|-----------|------|---------|-------|
| `id` | string | — | Row data key AND layout field id. Must be unique; must not equal a reserved key (see E3). |
| `label` | string | — | Header text + stacked chip label. |
| `kind` | `'text' \| 'number'` | — | Drives alignment, input mode, and emptiness rule. |
| `required` | boolean | `false` | Participates in required-empty detection (E5). |
| `width` | number | per-kind default (Q4) | Declared width for the solver. |
| `floor` | number | `width` | Minimum width before stacking. |
| `shortLabel` | string | `label` | Header at tight rungs. |
| `align` | `'left' \| 'right'` | `'right'` if `kind='number'`, else `'left'` | Cell/header alignment. |
| `editable` | boolean | `true` | When `false`, cell is always read-only. |
| `flex` | boolean | derived (E4) | Marks the surplus-absorbing column; one per schema. |
| `selectOptions` | `SelectOption[]` | — | Present → edits via searchable select; else text input. |
| `role` | `'subtotalSource' \| …` | — | **Declared here; consumed in Unit 2.** |
| `validate` | `(value, row) => string \| null` | — | **Declared here; consumed in Unit 2.** |
| `format` | `(value) => string` | — | **Declared here; consumed in Unit 2.** |
| `confidence` | boolean | `false` | **Declared here; consumed in Unit 2.** |

Per-kind width defaults (Q4): text → `width 160, floor 120`; number → `width 100, floor 80`. The invoice preset (Unit 3) supplies explicit widths matching today's constants, so the invoice UI is unchanged.

## E2 — GridRow (generic)
A row is a record keyed by field id plus reserved system keys.

```
GridRow = {
  rowId: string;         // reserved — required, stable identity
  lineNumber?: number;   // reserved — optional leading "#"
  [fieldId: string]: string | number | null;  // schema fields
}
```

System presentation flags that remain (set by the host, not the consumer schema): `removed`, `added`. These drive strikethrough/added styling exactly as today. (Confidence/confirm/flag state is Unit 2.)

## E3 — ReservedKeys
`{ 'rowId', 'lineNumber' }`. A schema field whose `id` equals a reserved key is a developer error → **fail loud** at render (Q3, NFR-5). Reserved keys cannot be shadowed by consumer fields.

## E4 — FlexField resolution (Q5)
The flex column = the descriptor with explicit `flex: true`; if none, the first field with `kind: 'text'` and no `selectOptions`; if none, no flex column (table scrolls horizontally when columns exceed the container). Mirrors today's `itemName`-as-flex behavior.

## E5 — Emptiness rule (FR-4)
Derived from `kind`:
- `number` → empty when value is `null`.
- `text` → empty when value is `null` or `trim() === ''`.
Required-empty = `required === true` AND empty. No hardcoded field list (generalizes today's `isFieldEmpty` + `REQUIRED_FIELDS`).

## E6 — Layout (reused)
The existing `Layout` / `VisibleColumn` / `LayoutRung` model is reused unchanged in meaning; its inputs become the generic schema (E1) instead of fixed `GRID_COLUMNS`. Solver behavior preserved exactly (Q6), including `forceStacked`, floors, hysteresis, and stack boundary.

## Non-domain (explicitly out of Unit 1)
`role`/`validate`/`format`/`confidence` are only *declared* on E1; their behavior (subtotal, derived check, confidence/confirm, stack groups, add-row) is Unit 2.
