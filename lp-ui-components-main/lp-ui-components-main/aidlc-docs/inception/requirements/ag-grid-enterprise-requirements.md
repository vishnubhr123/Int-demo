# AG Grid Enterprise Migration — Requirements

## Intent Analysis

- **User Request**: Migrate from ag-grid-community to ag-grid-enterprise
- **Request Type**: Migration / Upgrade
- **Scope**: Single Component (DataGrid molecule) + package.json
- **Complexity**: Moderate — package swap + 2 new features + server-side filtering mode

## Functional Requirements

### FR-1: Package Migration to AG Grid Enterprise
**Persona**: `persona:library-consumer`

Replace `ag-grid-community` with `ag-grid-enterprise` as a direct (bundled) dependency. Register enterprise modules alongside existing community modules. The library ships with enterprise bundled — consumers do not need their own `ag-grid-enterprise` dependency.

**Acceptance Criteria:**
- `ag-grid-community` remains in `dependencies` (required alongside enterprise)
- `ag-grid-enterprise` added as direct dependency at same major version (^35.x)
- `ag-grid-react` remains (compatible with both community and enterprise)
- All existing community module registrations continue to work
- Enterprise `LicenseManager` is available for configuration
- Build compiles without errors
- All existing tests pass without modification

### FR-2: License Key Configuration
**Persona**: `persona:library-consumer`

Embed the AG Grid Enterprise license key into the library bundle at build time via the `VITE_AG_GRID_LICENSE_KEY` environment variable. Consumers do NOT need to call any license function — the key is baked in automatically.

**Acceptance Criteria:**
- `src/license.ts` reads `import.meta.env.VITE_AG_GRID_LICENSE_KEY` at build time
- License module is imported as a side-effect by DataGrid (auto-sets before any grid renders)
- `.env.example` documents the required environment variable
- No `setAgGridLicenseKey()` exported to consumers — fully internal
- No license watermark when valid key is set in build environment
- For local dev: `.env` file (gitignored); for CI: pipeline env var

### FR-3: Column Tool Panel (Side Panel)
**Persona**: `persona:library-consumer`

Expose the AG Grid enterprise Column Tool Panel as an opt-in feature. The panel allows users to show/hide columns, reorder them via drag, and (optionally) group columns into sections. Activated via a toolbar button or programmatic API.

**Acceptance Criteria:**
- New optional prop `columnPanel?: ColumnPanelConfig | boolean` on `DataGridProps`
- When `true`, enables a basic column tool panel with show/hide checkboxes
- When `ColumnPanelConfig` object, allows configuration of: drag-to-reorder, section grouping, default collapsed state
- Integrates with existing toolbar (`showColumns` action) — clicking the toolbar "Columns" button opens the side panel
- Panel respects design-system tokens for styling (font, colors, radius)
- Panel is accessible (keyboard navigable, aria labels)

### FR-4: Column Menu Enhancement (Column Header Menu)
**Persona**: `persona:library-consumer`

Enable the enterprise column header menu that includes a "Columns" tab for quick show/hide toggling directly from any column header context menu.

**Acceptance Criteria:**
- New optional prop `enableColumnMenu?: boolean` on `DataGridProps` (default: `false`)
- When enabled, right-clicking or clicking the column header menu icon shows the enterprise menu with tabs: General, Filter, Columns
- The "Columns" tab lists all columns with checkboxes for visibility
- Existing filter behaviour (floating filters) is unaffected
- Menu styling respects design-system tokens

### FR-5: Server-Side Filtering Mode
**Persona**: `persona:library-consumer`

Add a mode where the DataGrid does NOT apply client-side filtering. When `serverSideFiltering` is enabled, filter changes fire the `onFilterChanged` callback but the grid does NOT filter `rowData` locally — the consumer is responsible for fetching filtered data from the server and updating `rowData`.

**Acceptance Criteria:**
- New optional prop `serverSideFiltering?: boolean` on `DataGridProps` (default: `false`)
- When `true`, AG Grid's client-side filter model is suppressed (filters do not reduce visible rows)
- Filter UI still renders (floating filters, set filter popups) — user can interact
- `onFilterChanged` callback fires with the current filter model whenever filters change
- Consumer updates `rowData` externally based on server response
- Existing client-side filtering remains the default when `serverSideFiltering` is `false` or omitted
- Works with all filter types: text, number, date, set (custom)

### FR-6: Enterprise Module Registration
**Persona**: `persona:library-consumer`

Register the specific enterprise modules needed for FR-3 and FR-4 without pulling in the entire enterprise bundle unnecessarily. Use AG Grid's modular approach.

**Acceptance Criteria:**
- `ColumnsToolPanelModule` registered for Column Tool Panel
- `ColumnMenuModule` (or equivalent) registered for enterprise column menu
- `SideBarModule` registered (required for tool panels)
- Only the modules needed for implemented features are registered
- Tree-shaking works — unused enterprise modules are not in the final bundle
- No runtime errors for unregistered modules

### FR-7: Replace Custom TextFloatingFilter with Native AG Grid Floating Filter
**Persona**: `persona:library-consumer`

AG Grid 35 community already supports `filterPlaceholder` on floating filter params (`floatingFilterComponentParams.filterPlaceholder`). Remove our custom `TextFloatingFilter` component and use AG Grid's built-in floating text filter with placeholder support. This simplifies the codebase by removing a workaround that is no longer needed.

**Acceptance Criteria:**
- Custom `TextFloatingFilter` component (`filters/TextFloatingFilter.tsx`) removed
- AG Grid's built-in floating filter used instead, with `filterPlaceholder` set via `floatingFilterComponentParams`
- `LPColDef.filterPlaceholder` prop continues to work (passed through to AG Grid's native `floatingFilterComponentParams.filterPlaceholder`)
- `LPColDef.filterDebounceMs` continues to work (passed through to AG Grid's `filterParams.debounceMs`)
- Default placeholder text remains "Search…" when `filterPlaceholder` is not set
- All existing text filter stories and tests pass (or are updated to reflect removal of custom component)
- No visual regression — floating filter inputs look and behave the same

## Non-Functional Requirements

### NFR-1: Bundle Size
The migration should add minimal bundle size overhead. Only register enterprise modules that are actively used by implemented features.

### NFR-2: Backward Compatibility
All existing `DataGridProps` remain valid. New props are optional and additive. No breaking changes to existing API surface without explicit user confirmation.

### NFR-3: License Watermark Suppression
When a valid license key is set via the `VITE_AG_GRID_LICENSE_KEY` environment variable at build time, no AG Grid watermark or console warning appears.

### NFR-4: Storybook Documentation
New features (Column Panel, Column Menu, Server-Side Filtering) must have Storybook stories demonstrating usage with autodocs.

### NFR-5: Design-System Compliance
Enterprise UI elements (column tool panel, column menu) must be styled to match the existing design-system tokens (font family, colors, border radius, spacing) as closely as AG Grid's theming API allows.

