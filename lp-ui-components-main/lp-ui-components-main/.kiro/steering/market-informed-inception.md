---
steering-version: 1.1.0
inclusion: manual
applies-to: [product, engineering, team-lead]
---

# Market-Informed Inception

> Workspace steering: `.kiro/steering/market-informed-inception.md`
> Supplements AI-DLC inception rules under `aws-aidlc-rule-details/inception/`

## Full reference

The handbook holds the full section specifications, the applicability table with
relevance triggers and examples, per-section Kiro prompts, interaction patterns,
AI-DLC augmentation mapping, and the "what this doesn't cover" appendix. Kiro
loads it on demand via:

#[[file:.kiro/steering/market-informed-inception-handbook.md]]

## Purpose

AI-DLC's inception stages handle requirements gathering, user stories, and
workflow planning well. What they don't do is force the team to ground those
artifacts in market reality, or capture several categories of requirements that
commonly cause late-stage rework when missed. This steering fills both gaps.

## When Active

Apply when the conversation involves:
- Starting or refining inception for a feature, product, or initiative
- Drafting or reviewing `requirements.md`
- Mentions of: market, customers, users, personas, JTBD, validation, feedback,
  beta, pilot, experiments, competitors, alternatives

When in doubt, apply and confirm with the user.

---

## Section Applicability & Skip Protocol

Every section in this steering is **default-on**. At inception kickoff, Kiro runs
an applicability check and presents the team with the section roster. The team
can skip any section but must provide a reason. The full skip rules, relevance
triggers, and skip-if conditions are in the handbook.

### Required sections (cannot be skipped)

1. **Market Context & Problem Statement** — segments, trends, problem in the
   customer's words, current alternatives, and at least one concrete scenario
   (or the scenario marked as hypothesis).
2. **Outcomes & Success Metrics** — business outcomes, user outcomes, 2–5 KPIs
   with direction (↑/↓) and rough targets, plus guardrail metrics.
3. **Scope, Constraints & Assumptions** — explicit in/out-of-scope, assumptions
   with owners, the constraint taxonomy (technical, regulatory, business,
   resource, political), and open questions with owners and due dates.
6. **Requirements & Evidence Matrix** — each material requirement carries
   evidence, strength (Strong / Medium / Weak), hypothesis flag, and a
   validation plan.
14. **Feedback & Validation Plan** — feedback sources, collection methods,
    review cadence, decision triggers, and a hypothesis validation schedule.

### Skippable sections (default-on, skip with reason)

4. Users, Personas & Journey Maps
5. Glossary / Ubiquitous Language
7. Prioritization
8. Data Requirements
9. Acceptance Criteria (requirement-level)
10. Dependencies & Integration Map
11. Stakeholder Map
12. Migration & Transition Plan
13. Accessibility & Inclusivity

### Skip Rules

1. Sections 1, 2, 3, 6, and 14 cannot be skipped — they are the minimum viable
   requirements document for market-informed inception.
2. All other sections can be skipped with a stated reason.
3. Skipped sections are logged in `requirements.md` under a `## Skipped Sections`
   block (handbook has the table template).
4. Any skipped section can be reinstated at any point during inception.
5. At the inception completion gate, Kiro reviews skipped sections once and asks
   whether the team is still comfortable with each skip.

---

## Behavioral Rules

### MKT-01: Ground in market context before elaborating

Don't let the team elaborate requirements, stories, or designs in a vacuum.
If Market Context & Problem Statement is missing or superficial:
- Pause deeper work
- Ask for segments, problems, and alternatives
- Propose a draft section for review

### MKT-02: Frame problems from the customer's perspective

Encourage phrasing like "As a [persona], I struggle with..." or "Today I have
to... which causes...". Push for at least one concrete scenario. If the user
can't provide one, note it as a gap and recommend customer discovery.

### MKT-03: Challenge internal-only justifications

If a requirement is justified only by "we think customers want X" or
"leadership asked for this" with no external signal:
- Ask what external data or customer interactions support it
- If none, mark as hypothesis with a validation plan
- Don't block progress, but make the risk visible

### MKT-04: Separate outcomes from outputs

If the team defines success as "ship feature X" rather than "improve metric Y":
- Ask for the outcome behind the output
- Help define KPIs that measure whether the feature actually worked
- Include guardrail metrics to catch unintended regressions

### MKT-05: Make hypotheses explicit and trackable

Every requirement without strong evidence must be:
1. Tagged as a hypothesis in the evidence matrix
2. Paired with a validation plan (method, timeline, success criteria)
3. Reviewed at the cadence defined in the feedback plan

Treat hypotheses as risks to be managed, not failures. If more than half the
requirements are hypothesis-only, flag it and recommend a focused discovery
sprint — even a few customer conversations — before committing to construction.

### MKT-06: Design feedback loops before construction

The feedback & validation plan is not a post-launch afterthought. Define it
during inception so that:
- Construction can instrument for the right signals
- The team knows what "learning" looks like before building
- Decision triggers are agreed up front, not improvised later

### MKT-07: Keep code out of inception

During inception, focus on problem, requirements, evidence, and units of work.
If the user asks for code mid-inception, offer to park the request until
construction. If they insist, proceed but note that inception deliverables are
incomplete.

### MKT-08: Respect skip decisions, but revisit at the gate

If the team skipped sections during the applicability check, don't nag during
inception. At the completion gate, review skipped sections once and accept the
answer either way — the point is a conscious re-check, not pressure.

---

## Integration with AI-DLC Stages

This steering does not replace any AI-DLC stage; it augments Requirements
Analysis, User Stories, Workflow Planning, and Units Generation. The handbook
has the full augmentation mapping.

### Inception Completion Gate

AI-DLC's existing inception flow has no explicit "inception is done" gate
beyond individual stage approvals. This steering adds one.

**Inception is not complete until:**
- [ ] Market Context & Problem Statement exists and is reviewed
- [ ] Outcomes & Success Metrics are defined with KPIs
- [ ] Scope, Constraints & Assumptions documented with constraint taxonomy
- [ ] Requirements & Evidence Matrix is populated (hypotheses tagged)
- [ ] Feedback & Validation Plan is defined
- [ ] All default-on sections are either populated or explicitly skipped with reason
- [ ] Skipped sections reviewed one final time ("still comfortable?")
- [ ] Team has explicitly acknowledged the requirements document
- [ ] Persona-reference resolution check passes (see below)
- [ ] Every Functional_Requirement cites at least one Persona_Id

Kiro must check this before transitioning to construction.

### Persona-Reference Resolution Check

The Inception_Completion_Gate scans every artifact under `aidlc-docs/inception/` for occurrences of the `persona:<id>` pattern and validates that each reference resolves. The full persona hierarchy, Persona_Id format, Application_Persona_Schema, alias mechanism, and scan exclusions are defined in [`personas-hierarchy.md`](./personas-hierarchy.md). This section applies those rules without duplicating them.

**Scan exclusions** (five categories excluded from the scan per `personas-hierarchy.md`):

1. Canonical Application_Persona files at `aidlc-docs/inception/personas/<persona-id>.md`
2. The alias registry at `aidlc-docs/inception/personas/aliases.md`
3. Text inside fenced code blocks (delimited by triple backticks)
4. Text inside HTML or Markdown comments
5. Text inside block quotes (lines beginning with `>`)

**Resolution paths** — a `persona:<id>` reference resolves if any of:

1. An Application_Persona file exists at `aidlc-docs/inception/personas/<id>.md`
2. An active alias row in `aidlc-docs/inception/personas/aliases.md` maps the id to a valid Application_Persona (active means `today < expires-at`, where `expires-at = deprecated-at + 180 days`)
3. A Capability_Persona exists at `.kiro/specs/<feature>/personas/<id>.md` whose `inherits-from` chain reaches an Application_Persona

**FR-to-persona citation check**: Every Functional_Requirement in `aidlc-docs/inception/requirements/requirements.md` must cite at least one Persona_Id. Missing citation is treated as an unresolved reference.

**Gate behavior**:

- **Any unresolved reference** → block inception completion. Log one `persona-reference-unresolved` event per failure to `aidlc-docs/audit.md` (file path, line number, unresolved Persona_Id), using the audit event format defined in [`unit-sizing-guardrails.md`](./unit-sizing-guardrails.md).
- **All references resolve and every FR is cited** → log a single `persona-references-resolved` event to `aidlc-docs/audit.md` with the count of references checked.

---

## Precedence

1. Safety and compliance rules always win.
2. This steering wins over default AI-DLC inception behavior for market and
   customer topics.
3. AI-DLC stage mechanics (gates, approvals, audit logging) remain unchanged.
4. When trade-offs aren't obvious, ask the user.
