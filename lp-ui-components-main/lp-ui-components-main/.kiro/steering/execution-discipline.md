---
steering-version: 1.0.0
inclusion: always
applies-to: [engineering]
---

# Task Decomposition — Work Small, One At A Time

Decompose every multi-step task into the smallest **independently-verifiable** units BEFORE you start. Work them one at a time. Produce verifiable output for each unit before moving to the next.

## The Rule

- **Do NOT attempt a whole feature in one pass and self-grade it complete.** That is the single most common way agents ship broken work.
- Break the work into units that each have their own observable result.
- After each unit, **state its verification before proceeding** (the test that passed, the HTTP response received, the DB row selected).
- If a unit fails, fix it in isolation. Do not push forward and discover it broken at the end — by then you can't tell which step broke.

## Per-Unit Verification

After completing each unit, state its verification before moving on. See [`definition-of-done.md`](./definition-of-done.md) for the full evidence standards. In brief: paste the command and the result, or mark UNVERIFIED if you cannot run it.

## Example

### Wrong — one pass

> "I built the vendor upload feature. It's complete."

No evidence. No decomposition. No verification of individual parts.

### Right — three verified steps

1. **Add the upload endpoint** → verify: POST returns 200, a row lands in the database table.
2. **Wire the frontend trigger** → verify: the click fires the request to the exact backend path (not a 404).
3. **Verify the upload lands and resolves** → verify: rows appear in the expected table with valid foreign keys.

Three pieces of evidence, not one "build vendor uploads" claim.

## Why This Matters (Industry Data)

Even top coding agents fully complete only **~24–34%** of multi-step tasks in a single shot. Decomposition is the documented fix: on one benchmark it took completion from **6/8 to 8/8**. Working small isn't slower — it's the difference between "done" and "done-looking."

## Cross-References

- See `definition-of-done.md` for what counts as evidence.
- Each unit's status rolls up into the overall completion report.

## Precedence

This rule applies universally to all engineering work. If a project-specific steering file conflicts with this rule, the project-specific file takes precedence for that project only. In all other cases, this file governs.
