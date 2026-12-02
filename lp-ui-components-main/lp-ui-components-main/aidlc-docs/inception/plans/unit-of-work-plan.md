# Unit of Work Plan

## Context

This is a UI component library enhancement. All 7 FRs:
- Live in a single bounded context: **DataGrid component** (`src/components/DataGrid/`)
- Operate in a single layer: **UI**
- Have no backend, no data persistence, no notifications, no inter-service communication
- Share the same persona: `persona:app-developer`

## Decomposition Strategy

Per `decomposition-strategy.md`, the default strategy is one unit per FR. However, given that:
1. All FRs share one bounded context (DataGrid)
2. All FRs are in one layer (UI)
3. Several FRs have natural technical dependencies (e.g., toolbar needs density selector which exists, bulk actions need row selection which exists)

The initial FR-based set produces 7 units, each with 1 story (the FR itself). Since there are no user stories defined (stage skipped), each FR maps 1:1 to a "story" for sizing purposes.

**No Refinement_Detector fires**:
- (a) All units scope to exactly one bounded context ✓
- (b) All units touch only one layer (UI) ✓  
- (c) No FRs mix functional with NFR targets ✓

**Size validation**: All units have 1 story each — well under the soft threshold of 8.

**Merge justification**: Given that each unit has ≤ 2 stories and merging keeps combined units under the soft threshold (8), small-unit-consolidation merges are permitted. The following merges group FRs by technical cohesion:

## Proposed Units (After Consolidation)

### Unit 1: Grid Region States + Staleness Gate
- **FRs**: FR-1 (Grid Region States) + FR-7 (Staleness Gate)
- **Rationale**: FR-7's staleness gate integrates directly into FR-1's loading state. They share the same concern: "what does the grid show while data is in flight?"
- **Stories**: 2
- **Layer**: UI
- **unitType**: Vertical_Slice

### Unit 2: Data Table Header Tools (Toolbar)
- **FRs**: FR-2 (Data Table Header Tools)
- **Rationale**: Standalone sub-component with its own UI, accessibility contract, and composition pattern.
- **Stories**: 1
- **Layer**: UI
- **unitType**: Vertical_Slice

### Unit 3: Floating Filter Enhancements + Set Filter
- **FRs**: FR-4 (Floating Filter Enhancements) + FR-3 (Set Filter)
- **Rationale**: Both operate in the filter row area. Set filter opens from the floating filter icon. They share MutationObserver patterns and AG Grid filter API surface.
- **Stories**: 2
- **Layer**: UI
- **unitType**: Vertical_Slice

### Unit 4: Inline Cell Actions + Row Selection Bulk Actions
- **FRs**: FR-5 (Inline Cell Actions) + FR-6 (Row Selection Bulk Actions)
- **Rationale**: Both are cell/row-level interaction patterns. Bulk actions depend on row selection checkboxes. Inline actions must coexist with row click (same guard pattern). They share propagation-stopping and toolbar-integration patterns.
- **Stories**: 2
- **Layer**: UI
- **unitType**: Vertical_Slice

## Dependency Order

```
Unit 1 (Grid States + Staleness) → no dependencies, can start first
Unit 2 (Toolbar) → depends on Unit 1 (toolbar shows loading state)
Unit 3 (Filters) → depends on Unit 2 (filter clear integrates with toolbar)
Unit 4 (Actions + Selection) → depends on Unit 2 (bulk toolbar extends header tools)
```

## Plan Steps

- [x] Validate FR-based initial decomposition (7 units, 1 story each)
- [x] Run Refinement_Detectors (none fire — single context, single layer, no mixed NFR)
- [x] Apply small-unit-consolidation merges (7→4 units)
- [x] Validate merged units against Size_Thresholds (all ≤ 2 stories, well under soft=8)
- [x] Check horizontal-slice pattern (not applicable — all UI layer)
- [x] Check shared state (none — pure UI components, no DB, no events)
- [x] Generate `unit-of-work.md`
- [x] Generate `unit-of-work-dependency.md`
- [x] Generate `unit-of-work-story-map.md`
