# Code Summary — Unit 2 `data-entry-grid-semantics`

> Delivered the pure, schema-driven domain-semantics layer and wired the invoice
> derivation to delegate to it. Renderer consumption of the config (stacked
> grouping, merged cell, attention placement, schema add-row) is deferred to
> Unit 3, where a generic (non-invoice) consumer validates the dynamic path.

## Files created
- `src/components/organisms/LineItemEditor/semantics.ts` — pure M1–M7:
  `computeSubtotal`, `resolveFactor`, `hasDerivedMismatch`, `collectFlags`,
  `rowNeedsAttention`, `resolveStackGroups`, `resolveMerges` (fail-loud on unknown
  field ids in config).
- `src/components/organisms/LineItemEditor/semantics.test.ts` — unit tests (18).
- `src/components/organisms/LineItemEditor/semantics.pbt.test.ts` — property tests (9),
  P-S1 (subtotal = Σ, order-independent), P-S2 (tolerance boundary), P-S3 (null factor → inconclusive).

## Files modified
- `schema.ts` — added `Confidence`, `CellConfidence`, `DerivedCheck`, `SemanticsConfig`.
- `invoiceSchema.ts` — added `invoiceSemantics` preset (derivedCheck with the
  `catchweightQuantity ?? quantity` fallback + `extendedPrice` equals + 1¢ tolerance;
  `attentionField: 'extendedPrice'`; the 3-row `stackGroups`; `mergeFields: [['quantity','uom']]`).
- `lineItemReview.ts` — `computeItemsSubtotal` → `semantics.computeSubtotal`;
  `hasMathMismatch` → `semantics.hasDerivedMismatch` (one implementation, BR-S13).
  Removed the now-unused `CENT` constant.
- `index.ts` — additive exports of the semantics helpers, types, and `invoiceSemantics`.

## FR coverage (Unit 2 logic layer)
- FR-5 subtotal (logic delegated) · FR-6 derived check (incl. catch-weight fallback) ·
  FR-7 confidence/flag/attention helpers · FR-11 stack-group resolver · merge resolver (Q7).
- FR-12 (schema add-row) and the renderer consumption of FR-5/6/7/11 are DEFERRED to Unit 3.

## Verification
- `npx tsc --noEmit` → clean (verified during edits).
- `npx vitest run src/components/organisms/LineItemEditor` → **9 files, 148 tests passed**
  (94 pre-existing unchanged + 27 schema + 27 semantics).
- `lineItemReview.test.ts` → 32/32 (subtotal + mismatch behavior identical after delegation).
- Invoice UI/behavior unchanged (NFR-1): all pre-existing tests pass unmodified.

## Deferred to Unit 3 (renderer wiring + public API)
- `StackedRowView` builds chip rows from `resolveStackGroups`; merged cell from `resolveMerges`.
- `FlagMark` renders on `attentionField` via `rowNeedsAttention`.
- `SchemaAddRow` generalizes `AddLineRow` (schema-generated inputs + runtime `selectOptions`).
- Panel subtotal bar render-from-config.
- Rationale: these produce byte-identical invoice output and have no generic consumer
  to validate the dynamic branch until Unit 3 introduces the public `fields`/`semantics`
  API + a non-invoice story/test (seam-contract: validate the dynamic path with a real
  second consumer, not by asserting "identical" blind).
