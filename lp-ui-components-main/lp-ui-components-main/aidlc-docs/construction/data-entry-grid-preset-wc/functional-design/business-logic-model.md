# Business Logic Model — Unit 3 `data-entry-grid-preset-wc`

> Assembles the public generic component, wires the deferred renderer config, keeps
> the invoice as a preset wrapper, and adds the Web Component. Reuses Units 1–2
> logic (schema solver, semantics helpers); no new pure algorithms.

## Components / modules

### M1 — `DataEntryGrid` (new public React component)
- Normalizes `fields` (Unit 1 `normalizeSchema`), solves layout (`solveSchemaLayout`), resolves semantics (`resolveStackGroups`/`resolveMerges`, `attentionField`, `computeSubtotal`, `collectFlags`/`rowNeedsAttention`).
- Renders via the existing `ItemsGrid` renderers (now config-driven, M3) + a subtotal bar + `SchemaAddRow`.
- Props: E1 `DataEntryGridProps`.

### M2 — Invoice wrapper delegation
- `ItemsTabPanel` builds its grid by feeding `invoiceSchema` + `invoiceSemantics` + `selectOptions {uom,glCode}` to the shared renderers. Its subtotal, add-row, and flag paths continue to work exactly as today (the derivation already delegates subtotal/mismatch to `semantics.ts`).
- `LineItemEditor` barrel unchanged.

### M3 — Config-driven renderers (the deferred Unit 2 wiring)
Edits in `ItemsGrid.tsx`:
- `StackedRowView` iterates `resolveStackGroups(columns, stackGroups)` → one `StackChip` per field per group row; label = column `label`, numeric/align from column, value by `row[fieldId]`, activatable/editable by Unit 1 rules. Invoice preset's groups reproduce the fixed 3-row layout.
- Merged cell: iterate `resolveMerges(columns, mergeFields)`; for each pair render the combined cell (invoice Qty·UOM). No merges → separate cells.
- `FlagMark`: render on `attentionField` when `rowNeedsAttention(row, { hasFlag, check, confirmed })`.
- All default to invoice values when the invoice wrapper calls them, so output is byte-identical.

### M4 — `SchemaAddRow` (edits in `ItemsTabPanel.tsx`)
Maps editable schema fields → `InputField`/`SingleSelect`; options from `selectOptions[fieldId]`; required gating; emits a generic draft `Record<fieldId,string>`. Invoice preset yields today's six fields + "Add line".

### M5 — Web Component (`<lp-data-entry-grid>`)
- New element extending `LPWebComponentBase`; renders `DataEntryGrid`.
- Reads `fields`/`rows`/`semantics`/`confidence`/`selectOptions`/callbacks from JS PROPERTIES (getter/setter backing fields that re-render on set). No `observedAttributes` for the schema.
- `register.ts` side-effect entry; existing `<lp-line-item-editor>` untouched.

## Data flow (both consumers → one renderer)
```
Invoice:  ItemsTabPanel → (invoiceSchema, invoiceSemantics, selectOptions, invoice rows) ─┐
Generic:  DataEntryGrid  → (fields, semantics, selectOptions, rows) ──────────────────────┼─▶ ItemsGrid (config-driven renderers, M3)
WC:       <lp-data-entry-grid> → DataEntryGrid (props) ────────────────────────────────────┘
```

## Error handling
- Config resolution fails loud on unknown field ids / reserved-key collision (BR-P14, reuses Unit 1/2 throws).
- Optional enrichment (no confidence data, format throw) degrades gracefully.

## Risk control (UI preservation)
- Invoice renders through the SAME renderers with the invoice preset → the 94 existing tests are the drift detector.
- The generic story/test (BR-P12) proves the dynamic branch independently, so "config-driven" is validated by a real second consumer (not asserted blind).
