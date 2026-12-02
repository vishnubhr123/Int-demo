# Domain Entities — Unit 3 `data-entry-grid-preset-wc`

> Public generic API + invoice preset wrapper + Web Component. Decisions Q1–Q8 = A.
> No new domain data types beyond Units 1–2; this unit assembles them into a public surface.

## E1 — DataEntryGridProps (public, generic)
The public React API other platforms consume.
```ts
interface DataEntryGridProps {
  fields: FieldDescriptor[];                 // schema (Unit 1)
  rows: GenericGridRow[];                     // generic rows (Unit 1)
  semantics?: SemanticsConfig;                // opt-in subtotal/derivedCheck/stackGroups/mergeFields (Unit 2)
  confidence?: CellConfidence;                // per-cell confidence data (opt-in)
  selectOptions?: Record<string, SelectOption[]>; // runtime options keyed by field id
  onEditCell?: (rowId: string, fieldId: string, value: string) => void;
  onConfirmRow?: (rowId: string) => void;
  onRemoveRow?: (rowId: string) => void;
  onAddRow?: (draft: Record<string, string>) => void | Promise<void>;
  heading?: string;
  containerWidth?: number | string;
  fixedHeight?: boolean;
  stackBelow?: number;
  allowAddLine?: boolean;
}
```

## E2 — Invoice preset wrapper boundary
`ItemsTabPanel` (and `LineItemEditor`) keep their CURRENT public props unchanged. Internally they resolve to the generic grid by supplying:
- `fields = invoiceSchema`
- `semantics = invoiceSemantics`
- `selectOptions = { uom: uomOptions, glCode: glCodeOptions }`
- invoice rows (ReviewLineItem) read generically by field id (structurally compatible with `GenericGridRow`).

## E3 — SchemaAddRow model
Add-row draft is a generic `Record<fieldId, string>`. Inputs generated from editable schema fields: `select` fields → searchable select (options from `selectOptions[fieldId]`), else text/number input by `kind`. Required fields gate the submit button (invoice: Description required).

## E4 — Web Component (`<lp-data-entry-grid>`)
Properties (not attributes): `fields`, `rows`, `semantics`, `confidence`, `selectOptions`, and callback properties (`onEditCell`, …). No schema attribute serialization (requirements Q9=C). The existing read-only `<lp-line-item-editor>` is unchanged.

## E5 — Renderer config resolution (deferred Unit 2 work)
`ItemsGrid` resolves, from props (defaulting to the invoice preset when the invoice wrapper calls it):
- `stackGroups` → `resolveStackGroups` (Unit 2 M6)
- `mergeFields` → `resolveMerges` (Unit 2 M7)
- `attentionField` → marker placement via `rowNeedsAttention` (Unit 2 M5)
- schema → add-row inputs (E3)
