# Requirements — DataGrid Design System Alignment

## Intent Analysis

- **User Request**: Match DataGrid component design with design-system grid specifications; provide maximum customization options to consumers
- **Request Type**: Enhancement — aligning existing component with design-system doctrine
- **Scope**: Single component (`DataGrid`) with multiple sub-molecules
- **Complexity**: Moderate-to-Complex — 6 new sub-features, each with distinct interaction contracts
- **Persona**: `persona:app-developer` — developers consuming this component library to build LP platform UIs

---

## Functional Requirements

### FR-1: Grid Region States
**Serves**: `persona:app-developer`

The DataGrid MUST provide built-in support for loading, no-data, no-results, and error states per `grid-region-state.yaml`.

- FR-1.1: Loading state uses AG Grid's overlay system with `aria-busy="true"` on the grid wrapper. Headers, filters, and toolbar remain visible during loading.
- FR-1.2: No-data state (empty dataset) renders an empty-state panel inside the grid area with optional creation guidance action.
- FR-1.3: No-results state (filters eliminate all rows) renders a distinct panel with optional "Clear Filters" recovery action. Filters remain visible.
- FR-1.4: Error state renders outside the AG Grid overlay system (wrapper approach) with error icon, title, body text, and optional retry action.
- FR-1.5: All state panels are customizable — consumers can override icon, title, body, and action content via props.
- FR-1.6: Stale data is not shown under new columns during loading (render-time staleness gate integration).

### FR-2: Data Table Header Tools (Toolbar)
**Serves**: `persona:app-developer`

The DataGrid MUST support a toolbar above the grid following `data-table-header-tools.yaml`.

- FR-2.1: A standalone `DataGridToolbar` component is available for manual composition.
- FR-2.2: A `toolbar` prop on DataGrid renders the toolbar integrated (convenience mode).
- FR-2.3: Toolbar supports: result count/title (left), utility actions (right) — refresh, export CSV, column visibility toggle, density selector.
- FR-2.4: Toolbar uses `role="toolbar"` with `aria-label` and `aria-controls` referencing the grid.
- FR-2.5: Each toolbar action is independently enableable/disableable via props.
- FR-2.6: Consumers can inject custom toolbar actions via a render prop or slot.
- FR-2.7: Listing-band variant (full-width, no card radius, 60px height) is the default when used with DataGrid.

### FR-3: Set Filter (Inclusion Model)
**Serves**: `persona:app-developer`

The DataGrid MUST provide a Community-compatible set filter following `set-filter.yaml`.

- FR-3.1: Implement as a custom AG Grid filter component (popup with checkboxes).
- FR-3.2: Inclusion semantics — checked values are kept, unchecked are excluded.
- FR-3.3: Draft-then-Apply model — checking/unchecking is local until Apply is clicked.
- FR-3.4: Option-list search filters options, not grid rows.
- FR-3.5: Select All / Clear affordances in the popup.
- FR-3.6: Footer shows draft selection count and Apply button.
- FR-3.7: Consumers provide option values via column definition config.
- FR-3.8: Filter popup opens from floating filter icon or column menu entry.

### FR-4: Floating Filter Enhancements
**Serves**: `persona:app-developer`

The DataGrid MUST enhance floating filters with placeholder text and clear button per AG Grid doctrine.

- FR-4.1: Floating filter inputs display "Search…" placeholder text.
- FR-4.2: Placeholder is patched imperatively via MutationObserver (AG Grid recreates inputs on resize/column changes).
- FR-4.3: A one-click clear button appears in the right-edge slot when filter has a value.
- FR-4.4: Clear button hides the filter-menu icon when visible.
- FR-4.5: Clearing uses native input value setter + `input` event for React/AG Grid compatibility.
- FR-4.6: Clear button keeps input focus and doesn't trigger row/grid navigation.
- FR-4.7: Enhancement is opt-out per column via `showFilter: false` or `columnFilterType: 'none'`.

### FR-5: Inline Cell Actions
**Serves**: `persona:app-developer`

The DataGrid MUST support inline cell actions per `inline-cell-action.yaml`.

- FR-5.1: Provide an `InlineCellAction` cell renderer that renders value + action button in a cell.
- FR-5.2: Action click stops propagation (no row click dispatch).
- FR-5.3: Action accessible name includes row and column context.
- FR-5.4: Supports text-action, icon-action, missing-value-action, and value-plus-action variants.
- FR-5.5: Loading/saving/error states on the action button.
- FR-5.6: Consumers configure via column def (action label, icon, onClick handler, variant).

### FR-6: Row Selection Bulk Actions
**Serves**: `persona:app-developer`

The DataGrid MUST support row selection with bulk action toolbar per `row-selection-bulk-action.yaml`.

- FR-6.1: Header select-all checkbox with indeterminate state when partial selection.
- FR-6.2: Row checkboxes at 16×16px with 4px radius, aligned to first content line.
- FR-6.3: Selected-count summary visible when ≥1 row selected.
- FR-6.4: Clear-selection action available.
- FR-6.5: Bulk action toolbar appears when rows are selected (replaces or augments header tools).
- FR-6.6: Consumers define bulk actions via props (label, icon, onClick, disabled state).
- FR-6.7: Destructive bulk actions are flagged for confirmation by consumers.
- FR-6.8: Selection state preserved across pagination (when consumer opts in).

### FR-7: Render-Time Staleness Gate
**Serves**: `persona:app-developer`

The library MUST provide a staleness gate utility for async data patterns.

- FR-7.1: Export a `useStalenessGate` hook that tracks request/response identity.
- FR-7.2: Hook returns `visibleResponse` (the response matching the current visible request).
- FR-7.3: Prevents stale rows from flashing under new columns during navigation-driven fetches.
- FR-7.4: Integrates with DataGrid's loading state — when gated, grid shows loading.

---

## Non-Functional Requirements

### NFR-1: Customizability
All new features MUST provide maximum customization via props:
- Override any text, icon, color, or action
- Disable any individual feature
- Compose features independently (don't force all-or-nothing)

### NFR-2: Accessibility
All new features MUST meet WCAG 2.1 AA:
- Correct ARIA roles, states, and properties per each molecule's markup contract
- Keyboard navigation preserved (AG Grid keyboard + new controls)
- Focus management (return focus after popups close, no focus traps in passive states)

### NFR-3: Performance
- MutationObserver for floating filters must be scoped and disconnected on unmount
- Toolbar re-renders must not cause grid re-renders
- Bulk action state changes must not cause full grid re-renders

### NFR-4: Bundle Size
- Each feature should be tree-shakeable when not used
- No new runtime dependencies beyond AG Grid Community and React

### NFR-5: Documentation
- Every new prop documented with JSDoc + `@since` tag
- Storybook stories for each feature with autodocs
- Web Component wrappers expose new features via attributes/properties

### NFR-6: Backward Compatibility
- Existing DataGrid API must not break
- New features are opt-in (disabled by default where appropriate)
- Deprecated `statusBadge` path continues to work

---

## Technical Constraints

- AG Grid Community v35+ only (no Enterprise modules)
- React 18/19 peer dependency
- Convergence design-system tokens as the styling source
- No Tailwind in the library itself (consumers may use Tailwind)
- Web Component (Shadow DOM) wrappers must expose new features
