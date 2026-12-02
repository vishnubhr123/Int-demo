# Unit / Integration Test Instructions — DataEntryGrid

## Run the component suite
```bash
npx vitest run src/components/organisms/LineItemEditor
```
Expected: all tests pass. Current: **10 files, 157 tests passed**.

Breakdown:
- Invoice (unchanged, regression contract — NFR-1): `ItemsGrid.test.tsx` (29), `ItemsTabPanel`/derivation/layout/hook suites.
- Generic schema (Unit 1): `schema.test.ts` (19), `schema.pbt.test.ts` (8 property-based).
- Generic semantics (Unit 2): `semantics.test.ts` (18), `semantics.pbt.test.ts` (9 property-based).
- Generic grid (Unit 3): `DataEntryGrid.test.tsx` (10) — non-invoice schema, dynamic headers/values, subtotal via tagged field, read-only/editable, select, stacked grouping, schema add-row, fail-loud reserved-key collision.

## Property-based tests (extension: PBT enabled)
Covered invariants:
- Schema solver: all candidate fields visible ≥ stack boundary; stacks below / forceStacked; width 0 never stacks; flex ≥ floor (P-C1..P-C4).
- Emptiness total + correct by kind (P-C3).
- Semantics: subtotal = Σ order-independent (P-S1); derivedCheck tolerance boundary (P-S2); null factor inconclusive (P-S3).

## Full project suite
```bash
npx vitest run
```
Expected: all pass. Current: **52 files, 764 tests passed**.

## Seam-contract validation
The generic (non-invoice) `DataEntryGrid.test.tsx` renders a distinct schema (product/department/cases/cost/total) and asserts the dynamic path end-to-end, proving the grid is not invoice-specific — independent of the invoice tests.
