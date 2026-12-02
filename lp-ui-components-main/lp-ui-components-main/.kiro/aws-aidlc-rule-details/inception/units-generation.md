# Units Generation - Detailed Steps

> **Source of truth for decomposition strategy**: [`decomposition-strategy.md`](../../global/decomposition-strategy.md) defines the default Decomposition_Strategy, the Refinement_Detector list, the canonical Layer set, the horizontal-slice warn-then-confirm rule, and the Foundation_Unit / NFR_Enabler unit types. This file applies those rules during Part 1 (Planning) without duplicating their definitions.

## Overview
This stage decomposes the system into manageable units of work through two integrated parts:
- **Part 1 - Planning**: Create decomposition plan with questions, collect answers, analyze for ambiguities, get approval
- **Part 2 - Generation**: Execute approved plan to generate unit artifacts

**DEFINITION**: A unit of work is a logical grouping of stories for development purposes. For microservices, each unit becomes an independently deployable service. For monoliths, the single unit represents the entire application with logical modules.

**Terminology**: Use "Service" for independently deployable components, "Module" for logical groupings within a service, "Unit of Work" for planning context.

## Prerequisites
- Workspace Detection must be complete
- Requirements Analysis recommended (provides functional scope)
- User Stories recommended (stories map to units)
- Application Design stage REQUIRED (determines components, methods, and services)
- Execution plan must indicate Design stage should execute

---

# PART 1: PLANNING

## Step 1: Create Unit of Work Plan
- Generate plan with checkboxes [] for decomposing system into units of work
- Focus on breaking down the system into manageable development units
- Each step and sub-step should have a checkbox []

## Step 2: Include Mandatory Unit Artifacts in Plan
**ALWAYS** include these mandatory artifacts in the unit plan:
- [ ] Generate `aidlc-docs/inception/application-design/unit-of-work.md` with unit definitions and responsibilities
- [ ] Generate `aidlc-docs/inception/application-design/unit-of-work-dependency.md` with dependency matrix
- [ ] Generate `aidlc-docs/inception/application-design/unit-of-work-story-map.md` mapping stories to units
- [ ] **Greenfield only**: Document code organization strategy in `unit-of-work.md` (see code-generation.md for structure patterns)
- [ ] Validate unit boundaries and dependencies
- [ ] Ensure all stories are assigned to units

## Step 3: Generate Context-Appropriate Questions
**DIRECTIVE**: Thoroughly analyze the requirements, stories, and application design to identify ALL areas where clarification would improve unit decomposition quality. Be proactive in asking questions to ensure comprehensive coverage of decomposition concerns.

**CRITICAL**: Default to asking questions when there is ANY ambiguity or missing detail that could affect unit boundaries or decomposition quality. It's better to ask too many questions than to make incorrect assumptions about how the system should be decomposed.

**MANDATORY**: Evaluate ALL of the following categories by asking targeted questions about each. For each category, determine applicability based on evidence from the requirements, stories, and application design -- do not skip categories without explicit justification:

- EMBED questions using [Answer]: tag format
- Focus on ANY ambiguities, missing information, or areas needing clarification
- Generate questions wherever user input would improve decomposition decisions
- **When in doubt, ask the question** - overconfidence leads to poor unit boundaries

**Question categories to evaluate** (consider ALL categories):
- **Story Grouping** - See Step 10 (Detect Refinement_Detectors and Present Candidate Decompositions) below; when any Refinement_Detector fires on a `Proposed_Unit`, the open-ended grouping question is replaced by a candidate-choice prompt. When no Refinement_Detector fires, ask standard grouping questions about story affinity and logical clustering.
- **Dependencies** - Ask about integration approach, shared resources, and inter-unit communication patterns
- **Team Alignment** - Ask about team structure, ownership boundaries, and collaboration models
- **Technical Considerations** - Ask about scalability/deployment requirements that may differ across units
- **Business Domain** - Ask about domain boundaries, bounded contexts, and business capability alignment
- **Code Organization (Greenfield multi-unit only)** - Ask about deployment model and directory structure preferences

## Step 4: Store UOW Plan
- Save as `aidlc-docs/inception/plans/unit-of-work-plan.md`
- Include all [Answer]: tags for user input
- Ensure plan covers all aspects of system decomposition

## Step 5: Request User Input
- Ask user to fill [Answer]: tags directly in the plan document
- Emphasize importance of decomposition decisions
- Provide clear instructions on completing the [Answer]: tags

## Step 6: Collect Answers
- Wait for user to provide answers to all questions using [Answer]: tags in the document
- Do not proceed until ALL [Answer]: tags are completed
- Review the document to ensure no [Answer]: tags are left blank

## Step 7: ANALYZE ANSWERS (MANDATORY)
Before proceeding, you MUST carefully review all user answers for:
- **Vague or ambiguous responses**: "mix of", "somewhere between", "not sure", "depends"
- **Undefined criteria or terms**: References to concepts without clear definitions
- **Contradictory answers**: Responses that conflict with each other
- **Missing generation details**: Answers that lack specific guidance
- **Answers that combine options**: Responses that merge different approaches without clear decision rules

## Step 8: MANDATORY Follow-up Questions
If the analysis in step 7 reveals ANY ambiguous answers, you MUST:
- Add specific follow-up questions to the plan document using [Answer]: tags
- DO NOT proceed to approval until all ambiguities are resolved
- Examples of required follow-ups:
  - "You mentioned 'mix of A and B' - what specific criteria should determine when to use A vs B?"
  - "You said 'somewhere between A and B' - can you define the exact middle ground approach?"
  - "You indicated 'not sure' - what additional information would help you decide?"
  - "You mentioned 'depends on complexity' - how do you define complexity levels?"

## Step 9: Validate Unit Size Against Size_Thresholds
**CRITICAL**: Before offering the decomposition for approval, validate every `Proposed_Unit` in the draft decomposition against the unit-level `Size_Thresholds` defined in `leveraged-platform-steering-main/global/unit-sizing-guardrails.md`. **DO NOT hard-code threshold values here** — read them from that file at runtime.

**MANDATORY**: For every `Proposed_Unit`:

- [ ] Count the stories assigned to the unit.
- [ ] Count the distinct bounded contexts the unit's stories span (using the bounded-context tags recorded during user-story inception).
- [ ] Compare both counts against the unit-level thresholds in `unit-sizing-guardrails.md`.

**Soft warning (story count inside the soft warning range, i.e., soft threshold through hard threshold inclusive)**:
- [ ] Emit a warning that names the story count and the soft warning threshold by value from `unit-sizing-guardrails.md`.
- [ ] Ask the Team_Lead to confirm the decomposition or request a split.
- [ ] Log a `unit-warn` event to `aidlc-docs/audit.md` with an ISO 8601 timestamp, using the audit event format defined in `unit-sizing-guardrails.md`.
- [ ] If the Team_Lead acknowledges the warning and proceeds, log a `unit-proceed-despite-warning` event to `aidlc-docs/audit.md` with an ISO 8601 timestamp.

**Hard block on story count (story count exceeds the hard threshold)**:
- [ ] Block approval. Refuse to produce `unit-of-work.md`.
- [ ] Enter a split conversation with the Team_Lead before approval can resume.
- [ ] Log a `unit-block` event to `aidlc-docs/audit.md` with an ISO 8601 timestamp, naming the story count and the breached threshold.

**Hard block on bounded context (unit spans two or more bounded contexts)**:
- [ ] Block approval. Refuse to produce `unit-of-work.md`.
- [ ] Enter a split conversation grouped by bounded context before approval can resume.
- [ ] Log a `unit-block` event to `aidlc-docs/audit.md` with an ISO 8601 timestamp, naming the bounded-context count and the breached threshold.

**Re-validate after revision**:
- [ ] **MANDATORY**: When the Team_Lead supplies a revised decomposition in response to a split conversation, re-run this entire validation step against every `Proposed_Unit` in the revised set before offering the revised decomposition for approval. No partial re-validation; the full unit set is checked on every iteration.

**Exhaustive soft-warning self-check**:
- [ ] **MANDATORY**: After finalizing the unit set, iterate over EVERY unit and check its story count. Log `unit-warn` for EACH unit with stories in [soft, hard] range. This is not optional — missing a warning is an audit compliance failure.
- [ ] **SELF-CHECK**: Count the number of units in [soft, hard] range. Count the number of `unit-warn` events logged. These numbers MUST match exactly.

**Audit event format**: See the Audit Event Format section of `unit-sizing-guardrails.md`. Do not duplicate the format here.

## Step 9.5: Apply Default Decomposition_Strategy and Horizontal-Slice Detection

**CRITICAL**: This step runs BEFORE Refinement_Detectors (Step 10) and BEFORE offering the decomposition for approval. The default Decomposition_Strategy from `decomposition-strategy.md` is applied first.

**MANDATORY STARTING POINT**: The FIRST candidate set MUST be one Proposed_Unit per Functional_Requirement. Do NOT start from the service architecture defined in Application Design.

- [ ] Create exactly N Proposed_Units where N = number of FRs in `aidlc-docs/inception/requirements/requirements.md`.
- [ ] Each unit owns exactly one FR and all stories mapped to that FR.
- [ ] Tag each unit with its `layers` value as the set union of its stories' `layer` tags. Read the canonical Layer set `{data, API, UI, notifications}` from `decomposition-strategy.md`.
- [ ] Record per-unit `unitType` in `unit-of-work.md`. Valid values: `Vertical_Slice`, `Foundation_Unit`, `NFR_Enabler`.
- [ ] Log the initial FR-based candidate set in `aidlc-docs/audit.md` as a `decomposition-initial-set` event naming the count of units created.

**ANTI-PATTERN**: Starting from the service architecture (Application Design's service list) and splitting down is WRONG. The service architecture informs deployment, not decomposition. Units may align with services after Refinement_Detectors run and merges are applied, but that alignment must EMERGE from the FR-first process — never be the starting point.

**This is the STARTING POINT** — merges happen ONLY AFTER Refinement_Detectors run in Step 10 and the Team_Lead approves consolidation.

### Merge Justification Rule

When two or more units from the initial FR-based set are proposed for merging into a single unit, the merge MUST be justified by one of the following — not by pre-existing service boundaries from Application Design:

1. A Refinement_Detector fired on both units and the detector's candidate shape rule produces a combined unit that preserves the Vertical_Slice property.
2. The Team_Lead explicitly requests the merge with a documented rationale naming the specific benefit (shared bounded context is acceptable ONLY when the detector output supports it).
3. Both units have ≤ 2 stories each and merging keeps the combined unit under the soft threshold.

**ANTI-PATTERN**: Merging units because they "belong to the same microservice" or "are handled by the same service in Application Design" is NOT a valid justification. If the merge rationale references a service name from the Service Responsibility Matrix without citing a detector output or Team_Lead decision, the merge is non-compliant.

Every merge MUST be logged as a `unit-merge-applied` event to `aidlc-docs/audit.md` with the source unit names, the target unit name, and the justification category (detector-driven, team-lead-requested, or small-unit-consolidation) in the details field.

### Horizontal-Slice Warn-Then-Confirm

For every Proposed_Unit of unit type `Vertical_Slice`:

- [ ] Detect the horizontal-slice pattern: two or more Proposed_Units are scoped to single complementary layers for the same FR.
- [ ] When detected, emit a warning to the Team_Lead naming each offending unit and its layer, and propose a vertical-slice recomposition.
- [ ] Await explicit Team_Lead response:

| Outcome | Action |
|---------|--------|
| Team_Lead acknowledges with documented justification | Allow approval. Log `decomposition-horizontal-slice-acknowledged` event with the justification in the details field. |
| Team_Lead declines or supplies revised decomposition | Log `decomposition-horizontal-slice-detected` event per originally offending unit. Re-validate the revised set (return to Step 9). |

### Foundation_Unit and NFR_Enabler Validation

- [ ] For each Proposed_Unit declared as `Foundation_Unit`: require at least one downstream FR. Where exactly one FR is named, ALSO require a documented justification explaining why the work doesn't belong inside that single FR's Vertical_Slice. Refuse approval when justification is missing.
- [ ] For each Proposed_Unit declared as `NFR_Enabler`: require the non-functional concern, affected systems or services, and rollout plan. Refuse approval when any of the three is missing.

**Audit event format**: See the Audit Event Format section of `unit-sizing-guardrails.md`. Do not duplicate the format here.

## Step 9.6: Shared-State Detection and Integration_Spec Requirement

**MANDATORY**: After the unit set is finalized (post Step 9.5, before Step 10), check for shared state:

- [ ] For each database schema/table, list all units that read OR write to it.
- [ ] If two or more units share a schema → an Integration_Spec is REQUIRED per [`integration-contracts.md`](../../global/integration-contracts.md). Create it at `.kiro/specs/<integration-name>/` or document the deferral.
- [ ] For each SQS queue (or event bus topic), identify the producer unit and consumer unit(s).
- [ ] If producer ≠ consumer → an Interface_Registry entry is REQUIRED with schema file path, Provider_Contract_Test path, and Consumer_Contract_Test path per [`integration-contracts.md`](../../global/integration-contracts.md).

**Blocking**: Units Generation cannot be marked complete until:
- [ ] All shared-schema pairs have an Integration_Spec created or a documented deferral logged in `aidlc-docs/audit.md`.
- [ ] All inter-unit message/event contracts have Interface_Registry entries.

If shared state is detected but the Integration_Spec is deferred (e.g., second unit is future-planned), log the deferral in `aidlc-docs/audit.md` and note it in `unit-of-work-dependency.md`.

---

## Step 10: Detect Refinement_Detectors and Present Candidate Decompositions
**PREREQUISITE**: Step 9.5 must have completed. Refinement_Detectors fire only on Proposed_Units where a single FR still does not fit a single Vertical_Slice after the default Decomposition_Strategy has been applied.

**MANDATORY EXECUTION**: Refinement_Detectors MUST run on EVERY Proposed_Unit in the candidate set, regardless of how the set was produced. The precondition "single FR does not fit a single Vertical_Slice" applies to the INITIAL FR-based set from Step 9.5. After the initial FR-based set is produced, run all three detectors on each unit and log `unit-indicator-fired` for every detector that fires. Only AFTER detectors have run may units be merged.

**VERIFICATION**: If `aidlc-docs/audit.md` contains zero `unit-indicator-fired` events after Units Generation completes, this is a COMPLIANCE FAILURE — it means detectors were skipped. For any project with units touching ≥ 3 layers, at least detector (b) MUST fire.

**COMPLETE LOGGING**: Refinement_Detectors MUST be logged for EVERY unit — including units where no detector fires. For each unit where all three detectors are checked and none fires, log a single `unit-indicator-checked` event to `aidlc-docs/audit.md` with the unit name and `result=none-fired` in the details field. This ensures the audit trail proves every unit was evaluated, not just the ones that triggered a detector.

**CRITICAL**: This step runs **before** any grouping question is presented and **before** the flow offers the decomposition for approval. It runs on every `Proposed_Unit` regardless of whether Step 9 emitted a warning or block. Per-indicator candidate shape rules are mandatory and come from this file alone; do not duplicate them elsewhere.

The canonical Refinement_Detector list lives in `decomposition-strategy.md` and is referenced here by name; do not duplicate the list.

**MANDATORY**: For every `Proposed_Unit`, check the three `Refinement_Detectors`:

- [ ] **(a)** Stories span two or more bounded contexts.
- [ ] **(b)** Stories touch three or more system layers among data, API, UI, and notifications.
- [ ] **(c)** Acceptance criteria mix functional requirements with non-functional targets.

**When any Refinement_Detector fires**:
- [ ] Log a `unit-indicator-fired` event to `aidlc-docs/audit.md` with an ISO 8601 timestamp, one event per fired indicator, naming which indicator fired ((a), (b), or (c)) in the details field.
- [ ] Generate between **two and three** candidate decompositions per the per-indicator shape rules below. Each candidate MUST have:
  - A short title (for example, `Option A — split by bounded context`).
  - The target unit set, each unit listed with its story list.
  - A one-sentence rationale naming which indicator triggered the split.
- [ ] **Per-indicator shape rules**:
  - **Indicator (a)** → every candidate unit is scoped to a single bounded context.
  - **Indicator (b)** → every candidate is a vertical slice by persona or capability (its stories span multiple layers for one persona or capability) rather than a horizontal slice by layer.
  - **Indicator (c)** → at least one candidate extracts the non-functional work into its own unit separate from the functional work.
- [ ] Log a `unit-split-proposed` event to `aidlc-docs/audit.md` with an ISO 8601 timestamp, recording the count of candidates presented.
- [ ] **Replace the open-ended "how do you want to group these stories" question** with a presentation of the generated candidates and an explicit request to the Team_Lead to choose one candidate or explain why none apply.
- [ ] Log the Team_Lead's selection (or the "none apply" justification) as a `unit-split-selected` event to `aidlc-docs/audit.md` with an ISO 8601 timestamp.
- [ ] If the Team_Lead's selection produces a revised decomposition, return to Step 9 and re-validate the revised set.

**When no Refinement_Detector fires and the unit is within `Size_Thresholds`**:
- [ ] Skip candidate generation. Proceed to approval without generating split candidates.

**Audit event format**: See the Audit Event Format section of `unit-sizing-guardrails.md`. Do not duplicate the format here.

## Step 11: Request Approval
- Ask: "**Unit of work plan complete. Review the plan in aidlc-docs/inception/plans/unit-of-work-plan.md. Ready to proceed to generation?**"
- DO NOT PROCEED until user confirms

## Step 12: Log Approval
- Log prompt and response in audit.md with timestamp
- Use ISO 8601 timestamp format
- Include complete approval prompt text

## Step 13: Update Progress
- Mark Units Planning complete in aidlc-state.md
- Update the "Current Status" section
- Prepare for transition to Units Generation

---

# PART 2: GENERATION

## Step 14: Load Unit of Work Plan
- [ ] Read the complete plan from `aidlc-docs/inception/plans/unit-of-work-plan.md`
- [ ] Identify the next uncompleted step (first [ ] checkbox)
- [ ] Load the context and requirements for that step

## Step 15: Execute Current Step
- [ ] Perform exactly what the current step describes
- [ ] Generate unit artifacts as specified in the plan
- [ ] Follow the approved decomposition approach from Planning
- [ ] Use the criteria and boundaries specified in the plan

## Step 16: Update Progress
- [ ] Mark the completed step as [x] in the unit of work plan
- [ ] Update `aidlc-docs/aidlc-state.md` current status
- [ ] Save all generated artifacts

## Step 17: Continue or Complete
- [ ] If more steps remain, return to Step 14
- [ ] If all steps complete, verify units are ready for design stages
- [ ] Mark Units Generation stage as complete

## Step 18: Present Completion Message

```markdown
# 🔧 Units Generation Complete

[AI-generated summary of units and decomposition created in bullet points]

> **📋 <u>**REVIEW REQUIRED:**</u>**  
> Please examine the units generation artifacts at: `aidlc-docs/inception/application-design/`

> **🚀 <u>**WHAT'S NEXT?**</u>**
>
> **You may:**
>
> 🔧 **Request Changes** - Ask for modifications to the units generation if required
> ✅ **Approve & Continue** - Approve units and proceed to **CONSTRUCTION PHASE**
```

## Step 19: Wait for Explicit Approval
- Do not proceed until the user explicitly approves the units generation
- Approval must be clear and unambiguous
- If user requests changes, update the units and repeat the approval process

## Step 20: Record Approval Response
- Log the user's approval response with timestamp in `aidlc-docs/audit.md`
- Include the exact user response text
- Mark the approval status clearly

## Step 21: Update Progress
- Mark Units Generation stage complete in `aidlc-docs/aidlc-state.md`
- Update the "Current Status" section
- Prepare for transition to CONSTRUCTION PHASE

---

## Critical Rules

### Size Guardrails Rules
- **Numeric Size_Thresholds** (story count, bounded-context count, and all warn/block values) come from `leveraged-platform-steering-main/global/unit-sizing-guardrails.md` and MUST NOT be duplicated in this file. Reference the thresholds by name; read the values from that file at runtime.
- **Hard-threshold breaches block approval mechanically**: when a `Proposed_Unit` exceeds the hard story-count threshold or spans two or more bounded contexts, no `unit-of-work.md` is produced until the decomposition complies with the `Size_Thresholds`.
- **Soft warnings are advisory**: when a `Proposed_Unit`'s story count falls in the soft warning range, the Team_Lead may acknowledge and proceed; the decision is logged as `unit-proceed-despite-warning`.
- **Split_Indicator detection runs before any grouping question**: when any indicator fires, Step 10 replaces the open-ended "how do you want to group these stories" question with a candidate-choice prompt.
- **Revised decompositions are fully re-validated**: every iteration of the block/split/revise loop re-runs Step 9 and Step 10 across the full unit set before the flow offers the revised decomposition for approval.
- **Every threshold event MUST be logged** to `aidlc-docs/audit.md` using the audit event format defined in `unit-sizing-guardrails.md`, with an ISO 8601 timestamp. The events are: `unit-warn`, `unit-block`, `unit-proceed-despite-warning`, `unit-indicator-fired`, `unit-split-proposed`, `unit-split-selected`, `decomposition-horizontal-slice-acknowledged`, `decomposition-horizontal-slice-detected`.

### Decomposition Strategy Rules
- **Default strategy first**: The default Decomposition_Strategy (split by FR, vertical slice) from `decomposition-strategy.md` is applied BEFORE any Refinement_Detector runs. Step 9.5 precedes Step 10.
- **Horizontal-slice warn-then-confirm**: The Units_Generation_Flow MUST NOT silently approve complementary single-layer units for the same FR. The Team_Lead has authority to acknowledge with documented justification or to decline-and-revise.
- **Foundation_Unit / NFR_Enabler validation**: Required declaration fields are enforced before approval. Missing fields block approval with no exemption path.
- **Canonical list not duplicated**: The Refinement_Detector list lives in `decomposition-strategy.md`. This file references it by name.
- **Per-unit unitType**: Every approved unit records its `unitType` (`Vertical_Slice`, `Foundation_Unit`, or `NFR_Enabler`) in `unit-of-work.md`.

### Planning Phase Rules
- Generate ONLY context-relevant questions
- Use [Answer]: tag format for all questions
- Analyze all answers for ambiguities before proceeding
- Resolve ALL ambiguities with follow-up questions
- Get explicit user approval before generation

### Generation Phase Rules
- **NO HARDCODED LOGIC**: Only execute what's written in the unit of work plan
- **FOLLOW PLAN EXACTLY**: Do not deviate from the step sequence
- **UPDATE CHECKBOXES**: Mark [x] immediately after completing each step
- **USE APPROVED APPROACH**: Follow the decomposition methodology from Planning
- **VERIFY COMPLETION**: Ensure all unit artifacts are complete before proceeding

## Completion Criteria
- All planning questions answered and ambiguities resolved
- User approval obtained for the plan
- All steps in unit of work plan marked [x]
- All unit artifacts generated according to plan:
  - `unit-of-work.md` with unit definitions
  - `unit-of-work-dependency.md` with dependency matrix
  - `unit-of-work-story-map.md` with story mappings
- Units verified and ready for per-unit design stages

### Pre-Completion Validation Checklist

Before presenting the Units Generation completion message, verify ALL of the following. If any check fails, do NOT present the completion message — fix the issue first.

- [ ] Initial candidate set started with one unit per FR (`decomposition-initial-set` event logged in `aidlc-docs/audit.md`)
- [ ] All three Refinement_Detectors ran on every unit (`unit-indicator-fired` events logged for units where a detector fires; `unit-indicator-checked` events logged for units where no detector fires; total events = total units)
- [ ] Every unit in [soft, hard] story range has a `unit-warn` event (count of warnings = count of qualifying units)
- [ ] Every merge from the initial FR-based set has a `unit-merge-applied` event with a valid justification category (detector-driven, team-lead-requested, or small-unit-consolidation) — no service-name-only rationales
- [ ] All shared-schema pairs have an Integration_Spec or a documented deferral
- [ ] All inter-unit message/event contracts have Interface_Registry entries with schema + contract-test paths
- [ ] Every story has a `layer` tag from `{data, API, UI, notifications}`
- [ ] No unit of type `Vertical_Slice` spans two or more bounded contexts
- [ ] Every unit records its `unitType` in `unit-of-work.md`
- [ ] Foundation_Unit(s) list downstream FRs with justification
- [ ] NFR_Enabler(s) list concern, affected systems, and rollout plan
