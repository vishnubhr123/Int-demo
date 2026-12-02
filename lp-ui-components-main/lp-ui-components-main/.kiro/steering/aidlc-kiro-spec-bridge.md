---
steering-version: 1.3.0
inclusion: manual
---

# AI-DLC → Kiro Spec Bridge (Index)

> Workspace steering: `.kiro/steering/aidlc-kiro-spec-bridge.md`
> Bridges AI-DLC construction artifacts into Kiro's spec-driven task execution

This file is an index. The spec bridge documentation has been split into focused
files for better maintainability and selective loading. Reference the specific
file you need:

## Files

| File | Content |
|------|---------|
| `spec-bridge/spec-bridge-overview.md` | Purpose, what changes vs stays, what you gain, precedence rules |
| `spec-bridge/spec-bridge-handoff.md` | When/how to trigger the handoff, opt-out mechanism |
| `spec-bridge/spec-bridge-spec-creation.md` | Steps 1–6: gathering artifacts, creating spec, populating design/requirements/tasks, validation |
| `spec-bridge/spec-bridge-execution.md` | Task execution flow, progress tracking, audit logging |
| `spec-bridge/spec-bridge-gates.md` | Pre-Construction Gate (Part 4.5) and Pre-Merge Integration Gate (G4.5) |
| `spec-bridge/spec-bridge-multi-unit.md` | Multi-unit coordination, execution order, cross-unit dependencies |
| `spec-bridge/spec-bridge-interaction.md` | Interaction patterns (announcements, prompts) and edge cases |

## Quick Reference

Apply when the conversation mentions: "create spec", "spec bridge", "handoff to spec",
"generate spec from unit", "code generation" — and AI-DLC design stages are complete
for a unit.

## Precedence (summary)

1. Safety and compliance rules always win
2. AI-DLC stage mechanics unchanged for non-code-generation stages
3. Kiro spec task execution replaces AI-DLC's native code-generation-plan.md
4. `aidlc-state.md` = lifecycle tracker; `tasks.md` = task-level progress
5. All workspace steering applies during spec task execution
6. Size thresholds enforced mechanically (see `spec-bridge-gates.md`)
7. G4.5 blocks merge on contract-test failure
8. When trade-offs aren't obvious, ask the user
