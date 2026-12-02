# LineItemEditor → Generic Schema-Driven Grid — Requirements Questions

> Feature: make the `LineItemEditor` organism fully dynamic (fields, values, labels,
> semantics) so it can be reused across platforms (Hybrent, Oncare, LP, …) that have
> different line-item shapes. You chose **Option B — a fully generic, schema-driven grid**
> (breaking API change, new AI-DLC unit).
>
> Please answer each question by putting a letter after the `[Answer]:` tag. Pick **Other**
> and describe if none fit. These answers drive the whole design, so please be deliberate.

---

## Question 1 — Driving consumers
Which platforms/consumers must this generic grid serve at launch (so we design the schema against real shapes, not hypotheticals)?

A) Only the existing invoice line-item use case for now; generic shape is forward-looking
B) Invoice line items + at least one other known platform shape (please name it after the tag)
C) Multiple platforms, shapes not yet finalized — design for maximum generality
D) Other (please describe after [Answer]: tag below)

[Answer]: C

---

## Question 2 — Row data model
How should a row's data be represented in the generic API?

A) Generic `Record<string, string | number | null>` keyed by field id (fully dynamic; no fixed property names)
B) Generic record PLUS a small set of reserved system keys (e.g. `rowId`, `lineNumber`) the grid owns
C) Keep a typed interface but make it extensible via generics `<T>` (consumer supplies the row type)
D) Other (please describe after [Answer]: tag below)

[Answer]: B

---

## Question 3 — Field schema descriptor
A consumer will pass a `fields` schema array. Which attributes must each field descriptor support? (Choose the closest set; you can add/remove via Other.)

A) Minimal: `id`, `label`, `kind` ('text' | 'number'), `required`
B) Standard: minimal + `width`/`floor`, `shortLabel`, `align`, `editable`, `selectOptions`
C) Rich: standard + semantic `role` tags (see Q4), per-field validation, formatter hook, flag/confidence support
D) Other (please describe after [Answer]: tag below)

[Answer]: C

---

## Question 4 — Domain semantics (the hard part)
Today the component hardcodes invoice semantics: the subtotal sums `extendedPrice`, and a "math mismatch" means `quantity × unitPrice ≠ extendedPrice`. In a generic grid these must be expressed as configuration, or removed. How do you want to handle them?

A) Make them configurable via field roles: e.g. `role: 'subtotalSource'` on one field, and a `derivedCheck: { factors: [a, b], equals: c }` rule the consumer supplies
B) Drop these domain features from the generic grid entirely; it becomes a pure editable data grid (consumers compute subtotals/validation themselves)
C) Keep them but only active when the consumer opts in by tagging the relevant fields; otherwise inert
D) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 5 — OCR confidence / flagging
The current grid has OCR confidence flags, a per-row attention marker, and confirm/verify flows tied to specific fields. For the generic grid:

A) Keep flag/confidence as an optional, schema-opt-in capability (field says whether it can carry confidence)
B) Drop flag/confidence/confirm from the generic core; offer it as a separate wrapper/feature later
C) Keep as-is but fully generic (any field can be flagged; consumer supplies confidence data per cell)
D) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 6 — Stacked (narrow) layout grouping
The narrow/stacked card today uses a fixed 3-row chip grouping (Description+Extended / CatchWt+SKU+GL / Qty+UOM+UnitPrice). For arbitrary fields this can't be hardcoded. How should stacked grouping be decided?

A) Auto: stack fields in schema order, one chip per field (simple, always correct)
B) Consumer-configurable groups: schema can declare chip rows/groupings; falls back to schema order
C) Auto by field `role`/`align` heuristics (numbers cluster, description is wide)
D) Other (please describe after [Answer]: tag below)

[Answer]: B

---

## Question 7 — Backward compatibility with the current invoice API
`ItemsTabPanel` / `useLineItemReviewState` and their invoice-shaped props are the current public API (used by `ItemsTabPanel.stories`, tests, and potentially external consumers). What's the migration strategy?

A) Breaking change: replace the invoice API with the generic one; update all internal usages/tests in the same pass
B) Additive: ship the new generic grid as a NEW component (e.g. `DataEntryGrid`), leave `LineItemEditor` as a thin invoice-preset wrapper on top of it
C) Breaking change but provide an invoice "preset" schema so the invoice behavior is reproducible with the generic API
D) Other (please describe after [Answer]: tag below)

[Answer]: D — Generalize IN PLACE (corrected). Developers keep using `LineItemEditor` / `ItemsTabPanel`; that SAME component becomes dynamic via optional `fields` + `semantics` props (omit → invoice, as today). No separate `DataEntryGrid` component. (Supersedes the earlier "B".)

---

## Question 8 — Component naming & tier
If we introduce a generic grid, what should it be called and where does it live (per `project-conventions.md` atomic tiers)?

A) Keep the `LineItemEditor` name/location; just generalize it internally
B) New generic organism (name after the tag, e.g. `DataEntryGrid` / `EditableRecordGrid`) under `src/components/organisms/`; `LineItemEditor` becomes a preset
C) New molecule if it no longer qualifies as an organism
D) Other (please describe after [Answer]: tag below)

[Answer]: A (corrected) — Keep the `LineItemEditor` name/location and generalize it internally; developers continue importing `LineItemEditor` / `ItemsTabPanel`. (Supersedes the earlier "B".)

---

## Question 9 — Web Component parity
The current `LineItemEditor` ships a Web Component (`LineItemEditorWebComponent.ts` + `register.ts`). For the generic grid, passing a rich `fields` schema + row data + callbacks through a Custom Element is non-trivial. Scope?

A) React component only for the generic grid in this unit; Web Component parity is a later unit
B) Full Web Component parity in this unit (schema + data via attributes/properties)
C) Web Component accepts data via JS properties only (no attribute serialization), React is primary
D) Other (please describe after [Answer]: tag below)

[Answer]: C

---

## Question 10 — Extension opt-ins (required by workflow)
Enable these AI-DLC extensions for this feature?

**10a. Property-Based Testing**
A) Yes — property tests for the schema solver (layout, emptiness, derived checks) and invariants
B) No
C) Other (please describe after [Answer]: tag below)

[Answer]: A

**10b. Security Baseline**
A) Yes — enforce the security-baseline rules where applicable (input handling, no injection via formatters)
B) No
C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 11 — Release & sizing
This is sizeable. How do you want it sized/released relative to the in-flight `datagrid-charts` feature (currently paused mid-construction)?

A) One unit, one release, done after charts work resumes/ships
B) Independent feature/release, can proceed in parallel with charts
C) Decompose into multiple units if it exceeds the size thresholds (stories > 8, etc.) — let the Units Generation step split it
D) Other (please describe after [Answer]: tag below)

[Answer]: A
