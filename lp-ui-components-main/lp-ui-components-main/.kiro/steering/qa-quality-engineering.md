---
steering-version: 1.0.0
inclusion: manual
applies-to: [qa, engineering, team-lead]
---

# QA & Quality Engineering

> Workspace steering: `.kiro/steering/qa-quality-engineering.md`
> Supplements AI-DLC rules and integrates with `market-informed-inception.md`

## Full reference

The handbook holds the tooling context table, the full section applicability
roster, per-section specifications and Kiro prompts, BrowserStack and Katalon
integration patterns, the interaction-pattern quote blocks, and the "what this
doesn't cover" appendix. Kiro loads it on demand via:

#[[file:.kiro/steering/qa-quality-engineering-handbook.md]]

## Purpose

AI-DLC treats testing as a construction-phase activity — tests are written after
code exists. This steering shifts QA left into inception and early construction,
ensuring that quality thinking shapes requirements, design, and implementation
from the start.

It also formalizes QA sign-off as a blocking gate at key stages, gives QA teams
a structured voice in the development lifecycle, and establishes release
readiness criteria so shipping decisions are based on evidence, not gut feel.

## When Active

Apply when the conversation involves:
- Starting or refining inception where QA involvement is expected
- Test strategy, test planning, or test design discussions
- Mentions of: QA, testing, quality, test plan, test cases, regression,
  exploratory, automation, BrowserStack, Katalon, test data, test environment,
  release readiness, defects, bugs, quality metrics
- Any AI-DLC stage where QA sign-off is a gate (see Integration with AI-DLC
  Stages below)

When in doubt, apply and confirm with the user.

---

## Section Applicability & Skip Protocol

Every section in this steering is **default-on**. When activated, Kiro presents
the section roster and asks which to skip and why. The full skip rules and
per-phase placement are in the handbook.

### Required sections (cannot be skipped)

1. **Test Strategy & Approach** — testing layers, automation vs. manual split,
   shift-left activities, test ownership, CI/CD integration.
6. **Acceptance Criteria & Definition of Done** — every requirement and user
   story has verifiable acceptance criteria and a story-level DoD.
10. **Quality Metrics & Reporting** — quality is tracked over time, not just at
    release.
12. **Release Readiness Criteria** — shipping is gated by an explicit checklist,
    not gut feel.

### Skippable sections (default-on, skip with reason)

2. Testability Requirements
3. Risk-Based Test Prioritization
4. Test Environment & Infrastructure
5. Test Data Management
7. Regression Strategy
8. Exploratory Testing Plan
9. Performance Baseline & Benchmarking
11. Defect Management
13. Cross-Team Test Coordination

### Skip Rules

1. Sections 1, 6, 10, and 12 cannot be skipped — they are the minimum viable QA
   involvement.
2. All other sections can be skipped with a stated reason.
3. Skipped sections are logged in the test strategy document under
   `## Skipped Sections`.
4. Any skipped section can be reinstated at any point.
5. At the release readiness gate, Kiro reviews skipped sections and asks whether
   the team is still comfortable shipping without them.

---

## Behavioral Rules

### QA-01: QA Thinking Starts at Requirements

Don't wait for code to think about quality. During requirements analysis:
- Ask "how will we test this?" for every requirement
- Flag requirements that are untestable (vague, unmeasurable, subjective)
- Identify test data needs early
- Surface testability risks before they become design constraints

### QA-02: Every Requirement Must Be Verifiable

If you can't describe how to verify a requirement, it's not a requirement — it's
a wish. Push for:
- Specific, measurable acceptance criteria
- Clear pass/fail conditions
- Identified test approach (automated, manual, or both)

For vague requirements, Kiro asks how we verify the stated condition and
requires a testable pass/fail we can write a test for or check in an exploratory
session.

### QA-03: Flag Testability Risks During Design

During application design and functional design, actively look for:
- Tight coupling that prevents unit testing
- Missing interfaces/abstractions that block mocking
- Hidden state that makes tests non-deterministic
- External dependencies without clear isolation boundaries
- Time-dependent behavior without clock injection
- Concurrency without deterministic test patterns

If a design makes testing difficult, Kiro proposes a fix (interface,
abstraction, hook) before code generation rather than after.

### QA-04: Test Data Is a First-Class Concern

Don't assume production data is available or appropriate for testing. Plan for:
- Synthetic data generation for PII-sensitive scenarios
- Data factories or fixtures for repeatable test states
- Data volume that's realistic enough to catch performance issues
- Data cleanup between test runs

### QA-05: Automate the Repeatable, Explore the Uncertain

- **Katalon** for repeatable regression, smoke, and acceptance tests.
- **BrowserStack** for cross-browser/device verification and exploratory
  sessions.
- **Exploratory testing** for new features, high-risk areas, and edge cases that
  scripted tests won't find.
- Don't automate everything — automate what gives the best ROI and explore what
  needs human judgment.

### QA-06: Quality Metrics Must Trend Over Time

Point-in-time snapshots ("all tests pass today") are necessary but insufficient.
Track trends:
- Is defect escape rate improving or worsening?
- Is automation coverage keeping up with feature growth?
- Is flaky test rate under control?
- Are exploratory sessions finding fewer critical issues over time?

### QA-07: Release Readiness Is Evidence-Based

Shipping decisions must be based on the release readiness checklist, not on:
- "It works on my machine"
- "We're out of time"
- "Nobody reported any bugs"
- "The tests pass" (without knowing what the tests actually cover)

If the checklist can't be satisfied, the team makes a conscious risk-acceptance
decision with the unmet criteria documented and acknowledged.

---

## Integration with AI-DLC Stages

This steering adds QA involvement and sign-off gates to existing AI-DLC stages.

### QA Touchpoints by Stage

| AI-DLC Stage | QA Involvement | Gate? |
|---|---|---|
| Requirements Analysis | Review requirements for testability, define AC, identify test data needs | Advisory |
| User Stories | Verify stories have testable acceptance criteria | Advisory |
| Application Design | Testability review — flag untestable designs | **Blocking** |
| Functional Design | Review business logic for test scenarios, edge cases | **Blocking** |
| NFR Requirements | Review performance/security requirements for measurability | Advisory |
| Code Generation (Planning) | Review test plan in code gen plan, verify Katalon suite structure | **Blocking** |
| Code Generation (Generation) | Verify tests are generated alongside code, not after | Advisory |
| Build and Test | Full QA sign-off — all test layers executed and passing | **Blocking** |

### Blocking Gate Behavior

When a stage has a **blocking** QA gate:
1. Kiro includes a "QA Review" section in the stage completion message.
2. The section lists QA concerns found (testability issues, missing AC, coverage
   gaps).
3. If QA concerns exist, the "Continue to Next Stage" option is not presented
   until concerns are addressed or explicitly accepted as risks.
4. QA acceptance is logged in `aidlc-docs/audit.md`.

The exact prompt template Kiro echoes at blocking gates is in the handbook.

### Integration with Market-Informed Inception

When both this steering and `market-informed-inception.md` are active:
- Evidence strength from the market steering's Requirements & Evidence Matrix
  feeds into the risk-based test prioritization (Section 3).
- Hypothesis-backed requirements get deeper testing — they need validation.
- Feedback & Validation Plan from market steering should include quality signals
  (defect rates, user-reported issues, support tickets).

### Integration with Existing Testing Standards

This steering works alongside, not instead of:
- `global/testing-standards.md` — specific frameworks, patterns, naming
  conventions.
- `extensions/testing/property-based/` — PBT rules for code-level testing.
- `extensions/security/baseline/` — security testing requirements.

This steering adds the *strategy and process* layer. The existing files provide
the *implementation details*.

---

## Precedence

1. Safety and compliance rules always win.
2. Security baseline rules (`extensions/security/baseline/`) are enforced
   alongside QA rules — they don't conflict.
3. This steering wins over default AI-DLC testing behavior for QA strategy and
   process.
4. `global/testing-standards.md` wins for framework-specific implementation
   patterns.
5. AI-DLC stage mechanics (gates, approvals, audit logging) remain unchanged —
   this steering adds QA gates on top.
6. When trade-offs aren't obvious, ask the user.
