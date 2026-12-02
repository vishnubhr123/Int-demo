# Unit of Work — AG Grid Enterprise Migration

## Unit 1: Enterprise Package Foundation (Foundation_Unit)

**Unit Type**: `Foundation_Unit`
**Layers**: `UI`
**FRs Owned**: FR-1, FR-2, FR-6
**Downstream FRs**: FR-3, FR-4, FR-5, FR-7 (all depend on enterprise being installed)
**Stories**: 3

### Responsibilities
1. Replace `ag-grid-community` with `ag-grid-enterprise` in package.json
2. Update module registration in DataGrid.tsx to include enterprise modules (ColumnsToolPanelModule, SideBarModule, ColumnMenuModule)
3. Export `setAgGridLicenseKey()` utility from library barrel
4. Ensure all existing community modules continue to work
5. Verify build compiles and all existing tests pass

### Acceptance Gate
- `npm install` succeeds with ag-grid-enterprise
- `npx tsc --noEmit` → 0 errors
- `npx vitest --run` → all existing tests pass
- No new AG Grid warnings in console (with valid license key)

---

## Unit 2: Column Management Features (Vertical_Slice)

**Unit Type**: `Vertical_Slice`
**Layers**: `UI`
**FRs Owned**: FR-3, FR-4
**Stories**: 2
**Depends On**: Unit 1

### Responsibilities
1. Add `columnPanel` prop to DataGridProps (ColumnPanelConfig | boolean)
2. Add `enableColumnMenu` prop to DataGridProps (boolean)
3. Integrate Column Tool Panel with existing toolbar `showColumns` action
4. Wire enterprise SideBar component for the tool panel
5. Enable enterprise column header menu with Columns tab
6. Style enterprise UI elements with design-system tokens
7. Add Storybook stories demonstrating both features

### Acceptance Gate
- Column Tool Panel opens via toolbar button and allows show/hide + reorder
- Column Menu shows in column header with Columns tab
- Existing floating filters unaffected
- New stories render correctly in Storybook
- TypeScript compiles, tests pass

---

## Unit 3: Filtering Enhancements (Vertical_Slice)

**Unit Type**: `Vertical_Slice`
**Layers**: `UI`
**FRs Owned**: FR-5, FR-7
**Stories**: 2
**Depends On**: Unit 1

### Responsibilities
1. Add `serverSideFiltering` prop to DataGridProps (boolean)
2. When `serverSideFiltering` is true, suppress AG Grid's client-side filter application
3. Ensure `onFilterChanged` callback still fires with filter model
4. Remove custom `TextFloatingFilter` component (filters/TextFloatingFilter.tsx)
5. Use AG Grid's built-in floating filter with `filterPlaceholder` via `floatingFilterComponentParams`
6. Pass `LPColDef.filterPlaceholder` through to AG Grid's native `floatingFilterComponentParams.filterPlaceholder`
7. Pass `LPColDef.filterDebounceMs` through to AG Grid's `filterParams.debounceMs`
8. Update existing stories and tests to reflect changes

### Acceptance Gate
- With `serverSideFiltering: true`, grid does NOT filter rowData client-side
- `onFilterChanged` fires correctly with filter model
- Floating filters display custom placeholder text via native AG Grid support
- TextFloatingFilter.tsx file removed
- All filter-related tests pass (updated as needed)
- Default placeholder remains "Search…" when not specified
