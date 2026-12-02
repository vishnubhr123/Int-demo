# Business Rules — Unit 3 `data-entry-grid-preset-wc`

| ID | Rule | Source |
|----|------|--------|
| BR-P01 | `DataEntryGrid` renders arbitrary rows from `fields` + `rows`; headers/labels/numeric/align/select all come from the normalized schema. | FR-14 |
| BR-P02 | `LineItemEditor`/`ItemsTabPanel` keep their exact current public props and behavior; internally they call the generic grid with `invoiceSchema` + `invoiceSemantics`. | FR-13, NFR-1 |
| BR-P03 | No existing consumer, story, or test of the invoice API breaks; all pre-existing tests pass unmodified. | NFR-1 |
| BR-P04 | Stacked chip grouping renders from `resolveStackGroups(columns, semantics.stackGroups)`; invoice preset reproduces today's 3-row layout exactly. | FR-11 |
| BR-P05 | The merged cell renders only for configured `mergeFields`; invoice preset = `[['quantity','uom']]`. | Q7(U2) |
| BR-P06 | The attention marker renders on `attentionField` (default subtotalSource) via `rowNeedsAttention`; invoice → `extendedPrice`, unchanged. | FR-7 |
| BR-P07 | The add-row form generates inputs from editable schema fields; invoice yields SKU/Description/UOM/Qty/Unit Price/GL Code + "Add line", identical `data-testid`s. | FR-12 |
| BR-P08 | Subtotal renders only when a `subtotalSource` field exists; value via `computeSubtotal`. | FR-5 |
| BR-P09 | Renderers read cell values by `row[fieldId]`; the invoice `GridRow` is unchanged (structurally compatible). | Q4 |
| BR-P10 | `<lp-data-entry-grid>` accepts `fields`/`rows`/`semantics`/`confidence`/`selectOptions`/callbacks as JS PROPERTIES; no schema attribute serialization. | FR-15 |
| BR-P11 | The existing read-only `<lp-line-item-editor>` element is unchanged. | FR-13 |
| BR-P12 | A non-invoice schema story + test MUST exercise the dynamic path (distinct field ids/labels, subtotal via a tagged field, a derivedCheck mismatch flag). | seam-contract, FR-14 |
| BR-P13 | New component wired per the New Component Checklist: barrel export, `package.json` exports, `vite.config.ts` entry, Storybook story, WC register + side-effect entry. | FR-14, FR-15 |
| BR-P14 | Invalid config (unknown field id in stackGroups/mergeFields/derivedCheck, reserved-key collision) fails loud at resolution. | NFR-7 |

## Verification gates
- All pre-existing LineItemEditor tests green, unmodified (BR-P03).
- New generic story/test green (BR-P12).
- tsc clean; Vite build emits the new component + WC register entries (BR-P13).
