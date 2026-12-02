# Functional Design Plan — Unit 3 `data-entry-grid-preset-wc`

> Unit: `#[[file:aidlc-docs/inception/application-design/line-item-editor-schema-unit-of-work.md]]`
> Requirements: FR-13 (invoice preset/wrappers, no breakage), FR-14 (new generic organism wiring), FR-15 (Web Component via JS properties).
> ALSO carries the deferred Unit 2 renderer wiring: render-from-config for FR-5/6/7/11 + FR-12 (schema add-row).
> Builds on Unit 1 (schema + solver) and Unit 2 (semantics helpers + presets).
> Governing constraint: invoice UI/behavior pixel-identical (existing tests as contract, NFR-1).

## Scope
1. Introduce the public generic component so other platforms pass their own `fields`/`rows`/`semantics`.
2. Wire the renderers to consume the config (stacked grouping, merged cell, attention placement, schema add-row, subtotal render) — defaulting to the invoice preset.
3. Keep `LineItemEditor`/`ItemsTabPanel` as invoice-preset wrappers (unchanged public props).
4. Add a Web Component accepting `fields`/`rows`/callbacks via JS properties.
5. Add a generic (non-invoice) story/test that drives the dynamic path end-to-end.

## Design Questions (defaults preserve invoice behavior + satisfy requirements)

### Q1 — Public generic entry point (FR-14, from requirements Q8=B)
A) Export a new `DataEntryGrid` component (thin public name) that renders `ItemsGrid` with a resolved schema + semantics; `ItemsTabPanel` remains the invoice host. Other platforms import `DataEntryGrid`. [recommended]
B) Instead expose `fields?`/`semantics?` props directly on `ItemsTabPanel` (no new component name); invoice when omitted.
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q2 — How the invoice wrapper feeds the preset (FR-13)
A) `ItemsTabPanel` passes `invoiceSchema` + `invoiceSemantics` + runtime `selectOptions {uom,glCode}` into the generic grid internally; its own public props are unchanged. [recommended]
B) Consumers must now pass the invoice schema explicitly.
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q3 — Renderer consumption of config (deferred Unit 2 work)
A) Generalize `StackedRowView` (chip rows from `resolveStackGroups`), the merged cell (`resolveMerges`), `FlagMark` (`attentionField` + `rowNeedsAttention`), and add-row (`SchemaAddRow` from schema + `selectOptions`), ALL defaulting to invoice values so the invoice renders identically. [recommended]
B) Keep invoice renderers hardcoded; only the new `DataEntryGrid` uses the generic renderers (two code paths).
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q4 — Generic row values vs invoice GridRow
A) Renderers read cell values generically by `row[fieldId]`; the invoice `GridRow` (ReviewLineItem) remains structurally compatible, so no invoice data change. [recommended]
B) Convert invoice rows into generic rows at the wrapper boundary.
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q5 — Web Component API (FR-15, requirements Q9=C)
A) New `<lp-data-entry-grid>` element: `fields`, `rows`, `semantics`, `selectOptions`, and callbacks set as JS PROPERTIES (no attribute serialization of the schema). Keep the existing read-only `<lp-line-item-editor>` as-is. [recommended]
B) Extend `<lp-line-item-editor>` to accept a schema property.
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q6 — Generic consumer validation (seam-contract)
A) Add a Storybook story + a test that renders the generic grid with a NON-invoice schema (different field ids/labels/values) and asserts dynamic rendering (headers, stacked groups, subtotal via a tagged field, derivedCheck flag). [recommended]
B) Rely only on the invoice tests.
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q7 — Confidence data source for the generic grid (FR-7)
A) Generic grid accepts a `confidence: CellConfidence` prop; the invoice wrapper continues to derive flags from `cellConfidence`/derivation as today (no change to invoice flag path). [recommended]
B) Unify the invoice flag path onto the generic `collectFlags` + external confidence in this unit.
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Q8 — Naming/tier & New Component Checklist (FR-14)
A) `DataEntryGrid` lives in the SAME `LineItemEditor` folder (per the in-place directive); wire barrel/exports/vite/storybook per the checklist; story title `Organisms/DataEntryGrid/React`. [recommended]
B) Move to a new folder.
C) Other (please describe after [Answer]: tag below)

[Answer]: A
