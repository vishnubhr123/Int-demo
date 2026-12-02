---
steering-version: 1.0.0
inclusion: always
---

# AI-DLC → Spec Workflow Enforcement

## When This Applies

This rule applies to ALL code generation — whether in chat mode, spec mode, or any agent interaction.

## The Rule

Before generating any application code (not documentation, not config, not steering files), you MUST verify that AI-DLC inception artifacts exist. If they don't exist, warn the user and suggest running AI-DLC first.

### Required Artifacts Check

Before writing code, check for the existence of these files:

1. `aidlc-docs/inception/requirements/requirements.md` — approved requirements
2. `aidlc-docs/inception/user-stories/stories.md` — user stories with acceptance criteria
3. `aidlc-docs/inception/application-design/components.md` — component design
4. `aidlc-docs/inception/application-design/unit-of-work.md` — unit breakdown

### If Artifacts Exist

- Proceed with code generation
- Reference the requirements and design when making implementation decisions
- Follow the unit boundaries defined in `unit-of-work.md`
- Trace generated code back to stories in `stories.md`

### If Artifacts Are Missing

- Do NOT silently generate code without design context
- Warn the user:

> ⚠️ No AI-DLC inception artifacts found. Before generating code, I recommend running AI-DLC inception to establish requirements, stories, and architecture. This ensures code follows your platform standards and has proper design context.
>
> To start: "Using AI-DLC, build [your feature description]"
>
> If this is a simple bug fix, refactor, or config change, you can skip AI-DLC and proceed directly.

- If the user explicitly says to proceed without AI-DLC (bug fix, simple change, refactor), then proceed normally
- If the user is working on a new feature, strongly recommend AI-DLC first

### Exceptions (No AI-DLC Required)

- Bug fixes with clear reproduction steps
- Simple config changes
- Refactoring existing code (no new features)
- Documentation updates
- Steering rule changes
- Infrastructure/CI-CD changes with no new business logic

## Spec Mode Enforcement

When working in spec mode (executing spec tasks), verify:

1. The spec's requirements section references AI-DLC artifacts via `#[[file:...]]` syntax
2. The spec's design section references relevant steering rules
3. If neither exists, warn:

> ⚠️ This spec doesn't reference AI-DLC artifacts or steering rules. For new features, specs should include:
> - `#[[file:aidlc-docs/inception/requirements/requirements.md]]` in requirements
> - `#[[file:.kiro/steering/coding-standards.md]]` in design (and other relevant steering files)

## Team Workflow Reminder

For a pizza team of 4-5:

1. Team lead runs AI-DLC inception in chat mode (~2 hours)
2. Team lead creates one Kiro spec per unit, referencing AI-DLC artifacts
3. Devs execute spec tasks — steering rules auto-apply
4. QA adds test tasks to specs and validates

See `.kiro/steering/aidlc-spec-enforcement.md` for the full enforcement rules.
