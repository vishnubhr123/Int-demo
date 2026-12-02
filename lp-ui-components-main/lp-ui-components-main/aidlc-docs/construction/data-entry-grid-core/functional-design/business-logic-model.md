# Business Logic Model — Unit 1 `data-entry-grid-core`

> Pure (DOM-free where possible) logic for the generic grid foundation. Generalizes the existing `lineItemLayout.ts` solver and `gridTypes.ts` emptiness logic from fixed invoice fields to an arbitrary `FieldDescriptor[]`.

## Modules

### M1 — Schema normalization (`normalizeSchema`)
Input: `FieldDescriptor[]`. Output: a resolved internal column model.
- Applies defaults (align by kind, width/floor per Q4, shortLabel = label, editable = true).
- Resolves the flex field (E4 / Q5).
- Validates: unique ids; no reserved-key collision (BR-C02 → throw). Fail loud (NFR-7).
- Pure; unit- and property-testable.

### M2 — Emptiness (`isValueEmpty`, `isFieldRequiredEmpty`)
Generalizes today's `isFieldEmpty`:
```
isValueEmpty(value, kind):
  kind === 'number' → value == null
  kind === 'text'   → value == null || String(value).trim() === ''
isFieldRequiredEmpty(row, field) = field.required && isValueEmpty(row[field.id], field.kind)
```
Replaces the hardcoded `NUMERIC_FIELDS`/`REQUIRED_FIELDS` with schema-derived values. (BR-C08/09, P-C3.)

### M3 — Layout solver (`solveGridLayout`)
A direct generalization of `solveLayout` in `lineItemLayout.ts`:
- Same `LayoutConfig` shape (sizing, headers, shortHeaders, mergedQtyUom*, hysteresis, stackBoundary).
- Builds the config from the normalized schema (M1) rather than `DEFAULT_LAYOUT_CONFIG` + `GRID_COLUMNS`.
- Preserves: candidate-field gating, flex allocation, stack decision, `forceStacked`, hysteresis (Q6/BR-C13).
- Pure, DOM-free (as today), enabling the existing property/unit tests to carry over.

### M4 — Cell presentation (`cellMode`, `cellDisplay`)
- `cellMode(field, editMode)` → `'readonly' | 'activatable' | 'editing'` per BR-C05/06.
- `cellDisplay(value, field)` → display string: numeric formatting for `kind='number'` (locale, 0–2 fraction digits as today); text passthrough. (Unit 2 may layer a `format` hook.)

### M5 — Input selection (`controlFor`)
Given a field + edit mode: returns a text input (with decimal `inputMode` when numeric) or a searchable select when `selectOptions` present (BR-C07). Mirrors today's `CellControl`/`TextCell` behavior and keyboard commit/cancel/arrow-nav.

## Data Flow
```
FieldDescriptor[] ──M1──▶ normalized columns ──┐
measured width ───────────────────────────────┼─M3─▶ Layout (visible, popped, stacked, widths)
LayoutConfig (from schema) ────────────────────┘
GridRow[] ──M2──▶ emptiness/required flags ────▶ renderer (table | chip-band | stacked)
                                     M4/M5 ────▶ per-cell quiet text | activatable button | input/select
```

## Error Handling
- Schema/row programming errors (reserved-key collision, duplicate id, missing `rowId`) → throw at normalize/render (fail loud, NFR-7, BR-C16).
- Optional/enrichment failures are deferred to Unit 2 (confidence absent, format throwing) and degrade gracefully there.

## Reuse / Refactor Note
Unit 1 will refactor the existing `ItemsGrid`/`lineItemLayout`/`gridTypes` internals into the generic `DataEntryGrid` engine. The invoice behavior is NOT changed in this unit; the invoice wiring (preset + wrappers) lands in Unit 3, at which point the existing `ItemsGrid` tests validate no UI drift.
