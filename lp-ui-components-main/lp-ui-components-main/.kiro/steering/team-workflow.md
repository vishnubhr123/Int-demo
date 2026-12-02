---
steering-version: 1.0.0
inclusion: auto
description: Team workflow for multi-developer construction via Kiro specs
---

# Team Workflow — Multi-Developer Construction via Kiro Specs

## When This Applies

This rule applies after the AI-DLC Units Generation stage completes — when units, dependencies, and the build order are defined.

## MANDATORY: Team Mode Decision Point

At the end of Units Generation (after the unit-of-work.md is approved), the workflow MUST ask the user to choose a team mode. This is the earliest point where the decision can be made correctly, because you now know:
- How many units exist
- Which units can parallelize
- The dependency graph between units
- The estimated team size from decomposition

Present the choice using this format:

**Question**: "How do you want to organize the build?"

**Options**:
1. **Single Team** — One agent/developer executes all units sequentially. Simpler, no coordination overhead. Best for solo developers or small projects with few parallelizable units.
2. **Multi-Team** — Multiple agents/developers work in parallel with ownership boundaries, interface contracts, and fallback declarations. Best when 2+ units can run in parallel and you have multiple developers available.

**Recommendation logic**:
- If only 1-2 units exist → recommend Single Team
- If 3+ units exist but no parallelization opportunities → recommend Single Team
- If 3+ units exist with parallelizable paths → recommend Multi-Team
- If the user specified team size > 1 during decomposition → recommend Multi-Team

**Record the decision** in `aidlc-docs/aidlc-state.md` under a `## Team Mode` section:
```markdown
## Team Mode
| Setting | Value | Decided At |
|---------|-------|------------|
| Mode | Single Team / Multi-Team | Units Generation |
| Team Count | N | Units Generation |
```

### If Single Team
- Create one Kiro spec per unit in `.kiro/specs/`
- Continue the CONSTRUCTION phase — one agent executes all specs sequentially
- No `context-extension.md`, no `interface-registry.md`, no team folders needed

### If Multi-Team
- Create one Kiro spec per unit in `.kiro/specs/`
- Additionally, create the multi-team coordination artifacts per `multi-team-coordination.md`:
  - `aidlc-docs/teams/` folder structure with team assignments
  - `context-extension.md` per team (ownership boundaries)
  - `shared/interface-registry.md` (cross-team contracts)
  - `shared/org-constraints.md` (platform-wide blocking rules)
- Present team assignments and interface contracts to the team lead for review before any developer starts

## The Rule

After the team mode decision, create one Kiro spec per unit of work in `.kiro/specs/`. Each spec MUST follow Kiro's spec-driven development structure: Requirements → Design → Tasks.

## Kiro Spec-Driven Development Structure

Kiro specs have three sections that map to the AI-DLC workflow:

| Spec Section | AI-DLC Phase | What It Contains |
|-------------|-------------|-----------------|
| Requirements | INCEPTION artifacts | What the unit must accomplish — references to requirements.md, stories.md, unit-of-work.md |
| Design | CONSTRUCTION design stages | How it should be built — functional design, NFR design, infrastructure design decisions |
| Tasks | CONSTRUCTION code generation | What to implement — code generation steps, tests, verification |

When a developer opens a spec, Kiro walks them through:
1. First, the requirements are loaded from the `#[[file:...]]` references
2. Then, the design section is worked through interactively (Kiro asks questions, generates design artifacts)
3. Finally, the tasks are executed one by one (code generation, tests, verification)

## Mandatory Spec Structure

Each unit gets its own directory under `.kiro/specs/` with three separate files:

```
.kiro/specs/unit-N-name/
  requirements.md    ← What the unit must accomplish
  design.md          ← How it should be built
  tasks.md           ← Implementation steps to execute
```

This follows Kiro's spec-driven development workflow where:
1. **requirements.md** is reviewed first — establishes what needs to be built
2. **design.md** is worked through interactively — Kiro helps the developer resolve design decisions
3. **tasks.md** is executed task by task — code generation, tests, verification

### requirements.md Format

```markdown
# Requirements — Unit N: [Unit Name]

## Overview
[One paragraph describing the unit's scope and story count]

## Functional Requirements

1. FREQ-1: [Requirement statement referencing story IDs] (S-XXX-01, S-XXX-02)
2. FREQ-2: [Next requirement]
...

## Non-Functional Requirements

1. NFREQ-1: [NFR statement]
...

## Dependencies
- [Which units must be complete before this one]

## References
#[[file:aidlc-docs/inception/requirements/requirements.md]]
#[[file:aidlc-docs/inception/user-stories/stories.md]]
#[[file:aidlc-docs/inception/application-design/unit-of-work.md]]
#[[file:aidlc-docs/inception/application-design/unit-of-work-story-map.md]]
```

### design.md Format

```markdown
# Design — Unit N: [Unit Name]

## [Design Topic 1]
[Detailed design for business logic, algorithms, data models, etc.]

## [Design Topic 2]
[More design details — state machines, integration patterns, etc.]

## References
#[[file:aidlc-docs/inception/application-design/application-design.md]]
#[[file:aidlc-docs/inception/application-design/components.md]]
#[[file:.kiro/steering/coding-standards.md]]
[Add relevant steering file references]
```

### tasks.md Format

```markdown
# Tasks — Unit N: [Unit Name]

- [ ] 1. [First implementation task — specific, actionable]
- [ ] 2. [Second implementation task]
...
- [ ] N. [Final task — verification]
```

### Key Rules

1. **Three separate files** in a directory — NOT a single spec file
2. **requirements.md**: Numbered FREQ/NFREQ items with story ID references, `#[[file:...]]` references to INCEPTION artifacts
3. **design.md**: Detailed design sections covering business logic, algorithms, data models, integration patterns. References to application design docs and steering rules. This is where Functional Design, NFR Design, and Infrastructure Design from AI-DLC are captured
4. **tasks.md**: `- [ ]` checkbox format, one task per line, implementation steps only (not design). Include code generation, test writing, and verification tasks
5. **Tasks are single-line**: No multi-line tasks or sub-bullets
6. **Design work stays in design.md**: Do NOT put design decisions in tasks.md
7. **Directory naming**: `unit-N-name` in kebab-case under `.kiro/specs/`

## Single Team Mode

When "Single Team" is selected at the team mode decision point:
- One agent/developer executes all unit specs sequentially
- No multi-team coordination artifacts are created
- No `context-extension.md` or `interface-registry.md` needed
- Specs are still created (one per unit) for structured execution
- If team size is literally 1 (solo developer), the CONSTRUCTION phase can optionally continue in chat mode instead of specs — specs add overhead without parallelization benefit
