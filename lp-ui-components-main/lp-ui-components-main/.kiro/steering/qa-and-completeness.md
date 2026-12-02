---
steering-version: 1.0.0
inclusion: always
applies-to: [engineering, qa]
---

# QA & Completeness — Mandatory Standards

These rules are derived from repeated corrections across multiple projects. They are non-negotiable.

---

## 1. Tests Must Not Skip

**Every test must seed its own data and clean up after itself.**

- No test may depend on pre-existing seed data or another test's side effects.
- No skipping tests for missing data — if data is needed, the test creates it.
- Tests must pass on repeated runs (idempotent).
- Use setup/teardown patterns to clean up seeded data even when assertions fail.

```
# ✅ Correct — self-seeding with cleanup
def test_sign_document():
    doc = create_test_document(status="SENT")
    try:
        result = sign_document(doc.id)
        assert result.status == "SIGNED"
    finally:
        cleanup(doc.id)

# ❌ Wrong — depends on pre-existing data
def test_sign_document():
    pending = get_pending_documents()
    if not pending:
        skip("No documents available")  # THIS IS FORBIDDEN
```

---

## 2. Three-Layer Test Coverage Required

Every feature must have tests at all three layers:

| Layer | What It Verifies | Assertion Style |
|-------|-----------------|-----------------|
| **Property / Invariant** | Correctness holds under randomized or varied inputs | Isolation guarantees, role gating, state machine validity |
| **Integration / Service** | Service methods produce correct state changes | Direct verification of written data |
| **End-to-End / HTTP** | Full request flow works correctly | Status codes + response shapes + side effects |

No layer may be omitted. If a feature has write endpoints, all three layers must cover the write path.

---

## 3. Every Button Must Work

Before declaring frontend work complete:

- Every navigation call must point to a registered route.
- Every click handler must call a real function (no empty handlers).
- Every mutation (create/update/delete) must show success feedback on success and error feedback on failure.
- Every destructive action (delete, archive, revoke, void) must use a confirmation dialog.
- Every link in navigation must resolve to an existing route.
- The build must pass with zero errors.
- The test suite must pass with zero failures.

---

## 4. Fail Loud on Schema Errors

**Programming errors (missing column, bad query syntax, type mismatch) must NEVER be swallowed.**

Every catch block in a data-fetching path must distinguish between:

- **Schema/programming errors** → re-raise immediately (these indicate bugs)
- **Transient/operational errors** → handle normally (retry, fallback, log)

Acceptable to swallow: cache misses, notification sends, audit log writes, background refresh failures.

NOT acceptable to swallow: any query that returns data to the user, any write in the main transaction path.

---

## 5. No Dead Links, No Dead Buttons

- If a route doesn't exist yet, don't render a link to it. Hide the element or point to the parent page.
- If a button has no handler, don't render it. Use conditional rendering.
- "Coming soon" placeholders are forbidden — either build it or don't show it.
- Every navigation target in the codebase must have a matching route definition.

---

## 6. DB Must Be Updated Where Expected

When a user action triggers a write:

- The endpoint must actually write to the database (not just return success).
- The test must verify the database state changed (query after the action).
- Timestamps (`created_at`, `updated_at`, action-specific timestamps) must be set.
- If the system has audit logging, audit rows must be written for every successful mutation.

```
# ✅ Correct — verify DB state
result = service.confirm_upload(upload_id)
row = db.query("SELECT confirmed_at FROM uploads WHERE id = ?", upload_id)
assert row.confirmed_at is not None  # Actually written

# ❌ Wrong — only check the response
result = service.confirm_upload(upload_id)
assert result["confirmed_at"] is not None  # Could be fabricated
```

---

## 7. Code Review Before Declaring Done

After implementing any feature, perform a self-review before presenting it as complete. For the evidence standard (paste commands, mark UNVERIFIED if you can't run), see `definition-of-done.md`.

**Backend checklist:**
- [ ] Rate limiting on new endpoints (where applicable)
- [ ] Tenant/scope enforcement (no unscoped queries)
- [ ] Audit logging on write operations
- [ ] No string interpolation of user input into queries
- [ ] Schema changes applied to both migration and schema definition

**Frontend checklist:**
- [ ] Every navigation target exists in route definitions
- [ ] Every mutation has success + error feedback
- [ ] Every destructive action has confirmation dialog
- [ ] No debug logging left in production code
- [ ] Loading, empty, and error states all handled

**Integration checklist:**
- [ ] Backend endpoint returns the shape the frontend expects
- [ ] Frontend reads the keys the backend actually emits
- [ ] New columns/tables exist in the live schema (migration applied)

---

## Do / Don't

| Do | Don't |
|----|-------|
| Seed test data within each test | Depend on pre-existing data |
| Test at all three layers (property, integration, E2E) | Only test the happy path at one layer |
| Verify DB state changed after writes | Only check the API response |
| Fail loud on schema/programming errors | Swallow errors into empty results |
| Hide UI elements that have no backing implementation | Show "coming soon" placeholders |
| Confirm destructive actions with a dialog | Execute destructive actions on single click |
| Handle loading, empty, and error states | Show blank screens on failure |
| Run the full build + test suite before declaring done | Declare done without running anything |

---

## Precedence

This rule applies universally to all engineering and QA work. If a project-specific steering file conflicts with this rule, the project-specific file takes precedence for that project only. In all other cases, this file governs.
