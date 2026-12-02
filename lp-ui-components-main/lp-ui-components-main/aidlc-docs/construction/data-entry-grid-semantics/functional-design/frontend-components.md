# Frontend Components — Unit 2 `data-entry-grid-semantics`

> UI wiring for the opt-in semantics. Reuses Unit 1 renderers; adds schema-driven
> subtotal, attention marker, stacked grouping, merged cell, and add-row.

## Subtotal bar (FR-5)
- `ItemsTabPanel` subtotal computation delegates to `semantics.computeSubtotal(rows, columns)`.
- Renders only when a `subtotalSource` field exists (BR-S02). Markup/`data-testid="lp-items-subtotal"` unchanged for the invoice.

## Attention marker (FR-7, Q5)
- `FlagMark` generalized: renders on `attentionField` (default = subtotalSource) when `semantics.rowNeedsAttention(...)`. Same icon/`data-testid` for the invoice (`extendedPrice`).

## Confidence / confirm (FR-7)
- Cell flag icons and confirm/undo affordances render only for `confidence: true` fields with supplied data (BR-S09). Driven by `semantics.collectFlags`.

## Stacked grouping (FR-11)
- `StackedRowView` builds chip rows from `semantics.resolveStackGroups(columns, stackGroups)` instead of the hardcoded 3-row structure. Invoice preset reproduces today's grouping exactly.

## Merged cell (Q7)
- The merged Qty·UOM cell renders only when `mergeFields` includes the pair (invoice preset). Generic grids without it render separate cells.

## Add-row form (FR-12)
- New `SchemaAddRow` generalizes `AddLineRow`: maps over editable schema fields, rendering `InputField` (text/number by `kind`) or `SingleSelect` (when `select`), honoring `required`. Select options resolved from a runtime `selectOptions` map keyed by field id (invoice passes `{ uom: uomOptions, glCode: glCodeOptions }`). Invoice output identical: SKU, Description, UOM, Qty, Unit Price, GL Code + "Add line" button.
- `data-testid="lp-items-addline"` preserved.

## Props added (Unit 2 surface, all optional)
```ts
// DataEntryGrid / ItemsGrid additions
derivedCheck?: DerivedCheck;
attentionField?: string;
stackGroups?: string[][];
mergeFields?: string[][];
confidence?: CellConfidence;             // per-cell confidence data
selectOptions?: Record<string, SelectOption[]>; // runtime select options by field id
```
All inert when absent → generic grids stay plain; the invoice preset supplies them so behavior is unchanged.

## Verification hooks
- Invoice preset path keeps every existing `data-testid`, subtotal text, attention marker, stacked grouping, merged cell, and add-row field → existing tests pass unchanged (NFR-1).
- Property tests target M1–M5 (NFR-4, P-S1..P-S4).
