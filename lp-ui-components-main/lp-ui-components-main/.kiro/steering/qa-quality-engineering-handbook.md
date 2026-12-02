---
steering-version: 1.0.0
inclusion: manual
applies-to: [qa, engineering, team-lead]
---

# QA & Quality Engineering — Handbook

Reference material for `qa-quality-engineering.md`. This handbook holds the
tooling context table, the full section applicability roster, per-section
specifications with Kiro prompts, the BrowserStack and Katalon integration
patterns, the interaction-pattern quote blocks, the blocking-gate prompt
template, and the "what this doesn't cover" appendix. The steering file carries
the behavioral rules, AI-DLC stage integration, and precedence; this handbook
is loaded on demand via the `#[[file:...]]` reference at the top of the
steering file.

---

## Tooling Context

| Concern | Tool | Notes |
|---|---|---|
| Manual / cross-browser QA | **BrowserStack** | Real device cloud, visual testing, accessibility testing |
| Test automation | **Katalon** | Web, API, mobile, desktop automation; CI/CD integration |
| Unit testing (backend) | Per global testing-standards.md | NUnit, xUnit, Moq (see `global/testing-standards.md`) |
| Property-based testing | Per PBT extension | FsCheck, fast-check (see `extensions/testing/property-based/`) |
| Performance testing | Per project needs | k6, JMeter, or equivalent |
| E2E / QA runner | Per global testing-standards.md | QA runner at qa.aiethicist.dev |

---

## Section Applicability Roster

### How sections work

Every section is **default-on**. The team can skip sections with a stated
reason. Some sections are locked as required.

### Applicability check prompt

When this steering is activated, Kiro presents:

> "QA steering is active. Here are the quality sections I'll guide you through.
> All are on by default — tell me which to skip and why."

Then present this table for the team to review:

| # | Section | Default | Phase | Skip If |
|---|---|---|---|---|
| 1 | Test Strategy & Approach | On | Inception | Never — this is the foundation of QA involvement |
| 2 | Testability Requirements | On | Inception | Pure documentation changes, no functional behavior to test |
| 3 | Risk-Based Test Prioritization | On | Inception | Trivial scope with uniform risk (rare) |
| 4 | Test Environment & Infrastructure | On | Inception/Construction | Using existing environments with no changes needed |
| 5 | Test Data Management | On | Inception/Construction | No data dependencies, pure logic/UI-only changes |
| 6 | Acceptance Criteria & Definition of Done | On | Inception | Never — every requirement must be verifiable |
| 7 | Regression Strategy | On | Construction | Greenfield with no existing functionality to protect |
| 8 | Exploratory Testing Plan | On | Construction | Pure API/backend with no user-facing behavior |
| 9 | Performance Baseline & Benchmarking | On | Construction | No performance requirements or NFRs identified |
| 10 | Quality Metrics & Reporting | On | Construction | Never — you can't improve what you don't measure |
| 11 | Defect Management | On | Construction | Team already has established defect process that doesn't need changes |
| 12 | Release Readiness Criteria | On | Construction | Never — shipping without quality gates is not acceptable |
| 13 | Cross-Team Test Coordination | On | Both | Single team, no shared test assets or integration boundaries |

### Skip protocol

1. **Sections 1, 6, 10, and 12 cannot be skipped** — they are the minimum
   viable QA involvement.
2. All other sections can be skipped with a stated reason.
3. Skipped sections are logged in the test strategy document under
   `## Skipped Sections`.
4. Any skipped section can be reinstated at any point.
5. At the release readiness gate, Kiro reviews skipped sections:
   > "You skipped [sections]. Given what we've built, still comfortable shipping
   > without these?"

---

## Inception-Phase Section Specifications

These sections are produced during inception, alongside or immediately after
requirements and user stories.

### Section 1: Test Strategy & Approach
**Status: Required — cannot be skipped**

Define the overall testing philosophy for this initiative before any code is
written.

| Field | Required |
|---|---|
| Testing layers and their purpose (unit, integration, e2e, exploratory, performance) | Yes |
| Automation vs. manual split — what gets automated (Katalon), what stays manual (BrowserStack) | Yes |
| Shift-left activities — what QA does during inception and design | Yes |
| Test ownership — who writes/maintains which test layers | Yes |
| CI/CD integration — when tests run, what blocks merges/deploys | Yes |
| Browser/device matrix for BrowserStack (if UI-facing) | If applicable |
| Katalon project structure and suite organization | If applicable |

**Kiro behavior**: At inception kickoff (after market context is established):
> "Let's define the test strategy before we go deeper into design. What testing
> layers do we need, and how should we split between Katalon automation and
> BrowserStack manual testing?"

### Section 2: Testability Requirements
**Status: Default on — skippable**

Capture what the design must support to be testable. These become constraints
on application design and functional design stages.

| Testability Concern | What to Capture |
|---|---|
| Interface seams | Components must expose interfaces/abstractions for mocking |
| Observability hooks | Logging, metrics, and tracing points needed for test verification |
| Configuration injection | Environment-specific config must be injectable (not hardcoded) |
| Time and randomness | Time-dependent or random behavior must be controllable in tests |
| External dependency isolation | External services must be mockable/stubbable at a clear boundary |
| State reset capability | Test environments must support state reset between test runs |
| Feature flags | If using feature flags, tests must be able to control flag state |

**Kiro behavior**: During application design review:
> "Before we finalize the component design — can we test this? I'm checking for
> interface seams, mockable boundaries, and observable state."

If a design makes testing difficult (tight coupling, hidden state, no
interfaces):
> "This design will be hard to test because [reason]. Suggest adding [interface/
> abstraction/hook] to make it testable without major rework later."

### Section 3: Risk-Based Test Prioritization
**Status: Default on — skippable**

Not all code needs the same testing depth. Prioritize based on risk.

| Risk Factor | Weight | Examples |
|---|---|---|
| Business criticality | High | Payment processing, auth, data integrity |
| Complexity | High | Multi-step workflows, state machines, concurrent operations |
| Change frequency | Medium | Areas that change often break often |
| Integration density | Medium | Components with many external touchpoints |
| User impact | High | Features used by many users or critical user journeys |
| Evidence strength (from market steering) | Medium | Hypothesis-backed requirements need more testing to validate |
| Novelty | Medium | New technology, first-time patterns, unfamiliar domains |

Produce a **test priority matrix**:

| Area / Component | Risk Level | Testing Depth | Automation Priority | Notes |
|---|---|---|---|---|
| Payment flow | Critical | Deep — unit + integration + e2e + exploratory | P1 — Katalon suite | Financial impact |
| User profile edit | Low | Standard — unit + basic e2e | P3 | Low complexity, low change frequency |
| Search with ML ranking | High | Deep — unit + property-based + performance + exploratory | P1 | Novel tech, hypothesis-backed |

**Kiro behavior**: After requirements and evidence matrix are populated:
> "Let's prioritize testing effort. I'll propose a risk-based test priority
> matrix based on business criticality, complexity, and evidence strength — you
> adjust."

### Section 4: Test Environment & Infrastructure
**Status: Default on — skippable**

| Field | Required |
|---|---|
| Environment tiers (local, CI, staging, pre-prod, prod) | Yes |
| Environment parity — how close is each tier to production? | Yes |
| BrowserStack configuration (browsers, OS versions, devices, parallel sessions) | If UI-facing |
| Katalon execution profiles (local, CI, staging) | If using Katalon |
| Provisioning and teardown — how are test environments created/destroyed? | Yes |
| Shared vs. isolated — do teams share environments or get dedicated ones? | Yes |
| Environment data seeding — how is baseline data loaded? | Yes |
| Secrets and credentials management for test environments | Yes |

**Kiro behavior**: During design or early construction:
> "Where will tests run? Let's map out the environment tiers and make sure
> BrowserStack and Katalon are configured for each."

### Section 5: Test Data Management
**Status: Default on — skippable**

| Field | Required |
|---|---|
| Data sources for testing (synthetic, anonymized production, fixtures, factories) | Yes |
| PII handling — how is sensitive data managed in test environments? | Yes |
| Data volume — do tests need realistic data volumes or minimal sets? | Yes |
| Data refresh strategy — how often is test data reset/refreshed? | Yes |
| Data dependencies — which tests need specific data states? | Yes |
| Cross-environment data — how does data flow between test tiers? | If applicable |
| GDPR/compliance constraints on test data | If applicable |

**Kiro behavior**: When requirements involve data:
> "This feature needs [data X] for testing. Where does test data come from?
> Any PII concerns we need to handle with synthetic data or anonymization?"

### Section 6: Acceptance Criteria & Definition of Done
**Status: Required — cannot be skipped**

Every requirement and user story must have verifiable acceptance criteria. This
section defines the quality bar — not just "tests pass" but what "done"
actually means.

**Requirement-level Definition of Done:**

| Criterion | Required |
|---|---|
| Functional acceptance criteria are defined and testable | Yes |
| NFR acceptance criteria have measurable thresholds | Yes (if NFRs exist) |
| Test cases (manual or automated) exist for each acceptance criterion | Yes |
| Katalon test suite covers automated acceptance criteria | Yes (for automatable criteria) |
| BrowserStack cross-browser/device verification planned | Yes (for UI-facing) |
| Accessibility acceptance criteria defined (WCAG level, screen reader, keyboard nav) | Yes (for UI-facing) |
| Edge cases and error scenarios identified | Yes |
| Regression impact assessed | Yes (for brownfield) |

**Story-level Definition of Done:**

- [ ] All acceptance criteria have passing tests
- [ ] Unit test coverage meets project threshold
- [ ] Integration tests pass for affected interfaces
- [ ] No critical or high-severity defects open
- [ ] Exploratory testing completed for risk areas
- [ ] Cross-browser testing completed on BrowserStack (if UI)
- [ ] Performance within acceptable thresholds (if performance-sensitive)
- [ ] Accessibility verified (if UI-facing)
- [ ] Code reviewed and merged
- [ ] QA sign-off obtained

**Kiro behavior**: When reviewing requirements or stories without clear AC:
> "How do we verify this requirement is met? Let's define acceptance criteria
> that are specific and testable — not just 'it works.'"

---

## Construction-Phase Section Specifications

These sections are produced during construction, as design and implementation
progress.

### Section 7: Regression Strategy
**Status: Default on — skippable**

| Field | Required |
|---|---|
| Regression test suite scope (full, risk-based subset, changed-area only) | Yes |
| Regression automation coverage — what percentage is automated in Katalon? | Yes |
| Regression run triggers (every PR, nightly, pre-release) | Yes |
| Regression run duration target (how long is acceptable?) | Yes |
| Manual regression scope — what BrowserStack manual checks are needed? | If applicable |
| Regression failure handling — what happens when regression tests fail? | Yes |
| Regression suite maintenance — who updates tests when features change? | Yes |

**Kiro behavior**: When new features touch existing functionality:
> "This change affects [existing area]. What's the regression strategy? Full
> Katalon suite, risk-based subset, or targeted tests only?"

### Section 8: Exploratory Testing Plan
**Status: Default on — skippable**

Not everything can or should be automated. Exploratory testing finds the bugs
that scripted tests miss.

| Field | Required |
|---|---|
| Areas targeted for exploratory testing (from risk matrix) | Yes |
| Session format (time-boxed charters, free-form, persona-based) | Yes |
| BrowserStack device/browser combinations for exploratory sessions | If UI-facing |
| Documentation approach (session notes, bug reports, video recordings) | Yes |
| Cadence — when do exploratory sessions happen? (per sprint, per feature, pre-release) | Yes |
| Who participates? (dedicated QA, developers, product, users) | Yes |

**Charter template:**

```markdown
## Exploratory Testing Charter
- **Area**: [Component or feature under test]
- **Risk level**: [From test priority matrix]
- **Mission**: Explore [area] with focus on [concern] to discover [type of issues]
- **Time box**: [Duration]
- **Environment**: BrowserStack — [browser/device config]
- **Notes**: [Session findings, bugs filed, observations]
```

**Kiro behavior**: For high-risk areas in the test priority matrix:
> "This area is high-risk. Let's plan an exploratory testing session — what's
> the charter, time box, and BrowserStack configuration?"

### Section 9: Performance Baseline & Benchmarking
**Status: Default on — skippable**

| Field | Required |
|---|---|
| Current performance baseline (if brownfield — existing response times, throughput) | If brownfield |
| Target performance thresholds (from NFR requirements) | Yes |
| Benchmark methodology (load test tool, scenarios, duration, ramp-up) | Yes |
| Benchmark environment (should match production as closely as possible) | Yes |
| Comparison approach — how do we compare new vs. baseline? | Yes |
| Performance regression detection — automated alerts for degradation? | Recommended |
| Capacity planning inputs — what load growth do we expect? | If applicable |

**Kiro behavior**: When NFR requirements include performance targets:
> "What's the current baseline we're comparing against? Let's measure before
> we build so we can prove improvement, not just claim it."

### Section 10: Quality Metrics & Reporting
**Status: Required — cannot be skipped**

Track quality over time, not just at release time.

**Core metrics:**

| Metric | Source | Cadence | Purpose |
|---|---|---|---|
| Test pass rate (by layer) | CI/CD, Katalon reports | Per build | Are tests healthy? |
| Test coverage (unit, integration) | Coverage tools | Per PR | Are we testing enough? |
| Defect discovery rate | Defect tracker | Weekly | Are we finding bugs early or late? |
| Defect escape rate | Production incidents | Per release | Are bugs reaching users? |
| Mean time to detect (MTTD) | Defect tracker | Monthly | How fast do we find issues? |
| Mean time to resolve (MTTR) | Defect tracker | Monthly | How fast do we fix issues? |
| Automation coverage | Katalon suite metrics | Per sprint | Is automation keeping up? |
| Exploratory testing sessions | Session logs | Per sprint | Are we exploring enough? |
| BrowserStack test execution | BrowserStack dashboard | Per release | Cross-browser/device health |
| Flaky test rate | CI/CD logs | Weekly | Test suite reliability |

**Kiro behavior**: During construction:
> "Let's set up quality metric tracking. Which metrics matter most for this
> initiative, and where will we report them?"

### Section 11: Defect Management
**Status: Default on — skippable**

| Field | Required |
|---|---|
| Severity classification (Critical, High, Medium, Low) with definitions | Yes |
| Triage process — who triages, how often, what's the SLA? | Yes |
| Defect lifecycle (New → Triaged → In Progress → Fixed → Verified → Closed) | Yes |
| Blocking defect policy — what severity blocks a release? | Yes |
| Defect root cause analysis — when is RCA required? | Recommended |
| Defect trends — how do we track and act on patterns? | Recommended |

**Severity definitions:**

| Severity | Definition | Response SLA | Blocks Release? |
|---|---|---|---|
| Critical | System down, data loss, security breach, no workaround | Immediate | Yes |
| High | Major feature broken, significant user impact, workaround exists but painful | Within 24h | Yes |
| Medium | Feature partially broken, moderate user impact, reasonable workaround | Within sprint | No (but tracked) |
| Low | Cosmetic, minor inconvenience, edge case | Backlog | No |

**Kiro behavior**: When defects are discovered during testing:
> "What severity is this? Let's classify it so we know whether it blocks the
> release or goes to backlog."

### Section 12: Release Readiness Criteria
**Status: Required — cannot be skipped**

The quality gate that must pass before shipping. This is a team decision with
explicit criteria, not a gut feeling.

**Release readiness checklist:**

| Criterion | Required | Verified By |
|---|---|---|
| All critical and high-severity defects resolved or mitigated | Yes | QA lead |
| Katalon automation suite passes (full regression) | Yes | CI/CD |
| BrowserStack cross-browser/device matrix passes | Yes (if UI) | QA |
| Performance benchmarks meet NFR thresholds | Yes (if perf NFRs) | Engineering + QA |
| Exploratory testing sessions completed for high-risk areas | Yes | QA |
| Accessibility testing passes target WCAG level | Yes (if UI) | QA |
| Security scan clean (no critical/high findings) | Yes | Security + QA |
| Test coverage meets project threshold | Yes | CI/CD |
| Quality metrics trending stable or improving | Yes | QA lead |
| Rollback plan documented and tested | Recommended | Engineering |
| Stakeholder sign-off obtained | Yes | Product + QA |
| Release notes reviewed | Recommended | Product |

**Kiro behavior**: Before marking construction complete:
> "Let's run the release readiness checklist. I'll check each criterion against
> what we have — you confirm the ones that need human judgment."

### Section 13: Cross-Team Test Coordination
**Status: Default on — skippable**

| Field | Required |
|---|---|
| Integration test ownership — who writes/maintains tests at team boundaries? | Yes |
| Shared test assets — common test data, shared mocks, contract tests | Yes |
| Test environment scheduling — how do teams share limited environments? | If applicable |
| Communication protocol — how do teams notify each other of breaking changes? | Yes |
| Joint testing sessions — when do teams test together? | Recommended |
| Dependency testing — how do we test when a dependency team's service isn't ready? | If applicable |

**Kiro behavior**: When the initiative involves multiple teams:
> "Multiple teams are involved. Let's define who owns integration tests at the
> boundaries and how teams coordinate test environments."

---

## Blocking Gate Prompt Template

When a stage has a **blocking** QA gate, Kiro uses this template:

> "QA review for [stage]:
> - ✅ [Passing concern]
> - ⚠️ [Concern that needs attention]
> - ❌ [Blocking concern]
>
> [If blocking concerns exist:]
> Please address the blocking concerns before proceeding, or explicitly accept
> them as risks."

---

## BrowserStack & Katalon Integration Patterns

### BrowserStack Usage Patterns

**When to use BrowserStack:**
- Cross-browser compatibility testing (browser matrix from test strategy)
- Cross-device testing (mobile, tablet, desktop)
- Visual regression testing
- Accessibility testing with real assistive technology behavior
- Exploratory testing on real devices
- Responsive design verification

**BrowserStack test matrix template:**

| Browser | Versions | OS | Devices | Priority |
|---|---|---|---|---|
| Chrome | Latest, Latest-1 | Windows, macOS, Android | Desktop, Pixel 7, Samsung S23 | P1 |
| Safari | Latest, Latest-1 | macOS, iOS | Desktop, iPhone 15, iPad Pro | P1 |
| Firefox | Latest | Windows, macOS | Desktop | P2 |
| Edge | Latest | Windows | Desktop | P2 |

Adjust based on actual user analytics — test what your users actually use.

**Kiro behavior**: When defining the browser/device matrix:
> "What browsers and devices do your users actually use? Let's build the
> BrowserStack matrix from real analytics, not assumptions."

### Katalon Usage Patterns

**When to use Katalon:**
- Regression test automation (web, API, mobile)
- Smoke test suites for CI/CD gates
- Acceptance test automation
- Data-driven testing with parameterized test data
- Scheduled test execution (nightly regression, pre-release)

**Katalon project structure recommendation:**

```
katalon-project/
├── Test Cases/
│   ├── Smoke/              # Fast, critical-path tests for CI
│   ├── Regression/         # Full regression suite
│   │   ├── [Feature]/      # Organized by feature area
│   │   └── ...
│   ├── Acceptance/         # Story-level acceptance tests
│   └── API/                # API-level tests
├── Test Suites/
│   ├── CI-Smoke.ts         # Runs on every PR
│   ├── Nightly-Regression.ts
│   └── Pre-Release-Full.ts
├── Test Data/
│   ├── [feature]-data.xlsx # Parameterized test data
│   └── ...
├── Object Repository/      # Page objects / element locators
├── Keywords/               # Reusable test keywords
└── Profiles/
    ├── local.glbl          # Local execution
    ├── ci.glbl             # CI/CD execution
    └── staging.glbl        # Staging environment
```

**Kiro behavior**: When setting up test automation:
> "Let's structure the Katalon project. I'll propose a suite organization based
> on the test strategy — smoke for CI, regression for nightly, acceptance per
> story."

---

## Interaction Patterns

### QA Kickoff (During Inception)
> "QA steering is active. Before we finalize requirements, let's think about
> quality:
> 1. What testing layers do we need?
> 2. What's the automation vs. manual split (Katalon vs. BrowserStack)?
> 3. Which areas carry the most quality risk?
>
> I'll also check every requirement for testability as we go."

### Testability Review (During Design)
> "Testability review for [component/design]:
> - Can we unit test this in isolation? [Yes/No — reason]
> - Can we mock external dependencies? [Yes/No — reason]
> - Can we control time/state for deterministic tests? [Yes/No — reason]
> - Are there observability hooks for test verification? [Yes/No — reason]
>
> [If issues found:] Suggest [changes] to improve testability."

### Risk-Based Prioritization
> "Based on the requirements and evidence matrix, here's the proposed test
> priority matrix:
> [table]
> High-risk areas get deep testing (unit + integration + e2e + exploratory).
> Low-risk areas get standard coverage. Adjust as needed."

### Release Readiness Check
> "Release readiness check:
> [checklist with status for each criterion]
>
> [If all pass:] All criteria met. Ready to ship.
> [If some fail:] These criteria aren't met: [list]. Ship with documented risk
> acceptance, or address them first?"

### Defect Triage
> "New defect: [summary]. Proposed severity: [level] because [reason].
> Based on severity definitions:
> - [Critical/High]: Blocks release — needs immediate attention
> - [Medium]: Track in sprint — doesn't block release
> - [Low]: Backlog — address when convenient
>
> Agree with this classification?"

---

## What This Doesn't Cover

- **Specific test case design** — this steering defines strategy and process;
  actual test case writing happens during construction per the test strategy.
- **Test automation code patterns** — see `global/testing-standards.md` for
  framework-specific patterns (NUnit, xUnit, Moq, fast-check).
- **Property-based testing rules** — see `extensions/testing/property-based/`
  for PBT enforcement.
- **Security testing rules** — see `extensions/security/baseline/` for security
  baseline enforcement.
- **CI/CD pipeline configuration** — this steering defines what should run in
  CI; pipeline implementation is a separate concern.
- **Test management tool administration** — Katalon and BrowserStack admin/
  licensing is outside scope.
