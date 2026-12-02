# Code Summary — Unit 1 `data-entry-grid-core`

> Generalized the Line-Item Editor's static field definitions into a dynamic,
> schema-driven layer, in place within `src/components/organisms/LineItemEditor/`.
> Invoice UI/behavior preserved; existing tests act as the contract.

## Files created
- `src/components/organisms/LineItemEditor/schema.ts` — generic grid schema layer:
  `FieldDescriptor`, `GenericGridRow`, `ResolvedColumn`, `RESERVED_ROW_KEYS`,
  `normalizeSchema` (defaults, flex resolution, fail-loud on duplicate/reserved-key
  collision), `isValueEmpty`, `isColumnRequiredEmpty`.
- `src/components/organisms/LineItemEditor/invoiceSchema.ts` — the invoice columns
  expressed as a `FieldDescriptor[]` (the default schema the invoice grid uses;
  mirrors legacy `GRID_COLUMNS` + solver sizing exactly).
- `src/components/organisms/LineItemEditor/schema.test.ts` — unit tests (19).
- `src/components/organisms/LineItemEditor/schema.pbt.test.ts` — property-based
  tests (8) for solver + emptiness invariants (NFR-4).

## Files modified
- `gridTypes.ts` — `GRID_COLUMNS` and `REQUIRED_FIELDS` now DERIVED from
  `invoiceSchema` (no longer hardcoded literals); emptiness delegates to the
  generic `isValueEmpty` by field kind. Added `GridColumn` type.
- `lineItemLayout.ts` — added `solveSchemaLayout(width, columns, ctx, prev, config)`
  (generic solver from `ResolvedColumn[]`, preserving stack boundary / forceStacked
  / flex-absorbs-surplus / horizontal-scroll rules). Widened `VisibleColumn.field`
  to `LayoutField | (string & {})` for arbitrary schema ids.
- `ItemsGrid.tsx` — `isNumericField` and `CHIP_LABELS` now derived from the schema
  (single source of truth). One documented legacy-parity override (`catchweightQuantity`
  chip label = "Catch Wt").
- `index.ts` — additive exports of the schema API (`FieldDescriptor`,
  `normalizeSchema`, `invoiceSchema`, `solveSchemaLayout`, emptiness helpers, types).
- `lineItemLayout.test.ts` — `visibleFields` helper return type widened.

## FR coverage (Unit 1)
- FR-1 generic row model (reserved keys) · FR-2 field schema descriptor ·
  FR-3 dynamic labels/headers · FR-4 schema-driven emptiness/required ·
  FR-8 editable/read-only (unchanged mechanism) · FR-9 select fields (schema `select`) ·
  FR-10 responsive solver from schema widths (`solveSchemaLayout`).

## Interfaces exposed to Units 2 & 3
- `FieldDescriptor` (incl. `role`/`validate`/`format`/`confidence` declared for Unit 2).
- `normalizeSchema`, `ResolvedColumn`, `isValueEmpty`, `isColumnRequiredEmpty`.
- `solveSchemaLayout` + widened `VisibleColumn`.
- `invoiceSchema` (the preset Unit 3's wrappers feed the grid).

## Verification
- `npx tsc --noEmit` → clean.
- `npx vitest run src/components/organisms/LineItemEditor` → **7 files, 121 tests passed**
  (94 pre-existing unchanged + 27 new).
- `npx vitest run` (full project) → **47 files, 701 tests passed** (run prior to adding
  the 27 schema tests; LineItemEditor re-verified at 121 after).
- Invoice UI unchanged: all pre-existing `ItemsGrid`/`ItemsTabPanel` tests pass without
  modification (NFR-1 contract held).

## Notes / honest status
- This unit makes the field definitions dynamic and routes the invoice through the
  schema. It does NOT yet expose a public generic entry point for other platforms to
  pass their own schema — the grid still defaults to the invoice schema internally.
  Exposing an optional `fields` prop / generic consumption is Unit 3 (preset + wrappers).
- Invoice-specific semantics (subtotal on `extendedPrice`, math mismatch, confidence/
  confirm, merged Qty·UOM, stack grouping, add-row) remain field-specific in this unit;
  they are generalized via `role`/`derivedCheck`/`stackGroups`/`confidence` in Unit 2.
