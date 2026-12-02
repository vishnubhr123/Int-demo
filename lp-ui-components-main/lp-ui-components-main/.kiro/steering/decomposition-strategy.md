---
steering-version: 1.0.0
inclusion: always
applies-to: [engineering, team-lead]
---

# Decomposition Strategy

> Declares the default strategy for decomposing work into units during the Units_Generation_Flow. The primary axis of decomposition is by Functional_Requirement, with each unit owning a full Vertical_Slice. Split_Indicators are demoted to Refinement_Detectors that fire only after the default strategy has produced a candidate set.

## When This Applies

This file governs the Units_Generation_Flow in `aws-aidlc-rule-details/inception/units-generation.md`. It applies whenever Proposed_Units are being created, validated, or revised — whether during initial inception or during a re-decomposition triggered by a threshold breach or Team_Lead feedback.

## Default Decomposition_Strategy

Split by Functional_Requirement, with each unit owning its full Vertical_Slice for that FR.

**Starting point**: Create exactly N units where N = number of Functional_Requirements. Each unit owns one FR and all stories mapped to that FR. This is the mandatory first candidate set.

**Anti-pattern**: Do NOT use Application Design service boundaries (microservice names, service responsibility matrix) as the decomposition axis. Services inform deployment topology, not unit boundaries. Units may align with services after Refinement_Detectors run and the Team_Lead approves merges, but that alignment must emerge from the FR-first process — never be imposed as the starting point.

### Vertical_Slice Definition

A Vertical_Slice is a unit that, by itself, delivers one user-visible capability end-to-end across every layer the FR requires, without depending on a peer unit to be shippable.

### Canonical Layer Set

Every story MUST carry a `layer` tag drawn from the canonical set below. A unit's `layers` value is the set union of its stories' layer tags.

| Layer | Scope |
|-------|-------|
| `data` | Persistence, schema migrations, data access |
| `API` | HTTP/RPC endpoints, controllers, business handlers |
| `UI` | Web pages, components, frontend logic |
| `notifications` | Email, push, webhooks, async messaging out |

## Horizontal-Slice Warn-Then-Confirm Rule

When two or more Proposed_Units of unit type Vertical_Slice are scoped to single complementary layers for the same FR, the Units_Generation_Flow MUST emit a warning before proceeding. The warning names each offending unit and its layer, and proposes a vertical-slice recomposition.

The flow then awaits an explicit Team_Lead response. Two outcomes are possible:

| Outcome | Action |
|---------|--------|
| Team_Lead acknowledges with documented justification | Approval proceeds. Log `decomposition-horizontal-slice-acknowledged` event with the justification in the details field. |
| Team_Lead declines or supplies a revised decomposition | Log `decomposition-horizontal-slice-detected` event per originally offending unit. Re-validate the revised set on the next iteration. |

## Refinement_Detectors

The three existing Split_Indicators are demoted from entry-point to secondary role. They are NOT the entry point of the decomposition. They serve as Refinement_Detectors that fire only after the default Decomposition_Strategy has produced a candidate set, and only on units where a single FR still does not fit a single Vertical_Slice.

### Detector Definitions

| ID | Detector | Fires when… |
|----|----------|-------------|
| (a) | Bounded-context span | Stories span two or more bounded contexts |
| (b) | Layer breadth | Stories touch three or more system layers among data, API, UI, and notifications |
| (c) | Mixed-concern criteria | Acceptance criteria mix functional with non-functional targets |

### Per-Detector Candidate Shape Rules

When a Refinement_Detector fires, the candidate decomposition it produces MUST conform to the following shape constraints:

| Detector | Candidate shape rule |
|----------|---------------------|
| (a) | Every candidate has exactly one bounded context |
| (b) | Every candidate is a vertical slice by persona or capability, never by layer |
| (c) | At least one candidate extracts the non-functional work into an NFR_Enabler |

## Foundation_Unit

A Foundation_Unit is infrastructure that no single FR owns by itself but that two or more FRs need. Examples: database schema bootstrap, identity bootstrap, shared event bus, shared logging substrate. Conventionally this is Unit 0.

### Required Declaration Fields

| Field | Rule |
|-------|------|
| Downstream FRs | List of FRs that depend on this Foundation_Unit's output |
| Single-FR justification | Required when exactly one FR is named; explains why the work does not belong inside that single FR's Vertical_Slice. Approval is refused when this justification is missing. |

### Size_Thresholds

Foundation_Unit shares the same Size_Thresholds defined in [`unit-sizing-guardrails.md`](./unit-sizing-guardrails.md). Values are not duplicated here; only cross-referenced.

## NFR_Enabler

An NFR_Enabler is cross-cutting non-functional work that does not belong to a single FR. Examples: platform-wide observability rollout, rate-limit middleware, security baseline lift. An NFR_Enabler MUST be scoped narrowly enough to be independently shippable.

### Required Declaration Fields

| Field | Rule |
|-------|------|
| Non-functional concern | The specific NFR it addresses |
| Affected systems or services | The systems or services impacted by the rollout |
| Rollout plan | How the enabler will be deployed and verified |

Approval is refused when any of the three required fields is missing.

### Size_Thresholds

NFR_Enabler shares the same Size_Thresholds defined in [`unit-sizing-guardrails.md`](./unit-sizing-guardrails.md). Values are not duplicated here; only cross-referenced.

## Audit Events

All audit events produced by this file use the format defined in [`unit-sizing-guardrails.md`](./unit-sizing-guardrails.md). The following event types are added by this strategy:

| Event type | Meaning |
|------------|---------|
| `decomposition-horizontal-slice-detected` | A horizontal-slice pattern was detected among Proposed_Units for the same FR |
| `decomposition-horizontal-slice-acknowledged` | Team_Lead acknowledged the horizontal-slice pattern with documented justification |

Events are appended to `aidlc-docs/audit.md` using the same one-line format: `<ISO 8601 timestamp> | <event-type> | <subject> | <details>`.

## Precedence

1. Safety and compliance rules always win.
2. The default Decomposition_Strategy (split by FR, vertical slice) is the entry point. Refinement_Detectors fire only after the default strategy has produced a candidate set.
3. The horizontal-slice warn-then-confirm rule is non-negotiable: the Units_Generation_Flow MUST NOT silently approve complementary single-layer units for the same FR.
4. Foundation_Unit and NFR_Enabler declarations are refused when required fields are missing — no exemption path exists for missing fields.
5. Size_Thresholds in [`unit-sizing-guardrails.md`](./unit-sizing-guardrails.md) are authoritative for Foundation_Unit and NFR_Enabler sizing. This file does not override those values.
