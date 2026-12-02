# Unit of Work — Dependency Matrix (AG Grid Enterprise Migration)

## Dependency Graph

```
Unit 1: Enterprise Package Foundation
    ↓                    ↓
Unit 2: Column Mgmt    Unit 3: Filtering Enhancements
```

## Matrix

| Unit | Depends On | Depended On By | Shared State |
|------|-----------|----------------|--------------|
| Unit 1 (Foundation) | — | Unit 2, Unit 3 | None |
| Unit 2 (Column Mgmt) | Unit 1 | — | None |
| Unit 3 (Filtering) | Unit 1 | — | None |

## Execution Order

1. **Unit 1** must complete first (installs enterprise, registers modules)
2. **Unit 2** and **Unit 3** are independent of each other — can execute in either order after Unit 1

## Shared State Assessment

- No shared database schemas (frontend-only library)
- No inter-unit message/event contracts
- No Integration_Spec required — units share only the installed package dependency (handled by Unit 1)
