# Code Generation Plan — Unit 4: Inline Actions + Row Selection

## Unit Context
- **Unit**: Inline Cell Actions + Row Selection Bulk Actions
- **FRs**: FR-5, FR-6
- **Dependencies**: Unit 2 (bulk toolbar extends header tools)
- **Location**: `src/components/DataGrid/`

## Steps

- [x] Step 1: Add InlineCellAction and BulkAction types to `src/components/DataGrid/types.ts`
- [x] Step 2: Create `src/components/DataGrid/renderers/InlineCellAction.tsx`
- [x] Step 3: Create `src/components/DataGrid/BulkActionBar.tsx`
- [x] Step 4: Update `src/components/DataGrid/DataGrid.tsx` — integrate bulk actions
- [x] Step 5: Update `src/components/DataGrid/index.ts` — export new components
- [x] Step 6: Create Storybook stories
- [x] Step 7: Create unit tests
