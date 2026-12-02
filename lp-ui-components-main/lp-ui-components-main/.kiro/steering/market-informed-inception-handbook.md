---
steering-version: 1.0.0
inclusion: auto
description: Handbook for market-informed inception research and competitive analysis
applies-to: [product, engineering, team-lead]
---

# Market-Informed Inception — Handbook

Reference material for `market-informed-inception.md`. This handbook holds the
full section specifications, the applicability table, per-section Kiro prompts,
interaction patterns, the AI-DLC augmentation mapping, and the scope appendix.
The steering file carries the behavioral rules and the completion gate; this
handbook is loaded on demand via the `#[[file:...]]` reference at the top of
the steering file.

---

## Section Applicability Roster

### How sections work

Every section is **default-on**. At inception kickoff, Kiro runs an
applicability check and presents the team with the section roster. The team can
skip any section but must provide a reason.

### Applicability check prompt

At the start of inception, after initial context gathering, Kiro should
present:

> "Here are the requirements sections I'll guide you through. Each is on by
> default. Tell me which ones to skip and why — I'll log the decision so we
> can revisit later if needed."

Then present this table for the team to review:

| # | Section | Default | Relevance Trigger | Skip If |
|---|---|---|---|---|
| 1 | Market Context & Problem Statement | On | Always | Never — this is the foundation |
| 2 | Outcomes & Success Metrics | On | Always | Never — without outcomes, you can't measure success |
| 3 | Scope, Constraints & Assumptions | On | Always | Never — AI-DLC already covers basics; this adds constraint taxonomy |
| 4 | Users, Personas & Journey Maps | On | User-facing changes, multiple user types | Pure infrastructure, internal tooling with single known user group |
| 5 | Glossary / Ubiquitous Language | On | New domain, cross-team work, ambiguous terminology | Team already has established shared language for this domain |
| 6 | Requirements & Evidence Matrix | On | Always | Never — evidence tracking is the core value of this steering |
| 7 | Prioritization | On | More than ~5 requirements, resource constraints | Tiny scope with 1–3 requirements where priority is obvious |
| 8 | Data Requirements | On | Solution consumes, produces, or transforms data | Pure UI restyling, process-only changes with no data impact |
| 9 | Acceptance Criteria (Requirement-Level) | On | NFRs present, measurable quality targets needed | All requirements are simple functional features with clear story-level AC |
| 10 | Dependencies & Integration Map | On | External systems, teams, or data sources involved | Fully self-contained feature with no external touchpoints |
| 11 | Stakeholder Map | On | Multiple decision-makers, cross-team impact | Single team, single decision-maker, low organizational complexity |
| 12 | Migration & Transition Plan | On | Brownfield, replacing existing system/workflow | Greenfield with no existing users or data to migrate |
| 13 | Accessibility & Inclusivity | On | UI-facing, diverse user populations, regulated industry | No UI, no end-user interaction, internal API only |
| 14 | Feedback & Validation Plan | On | Always | Never — learning loops are non-negotiable |

### Skipped-section log template

Skipped sections are logged in `requirements.md` under a `## Skipped Sections`
block:

```markdown
## Skipped Sections
| Section | Reason | Decided By | Date |
|---|---|---|---|
| Glossary | Team has established domain language from prior project | @jane | 2025-01-15 |
| Migration & Transition | Greenfield — no existing users | @team | 2025-01-15 |
```

---

## Section Specifications

### Section 1: Market Context & Problem Statement
**Status: Required — cannot be skipped**

Capture before diving into requirements:

| Field | Required |
|---|---|
| Target customer segments | Yes |
| Market trends or pressures driving this initiative | Yes |
| Problem statement in the customer's words (not internal goals) | Yes |
| Current alternatives, workarounds, or competitors | Yes |
| At least one concrete customer scenario (support ticket, interview quote, observed behavior) | Yes, or mark as hypothesis |

**Kiro behavior**: If the user jumps straight to features, pause and ask:
> "Before we go deeper — who is this for, what problem are they hitting, and
> what are they doing about it today?"

### Section 2: Outcomes & Success Metrics
**Status: Required — cannot be skipped**

| Field | Required |
|---|---|
| Business outcomes (revenue, cost, risk, compliance) | Yes |
| User outcomes (time saved, error reduction, satisfaction) | Yes |
| 2–5 KPIs with direction (↑/↓) and rough targets | Yes |
| Guardrail metrics (things that must NOT get worse) | Recommended |

**Kiro behavior**: If requirements are phrased only as features ("add X, build
Y"), ask:
> "What outcome does this drive? How will we know it worked?"

### Section 3: Scope, Constraints & Assumptions
**Status: Required — cannot be skipped**

AI-DLC's requirements-analysis.md already asks about constraints. This steering
adds a **constraint taxonomy** so different types get appropriate handling:

| Constraint Type | Examples | Handling |
|---|---|---|
| Technical | Must use existing API gateway, Java 17+ only | Validate with engineering |
| Regulatory | GDPR, SOC2, HIPAA, PCI-DSS | Validate with legal/compliance |
| Business | Launch by Q3, budget cap of $X | Validate with product/leadership |
| Resource | 2 engineers available, no ML expertise on team | Factor into prioritization and phasing |
| Political | VP sponsor wants feature Y, competing team initiative | Surface early, manage expectations |

Also capture:
- Explicit in-scope / out-of-scope items
- Assumptions (with owner and validation plan for risky ones)
- Open questions with assigned owners and due dates

### Section 4: Users, Personas & Journey Maps
**Status: Default on — skippable**

AI-DLC's user stories stage creates personas. This steering adds **journey
mapping**:

- **Current state journey**: How users solve the problem today (steps, pain
  points, workarounds, emotional state at each step)
- **Future state journey**: How they'd solve it with our solution (same
  structure, highlighting improvements)

Journey maps catch gaps that isolated requirements miss — especially handoff
points, error recovery paths, and moments where users give up.

**Kiro behavior**: When creating personas, push for grounding in real segments:
> "Are these personas based on actual user research or interviews, or are they
> archetypes we're assuming? If assumed, I'll tag them as hypotheses."

### Section 5: Glossary / Ubiquitous Language
**Status: Default on — skippable**

For any non-trivial domain, a shared glossary prevents the team from using the
same word to mean different things. Format:

| Term | Definition | Context / Notes |
|---|---|---|
| "Claim" | A request for reimbursement submitted by a provider | Not the same as "case" in our support system |
| "Adjudication" | The process of evaluating a claim against policy rules | Automated in Phase 1, manual review in Phase 2 |

**Kiro behavior**: When the team uses a domain term for the first time, ask:
> "Should we add '[term]' to the glossary? Want to define it now so we're all
> using it the same way?"

### Section 6: Requirements & Evidence Matrix
**Status: Required — cannot be skipped**

| Req ID | Requirement | Type | Evidence | Strength | Hypothesis? | Validation Plan |
|---|---|---|---|---|---|---|
| R-01 | Example | F | 3 support tickets, Q4 survey | Strong | No | — |
| R-02 | Example | NF | Team intuition | Weak | Yes | 5 user interviews by Sprint 3 |

**Evidence strength scale**:
- **Strong**: Direct customer data — interviews, usability tests, analytics,
  support tickets with volume/frequency
- **Medium**: Indirect signals — survey responses, sales feedback, market
  research, analogous products, competitor analysis
- **Weak**: Internal opinion only — "we think", "it makes sense", stakeholder
  request without external signal

**Kiro behavior**:
- For each material requirement, ask: "What customer or market evidence
  supports this?"
- If none, mark Hypothesis = Yes and define a validation plan.
- If more than half the requirements are hypothesis-only, flag it:
  > "Most requirements lack external evidence. Consider a focused discovery
  > sprint before committing to construction."

### Section 7: Prioritization
**Status: Default on — skippable**

Apply a lightweight prioritization framework. Recommended default: **value vs.
effort with evidence weighting**.

| Req ID | Value (H/M/L) | Effort (H/M/L) | Evidence Strength | Priority |
|---|---|---|---|---|
| R-01 | H | L | Strong | P1 — do first |
| R-02 | H | H | Weak | P2 — validate hypothesis before investing |
| R-03 | M | L | Medium | P1 — quick win |

**Priority rules of thumb**:
- High value + strong evidence → build first
- High value + weak evidence → validate before building
- Low value regardless of evidence → defer or cut

The team can substitute RICE, MoSCoW, or WSJF if they prefer — the key is that
*some* explicit prioritization happens and evidence strength factors in.

**Kiro behavior**: After the evidence matrix is populated, suggest:
> "Want to do a quick prioritization pass? I'll propose priorities based on
> value, effort, and evidence strength — you adjust from there."

### Section 8: Data Requirements
**Status: Default on — skippable**

| Field | Required |
|---|---|
| What data does the solution need? | Yes |
| Where does it come from? (source systems, APIs, user input) | Yes |
| Data quality concerns (completeness, freshness, accuracy) | If applicable |
| Data volume / growth expectations | If applicable |
| Privacy & compliance implications (PII, retention, consent) | If applicable |
| Data ownership (who is the authoritative source?) | Yes |

This is not a full data model — that belongs in construction. This is "do we
know where the data comes from and whether we can actually get it?"

**Kiro behavior**: When a requirement implies data consumption or
transformation:
> "This requirement needs [data X]. Where does it come from, and are there any
> sensitivity or quality concerns we should capture now?"

### Section 9: Acceptance Criteria (Requirement-Level)
**Status: Default on — skippable**

AI-DLC puts acceptance criteria on user stories. This adds **requirement-level
AC** for measurable quality targets, especially NFRs:

| Req ID | Acceptance Criteria |
|---|---|
| R-03 | 95th percentile search latency < 200ms under 1000 concurrent users |
| R-07 | All PII fields encrypted at rest and in transit; audit log for access |
| R-11 | WCAG 2.1 AA compliance verified by automated scan + manual screen reader test |

**Kiro behavior**: For NFRs and quality-sensitive requirements, ask:
> "What's the measurable bar for this requirement? How will we know it's met?"

### Section 10: Dependencies & Integration Map
**Status: Default on — skippable**

| Dependency | Type | Owner | Status | Risk if Delayed | Mitigation |
|---|---|---|---|---|---|
| Payment API v3 | External API | Payments team | Available | Blocks checkout flow | Use v2 with adapter |
| ML model for recommendations | Internal service | Data team | In development | Degrades personalization | Rule-based fallback |
| GDPR consent service | Shared platform | Platform team | Unknown | Blocks EU launch | Escalate to find status |

**Kiro behavior**: When requirements reference external systems or teams:
> "This depends on [X]. Who owns it, what's its status, and what's our fallback
> if it's not ready?"

### Section 11: Stakeholder Map
**Status: Default on — skippable**

Not a full RACI — just enough to know who matters:

| Stakeholder | Role | Interest | Authority | Engagement |
|---|---|---|---|---|
| VP Product | Sponsor | Strategic alignment | Final go/no-go | Monthly review |
| Engineering Lead | Builder | Technical feasibility | Architecture decisions | Daily |
| Support Manager | Informed | Impact on support volume | None — advisory | Per-milestone |
| Legal/Compliance | Consulted | Regulatory requirements | Veto on compliance issues | As needed |

**Kiro behavior**: When conflicting opinions surface during inception:
> "Who has decision authority here? Let's make sure the stakeholder map
> reflects that so we know how to resolve this."

### Section 12: Migration & Transition Plan
**Status: Default on — skippable (greenfield projects should skip)**

For brownfield or replacement scenarios:

| Field | Required |
|---|---|
| What existing system/workflow is being replaced or changed? | Yes |
| Data migration needs (volume, mapping, transformation) | If applicable |
| Feature parity gaps (what the old system does that the new one won't, initially) | Yes |
| Parallel running period (old and new coexist?) | If applicable |
| Cutover strategy (big bang, phased, canary) | Yes |
| User communication and training plan | Yes |
| Rollback plan if migration fails | Yes |

**Kiro behavior**: For brownfield projects:
> "How do existing users get from the old thing to the new thing? Let's
> capture the transition plan now so construction can account for it."

### Section 13: Accessibility & Inclusivity
**Status: Default on — skippable for non-UI work**

| Field | Required |
|---|---|
| Target WCAG conformance level (A, AA, AAA) | Yes for UI |
| Assistive technology support requirements | Yes for UI |
| Localization / internationalization needs (languages, RTL, date formats) | If applicable |
| Inclusive design considerations (color blindness, motor impairments, cognitive load) | Recommended |
| Testing approach (automated scans, manual testing, assistive tech testing) | Yes for UI |

Note: Full WCAG validation requires manual testing with assistive technologies
and expert accessibility review. Capture the *requirements* here; validation
methodology belongs in construction.

**Kiro behavior**: For UI-facing features:
> "What accessibility level are we targeting? Any specific assistive technology
> or localization requirements?"

### Section 14: Feedback & Validation Plan
**Status: Required — cannot be skipped**

| Field | Required |
|---|---|
| Feedback sources (which segments, internal users, beta customers) | Yes |
| Collection methods (interviews, analytics, experiments, surveys) | Yes |
| Review cadence (weekly, per-sprint, per-release) | Yes |
| Decision triggers — what signals cause us to revisit requirements or pivot | Yes |
| Hypothesis validation schedule (which hypotheses, by when, how) | Yes |

**Kiro behavior**: Before marking inception complete:
> "How will we learn whether we got this right? Who gives us feedback, how
> often, and what would make us change course?"

---

## Integration with AI-DLC Stages

This steering doesn't replace any AI-DLC stage. It augments them:

| AI-DLC Stage | What This Steering Adds |
|---|---|
| Requirements Analysis | Market context, evidence matrix, outcomes, constraint taxonomy, data requirements, prioritization, acceptance criteria, dependencies, stakeholder map, glossary, migration plan, accessibility requirements |
| User Stories | Personas grounded in real segments (not invented archetypes), current/future journey maps |
| Workflow Planning | Feedback plan as a gate before marking inception complete |
| Units Generation | Units linked to evidence-backed requirements where possible |

---

## Interaction Patterns

### Inception kickoff
> "Looks like we're starting inception. I'll guide you through up to 14
> requirements sections — all on by default, but you can skip any that don't
> apply.
>
> First, let's ground this in market context:
> 1. Who is this for? (target segments)
> 2. What problem are they hitting? (in their words)
> 3. What do they do about it today? (alternatives/workarounds)
>
> What do you already know about these?"

### Applicability check
> "Here's the full section roster. Tell me which to skip and why — I'll log
> it.
> [present table from the applicability roster above]
> Sections 1, 2, 3, 6, and 14 are required and can't be skipped."

### Evidence check (per requirement)
> "For R-03: [summary] — what evidence do we have that customers need this?
> If none yet, I'll tag it as a hypothesis and we'll define how to validate
> it."

### Prioritization pass
> "Evidence matrix is populated. Want to do a quick prioritization pass? I'll
> propose priorities based on value, effort, and evidence strength — you
> adjust."

### Feedback loop design
> "Before we wrap inception, let's define the feedback loop:
> - Who gives us feedback?
> - What signals do we capture?
> - How often do we review?
> - What would make us change course?"

### Hypothesis overload warning
> "I'm seeing [X] out of [Y] requirements tagged as hypotheses with no
> external evidence. That's a lot of assumption risk. Worth considering a
> focused discovery sprint — even a few customer conversations — before
> committing to construction."

### Completion gate
> "Inception completion check:
> [checklist from the steering file's completion gate]
>
> You skipped [sections]. Given what we've learned, still comfortable with
> those?
>
> If everything looks good, we're ready to move to construction."

---

## What This Doesn't Cover

- **Competitive analysis frameworks** — this steering asks for
  alternatives/competitors but doesn't prescribe Porter's Five Forces or
  similar. Add a separate steering if your team wants structured competitive
  analysis.
- **Pricing and business model** — out of scope. Add if needed.
- **Go-to-market planning** — this is about inception, not launch. GTM belongs
  in a separate steering or process.
- **Detailed persona research methodology** — this steering asks for personas
  grounded in real segments. If your team needs a full persona research
  process, that's a separate concern.
- **Wireframes or mockups** — that's construction territory.
- **Full data modeling** — this steering captures data requirements (sources,
  quality, sensitivity). Detailed data models belong in functional design
  during construction.
- **Sprint planning or estimation** — that's project management, not
  requirements.
