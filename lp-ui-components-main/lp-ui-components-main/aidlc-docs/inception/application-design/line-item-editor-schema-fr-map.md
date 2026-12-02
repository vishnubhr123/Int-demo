# FR → Unit Map — DataEntryGrid

> Confirms every Functional Requirement (FR-1..FR-15) is assigned to exactly one unit.

| FR | Summary | Unit |
|----|---------|------|
| FR-1 | Generic row data model (record + reserved `rowId`/`lineNumber`) | Unit 1 `data-entry-grid-core` |
| FR-2 | Field schema descriptor | Unit 1 `data-entry-grid-core` |
| FR-3 | Dynamic labels/headers | Unit 1 `data-entry-grid-core` |
| FR-4 | Schema-driven emptiness + required | Unit 1 `data-entry-grid-core` |
| FR-8 | Editable vs read-only cells | Unit 1 `data-entry-grid-core` |
| FR-9 | Select (dropdown) fields | Unit 1 `data-entry-grid-core` |
| FR-10 | Responsive layout from schema widths | Unit 1 `data-entry-grid-core` |
| FR-5 | Configurable subtotal (`subtotalSource` role) | Unit 2 `data-entry-grid-semantics` |
| FR-6 | Configurable derived (math-mismatch) check | Unit 2 `data-entry-grid-semantics` |
| FR-7 | Opt-in confidence/flag/confirm workflow | Unit 2 `data-entry-grid-semantics` |
| FR-11 | Configurable stacked grouping (`stackGroups`) | Unit 2 `data-entry-grid-semantics` |
| FR-12 | Add-row from schema | Unit 2 `data-entry-grid-semantics` |
| FR-13 | Invoice preset preserves current behavior (wrappers) | Unit 3 `data-entry-grid-preset-wc` |
| FR-14 | New generic organism wiring | Unit 3 `data-entry-grid-preset-wc` |
| FR-15 | Web Component via JS properties | Unit 3 `data-entry-grid-preset-wc` |

## Coverage Check

- **FRs assigned**: 15 / 15 (no gaps).
- **FRs in multiple units**: 0 (each FR in exactly one unit).
- **Unit totals**: Unit 1 = 7, Unit 2 = 5, Unit 3 = 3 (all < soft threshold 8).
- **Personas** (from requirements): every FR serves `persona:ui-consumer-developer` and/or `persona:grid-end-user`.
