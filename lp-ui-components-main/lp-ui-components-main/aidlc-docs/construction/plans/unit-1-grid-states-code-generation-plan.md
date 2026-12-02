# Code Generation Plan — Unit 1: Grid Region States + Staleness Gate

## Unit Context
- **Unit**: Grid Region States + Staleness Gate
- **FRs**: FR-1, FR-7
- **Dependencies**: None (first unit)
- **Location**: `src/components/DataGrid/`

## Steps

- [x] Step 1: Create overlay component types in `src/components/DataGrid/types.ts`
- [x] Step 2: Create `src/components/DataGrid/overlays/LoadingOverlay.tsx`
- [x] Step 3: Create `src/components/DataGrid/overlays/EmptyState.tsx`
- [x] Step 4: Create `src/components/DataGrid/overlays/ErrorState.tsx`
- [x] Step 5: Create `src/components/DataGrid/overlays/index.ts` barrel export
- [x] Step 6: Create `src/components/DataGrid/useStalenessGate.ts` hook
- [x] Step 7: Update `src/components/DataGrid/DataGrid.tsx` — integrate overlays and staleness gate props
- [x] Step 8: Update `src/components/DataGrid/index.ts` — export new components and hook
- [x] Step 9: Create Storybook stories for grid states
- [x] Step 10: Create unit tests for overlays and staleness gate hook
