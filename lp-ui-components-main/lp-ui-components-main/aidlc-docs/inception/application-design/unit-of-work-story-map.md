# Unit of Work — Story Map

## FR → Unit Mapping

| FR | Description | Unit | Layer |
|----|-------------|------|-------|
| FR-1 | Grid Region States | Unit 1 | UI |
| FR-7 | Render-Time Staleness Gate | Unit 1 | UI |
| FR-2 | Data Table Header Tools | Unit 2 | UI |
| FR-4 | Floating Filter Enhancements | Unit 3 | UI |
| FR-3 | Set Filter (Inclusion Model) | Unit 3 | UI |
| FR-5 | Inline Cell Actions | Unit 4 | UI |
| FR-6 | Row Selection Bulk Actions | Unit 4 | UI |

## Coverage Verification

- **Total FRs**: 7
- **FRs assigned to units**: 7 ✓
- **Unassigned FRs**: 0 ✓
- **All NFRs (NFR-1 through NFR-6)**: Apply cross-cutting to all units

## Unit → Deliverable Files

| Unit | New Files | Modified Files |
|------|-----------|----------------|
| Unit 1 | `overlays/LoadingOverlay.tsx`, `overlays/EmptyState.tsx`, `overlays/ErrorState.tsx`, `useStalenessGate.ts`, stories, tests | `DataGrid.tsx`, `types.ts`, `index.ts` |
| Unit 2 | `DataGridToolbar.tsx`, stories, tests | `DataGrid.tsx`, `types.ts`, `index.ts` |
| Unit 3 | `filters/FloatingFilterHelper.ts`, `filters/SetFilter.tsx`, stories, tests | `DataGrid.tsx`, `types.ts`, `index.ts` |
| Unit 4 | `renderers/InlineCellAction.tsx`, `BulkActionBar.tsx`, stories, tests | `DataGrid.tsx`, `types.ts`, `index.ts` |
