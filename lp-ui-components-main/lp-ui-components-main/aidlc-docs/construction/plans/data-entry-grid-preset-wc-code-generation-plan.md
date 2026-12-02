# Code Generation Plan — Unit 3 `data-entry-grid-preset-wc` (final unit, in place)

> Design: `#[[file:aidlc-docs/construction/data-entry-grid-preset-wc/functional-design/business-logic-model.md]]`.
> FRs: FR-13, FR-14, FR-15 + deferred Unit 2 renderer wiring (FR-5/6/7/11 render-from-config, FR-12 schema add-row).
> All work in `src/components/organisms/LineItemEditor/` + library wiring files.
> Governing constraint: invoice UI pixel-identical — 94 existing tests pass UNMODIFIED (NFR-1).

## Sequencing (risk-managed)
Do the config-driven renderer wiring FIRST (defaulting to invoice preset; existing tests are the drift detector), THEN the public `DataEntryGrid` + generic story/test (which prove the dynamic path), THEN the Web Component + checklist wiring.

## Steps

- [ ] **Step 1 — Config-driven stacked grouping** (edit `ItemsGrid.tsx`)
  `StackedRowView` iterates `resolveStackGroups(columns, stackGroups)` (default `invoiceSemantics.stackGroups`) rendering a `StackChip` per field; label/numeric/align/value from the resolved column + `row[fieldId]`. Invoice output identical. FR-11.

- [ ] **Step 2 — Config-driven merged cell + attention** (edit `ItemsGrid.tsx`)
  Merged cell from `resolveMerges(columns, mergeFields)` (default Qty·UOM); `FlagMark` renders on `attentionField` (default `extendedPrice`) via `rowNeedsAttention`. Invoice identical. FR-7, Q7.

- [ ] **Step 3 — SchemaAddRow** (edit `ItemsTabPanel.tsx`)
  Replace hardcoded `AddLineRow` internals with a schema-generated form (text/number/select by descriptor; options from `selectOptions`; required gating). Invoice yields the same six fields + "Add line"; `data-testid`s preserved. FR-12.

- [ ] **Step 4 — ItemsGrid accepts generic props** (edit `ItemsGrid.tsx`)
  Add optional `fields`/`stackGroups`/`mergeFields`/`attentionField`/`selectOptions`/`confidence` props (invoice-default). Values read via `row[fieldId]`. FR-14, Q4.

- [ ] **Step 5 — DataEntryGrid public component** (new `DataEntryGrid.tsx`)
  `DataEntryGridProps` (E1); normalizes schema, solves `solveSchemaLayout`, resolves semantics, renders `ItemsGrid` + subtotal + `SchemaAddRow`. Story title base `Organisms/DataEntryGrid`. FR-14.

- [ ] **Step 6 — Invoice wrapper delegation** (edit `ItemsTabPanel.tsx`)
  Feed `invoiceSchema`/`invoiceSemantics`/`selectOptions` into the shared renderers; keep ALL current public props/behavior. FR-13, NFR-1.

- [ ] **Step 7 — Web Component** (new `DataEntryGridWebComponent.ts` + `register.ts`)
  `<lp-data-entry-grid>`: `fields`/`rows`/`semantics`/`confidence`/`selectOptions`/callbacks as JS PROPERTIES (re-render on set); no schema attributes. Existing `<lp-line-item-editor>` untouched. FR-15.

- [ ] **Step 8 — New Component Checklist wiring**
  `src/index.ts` export; `src/global.ts` register; `vite.config.ts` entries (component + `data-entry-grid.register`); `package.json` exports + sideEffects. FR-14, FR-15, BR-P13.

- [ ] **Step 9 — Generic React story** (new `DataEntryGrid.stories.tsx`)
  Non-invoice schema (distinct field ids/labels/values) demonstrating responsive/stacked/read-only + subtotal + a mismatch flag. WC story optional.

- [ ] **Step 10 — Tests** (new `DataEntryGrid.test.tsx`; keep all existing green)
  Generic (non-invoice) rendering: headers from labels, stacked groups, subtotal via tagged field, derivedCheck mismatch flag, select vs text, read-only. All 148 existing LineItemEditor tests pass UNMODIFIED (NFR-1 contract). FR-14, seam-contract.

- [ ] **Step 11 — Version + CHANGELOG + code summary**
  Bump package version per combined release (Q11=A); CHANGELOG entry; `aidlc-docs/construction/data-entry-grid-preset-wc/code/code-summary.md`.

## Verification (this unit; full suite at Build & Test)
- tsc clean; `npx vitest run src/components/organisms/LineItemEditor` (existing 148 + new green).
- `npm run build` emits `DataEntryGrid.*` + `data-entry-grid.register.*`.
- Invoice unchanged (all pre-existing tests unmodified); generic story/test proves the dynamic path.
