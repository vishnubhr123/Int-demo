# Code Generation Plan — Unit 2: Column Management Features

## Unit Context
- **Unit Type**: Vertical_Slice
- **FRs Owned**: FR-3 (Column Tool Panel), FR-4 (Column Menu Enhancement)
- **Stories**: 2
- **Depends On**: Unit 1 (Enterprise modules registered: ColumnsToolPanelModule, SideBarModule, ColumnMenuModule)
- **Layers**: UI

## Story Traceability
- FR-3 (Column Tool Panel) → Steps 1, 2, 3, 5
- FR-4 (Column Menu) → Steps 1, 4, 5

## Steps

- [x] 1. Add new types to `types.ts`:
  - `ColumnPanelConfig` interface (drag-to-reorder, section grouping, defaultCollapsed)
  - Add `columnPanel?: ColumnPanelConfig | boolean` prop to `DataGridProps`
  - Add `enableColumnMenu?: boolean` prop to `DataGridProps`

- [x] 2. Update `DataGrid.tsx` — wire Column Tool Panel:
  - When `columnPanel` is truthy, construct a `SideBarDef` with `toolPanels: ['columns']`
  - When `columnPanel` is a `ColumnPanelConfig` object, pass toolPanelParams to configure drag, grouping, etc.
  - Pass `sideBar` option to `<AgGridReact>`
  - Wire the existing toolbar `showColumns` action to call `api.openToolPanel('columns')` / `api.closeToolPanel()`

- [x] 3. Update `DataGridToolbar.tsx` — connect showColumns button to sidebar:
  - Accept optional `onColumnsToggle` callback (already in ToolbarConfig)
  - When Column Tool Panel is active, toggling should open/close the sidebar via grid API

- [x] 4. Update `DataGrid.tsx` — wire Column Menu:
  - When `enableColumnMenu` is true, pass `columnMenu: 'new'` to grid options (enterprise menu with tabs)
  - The 'new' column menu includes General, Filter, and Columns tabs automatically

- [x] 5. Create `DataGridColumnPanel.stories.tsx` — Storybook stories:
  - Story: "Column Tool Panel" — grid with `columnPanel={true}` + toolbar `showColumns`
  - Story: "Column Menu" — grid with `enableColumnMenu={true}`, showing header menu interaction
  - Story: "Both" — grid with both features enabled

- [x] 6. Verify: `npx tsc --noEmit` → 0 errors

- [x] 7. Verify: `npx vitest --run` → all existing tests pass

- [x] 8. Verify: Storybook renders new stories without errors (`npx storybook build`)
