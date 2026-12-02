# Business Rules — Unit 2 `data-entry-grid-semantics`

| ID | Rule | Source |
|----|------|--------|
| BR-S01 | Subtotal sums the single `role: 'subtotalSource'` field across non-removed rows; `null` when the role is absent, there are no live rows, or any live row's value is missing. | FR-5 |
| BR-S02 | When no field has `subtotalSource`, the subtotal bar MUST NOT render. | FR-5 |
| BR-S03 | A `derivedCheck` flags a row when `product(resolvedFactors) ≉ equals` beyond `tolerance` (default 0.01). No `derivedCheck` → no mismatch logic. | FR-6 |
| BR-S04 | A factor entry that is a list resolves to the first non-null field value (preserves `catchweightQuantity ?? quantity`). | FR-6 |
| BR-S05 | Added rows use the computed `equals` value (product of factors), so they never mismatch — matching today's added-row extension behavior. | FR-6 |
| BR-S06 | A cell is flagged iff its field has `confidence: true`, supplied confidence is low/medium, and the cell is neither verified nor on a confirmed row. | FR-7 |
| BR-S07 | Row rollup = worst flagged tier (low beats medium beats high). | FR-7 |
| BR-S08 | The attention marker renders on `attentionField` (default = `subtotalSource`); a row shows it when it has any live flag OR a derived mismatch and is not confirmed/removed. | FR-7, Q5 |
| BR-S09 | With no `confidence: true` fields and no confidence data, the grid renders with NO flag/confirm chrome (plain editable grid). | FR-7 |
| BR-S10 | Stacked chip grouping follows `stackGroups` when present; otherwise one chip per field in schema order. | FR-11 |
| BR-S11 | `mergeFields` merges the listed field pair into one cell at tight rungs; absent → no merge. Generic grids omit the merged Qty·UOM unless configured. | Q7 |
| BR-S12 | The add-row form generates inputs from the schema: text vs select by `select`/`selectOptions`, numeric `inputMode`, honoring `required`/`editable`. Runtime select options come from a `selectOptions` map keyed by field id. | FR-12 |
| BR-S13 | Subtotal and derived-check logic MUST have a single implementation (`semantics.ts`); the invoice derivation (`lineItemReview.ts`) delegates to it. | Q9 |
| BR-S14 | All generalized semantics MUST reproduce the invoice behavior exactly when driven by the invoice preset (existing tests green). | NFR-1 |

## Property invariants (NFR-4)
- **P-S1**: Subtotal(rows) = arithmetic Σ of the subtotalSource field over live rows (associative/commutative; order-independent).
- **P-S2**: `derivedCheck` never flags when `|product − equals| ≤ tolerance`; always flags when `>`.
- **P-S3**: A fallback factor list resolves to the first non-null, or null when all are null (then the check is inconclusive → no flag).
- **P-S4**: Confirming a row removes all its flags and its mismatch marker.
