---
steering-version: 1.0.0
inclusion: always
applies-to: [engineering, product, qa, team-lead, devops]
---

# Personal Steering Guide

> How to add your own personal rules on top of the team steering files already in this project. These team files are managed centrally — don't edit them. Instead, create your own files alongside them.

## What Are Steering Files?

Steering files are simple text files that give Kiro persistent instructions. Instead of repeating yourself every chat session ("keep it short", "follow our naming conventions", "don't suggest spec mode"), you write it once and Kiro remembers it automatically.

Think of them as your personal rulebook that Kiro reads before every conversation.

## Two Levels

| Level | Location | Applies to |
|-------|----------|------------|
| **Global** (personal) | `~/.kiro/steering/` | Every project you open |
| **Workspace** (team) | `.kiro/steering/` in your project | Only that specific project |

**Conflict rule**: If a workspace file and a global file say different things, the workspace file wins.

**Team files** (the ones already in this folder) are managed by your team lead via `setup-project.sh`. Don't edit them directly — your changes will be overwritten on the next update. Add your own files instead.

## Three Inclusion Modes

### 1. Always (Default)

Kiro reads this file in every conversation. No special header needed.

**When to use**: General preferences, communication style, things you always want Kiro to know.

```markdown
- Keep responses under 3 paragraphs unless I ask for more.
- Stay in vibe mode. Don't suggest switching to spec mode.
- When I ask about a Jira ticket, always show the status and assignee.
```

### 2. File Match (Conditional)

Kiro reads this file only when you're working with files that match a pattern.

**When to use**: Rules that only matter for certain file types.

```markdown
---
inclusion: fileMatch
fileMatchPattern: "*.cs"
---

- Always use async for database operations.
- Use PascalCase for public methods, camelCase for private.
```

Common patterns: `*.cs`, `*.tsx`, `*.sql`, `*.md`, `*.yml`, `docker*`

### 3. Manual (On-Demand)

Kiro reads this file only when you type `#filename` in chat.

**When to use**: Detailed reference material you don't need every time — architecture context, sprint goals, project glossary.

```markdown
---
inclusion: manual
---

- Our platform uses microservices. Each service owns its own database.
- All services communicate through a message bus for async events.
```

Load it in chat by typing `#architecture-context` (without the `.md`).

## Examples by Role

### Developers

| Goal | Mode | Example |
|------|------|---------|
| Stop verbose explanations | Always | "Keep responses under 3 paragraphs unless I ask for more." |
| Enforce naming conventions | Always | "Use PascalCase for backend methods, camelCase for frontend." |
| Language-specific rules | File Match (`*.cs`) | "Always use async for database operations." |
| Architecture context | Manual | Full system overview — load with `#architecture` |

### Product / QA

| Goal | Mode | Example |
|------|------|---------|
| Consistent test case format | Always | "When writing test cases, include: precondition, steps, expected result." |
| Bug report structure | Always | "When I describe a bug, ask me for: steps to reproduce, expected vs actual, environment." |
| Acceptance criteria style | Always | "Write acceptance criteria in Given/When/Then format." |
| Sprint context | Manual | Current sprint goals, blockers — load with `#sprint-context` |

### Team Leads / Managers

| Goal | Mode | Example |
|------|------|---------|
| Meeting summary format | Always | "Summarize meetings with: decisions made, action items, owners, deadlines." |
| Status report style | Always | "Status reports should be 3 bullets max: done, in progress, blocked." |
| Team standards reference | Manual | Coding standards, review checklist — load with `#team-standards` |

## How to Set Up

1. **Create your file** — any `.md` file in `~/.kiro/steering/` (personal) or `.kiro/steering/` (project-level).
2. **Write rules as bullet points** — one rule per line, plain language.
3. **Save** — Kiro picks it up immediately on your next chat.

## Tips

- Start small: 3–5 rules in one "always" file, then grow.
- One rule per line, bullet points, keep it scannable.
- Keep each file focused on one topic.
- Don't contradict team workspace rules (workspace always wins).
- Don't put passwords or secrets in steering files (they're plain text).
- Move detailed reference material to Manual inclusion to keep context lean.

## Quick Reference

| I want Kiro to... | Use this mode | Special header? |
|--------------------|---------------|-----------------|
| Always follow my preference | Always | No (default) |
| Apply rules only for certain file types | File Match | Yes |
| Load context only when I ask | Manual | Yes |

## Recommended Starter Rules

Copy this into `~/.kiro/steering/my-preferences.md` as your first personal steering file. It optimizes for token efficiency and response quality:

```markdown
- Default to short answers (under 3 paragraphs). Expand only when I ask.
- Use structured output: bullets, tables, or code blocks. Avoid long prose.
- Skip basic explanations. Assume I know our platform and tech stack.
- When I ask for code, give code first, explanation after (and only if needed).
- Don't repeat context I already provided. Reference it instead.
- If a task has multiple parts, ask which part to start with instead of doing everything at once.
- When output format isn't specified, default to: bullets for lists, tables for comparisons, code blocks for code.
```

These rules reduce token usage by keeping responses focused and preventing Kiro from over-explaining things you already know.

## MCP Usage Note

MCP (Model Context Protocol) tools like AWS, Jira, and BrowserStack add token overhead when enabled — even if unused. The model evaluates tool availability and loads schemas on every turn.

**Rule of thumb**: If your task doesn't need real system data, keep MCP tools disabled. Enable only the tool you need, complete the task, then disable it.

| Scenario | MCP |
|----------|-----|
| Writing code / documentation | OFF |
| Debugging logic | OFF |
| Learning / brainstorming | OFF |
| Investigating live infrastructure | ON (AWS only) |
| Reading/updating Jira tickets | ON (Atlassian only) |
| Checking cross-browser test results | ON (BrowserStack only) |

This is a human workflow decision — steering files can't control MCP state. But being intentional about it saves tokens and speeds up responses.

## Troubleshooting

- **Rule not applied?** Check file is in `~/.kiro/steering/` (personal) or `.kiro/steering/` (workspace), with `.md` extension.
- **File Match not triggering?** Verify your pattern matches the file you're working with.
- **Manual not loading?** Type `#filename` (without `.md`) in your chat message.
- **Workspace rule ignored?** Check for typos in the header (spacing and dashes matter).
- **Too much context loaded?** Move detailed material to Manual; split large "always" files into File Match files.
