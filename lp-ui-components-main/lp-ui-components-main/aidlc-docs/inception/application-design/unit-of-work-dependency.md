# Unit of Work — Dependency Matrix

## Dependency Graph

```
Unit 1 (Grid States + Staleness)
  └─── Unit 2 (Toolbar) depends on Unit 1
         ├─── Unit 3 (Filters) depends on Unit 2
         └─── Unit 4 (Actions + Selection) depends on Unit 2
```

## Dependency Matrix

| Unit | Depends On | Dependency Type | Reason |
|------|-----------|-----------------|--------|
| Unit 1 | — | None | Foundation — no external dependencies |
| Unit 2 | Unit 1 | Soft | Toolbar shows loading indicator; can reference grid state types |
| Unit 3 | Unit 2 | Soft | Filter clear button aesthetics align with toolbar styling; set filter may trigger toolbar "active filters" indicator |
| Unit 4 | Unit 2 | Hard | Bulk action bar extends/replaces the toolbar when rows are selected |

## Execution Order

**Recommended**: Unit 1 → Unit 2 → Unit 3 & Unit 4 (parallel)

Units 3 and 4 can be developed in parallel after Unit 2 is complete since they don't depend on each other.

## Shared Interfaces

| Interface | Provider | Consumers | Notes |
|-----------|----------|-----------|-------|
| `GridStateType` enum | Unit 1 | Unit 2 (toolbar loading) | Exported from types.ts |
| `ToolbarAction` interface | Unit 2 | Unit 4 (bulk actions extend toolbar) | Exported from types.ts |
| `DensityTier` type | Existing | Unit 2 (density selector) | Already in theme.ts |

## Integration Points

No inter-unit integration tests needed — all units compose inside the same DataGrid component and share types via `types.ts`. Integration is verified by:
1. TypeScript compiler (type contracts)
2. Storybook stories (visual composition)
3. The final DataGrid build (all units active together)
