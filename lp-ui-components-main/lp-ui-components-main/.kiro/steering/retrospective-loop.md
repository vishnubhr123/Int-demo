---
steering-version: 1.1.0
inclusion: always
applies-to: [engineering, team-lead]
---

# Retrospective Loop

> Captures one markdown record per manual intervention during Kiro spec task execution so patterns across specs become visible over time and feed evidence-based tuning of the `Size_Thresholds` in [`unit-sizing-guardrails.md`](./unit-sizing-guardrails.md). See `.kiro/specs/unit-sizing-guardrails/requirements.md` Req 5 and Req 6 for the full acceptance criteria behind this file.

## When This Applies

This file applies during Kiro spec task execution. Whenever a task required manual intervention to complete — repeated test failures, missing context, contradictory rules, a size-threshold breach that slipped past the pre-construction gate, or any other cause — a `Retrospective_Entry` MUST be recorded before the task is marked complete (Req 5.2).

The same file also governs the periodic review that reads accumulated `Retrospective_Entry` records together and produces proposed threshold adjustments routed through `governance.md` (Req 6.1–6.5).

## Directory Convention

`aidlc-docs/retrospectives/` is the canonical directory for `Retrospective_Entry` records (Req 5.1). One file per intervention. The directory sits alongside the existing `aidlc-docs/audit.md` and `aidlc-docs/aidlc-state.md` artifacts.

The reference template for a `Retrospective_Entry` lives at [`aidlc-docs/retrospectives/TEMPLATE.md`](../../aidlc-docs/retrospectives/TEMPLATE.md) (Req 5.5).

## File Naming

`YYYY-MM-DD-<spec-id>-<seq>.md` (Req 5.4).

- `YYYY-MM-DD` — ISO 8601 calendar date of the intervention. Lexicographic sort over filenames equals chronological sort.
- `<spec-id>` — directory name under `.kiro/specs/` (e.g., `payments-refunds`). Every entry file attributes to exactly one spec.
- `<seq>` — zero-padded two-digit integer starting at `01`, incremented when multiple interventions on the same spec happen on the same date.

Examples: `2025-04-02-payments-refunds-01.md`, `2025-04-02-payments-refunds-02.md`, `2025-04-07-user-onboarding-01.md`.

## Required Fields

Every `Retrospective_Entry` MUST contain the following fields (Req 5.3):

| Field | Rule |
|-------|------|
| `spec` | The `Kiro_Spec` id; matches a `.kiro/specs/<unit>/` directory name exactly |
| `task` | The task identifier from the spec's `tasks.md` (e.g., `2.3`) |
| `cause` | One of the allowed `Intervention_Cause` values listed below |
| `timestamp` | ISO 8601, UTC, second precision, `Z` suffix (e.g., `2025-04-02T14:22:10Z`) |
| `description` | One or two paragraphs free text describing what happened, what was tried, and what intervention resolved it |
| `missed-threshold` | Required **iff** `cause = size-limit-overrun`; names the specific threshold the pre-construction gate missed (Req 5.6) |

The filename's `YYYY-MM-DD` MUST equal the calendar date of `timestamp`, and the filename's `<spec-id>` MUST equal the `spec` field.

### Intervention_Cause allowed values

`cause` MUST be one of, and only one of:

- `repeated-test-failure`
- `missing-context`
- `rule-contradiction`
- `size-limit-overrun`
- `other`
- `integration-failure`
- `horizontal-slice-detected-late`

The values `integration-failure` and `horizontal-slice-detected-late` are defined by [`integration-contracts.md`](./integration-contracts.md):

- **`integration-failure`**: Recorded whenever the Pre_Merge_Integration_Gate (G4.5) Tier 1 fails on a contract test or Tier 2 fails on an adjacent-unit integration test. The description field MUST name the failing test path and the owning adjacent unit.
- **`horizontal-slice-detected-late`**: Recorded when a Tier 2 failure or a QA failure traces back to a unit that should have been refused as a horizontal slice during Units Generation. The description field MUST name the unit and the failing test. This cause MAY be co-recorded with `integration-failure` for the same incident (the integration failure is the proximate symptom; the misclassification is the root cause).

The file naming convention, required fields, and review cadence for entries with these cause values are unchanged from the rules above. Proposed adjustments driven by accumulated entries route through [`governance.md`](./governance.md).

## Capture Rule

A `Retrospective_Entry` MUST be recorded in `aidlc-docs/retrospectives/` before a task that required manual intervention is marked complete in the spec's `tasks.md` (Req 5.2). Completing the task without first writing the entry is a violation of this steering file.

When the entry is written, a `retrospective-recorded` line is appended to `aidlc-docs/audit.md` using the event-line format defined in [`unit-sizing-guardrails.md`](./unit-sizing-guardrails.md).

## Periodic Review Cadence

Accumulated `Retrospective_Entry` records are read together periodically to identify patterns (Req 6.1). The review is lightweight: no new approval body, no parallel governance track (Req 6.5). Steps:

1. Read every file under `aidlc-docs/retrospectives/` for the review window as a single dataset.
2. Identify patterns linking `Size_Thresholds` to intervention frequency — for example, repeated `size-limit-overrun` entries citing the same missed threshold, or clusters of `missing-context` entries on specs at or near a threshold boundary (Req 6.1).
3. When a pattern warrants a change, produce a proposed adjustment expressed as a concrete change to the threshold values in [`unit-sizing-guardrails.md`](./unit-sizing-guardrails.md) (Req 6.2).
4. Every proposed threshold adjustment MUST cite the specific `Retrospective_Entry` filenames that support it (Req 6.3).
5. Route the proposed adjustment through the existing steering governance flow defined in `governance.md` — PR with `steering-version:` bump on `unit-sizing-guardrails.md`, CODEOWNERS approval, and a `steering-version.md` manifest update (Req 6.4).

## Precedence

1. Safety and compliance rules always win.
2. The capture rule above is non-negotiable: no task that required manual intervention is marked complete without a corresponding `Retrospective_Entry`.
3. `Retrospective_Entry` files are append-only at the steering-rule level. Corrections are made by writing a new entry that references the prior one, not by rewriting history.
4. Threshold adjustments produced by the review cadence flow exclusively through `governance.md`. This file defines the evidence path; `governance.md` defines the change path.
