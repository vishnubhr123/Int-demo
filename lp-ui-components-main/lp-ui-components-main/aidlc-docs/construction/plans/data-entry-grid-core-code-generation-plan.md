# Code Generation Plan — Unit 1 `data-entry-grid-core` (generalize IN PLACE)

> Single source of truth for Unit 1 code generation. Brownfield component library.
> **Revised per user directive**: generalize the existing `src/components/organisms/LineItemEditor/` files in place (edit complete code where needed; add new files in the SAME folder only when required). Do NOT create a separate `DataEntryGrid/` folder.
> Design: `#[[file:aidlc-docs/construction/data-entry-grid-core/functional-design/business-logic-model.md]]`.
> FRs: FR-1, FR-2, FR-3, FR-4, FR-8, FR-9, FR-10.

## Revised Migration Strategy (supersedes Q7=B / Q8=B)
- Q7 → **C (generalize in place + invoice preset)**; Q8 → **A (keep LineItemEditor name/location)**.
- Introduce a generic schema layer (`FieldDescriptor[]` + generic `GridRow`) inside the LineItemEditor folder.
- The grid, solver, and emptiness read from the schema. The invoice usage supplies a built-in **invoice schema/preset** reproducing today's fields/labels/widths/semantics, so the UI and all existing tests are identical.
- `ReviewLineItem`/`GRID_COLUMNS`/`DEFAULT_LAYOUT_CONFIG` become the invoice preset's data, not hardcoded grid logic.

## Context, Dependencies, Scope
- **Location**: all work in `src/components/organisms/LineItemEditor/`.
- **Scope (Unit 1)**: generic schema types, schema-driven emptiness/required, schema-driven layout solver, and the grid rendering from a schema (render + edit, read-only, selects, responsive/stacked). Subtotal/derived-check/confidence/stack-groups/add-row generalization = Unit 2. Invoice preset + wrappers + WC = Unit 3.
- **UI guarantee**: existing `ItemsGrid.test.tsx` / `ItemsTabPanel` behavior stays green throughout (NFR-1).
- **Frontend-only**: no API/repo/DB steps.

## Steps

- [x] **Step 1 — Schema types** (new `src/components/organisms/LineItemEditor/schema.ts`)
  `FieldDescriptor` (E1), `FieldKind`/`FieldAlign`/`FieldRole`/`CellValue`, `RESERVED_ROW_KEYS`, generic `GenericGridRow`, `ResolvedColumn`, `normalizeSchema()` (defaults, flex resolution, unique-id + reserved-key-collision → throw). FR-1, FR-2, FR-3, NFR-5, NFR-7, NFR-2.

- [x] **Step 2 — Generic emptiness** (edit `gridTypes.ts`)
  Add `isValueEmpty(value, kind)` / `isFieldRequiredEmpty(row, column)` driven by `ResolvedColumn`. Keep the existing invoice `computeWorkSet`/`isFieldEmpty` working (invoice path), re-expressed on top of the generic helper. FR-4.

- [x] **Step 3 — Schema-driven solver** (edit `lineItemLayout.ts`)
  Add `solveSchemaLayout(width, columns, ctx, prev, config?)` that builds a `LayoutConfig` from `ResolvedColumn[]` and delegates to the existing `solveLayout` internals. Keep `solveLayout` + `DEFAULT_LAYOUT_CONFIG` exported (invoice path unchanged). Preserve forceStacked/hysteresis/stackBoundary (Q6). FR-10.

- [x] **Step 4 — Invoice schema preset** (new `src/components/organisms/LineItemEditor/invoiceSchema.ts`)
  Express today's columns (SKU, Description, UOM, Qty, Catch Wt, Unit Price, Extended, GL Code) as a `FieldDescriptor[]` with the exact labels, widths/floors, short headers, align, select options hooks, and flex (Description). This is the default schema the invoice grid uses. FR-2, FR-3.

- [x] **Step 5 — Grid renders from schema** (edit `ItemsGrid.tsx` + `gridTypes.ts`): GRID_COLUMNS/REQUIRED_FIELDS/isNumericField/CHIP_LABELS derived from schema
  Accept an optional `fields?: FieldDescriptor[]`; when absent, default to the invoice schema (so current call sites are unchanged). Drive headers/labels/numeric/align/select/emptiness and the solver from the resolved schema instead of hardcoded `GRID_COLUMNS`/`isNumericField`/`CHIP_LABELS`. Preserve all markup, CSS, `data-testid`s, activatable `<button>`/`<fieldset>` a11y. FR-3, FR-8, FR-9, FR-10, NFR-6.

- [x] **Step 6 — Barrel exports** (edit `index.ts`)
  Export `FieldDescriptor`, schema types, `normalizeSchema`, `invoiceSchema`, and the generic solver/emptiness helpers (additive; existing exports preserved).

- [x] **Step 7 — Tests** (schema.test.ts 19 + schema.pbt.test.ts 8; all existing tests unchanged & green)
  Keep ALL existing tests passing unchanged (regression contract). Add `schema.test.ts` (normalize defaults, collision throw, flex resolution), `schema.pbt.test.ts` (P-C1..P-C4 over randomized schemas, fast-check), and emptiness property tests. FR-4, FR-10, NFR-4.

- [x] **Step 8 — Code summary** (`aidlc-docs/construction/data-entry-grid-core/code/code-summary.md`)
  Files modified vs created, FR coverage, test results, interfaces exposed to Units 2 & 3.

## Verification (this unit; full suite at Build & Test)
- tsc clean; `npx vitest run src/components/organisms/LineItemEditor` (existing + new tests all green).
- Invoice stories render identically (no `data-testid`/markup drift).
