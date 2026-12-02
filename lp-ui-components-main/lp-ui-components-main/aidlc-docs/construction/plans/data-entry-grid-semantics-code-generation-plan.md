# Code Generation Plan — Unit 2 `data-entry-grid-semantics` (in place)

> Design: `#[[file:aidlc-docs/construction/data-entry-grid-semantics/functional-design/business-logic-model.md]]`.
> FRs: FR-5, FR-6, FR-7, FR-11, FR-12. All work in `src/components/organisms/LineItemEditor/`.
> Governing constraint: invoice behavior/UI unchanged — existing tests pass unmodified (NFR-1).

## Approach
Add a pure `semantics.ts` (one implementation of subtotal / derived-check / confidence / grouping / merges), have `lineItemReview.ts` delegate to it, and drive the subtotal bar, attention marker, stacked grouping, merged cell, and add-row from schema config. The invoice preset supplies the config so output is identical.

## Steps

> **Re-scope (approved):** Steps 5–8 (renderer consumption of the semantics config:
> stacked grouping, merged cell, attention placement, schema add-row) are DEFERRED to
> Unit 3, where the public generic API + a non-invoice consumer validate the dynamic
> rendering path end-to-end (seam-contract). Unit 2 delivers the verified pure logic
> layer + delegation + preset + exports + tests.

- [x] **Step 1 — Semantics config types** (edit `schema.ts`)
  Add `DerivedCheck`, `CellConfidence`, `Confidence`, `SemanticsConfig` (derivedCheck, attentionField, stackGroups, mergeFields). JSDoc. FR-5, FR-6, FR-7, FR-11.

- [x] **Step 2 — Pure semantics module** (new `semantics.ts`)
  `computeSubtotal` (M1), `resolveFactor` (M2), `hasDerivedMismatch` (M3), `collectFlags` (M4), `rowNeedsAttention` (M5), `resolveStackGroups` (M6), `resolveMerges` (M7). Fail-loud on unknown field ids in config. FR-5, FR-6, FR-7, FR-11.

- [x] **Step 3 — Delegate invoice derivation** (edit `lineItemReview.ts`): subtotal + mismatch delegate to semantics.ts
  Route `computeItemsSubtotal` → `semantics.computeSubtotal`, `hasMathMismatch` → `semantics.hasDerivedMismatch` (invoice derivedCheck with catchweight fallback), `collectRowFlags` → `semantics.collectFlags`. Keep exported function signatures stable. BR-S13/14.

- [x] **Step 4 — Invoice semantics preset** (edit `invoiceSchema.ts`): `invoiceSemantics`
  Export `invoiceSemantics: SemanticsConfig` = `{ derivedCheck: { factors: [['catchweightQuantity','quantity'],'unitPrice'], equals: 'extendedPrice', tolerance: 0.01 }, attentionField: 'extendedPrice', stackGroups: [[...]], mergeFields: [['quantity','uom']] }` matching today.

- [→] **Step 5 — Stacked grouping + merged cell from config** — DEFERRED to Unit 3 (renderer consumes `resolveStackGroups`/`resolveMerges`; validated by a generic consumer). FR-11, Q7.

- [→] **Step 6 — Attention marker from config** — DEFERRED to Unit 3 (`FlagMark` on `attentionField` via `rowNeedsAttention`). FR-7.

- [→] **Step 7 — Schema-generated add-row** — DEFERRED to Unit 3 (`SchemaAddRow` from schema + runtime `selectOptions`). FR-12.

- [→] **Step 8 — Subtotal bar delegation** — subtotal LOGIC already delegated via `lineItemReview` (Step 3); the panel-level render-from-config wiring moves to Unit 3. FR-5.

- [x] **Step 9 — Barrel exports** (edit `index.ts`): semantics helpers + types + `invoiceSemantics`.

- [x] **Step 10 — Tests**: `semantics.test.ts` (18) + `semantics.pbt.test.ts` (9); all existing tests unchanged & green.

- [x] **Step 11 — Code summary** (`aidlc-docs/construction/data-entry-grid-semantics/code/code-summary.md`)

## Verification (this unit; full suite at Build & Test)
- tsc clean; `npx vitest run src/components/organisms/LineItemEditor` (existing + new green).
- Invoice stories/tests unchanged (subtotal, marker, stacked grouping, merged cell, add-row).
