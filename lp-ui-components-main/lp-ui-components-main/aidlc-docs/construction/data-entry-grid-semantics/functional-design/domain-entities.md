# Domain Entities — Unit 2 `data-entry-grid-semantics`

> Opt-in domain semantics on top of the Unit 1 schema. Decisions Q1–Q9 = A (behavior-preserving).

## E1 — SubtotalConfig (FR-5)
Derived, not a new type: the subtotal field is the single `ResolvedColumn` with `role === 'subtotalSource'`. No separate config object.
- Subtotal = Σ(row[subtotalField.id]) over non-removed rows; `null` when no such field, no live rows, or any live row's value is missing.

## E2 — DerivedCheck (FR-6, FR-3-nuance)
```
interface DerivedCheck {
  factors: Array<string | string[]>;  // each entry: a field id, or a fallback list "first non-null"
  equals: string;                      // field id the product is compared against
  tolerance?: number;                  // default 0.01
}
```
- Invoice preset: `{ factors: [['catchweightQuantity','quantity'], 'unitPrice'], equals: 'extendedPrice', tolerance: 0.01 }`.
- A fallback list `['catchweightQuantity','quantity']` resolves to the first non-null value (preserves today's `catchweightQuantity ?? quantity`).

## E3 — ConfidenceData (FR-7)
Per-cell confidence supplied by the consumer, opt-in per field (`confidence: true`).
```
type Confidence = 'low' | 'medium' | 'high';
type CellConfidence = Record<string /*rowId*/, Record<string /*fieldId*/, Confidence>>;
```
- A cell is flagged when its confidence is low/medium, its field has `confidence: true`, and it is not verified/confirmed.
- Row rollup = worst tier among its flagged cells (low beats medium).

## E4 — AttentionField (FR-7, Q5)
The field the row-level attention marker renders on. Default = the `subtotalSource` field; overridable via `attentionField` in the semantics config. (Invoice: `extendedPrice`.)

## E5 — StackGroups (FR-11)
`stackGroups?: string[][]` — field ids per chip row in the stacked layout. When absent, one chip per field in schema order. Invoice preset:
```
[['itemName','extendedPrice'], ['catchweightQuantity','itemNumber','glCode'], ['quantity','uom','unitPrice']]
```

## E6 — MergeFields (FR-7-merge, Q7)
`mergeFields?: string[][]` — field-id pairs merged into one cell at tight rungs. Invoice preset: `[['quantity','uom']]` (the Qty·UOM cell). Omitted → no merging.

## E7 — ConfirmState (FR-7)
Reuses the existing session model: `confirmedRows`, `verifiedCells`. A confirmed row contributes no flags/mismatch. Generic grids that don't opt into confidence never surface confirm affordances.

## E8 — SemanticsConfig (aggregate)
Optional config object the grid accepts (all fields optional; all inert when absent):
```
interface SemanticsConfig {
  derivedCheck?: DerivedCheck;
  attentionField?: string;
  stackGroups?: string[][];
  mergeFields?: string[][];
}
```
Subtotal + confidence are driven by the schema (`role`/`confidence`) + supplied data, not this object.
