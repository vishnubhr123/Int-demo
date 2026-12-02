# Requirements — DataEntryGrid (Generic Schema-Driven Editable Grid)

> Generalizes the invoice-specific `LineItemEditor` organism into a platform-agnostic,
> schema-driven editable/review grid. Source request and decisions:
> `#[[file:aidlc-docs/inception/requirements/line-item-editor-schema-questions.md]]`

## Intent Analysis

- **User request**: "We have many static fields in code but we want all fields to be dynamic because this common component will be used in different platforms and they have different values/fields/labels. Make the code dynamic." User selected **Option B** — a fully generic, schema-driven grid.
- **Request type**: New Feature (enhancement/generalization of an existing organism) with a non-breaking additive migration.
- **Scope estimate**: Single component (organism) + its wrapper, stories, tests, and a Web Component surface. Multiple-file within one bounded context.
- **Complexity estimate**: Complex — introduces a generic data model, a field-schema descriptor, configurable domain semantics, and preserves all existing invoice behavior via a preset/wrapper.

## Personas Served

- `persona:ui-consumer-developer` — configures the grid for their platform (defines the `fields` schema, roles, options, callbacks).
- `persona:grid-end-user` — operates the grid (edits cells, reviews flagged values, confirms rows, reads the subtotal).

## Glossary

- **DataEntryGrid** — the new generic organism (React + Web Component).
- **Field schema** — the consumer-supplied `FieldDescriptor[]` describing every column.
- **Row** — a generic record keyed by field id, plus reserved system keys (`rowId`, optional `lineNumber`).
- **Role** — a semantic tag on a field (e.g. `subtotalSource`) that activates a domain behavior.
- **DerivedCheck** — a consumer-supplied rule `{ factors: [a, b], equals: c }` that flags arithmetic mismatches.
- **Invoice preset** — a prebuilt schema + config that reproduces today's invoice behavior; `LineItemEditor` is this preset.

---

## Functional Requirements

### FR-1 — Generic row data model
The grid MUST accept rows as a generic record keyed by field id (`Record<string, string | number | null>`) plus reserved system keys `rowId` (required, stable identity) and `lineNumber` (optional). No fixed domain property names are required. (Q2=B)
_Serves: `persona:ui-consumer-developer`._

### FR-2 — Field schema descriptor
The grid MUST render columns from a consumer-supplied `FieldDescriptor[]`. Each descriptor supports: `id`, `label`, `kind` ('text' | 'number'), `required`, `width`, `floor`, `shortLabel`, `align`, `editable`, `selectOptions`, `role`, `validate`, `format`, and `confidence`. Only `id`, `label`, and `kind` are mandatory; the rest have sensible defaults. (Q3=C)
_Serves: `persona:ui-consumer-developer`._

### FR-3 — Dynamic labels and headers
Column headers, short headers (used when space is tight), and stacked-chip labels MUST come from the schema (`label` / `shortLabel`), never from hardcoded field names. (Q1=C, Q3=C)
_Serves: `persona:ui-consumer-developer`, `persona:grid-end-user`._

### FR-4 — Emptiness and required validation are schema-driven
"Empty" MUST be derived from `kind` (numeric → `null`; text → blank/whitespace). Required-field validation MUST be driven by each descriptor's `required` flag, not a hardcoded field list. (Q3=C)
_Serves: `persona:grid-end-user`._

### FR-5 — Configurable subtotal
When exactly one field carries `role: 'subtotalSource'`, the grid MUST compute and display a subtotal by summing that field across non-removed rows. When no field carries the role, the subtotal bar MUST NOT render. (Q4=A)
_Serves: `persona:grid-end-user`._

### FR-6 — Configurable derived (math-mismatch) check
When the consumer supplies a `derivedCheck { factors: [a, b], equals: c }`, the grid MUST flag a row whose `a × b` does not equal `c` (within a tolerance), rendering the attention marker on the `equals` field. When no `derivedCheck` is supplied, no mismatch logic runs. (Q4=A)
_Serves: `persona:grid-end-user`._

### FR-7 — Opt-in confidence / flag / confirm workflow
Confidence flags, the per-row attention marker, and the confirm/verify flow MUST be active only for fields whose descriptor sets `confidence: true` and only when per-cell confidence data is supplied. With no confidence-enabled fields, the grid renders as a plain editable grid with no review chrome. (Q5=A)
_Serves: `persona:grid-end-user`._

### FR-8 — Editable vs read-only cells
A cell MUST be editable only when `editable !== false` on its descriptor and the grid is in review mode. Read-only mode (no callbacks) MUST render quiet text with no inputs, buttons, or actions column. (existing behavior, generalized)
_Serves: `persona:grid-end-user`._

### FR-9 — Select (dropdown) fields
A field with `selectOptions` MUST edit via a searchable select; all other editable fields edit via a text input with `kind`-appropriate input mode. (Q3=C)
_Serves: `persona:grid-end-user`._

### FR-10 — Responsive layout from schema widths
The container-width layout solver MUST size columns from each descriptor's `width`/`floor` and the schema's field order, preserving the existing degradation behavior (floors → short headers → stacked) with no horizontal scrollbar introduced by narrowing where stacking applies. (Q3=C)
_Serves: `persona:grid-end-user`._

### FR-11 — Configurable stacked grouping
In the stacked (narrow) layout, chip grouping MUST follow consumer-supplied `stackGroups` when present, and otherwise fall back to one chip per field in schema order. (Q6=B)
_Serves: `persona:grid-end-user`, `persona:ui-consumer-developer`._

### FR-12 — Add-row from schema
The optional inline add-row form MUST render inputs generated from the schema (respecting `kind`, `selectOptions`, `required`), not a hardcoded six-field invoice form. (Q1=C)
_Serves: `persona:grid-end-user`._

### FR-13 — Invoice behavior preserved (generalize in place)
The existing `LineItemEditor` / `ItemsTabPanel` (and `useLineItemReviewState`) MUST remain the component developers use, with unchanged public props and identical invoice UI. The invoice columns/semantics become a built-in schema preset (`invoiceSchema` + `invoiceSemantics`) the component uses by default, so nothing breaks. (Q7=A/D, Q8=A — corrected)
_Serves: `persona:ui-consumer-developer`._

### FR-14 — Same component, now dynamic (no separate component)
`ItemsTabPanel` MUST accept optional `fields` (a `FieldDescriptor[]` schema) and `semantics` props. When provided, it renders that dynamic schema (any platform's fields/labels/values); when omitted, it renders the invoice (default). No new public component (`DataEntryGrid`) is introduced — the capability lives in the component developers already use. (Q8=A — corrected)
_Serves: `persona:ui-consumer-developer`._

### FR-15 — Web Component
The existing `<lp-line-item-editor>` Web Component remains. A dynamic schema is a rich-object/function API best consumed via the React `ItemsTabPanel`; schema-via-Web-Component (JS properties) is deferred unless a non-React consumer requires it. (Q9=C intent retained; scoped to React for now)
_Serves: `persona:ui-consumer-developer`._

---

## Non-Functional Requirements

### NFR-1 — No consumer breakage (compatibility)
Existing imports of `LineItemEditor` / `ItemsTabPanel` / `useLineItemReviewState` and their props MUST continue to compile and behave identically. All current tests MUST pass unchanged (or with only additive changes). (Q7=B)

### NFR-2 — Type safety
The schema and reserved row keys MUST be fully typed. `FieldDescriptor`, roles, and `derivedCheck` MUST have exported TypeScript types with JSDoc per `project-conventions.md`.

### NFR-3 — Styling conventions
All styling MUST use the existing `--lp-*` token + `<style>`-block approach (Shadow-DOM safe), with no new third-party UI dependency, per `project-conventions.md`.

### NFR-4 — Property-based testing (extension: enabled)
Property tests MUST cover the schema-driven solver and pure logic: layout column allocation and stack decision, emptiness/required derivation, subtotal summation, and derived-check correctness under randomized schemas/rows. (Q10a=A)

### NFR-5 — Security baseline (extension: enabled)
Consumer-supplied `format`/`validate` hooks, `selectOptions`, and labels MUST be rendered safely (no HTML injection; values treated as text). Reserved keys MUST not allow a consumer field id to shadow/override system identity. (Q10b=A)

### NFR-6 — Accessibility parity
The generic grid MUST retain the accessibility posture established for `LineItemEditor` (native `<button>` activatable cells, `<fieldset>` grouping with `aria-label`, keyboard cell navigation, `role="alert"` errors, `data-testid` selectors).

### NFR-7 — Fail-loud data path
The primary data path (rendering rows from the schema) MUST fail loud on schema/row-shape programming errors rather than silently rendering empty, per `seam-contract.md` / `qa-and-completeness.md`. Optional enrichment (confidence absent, format throwing) degrades gracefully.

---

## Out of Scope (this feature)

- Web Component **attribute** (HTML string/JSON) serialization of the schema — properties only. (Q9=C)
- Heuristic auto-grouping of stacked chips by role/align. (Q6=B chosen over C)
- Removing or redesigning the existing `DataGrid` (AG Grid) molecule — unrelated component.
- New persistence, service-layer, or pagination behavior.

## Sizing Note (for Units Generation)

User chose **one unit, one release** (Q11=A). The combined scope (FR-1..FR-15 spanning data model, schema solver, domain roles, opt-in review workflow, add-row, invoice preset/wrapper, and a Web Component) is likely to exceed the `unit-sizing-guardrails.md` thresholds (stories/unit soft 8, hard 10). This MUST be validated mechanically at Units Generation; a split will be proposed there if breached, honoring Q11=A as the stated intent.

## Summary

A new generic `DataEntryGrid` organism renders fully from a consumer-supplied field schema and generic rows (reserved `rowId`/`lineNumber`). Domain behaviors (subtotal, arithmetic check, OCR confidence/confirm) become opt-in via field `role`/`confidence`/`derivedCheck`. Responsive and stacked layouts derive from schema widths and optional `stackGroups`. The existing invoice `LineItemEditor` is preserved unchanged as a thin wrapper over `DataEntryGrid` + an invoice preset, so no consumer breaks. A Web Component exposes the grid via JS properties. PBT and Security Baseline extensions are enabled.
