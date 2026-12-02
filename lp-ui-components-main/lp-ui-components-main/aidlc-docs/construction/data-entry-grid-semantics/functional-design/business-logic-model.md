# Business Logic Model — Unit 2 `data-entry-grid-semantics`

> Pure, schema-driven generalizations of the invoice semantics currently in
> `lineItemReview.ts`. New module `semantics.ts`; `lineItemReview.ts` delegates
> so there is one implementation (Q9=A, BR-S13).

## Modules (new `semantics.ts`)

### M1 — `computeSubtotal(rows, columns)` (FR-5)
Finds the `role: 'subtotalSource'` column; sums `row[id]` over non-removed rows; returns `null` per BR-S01/02. Generalizes `computeItemsSubtotal`.

### M2 — `resolveFactor(row, factor)` (FR-6, BR-S04)
`factor: string | string[]` → number | null. String: `row[factor]`. List: first non-null `row[id]`. Preserves `catchweightQuantity ?? quantity`.

### M3 — `hasDerivedMismatch(row, check)` (FR-6)
`product = resolveFactor(each) ` (null if any factor null → inconclusive, no flag); compares to `row[check.equals]` within `tolerance` (default 0.01). Added rows never mismatch (BR-S05). Generalizes `hasMathMismatch` + `computeExpectedExtension`.

### M4 — `collectFlags(row, columns, confidence, confirmed, verified)` (FR-7)
For each `confidence: true` column: if supplied tier is low/medium and not verified/confirmed → flag; track worst-tier rollup. Generalizes `collectRowFlags` + `REVIEWABLE_FIELDS`.

### M5 — `rowNeedsAttention(row, columns, check, confidence, …)` (FR-7)
True when the row has any live flag (M4) OR a derived mismatch (M3), and is not confirmed/removed. Drives the marker on `attentionField` (default subtotalSource). Generalizes the `FlagMark` condition.

### M6 — `resolveStackGroups(columns, stackGroups)` (FR-11)
Returns chip-row groupings: `stackGroups` when provided (validated against known field ids), else one group per field in schema order. Generalizes the fixed 3-row stacked grouping.

### M7 — `resolveMerges(columns, mergeFields)` (Q7)
Returns merged cell descriptors for configured pairs; empty when absent. Generalizes the merged Qty·UOM cell.

## Data flow (invoice path, post-refactor)
```
lineItemReview.deriveLineItemReview(...)
  ├─ builds rows (unchanged)
  ├─ computeDerivedMetadata:
  │    ├─ flags/rollup ── delegates ─▶ semantics.collectFlags (invoice columns + cellConfidence)
  │    ├─ mismatch ────── delegates ─▶ semantics.hasDerivedMismatch (invoice derivedCheck)
  │    └─ subtotal ─────── delegates ─▶ semantics.computeSubtotal (subtotalSource = extendedPrice)
```
Identical outputs for the invoice preset → existing tests unchanged (BR-S14).

## Frontend wiring (ItemsGrid/ItemsTabPanel)
- `ItemsGrid` reads `stackGroups`/`mergeFields` (from preset) to drive the stacked/merged rendering via M6/M7 instead of hardcoded groupings.
- The add-row form becomes schema-generated (M-less; see frontend-components) driven by the schema + a runtime `selectOptions` map.
- `attentionField` + M5 drive the marker placement.

## Error handling
- Invalid `stackGroups`/`mergeFields`/`derivedCheck` referencing unknown field ids → throw at config resolution (fail loud, consistent with Unit 1 NFR-7).
- Missing confidence data for a `confidence: true` field → no flags (graceful; it's optional enrichment).
