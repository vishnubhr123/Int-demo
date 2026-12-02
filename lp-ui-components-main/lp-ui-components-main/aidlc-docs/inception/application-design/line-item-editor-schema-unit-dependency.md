# Unit Dependency Matrix — DataEntryGrid

> Units from `#[[file:aidlc-docs/inception/application-design/line-item-editor-schema-unit-of-work.md]]`.

## Dependency Matrix

| Unit | Depends on | Depended on by | Shared state |
|------|-----------|----------------|--------------|
| Unit 1 `data-entry-grid-core` | — | Unit 2, Unit 3 | none |
| Unit 2 `data-entry-grid-semantics` | Unit 1 | Unit 3 | none |
| Unit 3 `data-entry-grid-preset-wc` | Unit 1, Unit 2 | — | none |

## Build / Development Sequence

1. **Unit 1** — generic grid foundation (no dependencies).
2. **Unit 2** — domain semantics + review workflow (needs the core grid to attach to).
3. **Unit 3** — invoice preset + wrappers + library wiring + Web Component (needs both to reproduce invoice behavior and to expose the full component).

- **Release**: one combined release after Unit 3 (Q2=A).
- **Parallelization**: limited — strictly sequential dependency chain (1 → 2 → 3). A later unit may begin once its predecessor's public surface is stable.

## Shared State / Integration

- No database schema, queue, or event bus is shared between units (client-side component). Therefore:
  - No `Integration_Spec` is required (no shared user-visible state across independently-shipped units).
  - No `Interface_Registry` entries are required (no inter-unit message/event contracts).
- Inter-unit coupling is ordinary intra-component TypeScript imports within one bounded context, verified by the single build + test suite.
