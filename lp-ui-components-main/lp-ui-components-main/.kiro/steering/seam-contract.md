---
steering-version: 1.0.0
inclusion: always
applies-to: [engineering]
---

# Seam Contract — Verify The Boundary, Not "I Wrote Both Sides"

Any feature spanning **frontend + backend**, **service + service**, or **code + DB schema** MUST verify the actual contract AT THE SEAM. "I wrote both sides" is not verification — each side passing its own isolated test is exactly how silent breakage ships.

## The Checks — Before Claiming a Cross-Boundary Feature Done

### 1. Paste the Real Response, Confirm the Real Keys

Show the ACTUAL payload the backend produces, and confirm the consumer reads those EXACT keys. A backend returning `total_sales` at top level while the frontend reads `data.kpis.total_sales` is a blank screen that passes both sides' tests.

### 2. New Endpoint → Declare a Typed Response Model with a TYPED Data Field

The contract is enforced by the type system or framework, not hand-shaped in an untyped dictionary that drifts on the next edit. No `Dict[str, Any]`, no `any`, no untyped shapes. Type the nested structure as real sub-models or interfaces.

### 3. New Frontend Hook → Confirm It Reads the Keys the Response Model Actually Emits

Read the backend model, then read the frontend hook. They must agree on field names, nesting, and types.

### 4. Any Query Referencing a Column or Table → Confirm It EXISTS in the Current Schema

Grep the migrations, inspect the schema, or run a describe command. Queries against non-existent columns get swallowed into empty results — the bug looks like "no data" instead of an error.

### 5. Routes Must Match on Both Sides

The frontend's request path must equal a real backend route, character for character. Confirm the string literally.

## Never Swallow Errors on a Primary Data Path

A try/catch that returns `[]` or `{}` on failure turns a broken seam into a **silent empty UI** — the bug looks like "no data" instead of an error anyone notices. Let the primary data path **fail loud**. Catch-and-default is only acceptable for genuinely-optional enrichment (cache misses, notification sends, audit log writes) — never for the data the screen exists to show.

## Common Seam Failures

| Failure Mode | Symptom | Prevention |
|-------------|---------|------------|
| Flat vs nested response shape | Blank UI, no errors | Paste real response, confirm consumer reads correct path |
| Route path mismatch | 404 in production | String-compare frontend path to backend route |
| Missing DB column | Empty results, no error | Verify column exists before shipping query |
| Type mismatch (string vs number) | Silent coercion bugs | Use typed contracts on both sides |
| Renamed field, one side not updated | Undefined values in UI | Check both sides read the same field names |

## Cross-References

- See `definition-of-done.md` for running the feature and seeing the output.
- See `no-shortcuts.md` §6.1 for fixing the backend shape rather than adding a frontend transform.
- See `qa-and-completeness.md` for integration test requirements.

## Precedence

This rule applies universally to all engineering work. If a project-specific steering file conflicts with this rule, the project-specific file takes precedence for that project only. In all other cases, this file governs.
