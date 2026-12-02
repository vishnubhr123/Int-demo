# Code Summary — Unit 3 (CORRECTED: generalize in place, no separate component)

> **Correction applied per user direction.** Developers use `LineItemEditor` /
> `ItemsTabPanel` only. That same component was made dynamic via optional
> `fields` + `semantics` props. The separately-introduced `DataEntryGrid`
> component + its Web Component were REMOVED.

## Final approach
- `ItemsTabPanel` accepts optional `fields?: FieldDescriptor[]` and
  `semantics?: SemanticsConfig`. Omitted → invoice (unchanged). Provided → renders
  the dynamic schema (any platform's fields/labels/values) through the SAME
  `ItemsGrid` renderers (schema columns, `fieldMeta`, stacked grouping, subtotal,
  schema add-row).
- Invoice columns/semantics are the built-in `invoiceSchema` + `invoiceSemantics`
  preset used by default — one implementation, no behavior change.

## Files removed (reverting the wrong separate-component approach)
- `DataEntryGrid.tsx`, `DataEntryGridWebComponent.ts`, `registerDataEntryGrid.ts`,
  `DataEntryGrid.stories.tsx`, `DataEntryGrid.test.tsx`.
- Reverted additions in `src/global.ts`, `vite.config.ts`, `package.json`
  (no `./DataEntryGrid` / `./data-entry-grid` entries).

## Files kept / modified (the in-place generalization)
- `ItemsTabPanel.tsx` — optional `fields`/`semantics`; dynamic-mode grid rows built
  generically from `invoice.lineItems`; schema-aware layout (`solveSchemaLayout`) and
  subtotal (`computeSubtotal`); threads schema/semantics to `ItemsGrid`.
- `ItemsGrid.tsx` — generic value accessors, schema column resolution + `fieldMeta`,
  generic props, schema-driven `StackedRowView` (unchanged from the capability built
  earlier; just consumed by `ItemsTabPanel` now).
- `schema.ts` / `invoiceSchema.ts` — `FieldDescriptor` (+`stackLabel`), `invoiceSchema`,
  `invoiceSemantics`, `SemanticsConfig`, etc.
- `semantics.ts` — subtotal / derived-check / confidence / grouping helpers.
- `SchemaAddRow.tsx` — schema-generated add-row (available for dynamic mode).
- `index.ts` — exports schema + semantics + `SchemaAddRow` (NOT a separate component).

## Developer usage (the point of the correction)
```tsx
// Invoice (unchanged — the default):
<ItemsTabPanel invoice={invoice} review={review} uomOptions={...} glCodeOptions={...} />

// Dynamic (any platform) — SAME component, pass a schema:
<ItemsTabPanel invoice={{ lineItems: myRows }} fields={mySchema} semantics={mySemantics} />
```

## Verification
- `npx tsc --noEmit` → clean (project-wide; no dangling DataEntryGrid refs).
- `npx vitest run src/components/organisms/LineItemEditor` → **10 files, 152 tests**
  (invoice unchanged + schema + semantics + `ItemsTabPanel.dynamic.test.tsx` 4).
- Dynamic path proven through the REAL public component (`ItemsTabPanel.dynamic.test.tsx`):
  custom headers, generic values, schema-driven subtotal, N/A when no subtotalSource.
