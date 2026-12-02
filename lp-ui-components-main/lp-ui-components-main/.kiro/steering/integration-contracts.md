---
steering-version: 1.0.0
inclusion: always
applies-to: [engineering, team-lead]
---

# Integration Contracts

> Single source of truth for schema-driven contract testing, integration specs, and the Pre_Merge_Integration_Gate (G4.5) that validates unit boundaries before code reaches QA. Every Interface_Registry entry references exactly one schema file; prose descriptions are illustrative only and do not override the schema.

## When This Applies

This file applies whenever two or more units exchange data over an interface — HTTP, event bus, shared database view, or any other integration surface. Specifically:

1. **Interface_Registry authoring** — when a new interface is declared or an existing entry is modified.
2. **Contract-test enforcement** — at PR time (Tier 1) and on scheduled cadence (Tier 2).
3. **Integration_Spec creation** — when a second unit introduces shared state or transactions with an existing unit.

## Schema_As_Source_Of_Truth

Every `Interface_Registry` entry references exactly one schema file (OpenAPI, JSON Schema, Avro, or equivalent) by repository-relative path. Prose descriptions within the registry entry are illustrative only and do not override the schema. If prose and schema conflict, the schema wins.

### Schema Technology per Platform

| Platform | HTTP APIs | Events / Async |
|----------|-----------|----------------|
| `leveraged` | OpenAPI 3.x | Avro |
| `hybrent` | OpenAPI 3.x | — |
| `oncare` | OpenAPI 3.x | — |

Per-interface overrides are allowed when documented in the Interface_Registry entry with a rationale field explaining why the default technology is unsuitable.

## Interface_Registry Entry Requirements

Every Interface_Registry entry MUST list:

| Field | Owner | Rule |
|-------|-------|------|
| `schema-path` | Provider unit | Repository-relative path to the schema file (OpenAPI, JSON Schema, Avro, or equivalent) |
| `provider-contract-test` | Provider unit | Repository-relative path to the Provider_Contract_Test; asserts response shape, error shape, and status semantics against the schema |
| `consumer-contract-test` | Consumer unit | Repository-relative path to the Consumer_Contract_Test; parses schema-conformant responses and handles every documented error case |

### Same-Change-Set Completeness Rule

When an Interface_Registry entry is added or modified, the schema file path and both contract-test paths MUST be present in the same change set. An entry is incomplete and fails review until all three are present.

### Schema Versioning Rule

A schema version increment is a steering-version-style change routed through [`governance.md`](./governance.md). Breaking changes (additive-only is not breaking) require both the provider and every named consumer to bump together. The provider MUST NOT merge a breaking schema change until every named consumer's contract-test update is included in the same change set or a coordinated release plan is approved through [`governance.md`](./governance.md).

## Integration_Spec

An `Integration_Spec` is a Kiro_Spec under `.kiro/specs/<integration-name>/` that owns the assembly of two or more units when those units share user-visible state or transactions.

| Property | Rule |
|----------|------|
| Location | `.kiro/specs/<integration-name>/` |
| Marker | Top-level `spec-type: integration` line in the spec's `requirements.md` |
| Naming | Free-form names (e.g., `master-detail-assembly`); no prefix convention |
| Bound by | `Size_Thresholds` in [`unit-sizing-guardrails.md`](./unit-sizing-guardrails.md) |

### Content

An Integration_Spec declares:

- Each component unit by `.kiro/specs/<unit>/` directory name in its `requirements.md` Source Requirements section.
- The assembled artifact's user-visible behaviour.
- Shared state and transactions across the composed units.
- Integration tests that validate the assembly.

### Bootstrap Rule

An Integration_Spec is authored at the moment the **second** unit that introduces shared state is approved during Units Generation. The Team_Lead is the authoring owner. Where the second unit is future-planned, the Integration_Spec MAY be deferred until that unit reaches Units Generation. The Integration_Spec MUST exist before the second unit's Pre_Merge_Integration_Gate Tier 1 release proceeds.

## Pre_Merge_Integration_Gate (G4.5)

A two-tier gate slotted between G4 (code review) and QA. Enforcement surface: steering rules at spec-bridge level (Tier 1 at PR time, Tier 2 by platform's existing scheduled runs). No new pipeline templates, no parallel approval body.

### Tier 1 — PR Time

| Step | Behaviour |
|------|-----------|
| Run | Merging unit's Provider_Contract_Tests and Consumer_Contract_Tests against the unit's own build, asserting against schema in Interface_Registry |
| On failure | Blocks merge; logs `g4-5-fail` per failing test |
| On all-pass | Logs `g4-5-pass`; releases merge to QA |
| Empty Adjacent_Unit case | Runs only contract tests; logs `g4-5-no-adjacent-units` informational; decides pass/fail on contract tests alone |

Tier 1 does NOT read the Latest_Passing_Build registry.

### Tier 2 — Nightly + Pre-Release Tag

Documented cadence: nightly and before any release tag.

| Step | Behaviour |
|------|-----------|
| Compose | For each V in Adjacent_Unit(U): composes U's most recent passing build with every artifact registered for every other adjacent unit (multi-row keying by `(unit, artifact-name)` from `aidlc-docs/builds/latest-passing.md`) |
| Run | V's adjacent-unit integration tests against the composition |
| On all-pass | Logs `g4-5-tier2-pass` |
| On any fail | Logs `g4-5-tier2-fail` naming failing test path and adjacent unit; requires `Retrospective_Entry` with `cause = integration-failure` before next Tier 2 run |
| Horizontal-slice misclassification | When failure traces to horizontal-slice misclassification, also requires `Retrospective_Entry` with `cause = horizontal-slice-detected-late` |
| Empty Adjacent_Unit case | Tier 2 is a no-op |

Tier 2 does NOT block individual merges.

### Audit Events

All audit events use the format defined in [`unit-sizing-guardrails.md`](./unit-sizing-guardrails.md).

| Event type | Meaning |
|------------|---------|
| `g4-5-fail` | Tier 1 contract test failure; blocks merge |
| `g4-5-pass` | Tier 1 all contract tests passed; merge released to QA |
| `g4-5-no-adjacent-units` | Tier 1 informational: no adjacent units exist; pass/fail decided on contract tests alone |
| `g4-5-tier2-pass` | Tier 2 all adjacent-unit integration tests passed |
| `g4-5-tier2-fail` | Tier 2 failure; names failing test path and adjacent unit |

## Latest_Passing_Build Registry

Flat file at `aidlc-docs/builds/latest-passing.md`, one row per `(unit, artifact-name)` pair.

| Column | Rule |
|--------|------|
| `unit` | `.kiro/specs/<unit>/` directory name |
| `artifact-name` | Identifier for the artifact; units producing a single artifact MAY use `default` |
| `artifact-id` | Build system artifact identifier |
| `commit-sha` | Full commit SHA of the source that produced the artifact |
| `recorded-at` | ISO 8601, UTC, second precision, `Z` suffix |

## Intervention_Cause Extensions

This file extends the `Intervention_Cause` enumeration in [`retrospective-loop.md`](./retrospective-loop.md) with the following values:

| Cause | When recorded | Required details |
|-------|---------------|------------------|
| `integration-failure` | Whenever G4.5 Tier 1 fails on a contract test or Tier 2 fails on an adjacent-unit integration test | Names failing test path and adjacent unit |
| `horizontal-slice-detected-late` | When a Tier 2 or QA failure traces back to a unit that should have been refused as a horizontal slice during Units Generation | Names the unit and failing test |

`horizontal-slice-detected-late` MAY be co-recorded with `integration-failure` for the same incident.

File naming convention, required fields, and review cadence for these entries are exactly those in [`retrospective-loop.md`](./retrospective-loop.md). Proposed adjustments driven by accumulated entries route through [`governance.md`](./governance.md); no new approval body.

## Precedence

1. Safety and compliance rules always win.
2. Schema_As_Source_Of_Truth is non-negotiable: if prose and schema conflict, the schema wins.
3. Same-change-set completeness is enforced mechanically at review time; incomplete entries fail review.
4. Pre_Merge_Integration_Gate Tier 1 is a hard gate: merge is blocked on any contract-test failure.
5. Pre_Merge_Integration_Gate Tier 2 is advisory at the individual-merge level but requires a `Retrospective_Entry` before the next Tier 2 run on failure.
6. Schema versioning changes route through [`governance.md`](./governance.md) like any other steering change.
7. The `Intervention_Cause` extensions defined here follow all rules in [`retrospective-loop.md`](./retrospective-loop.md) without exception.
