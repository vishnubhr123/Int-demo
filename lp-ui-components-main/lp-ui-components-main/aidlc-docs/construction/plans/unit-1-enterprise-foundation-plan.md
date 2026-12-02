# Code Generation Plan — Unit 1: Enterprise Package Foundation

## Unit Context
- **Unit Type**: Foundation_Unit
- **FRs Owned**: FR-1 (Package Migration), FR-2 (License Key Configuration), FR-6 (Enterprise Module Registration)
- **Downstream FRs**: FR-3, FR-4, FR-5, FR-7 (all depend on enterprise being installed)
- **Stories**: 3
- **Dependencies**: None (this is the foundation)

## Story Traceability
- FR-1 → Step 1, 2
- FR-2 → Step 3, 4
- FR-6 → Step 5

## Steps

- [x] 1. Add `ag-grid-enterprise` ^35.3.1 to `package.json` dependencies (alongside existing `ag-grid-community`)
  - **File modified**: `package.json`
  - **Note**: Enterprise is additive — community stays, enterprise is added alongside

- [x] 2. Run `npm install` to install the enterprise package
  - **Verification**: `npm install` succeeds, no peer dependency conflicts

- [x] 3. Create `src/license.ts` — auto-sets AG Grid Enterprise license key from `VITE_AG_GRID_LICENSE_KEY` env var at build time
  - **File created**: `src/license.ts`
  - **Design decision** (user feedback): License key is embedded at build time via env var. Consumers do NOT call any license function. Key is baked into the dist bundle.
  - **Note**: `.env` file for local dev (already gitignored), CI env var for production builds

- [x] 4. Create `.env.example` documenting the required `VITE_AG_GRID_LICENSE_KEY` env var
  - **File created**: `.env.example`

- [x] 5. Update `DataGrid.tsx`: import enterprise modules (`ColumnsToolPanelModule`, `SideBarModule`, `ColumnMenuModule`) from `ag-grid-enterprise` and register them; import `license.ts` as side-effect
  - **File modified**: `src/components/molecules/DataGrid/DataGrid.tsx`
  - **Modules registered**: ColumnsToolPanelModule, SideBarModule, ColumnMenuModule
  - **Side-effect import**: `import '../../../license'` ensures key is set before grid renders

- [x] 6. Verify: `npx tsc --noEmit` → 0 errors ✓

- [x] 7. Verify: `npx vitest --run` → 69 tests passed (9 test files) ✓

- [x] 8. Verify: `npx vite build` → built in 3.01s, all chunks emitted ✓

## Completion Summary
All steps complete. Unit 1 delivers:
- AG Grid Enterprise installed and registered
- License key auto-applied at build time from env var
- Enterprise modules available for Unit 2 (Column Management) and Unit 3 (Filtering)
- Zero regressions: all existing tests pass, TypeScript compiles, build succeeds
