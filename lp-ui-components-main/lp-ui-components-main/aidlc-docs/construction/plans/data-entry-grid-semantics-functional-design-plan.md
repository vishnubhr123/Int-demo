# Functional Design Plan — Unit 2 `data-entry-grid-semantics`

> Unit: `#[[file:aidlc-docs/inception/application-design/line-item-editor-schema-unit-of-work.md]]`
> Requirements: FR-5 (subtotal), FR-6 (derived check), FR-7 (opt-in confidence/confirm), FR-11 (stack groups), FR-12 (schema add-row).
> Builds on Unit 1 schema (`FieldDescriptor.role`/`confidence`, `GenericGridRow`, `solveSchemaLayout`).
> Governing constraint: invoice behavior/UI unchanged (existing tests as contract).

## Scope
Generalize the invoice-specific semantics (currently in `lineItemReview.ts` + `ItemsTabPanel.tsx` + `ItemsGrid.tsx`) into schema-driven, opt-in capabilities so any platform can enable them by configuring the schema.

## Current invoice semantics being generalized
- Subtotal = sum of `extendedPrice` over live rows (`computeItemsSubtotal`).
- Math mismatch = `(catchweightQuantity ?? quantity) × unitPrice` vs `extendedPrice`, tolerance 1¢ (`hasMathMismatch`/`computeExpectedExtension`).
- Confidence/flag/confirm = low/medium unverified cells on `REVIEWABLE_FIELDS` carry a flag; row rollup + attention marker on the Extended cell; confirm clears.
- Stacked grouping = fixed 3 rows (Description+Extended / CatchWt+SKU+GL / Qty·UOM+UnitPrice).
- Add-row = fixed 6-field form (SKU, Description, UOM, Qty, Unit Price, GL Code).

## Design Questions (defaults preserve invoice behavior)

### Q1 — Subtotal configuration (FR-5)
A) Sum the single field with `role: 'subtotalSource'` across live rows; no subtotal bar when no field has the role. Invoice preset tags `extendedPrice`. [recommended]
B) Consumer passes an explicit subtotal accessor function.
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q2 — Derived (math-mismatch) check (FR-6)
A) Consumer supplies `derivedCheck { factors: string[], equals: string, tolerance?: number }`; the grid flags rows where `product(factors) ≉ equals`. Invoice preset: `{ factors: ['quantity','unitPrice'], equals: 'extendedPrice', tolerance: 0.01 }` with the catchweight-overrides-quantity nuance preserved via a factor-resolver. [recommended]
B) Consumer supplies a full `(row) => boolean` mismatch predicate.
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q3 — Catch-weight nuance in the derived check
Today the first factor is effectively `catchweightQuantity ?? quantity`. How to express generically?
A) Support a factor expressed as a fallback list `['catchweightQuantity','quantity']` meaning "first non-null"; invoice preset uses it. [recommended]
B) Drop the nuance; invoice preset keeps a custom predicate (Q2=B) only for invoice.
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q4 — Confidence / flag / confirm opt-in (FR-7)
A) Active only for fields with `confidence: true` AND when the consumer supplies per-cell confidence data; attention marker renders on the `subtotalSource` field (or a configurable `attentionField`), matching today. Confirm/verify clears flags. [recommended]
B) Always available for any field; consumer always supplies confidence data.
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q5 — Attention marker placement
Today the red marker lives on the Extended cell. Generically:
A) Render on the `subtotalSource` field by default; allow an explicit `attentionField` override in config. [recommended]
B) Render on the first `confidence: true` field.
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q6 — Stacked grouping (FR-11)
A) Consumer supplies `stackGroups: string[][]` (field ids per chip row); falls back to one chip per field in schema order. Invoice preset supplies today's 3-row grouping. [recommended]
B) Always one chip per field in schema order (drop configurable grouping).
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q7 — Merged Qty·UOM cell
Today a narrow rung merges Qty and UOM into one cell. Generically:
A) Keep as an invoice-preset-only behavior expressed via an optional `mergeFields` config `[['quantity','uom']]`; generic grids omit it unless configured. [recommended]
B) Drop the merged cell entirely.
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q8 — Add-row form (FR-12)
A) Generate the add-row inputs from the schema (respect `kind`, `select`/options, `required`, `editable`); invoice preset yields today's fields. Runtime select options passed via a `selectOptions` map keyed by field id. [recommended]
B) Keep the hardcoded invoice add-row; generalize later.
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q9 — Where the generalized logic lives
A) Add a pure `semantics.ts` (subtotal, derivedCheck, confidence helpers) in the LineItemEditor folder; `lineItemReview.ts` keeps the invoice derivation but delegates subtotal/mismatch to the generic helpers so there is one implementation. [recommended]
B) Duplicate generic logic separately from the invoice derivation.
C) Other (please describe after [Answer]: tag below)

[Answer]: A
