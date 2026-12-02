# Frontend Components — Unit 1 `data-entry-grid-core`

> Component hierarchy for the generic grid (React, Unit 1). Structure mirrors today's `ItemsGrid` so markup/CSS/behavior are preserved; names are generalized. Web Component + preset are Unit 3.

## Component Hierarchy

```
DataEntryGrid                      (generic; replaces ItemsGrid's role)
├── <style> GRID_STYLES            (reused CSS, String.raw template)
├── wide table (sized | natural)
│   ├── colgroup (solver widths)
│   ├── thead (schema headers / shortLabels)
│   └── GridRowView* 
│       ├── GridCellView*          (quiet text | ActivatableValue button | CellControl)
│       │   └── (Unit 2) FlagMark / chip band hook points
│       └── actions cell (edit mode)   [actions content is Unit 2/3]
└── stacked layout (narrow)
    └── StackedRowView* → StackChip*   (grouping: schema order in Unit 1; stackGroups in Unit 2)
```

## Props (Unit 1 surface)

```ts
interface DataEntryGridProps {
  fields: FieldDescriptor[];     // schema (E1)
  rows: GridRow[];               // generic rows (E2)
  onEditCell?: (rowId: string, fieldId: string, value: string) => void; // presence ⇒ edit mode
  layout?: Layout;               // solved layout (from host/solver)
  stacked?: boolean;
  emptyMessage?: string;
  onEmptyAddLine?: () => void;   // add-line affordance hook (form itself Unit 2)
  // role/confidence/subtotal/derivedCheck/stackGroups props arrive in Unit 2
}
```

## Reused sub-components (generalized, behavior-preserving)
- **ActivatableValue** — native `<button>` double-click-to-edit (already extracted); unchanged.
- **CellControl / TextCell** — inline input with Enter-commit / Escape-cancel / arrow-nav; `selectOptions` → searchable select.
- **GridCellView** — chooses quiet text vs activatable vs editing control per `cellMode`.
- **GridRowView / StackedRowView / StackChip** — table row and stacked card; grouping is schema-order in Unit 1.
- **Empty state** — generalized `ItemsEmptyState`.

## State management
- No new state model in Unit 1. The existing `useManualEdits` (double-click-opened cells) and focus-snapshot-across-rung logic carry over unchanged.
- Row/edit callbacks flow via the existing stable ref-holder pattern (no full-grid refresh).

## User interaction flows (unchanged from today)
- Double-click a quiet cell → opens inline editor; Enter commits, Escape cancels, blur commits.
- Arrow keys navigate across editable cells.
- Narrowing → columns pop to chip band, then stack; focus/caret preserved across rung changes.

## Styling
- Reuse the existing `GRID_STYLES` (`String.raw` template, `--lp-*` tokens, Shadow-DOM safe). No visual changes (NFR-3, NFR-6).

## API integration points
- None (client-side component; no backend). Data in via props; edits out via `onEditCell`.

## Verification hooks (for Build & Test / NFR-1)
- All existing `data-testid` values preserved through the invoice preset path (Unit 3) so current `ItemsGrid.test.tsx` passes unchanged.
- Property tests target M1/M2/M3 (schema normalization, emptiness, solver) per NFR-4 / P-C1..P-C4.
