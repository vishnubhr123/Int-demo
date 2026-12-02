# Code Generation Plan — Gap Fixes

## Gap 1 (🔴 High): FR-5 Server-Side Filtering Bug

**Problem**: `isExternalFilterPresent`/`doesExternalFilterPass` is additive — AG Grid still applies column-level filters, so rows get hidden client-side even when `serverSideFiltering` is true.

**Fix approach**: Remove the external filter approach. Instead, when `serverSideFiltering` is true, inject `doesFilterPass: () => true` into every column's `filterParams`. This tells each column's filter "all rows pass" — so the filter UI is active but rows are never hidden.

### Steps

- [x] 1. Remove `isExternalFilterPresent` and `doesExternalFilterPass` memos from DataGrid.tsx
- [x] 2. Remove `isExternalFilterPresent` and `doesExternalFilterPass` props from `<AgGridReact>`
- [x] 3. Update `applyFilterConfig` function to accept a `serverSideFiltering` parameter; when true, inject `doesFilterPass: () => true` into `filterParams`
- [x] 4. Update `mapColumnDef` to pass `serverSideFiltering` through to `applyFilterConfig`
- [x] 5. Pass `serverSideFiltering` into `mapColumnDef` from the component (update useMemo dependency)

## Gap 2 (🟢 Low): FR-3 allowDragFromColumnsToolPanel Not Wired

- [x] 6. In the `sideBarConfig` memo, pass `panelConfig.allowDragFromColumnsToolPanel` to `toolPanelParams`

## Gap 3 (🟢 Low): Stale Requirement Text

- [x] 7. Update FR-1 in requirements doc: change "ag-grid-community removed" to "ag-grid-community remains (required alongside enterprise)"
- [x] 8. Update NFR-3 in requirements doc: change "via setAgGridLicenseKey()" to "via VITE_AG_GRID_LICENSE_KEY env var"

## Verification

- [x] 9. `npx tsc --noEmit` → 0 errors
- [x] 10. `npx vitest --run` → all tests pass (69/69)
