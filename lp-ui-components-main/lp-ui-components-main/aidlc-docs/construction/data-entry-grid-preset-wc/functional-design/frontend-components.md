# Frontend Components — Unit 3 `data-entry-grid-preset-wc`

> Public generic component, invoice wrapper, config-driven renderers, Web Component.

## Component hierarchy
```
DataEntryGrid (new public)                 ItemsTabPanel (invoice preset wrapper, unchanged props)
  └─ renders ItemsGrid (config-driven)        └─ renders ItemsGrid with invoiceSchema/invoiceSemantics
       ├─ wide table / chip-band
       │    └─ GridCellView (+ merged cell from resolveMerges, FlagMark on attentionField)
       ├─ StackedRowView → StackChip*  (groups from resolveStackGroups)
       ├─ subtotal bar (computeSubtotal; renders iff subtotalSource exists)
       └─ SchemaAddRow (schema-generated inputs; selectOptions by field id)

<lp-data-entry-grid>  → DataEntryGrid (props via JS setters)
<lp-line-item-editor> → ItemsTabPanel (unchanged, read-only)
```

## New/changed components
- **`DataEntryGrid`** (new): public generic entry; props = E1. Story title `Organisms/DataEntryGrid/React`.
- **`ItemsGrid`** (changed): renderers consume `stackGroups`/`mergeFields`/`attentionField` (default to invoice preset). All `data-testid`s preserved for the invoice.
- **`SchemaAddRow`** (new, replaces hardcoded `AddLineRow` internally): schema-generated inputs; invoice output identical, `data-testid="lp-items-addline"` preserved.
- **`LPDataEntryGridElement` + `register.ts`** (new WC).

## Props added to ItemsGrid (all optional, invoice-default)
```ts
fields?: FieldDescriptor[];       // default: invoiceSchema (resolved)
stackGroups?: string[][];         // default: invoiceSemantics.stackGroups
mergeFields?: string[][];         // default: invoiceSemantics.mergeFields
attentionField?: string;          // default: invoiceSemantics.attentionField
selectOptions?: Record<string, SelectOption[]>;
confidence?: CellConfidence;
```

## User interaction flows
- Unchanged for the invoice (double-click edit, arrow nav, confirm/undo, add-line, responsive/stacked).
- Generic grid: identical interactions driven by whatever schema is supplied.

## New Component Checklist (FR-14/15, BR-P13)
1. `src/index.ts` — export `DataEntryGrid`.
2. `src/global.ts` — call `registerDataEntryGridElement()`.
3. `vite.config.ts` — `DataEntryGrid` entry + `data-entry-grid.register` side-effect entry.
4. `package.json` — `exports` map + WC side-effect export + `sideEffects` array.
5. Story title `Organisms/DataEntryGrid/React`; WC story `Organisms/DataEntryGrid/WebComponent`.

## Verification hooks
- Invoice: all 94 existing tests pass unmodified (NFR-1).
- Generic: new `DataEntryGrid.test.tsx` renders a non-invoice schema and asserts headers, stacked groups, subtotal (tagged field), and a derivedCheck mismatch flag (BR-P12).
- Build: `npm run build` emits `DataEntryGrid.*` and `data-entry-grid.register.*`.
