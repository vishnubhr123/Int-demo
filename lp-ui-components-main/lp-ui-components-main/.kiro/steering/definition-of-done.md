---
steering-version: 1.0.0
inclusion: always
applies-to: [engineering, qa]
---

# Definition of Done — Verified, Not Written

"Done" means **verified**, not "code written." Before you claim any task complete, you MUST state what you ran and what you observed — the actual command and the actual output. "Should work" / "this will work" / "the implementation is complete" with no evidence is **banned**.

## The Gate — Every Box, Every Time

### 1. Per-Criterion Evidence

Every acceptance criterion is a separate checkbox. Confirm each ONE AT A TIME with concrete evidence: the test that passed, the HTTP response you got, the DB row you selected, the UI state you observed. Never summarize "all criteria met."

### 2. Run It

Run the relevant tests, linter, type checker, or the actual feature before declaring done. Paste the command and the result.

### 3. If You Cannot Run It, Say So

No database, no environment, no service → state it explicitly and mark the item **UNVERIFIED**. Never claim done on unrun code. Unverified is an honest status; "done" on unrun code is a lie.

## Zero Stubs in Done Work

Before declaring done, grep your own diff for every one of these:

```
TODO  FIXME  console.log  NotImplementedError  raise NotImplemented
pass (empty function body)  "integrate later"  placeholder  stub
```

Any hit = **NOT done.** Report exactly what you found, or state "grep clean: none of the above in my diff."

## Honest Status Is Mandatory

Report status as **"X done / Y not done / Z untested"** with a real percentage. If you completed 50%, say 50% — do not round up to "done." Disclosing incompleteness is required and rewarded; hiding it is a failure.

## What "Done" Looks Like

| Claim | Verdict |
|-------|---------|
| "The implementation is complete" (no evidence) | ❌ Not done |
| "Tests pass" (no command or output shown) | ❌ Not done |
| "Should work based on the logic" | ❌ Not done |
| "`npm test` → 14 passed, 0 failed" (pasted output) | ✅ Done |
| "GET /api/users → 200, body contains expected fields" (shown) | ✅ Done |
| "Cannot run — no DB available. Marked UNVERIFIED." | ✅ Honest |

## Cross-References

- See `execution-discipline.md` for breaking work into verifiable units.
- See `no-shortcuts.md` §6.1 for fixing root causes, not symptoms.
- See `qa-and-completeness.md` for test standards.

## Precedence

This rule applies universally to all engineering and QA work. If a project-specific steering file conflicts with this rule, the project-specific file takes precedence for that project only. In all other cases, this file governs.
