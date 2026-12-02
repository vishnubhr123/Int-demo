# Unit of Work — DataEntryGrid

> Requirements: `#[[file:aidlc-docs/inception/requirements/line-item-editor-schema-requirements.md]]`
> Decomposition: Option A (3 capability vertical slices). All units: one bounded context (the `DataEntryGrid` component), layer `UI`, `unitType: Vertical_Slice`. No shared state → no Integration_Spec / Interface_Registry.

## Naming (CORRECTED — generalize in place, no separate component)
- **No new `DataEntryGrid` component.** Developers keep using `LineItemEditor` / `ItemsTabPanel`.
- `ItemsTabPanel` gains optional `fields` (`FieldDescriptor[]`) + `semantics` props → dynamic when provided, invoice when omitted.
- Invoice preset: **`invoiceSchema`** + **`invoiceSemantics`** (the component's built-in default).
- The earlier plan to ship a separate generic `DataEntryGrid` organism was reverted per user direction; the generic capability lives in the existing component.

## Release (Q2=A)
- One combined release after all three units complete.

---

## Unit 1 — `data-entry-grid-core`

- **unitType**: Vertical_Slice · **layers**: `UI` · **bounded context**: DataEntryGrid
- **FRs**: FR-1, FR-2, FR-3, FR-4, FR-8, FR-9, FR-10 (7)
- **Responsibility**: The generic grid foundation that renders and edits from a schema.
  - Generic row model with reserved `rowId`/`lineNumber` (FR-1).
  - `FieldDescriptor[]` schema with full attribute set (FR-2).
  - Dynamic labels/headers/short-headers/chip-labels from schema (FR-3).
  - Schema-driven emptiness + required validation by `kind` (FR-4).
  - Editable vs read-only cells; read-only renders quiet text (FR-8).
  - Select (dropdown) fields via `selectOptions`; text otherwise (FR-9).
  - Container-width layout solver sized from descriptor `width`/`floor` + field order; degradation → stacked without horizontal scroll (FR-10).
- **Deliverables**: `DataEntryGrid.tsx` (React only in this unit), `types.ts` (FieldDescriptor, Row, config), schema-driven `dataEntryLayout.ts` solver, `dataEntryGridTypes.ts` (emptiness/required), unit + property-based tests, stories.
- **Depends on**: none.

## Unit 2 — `data-entry-grid-semantics`

- **unitType**: Vertical_Slice · **layers**: `UI` · **bounded context**: DataEntryGrid
- **FRs**: FR-5, FR-6, FR-7, FR-11, FR-12 (5)
- **Responsibility**: Opt-in domain semantics and review workflow on top of the core grid.
  - Configurable subtotal via `role: 'subtotalSource'` (FR-5).
  - Configurable derived (math-mismatch) check via `derivedCheck { factors, equals }` (FR-6).
  - Opt-in confidence/flag/confirm workflow per `confidence: true` field + per-cell confidence data (FR-7).
  - Configurable stacked chip grouping via `stackGroups`, fallback to schema order (FR-11).
  - Schema-generated add-row form (FR-12).
- **Deliverables**: subtotal + derived-check pure functions, confidence/confirm UI + state, stack-group renderer, add-row renderer; unit + property-based tests; stories.
- **Depends on**: Unit 1.

## Unit 3 — `data-entry-grid-preset-wc`

- **unitType**: Vertical_Slice · **layers**: `UI` · **bounded context**: DataEntryGrid
- **FRs**: FR-13, FR-14, FR-15 (3)
- **Responsibility**: Invoice preset, backward-compat wrappers, library wiring, and Web Component.
  - `invoiceLineItemPreset` reproducing today's invoice behavior; `LineItemEditor`/`ItemsTabPanel` reimplemented as wrappers with unchanged public props (FR-13, NFR-1).
  - New organism wired into barrel, `package.json` exports, `vite.config.ts`, Storybook per New Component Checklist (FR-14).
  - Web Component accepting `fields`/`rows`/callbacks via JS properties; `register.ts` (FR-15).
- **Deliverables**: `invoiceLineItemPreset.ts`, updated `LineItemEditor`/`ItemsTabPanel` wrappers, `DataEntryGridWebComponent.ts` + `register.ts`, barrel/exports/vite/storybook wiring; regression tests proving NFR-1 (existing LineItemEditor tests pass unchanged).
- **Depends on**: Units 1, 2.

---

## Cross-Unit Notes

- **Shared state**: none (client component; no DB, queue, or event bus). No Integration_Spec or Interface_Registry entries required (determination logged in audit.md).
- **NFRs** apply across all units: NFR-1 (no breakage), NFR-2 (types), NFR-3 (styling tokens), NFR-4 (PBT on solver/semantics), NFR-5 (security on formatters/options/labels), NFR-6 (a11y parity), NFR-7 (fail-loud data path).
