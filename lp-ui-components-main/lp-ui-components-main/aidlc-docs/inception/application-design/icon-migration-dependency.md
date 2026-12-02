# Unit of Work — Dependency Matrix (Icon Migration)

## Dependency Matrix

| Unit | Depends On | Depended On By |
|------|-----------|----------------|
| Unit 1: Icon Primitive | — (no dependencies) | Unit 2 |
| Unit 2: Component Migrations | Unit 1 | — (no dependents) |

## Shared State

None. All units operate within the same package (`lp-ui-components`). No shared database, no event bus, no inter-service communication. The only coupling is a source-code import dependency (Unit 2 imports the Icon component from Unit 1).

## Integration_Spec Requirement

**Not required.** No shared user-visible state or transactions between units — Unit 1 provides a component; Unit 2 consumes it. Standard module import, not a runtime integration boundary.

## Interface Registry

**Not required.** Both units live in the same npm package. No HTTP, event, or schema contract between them — only a TypeScript import.
