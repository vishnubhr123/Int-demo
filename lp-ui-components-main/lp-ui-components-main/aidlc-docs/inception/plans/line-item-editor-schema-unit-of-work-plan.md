# Unit of Work Plan — DataEntryGrid

> Requirements: `#[[file:aidlc-docs/inception/requirements/line-item-editor-schema-requirements.md]]`
> Thresholds: `.kiro/steering/unit-sizing-guardrails.md` (stories/unit soft 8, hard 10; bounded contexts per unit: block at ≥ 2).

## Decomposition Context

- No separate user stories exist (User Stories stage skipped). Per `decomposition-strategy.md`, the 15 Functional Requirements (FR-1..FR-15) act as the decomposition units.
- **Bounded context**: one (the `DataEntryGrid` component). No unit may span ≥ 2 → not a risk here.
- **Layers**: this is a client-side component library; the only applicable canonical layer is `UI`. (`data`/`API`/`notifications` do not apply — no persistence, services, or messaging.)
- **Shared state**: none (no DB schema, no queue/event bus) → no Integration_Spec or Interface_Registry entries required.

## Sizing Validation (Step 9)

- One unit containing all 15 FRs → **15 > 10 hard threshold → BLOCKED** (`unit-block` logged). Q11=A ("one unit") is mechanically impossible; a split is required.
- Refinement_Detector **(b)** fired (the FRs span distinct capabilities: generic rendering/editing, domain/review semantics, and preset/packaging). Candidate decompositions below are vertical slices by capability (not by layer).

## Candidate Decompositions (Step 10)

### Option A — three capability vertical slices (recommended)

| Unit | Id | FRs | Count | Type | Depends on |
|------|-----|-----|-------|------|-----------|
| 1 | `data-entry-grid-core` | FR-1, FR-2, FR-3, FR-4, FR-8, FR-9, FR-10 | 7 | Vertical_Slice | — |
| 2 | `data-entry-grid-semantics` | FR-5, FR-6, FR-7, FR-11, FR-12 | 5 | Vertical_Slice | Unit 1 |
| 3 | `data-entry-grid-preset-wc` | FR-13, FR-14, FR-15 | 3 | Vertical_Slice | Units 1, 2 |

- Every unit ≤ soft threshold (8). One bounded context each. Each slice is independently shippable and testable.
- Unit 1 = a generic grid that renders + edits from a schema. Unit 2 = subtotal/derived-check/opt-in confidence/stack-groups/add-row. Unit 3 = invoice preset + `LineItemEditor` wrapper (no breakage) + library wiring + Web Component.
- Rationale: indicator (b) — split by capability, each a vertical slice.

### Option B — two units

| Unit | Id | FRs | Count | Type | Depends on |
|------|-----|-----|-------|------|-----------|
| 1 | `data-entry-grid-core` | FR-1, FR-2, FR-3, FR-4, FR-8, FR-9, FR-10, FR-12 | 8 | Vertical_Slice | — |
| 2 | `data-entry-grid-semantics-preset` | FR-5, FR-6, FR-7, FR-11, FR-13, FR-14, FR-15 | 7 | Vertical_Slice | Unit 1 |

- Both units ≤ soft threshold (8). Fewer units, larger each; Unit 2 mixes domain semantics with preset/packaging.
- Rationale: indicator (b) — coarser capability split.

## Question 1 — Choose a decomposition (Step 10 candidate choice)
A single 15-FR unit is blocked by the hard story-count threshold (10). Which candidate decomposition do you want? (Or describe your own.)

A) Option A — three capability vertical slices (core / semantics / preset+WC) [recommended]
B) Option B — two units (core+add-row / semantics+preset+WC)
C) Other (please describe after [Answer]: tag below)

[Answer]: A (final — switched from B to avoid the 8-FR soft-threshold warning)

## Question 2 — Release sequencing
You originally chose "one unit, one release" (Q11=A), which the thresholds disallow. How do you want the (now multiple) units released?

A) One combined release after all units complete (closest to your original intent)
B) Incremental releases per unit as each completes
C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 3 — Component/preset naming
Confirm the generic component name and the invoice preset entry point.

A) Component `DataEntryGrid`; invoice preset exported as `invoiceLineItemPreset`; `LineItemEditor`/`ItemsTabPanel` kept as wrappers [recommended]
B) Different name (describe after the tag)
C) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Plan Checklist (executed in Part 2 — Generation, after approval)

- [x] Generate `aidlc-docs/inception/application-design/line-item-editor-schema-unit-of-work.md` (unit definitions, responsibilities, FRs, unitType, layers)
- [x] Generate `aidlc-docs/inception/application-design/line-item-editor-schema-unit-dependency.md` (dependency matrix)
- [x] Generate `aidlc-docs/inception/application-design/line-item-editor-schema-fr-map.md` (FR → unit mapping)
- [x] Record per-unit `unitType` (all `Vertical_Slice`) and `layers` (`UI`)
- [x] Confirm no shared state → no Integration_Spec / Interface_Registry needed (documented in unit-dependency.md + audit.md)
- [x] Validate all 15 FRs assigned to exactly one unit; re-run size validation on the final set (Option A: 7/5/3, all < soft 8)
