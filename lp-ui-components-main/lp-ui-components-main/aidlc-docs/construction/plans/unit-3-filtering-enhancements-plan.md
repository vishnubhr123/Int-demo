# Code Generation Plan — Unit 3: Filtering Enhancements

## Unit Context
- **Unit Type**: Vertical_Slice
- **FRs Owned**: FR-5 (Server-Side Filtering Mode), FR-7 (Replace Custom TextFloatingFilter)
- **Stories**: 2
- **Depends On**: Unit 1 (Enterprise package installed)
- **Layers**: UI

## Story Traceability
- FR-5 (Server-Side Filtering) → Steps 1, 2, 5
- FR-7 (Native Floating Filter) → Steps 3, 4, 5

## Steps

- [x] 1. Add `serverSideFiltering?: boolean` prop to `DataGridProps` in `types.ts`

- [x] 2. Update `DataGrid.tsx` — implement server-side filtering mode:
  - Destructure `serverSideFiltering` from props (default: `false`)
  - When `serverSideFiltering` is true, set `suppressClientSideFilter: true` in `defaultColDef` (or equivalent AG Grid option to prevent client-side row filtering)
  - Ensure `onFilterChanged` callback still fires with the filter model
  - Verify filter UI (floating filters) still renders and is interactive

- [x] 3. Update `DataGrid.tsx` — replace custom TextFloatingFilter with native AG Grid floating filter:
  - Remove `import { TextFloatingFilter } from './filters/TextFloatingFilter'`
  - Remove `textFloatingFilter: TextFloatingFilter` from the `frameworkComponents` map
  - In `applyFilterConfig`, remove `agCol.floatingFilterComponent = 'textFloatingFilter'`
  - Instead, pass `filterPlaceholder` via native `floatingFilterComponentParams.filterPlaceholder`
  - Pass `debounceMs` via `filterParams.debounceMs` (AG Grid's built-in debounce)

- [x] 4. Delete the custom `TextFloatingFilter.tsx` file:
  - Remove `src/components/molecules/DataGrid/filters/TextFloatingFilter.tsx`
  - Update `filters/index.ts` if it exports TextFloatingFilter

- [x] 5. Create `DataGridFiltering.stories.tsx` — Storybook stories:
  - Story: "Server-Side Filtering" — grid with `serverSideFiltering={true}` + `onFilterChanged` callback logging
  - Story: "Custom Placeholder" — grid demonstrating `filterPlaceholder` on columns using native AG Grid support

- [x] 6. Verify: `npx tsc --noEmit` → 0 errors

- [x] 7. Verify: `npx vitest --run` → all tests pass (update any tests referencing TextFloatingFilter)

- [x] 8. Verify: `npx storybook build` → builds successfully
