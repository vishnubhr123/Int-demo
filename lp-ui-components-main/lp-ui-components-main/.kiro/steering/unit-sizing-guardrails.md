---
steering-version: 1.0.0
inclusion: always
applies-to: [engineering, team-lead]
---

# Unit Sizing Guardrails

> Single source of truth for the Size_Thresholds that protect the AI-DLC → Kiro spec → construction flow from oversized units and unexecutable specs. Every other steering file that enforces these limits MUST reference this file by name rather than duplicate the numbers below.

## When This Applies

Three enforcement points read this file at runtime:

1. **Units Generation** — `aws-aidlc-rule-details/inception/units-generation.md` Part 1 (Planning) validates every `Proposed_Unit` against the unit-level thresholds and runs Split_Indicator detection before offering a decomposition for approval.
2. **Spec-bridge handoff artifact validation** — `global/aidlc-kiro-spec-bridge.md` validates every generated `tasks.md` and `design.md` against the spec-artifact-level thresholds before presenting a Kiro_Spec as ready for execution.
3. **Pre-construction gate** — `global/aidlc-kiro-spec-bridge.md` re-validates every `.kiro/specs/<unit>/` directory at the moment CONSTRUCTION begins and pauses construction on any unexempted breach.

All three enforcement points format audit events identically and append them to `aidlc-docs/audit.md` (see Audit Event Format below). See `.kiro/specs/unit-sizing-guardrails/requirements.md` for the full acceptance criteria behind each threshold.

## Size_Thresholds

These numeric limits are defined here and nowhere else. Changes go through the existing steering governance flow (`governance.md`): PR + `steering-version:` bump + CODEOWNERS approval + manifest update.

| Threshold | Scope | Soft (warn) | Hard (block) | Requirement |
|-----------|-------|-------------|--------------|-------------|
| Stories per unit | `Proposed_Unit` | 8 | 10 | 1.1, 1.3, 1.4 |
| Bounded contexts per unit | `Proposed_Unit` | — | 1 (block at ≥ 2) | 1.1, 1.5 |
| Tasks per `tasks.md` | `Kiro_Spec` | — | 20 | 2.1, 2.3 |
| Lines per `design.md` | `Kiro_Spec` | — | 400 | 2.1, 2.4 |
| Task shape | `Kiro_Spec` | — | one sentence, no sub-bullets | 2.1, 2.5 |

Soft thresholds are advisory: Kiro emits a warning, names the count and the threshold, and asks the Team_Lead to confirm or request a split. Hard thresholds are mechanical: Kiro refuses to proceed until the artifact complies or an explicit `(spec, threshold)` exemption row exists in the `## Size Exemptions` table of `aidlc-docs/aidlc-state.md` (pre-construction gate only; unit-level hard thresholds have no exemption path). See `.kiro/specs/unit-sizing-guardrails/requirements.md` NFR-3 for the full advisory-vs-mechanical rule.

## Audit Event Format

Every threshold event produced by any of the three enforcement points is exactly one line appended to `aidlc-docs/audit.md`:

```
<ISO 8601 timestamp> | <event-type> | <subject> | <details>
```

- `<ISO 8601 timestamp>` — UTC, second precision, `Z` suffix. Example: `2025-04-02T14:22:10Z`.
- `<subject>` — a spec id (`payments-refunds`), a `Proposed_Unit` title, or `-` when the event applies globally.
- `<details>` — free-form, pipe-safe, terse. Example: `stories=12, threshold=10`.

`<event-type>` is one of:

| Event type | Meaning |
|------------|---------|
| `unit-warn` | Soft-threshold warning (story count in [8, 10]) |
| `unit-block` | Hard unit-level threshold breach |
| `unit-proceed-despite-warning` | Team_Lead confirmed after a warning |
| `unit-split-proposed` | Candidate decompositions emitted |
| `unit-split-selected` | Team_Lead chose a candidate (or rejected all) |
| `unit-indicator-fired` | A Split_Indicator detected a pattern |
| `spec-artifact-block` | Spec-bridge handoff blocked a spec |
| `spec-artifact-split-proposed` | Handoff proposed a spec split |
| `gate-run-start` | Pre-construction gate began |
| `gate-spec-pass` | A single spec passed the gate |
| `gate-spec-fail` | A single spec failed the gate |
| `gate-exemption-applied` | An exemption let a spec past a threshold |
| `gate-release` | The gate released CONSTRUCTION to proceed |
| `gate-pause` | The gate paused CONSTRUCTION |
| `retrospective-recorded` | A `Retrospective_Entry` was written |

The file is append-only at the steering-rule level: Kiro never rewrites prior lines. See Req 1.7, 2.6, 3.7, 4.6, 4.7, and NFR-4 in `.kiro/specs/unit-sizing-guardrails/requirements.md`.

## Feedback Loop

Interventions captured during task execution feed the evidence base for tuning the thresholds above. The directory convention, required fields, naming rule, and review cadence for intervention records live in [`retrospective-loop.md`](./retrospective-loop.md). Proposed threshold adjustments cite the `Retrospective_Entry` records that support them and route through `governance.md` like any other steering change.

## Precedence

1. Safety and compliance rules always win.
2. Hard-threshold mechanical enforcement at the three enforcement points above is non-negotiable except where a `(spec, threshold)` exemption is recorded in `aidlc-docs/aidlc-state.md`.
3. Soft warnings are advisory; the Team_Lead can acknowledge and proceed, and the decision is logged as `unit-proceed-despite-warning`.
4. The numeric values in this file are authoritative. If another steering file states a different number, this file wins and the other file is in violation of correctness property P5.
