# Unit of Work — DataGrid Design System Alignment

## Summary

| Unit | Name | FRs | Stories | Layer | unitType | Dependencies |
|------|------|-----|---------|-------|----------|--------------|
| 1 | Grid Region States + Staleness Gate | FR-1, FR-7 | 2 | UI | Vertical_Slice | None |
| 2 | Data Table Header Tools | FR-2 | 1 | UI | Vertical_Slice | Unit 1 (loading state) |
| 3 | Floating Filters + Set Filter | FR-3, FR-4 | 2 | UI | Vertical_Slice | Unit 2 (toolbar integration) |
| 4 | Inline Actions + Row Selection | FR-5, FR-6 | 2 | UI | Vertical_Slice | Unit 2 (bulk action toolbar) |

---

## Unit 1: Grid Region States + Staleness Gate

**unitType**: Vertical_Slice  
**Bounded Context**: DataGrid  
**Layer**: UI  
**FRs**: FR-1 (Grid Region States), FR-7 (Render-Time Staleness Gate)

### Responsibilities
- Custom loading overlay with aria-busy on grid wrapper
- No-data empty state panel (customizable icon, title, body, action)
- No-results state with Clear Filters recovery action
- Error state wrapper (outside AG Grid overlays) with retry action
- `useStalenessGate` hook — tracks request/response identity
- Integration: staleness gate triggers loading state automatically

### Deliverables
- `src/components/DataGrid/overlays/` — LoadingOverlay, EmptyState, ErrorState components
- `src/components/DataGrid/useStalenessGate.ts` — hook
- Updated `DataGrid.tsx` — new props for state customization
- Updated `types.ts` — new interfaces
- Stories for each state variant
- Unit tests

---

## Unit 2: Data Table Header Tools

**unitType**: Vertical_Slice  
**Bounded Context**: DataGrid  
**Layer**: UI  
**FRs**: FR-2 (Data Table Header Tools)

### Responsibilities
- Standalone `DataGridToolbar` component (composable)
- Integrated mode via `toolbar` prop on DataGrid
- Listing-band variant (full-width, 60px, no radius)
- Built-in actions: refresh, export CSV, column visibility, density selector
- Custom action injection via render prop
- Result count / title on the left
- `role="toolbar"` + `aria-label` + `aria-controls`

### Deliverables
- `src/components/DataGrid/DataGridToolbar.tsx` — standalone component
- Updated `DataGrid.tsx` — `toolbar` prop integration
- Updated `types.ts` — toolbar config interfaces
- Stories: default, listing-band, custom actions, loading state
- Unit tests

---

## Unit 3: Floating Filters + Set Filter

**unitType**: Vertical_Slice  
**Bounded Context**: DataGrid  
**Layer**: UI  
**FRs**: FR-4 (Floating Filter Enhancements), FR-3 (Set Filter)

### Responsibilities
- Floating filter placeholder patching via MutationObserver
- One-click clear button injection (replaces filter-menu icon when visible)
- Native input value setter + input event for React compatibility
- Custom Set Filter component (AG Grid filter interface)
- Inclusion semantics — checked = kept
- Draft-then-Apply model with footer count + Apply button
- Option-list search (filters options, not rows)
- Select All / Clear affordances

### Deliverables
- `src/components/DataGrid/filters/FloatingFilterHelper.ts` — MutationObserver + clear button
- `src/components/DataGrid/filters/SetFilter.tsx` — custom AG Grid filter
- Updated `DataGrid.tsx` — hook into floating filter helper on grid ready
- Updated `types.ts` — SetFilter config on LPColDef
- Stories: set filter popup, clear button demo, placeholder demo
- Unit tests

---

## Unit 4: Inline Actions + Row Selection

**unitType**: Vertical_Slice  
**Bounded Context**: DataGrid  
**Layer**: UI  
**FRs**: FR-5 (Inline Cell Actions), FR-6 (Row Selection Bulk Actions)

### Responsibilities
- `InlineCellAction` cell renderer (value + action button)
- Variants: text-action, icon-action, missing-value-action, value-plus-action
- Action stop-propagation, accessible names with row/column context
- Loading/saving/error states on action button
- Row selection with 16×16 checkboxes, 4px radius, first-line aligned
- Header select-all with indeterminate state
- Selected count summary + clear selection
- Bulk action toolbar (appears when ≥1 row selected)
- Consumer-defined bulk actions via props

### Deliverables
- `src/components/DataGrid/renderers/InlineCellAction.tsx` — cell renderer
- `src/components/DataGrid/BulkActionBar.tsx` — selection toolbar
- Updated `DataGrid.tsx` — bulk action props, selection integration
- Updated `types.ts` — InlineCellAction config, BulkAction interfaces
- Stories: inline actions, bulk selection, combined
- Unit tests
