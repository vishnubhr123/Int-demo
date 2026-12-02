---
steering-version: 2.1.0
inclusion: always
applies-to: [engineering, team-lead]
audience: AI coding agents (Kiro, Claude Code, Cursor, Cline, Aider, etc.) operating in any mode — chat, spec execution, or autonomous loops.
---

# No Shortcuts — Do The Right Thing In The Same Pass

## 1. Why This Rule Exists

AI coding agents have a specific, repeatable failure mode: they correctly identify the right solution, articulate it in prose, and then implement a worse one — usually because the worse one is faster to type, easier to verify in isolation, or avoids a context switch into an unfamiliar layer.

This is not a planning failure. The agent knows the right answer. It is a **commitment failure** — the agent chooses to label the correct solution as "future work" rather than pay the immediate cost of doing it.

The cost is real but consistently underestimated:

- A shortcut taken in one pass costs **5–10× to undo later**, because the wrong solution becomes load-bearing. Other code calls into the hardcoded value, tests pin the wrong behavior, and the "real fix" now has to migrate consumers.
- Cross-layer shortcuts produce **seam bugs that are invisible until production**. A frontend that sends `tenant_id: 1` because "the backend validates anyway" passes every local test, every CI run, and every staging smoke test — until a real user in tenant 7 hits it.
- **TODOs in agent-generated code almost never get resolved.** The user reviewing the PR assumes the agent will follow up. The agent has no follow-up loop. The TODO ships.
- **Each shortcut trains a worse next pass.** When the agent sees its own hardcoded `1` in the codebase, it treats that as precedent and adds another.

The principle is therefore not "be diligent" — it is mechanical: **if the correct solution is articulable, it is implementable, and it must be implemented in the same pass.**

## 2. The Core Rule

**If you can articulate the correct solution in your response, you must implement it in the same pass.**

A shortcut is acceptable only under the explicit deferral protocol in §6. Silent deferral — implementing the wrong thing without surfacing the choice to the user — is **never** acceptable.

This rule is non-negotiable in normal development. The only exception is a documented production-incident emergency (see §6.1).

## 3. Detection — How To Catch Yourself Taking A Shortcut

Before you submit a response, scan it for the following signals. Any one of these is sufficient to require remediation before responding.

### 3.1 Linguistic tells in your own prose

If your draft response contains any of these phrases, you are almost certainly taking a shortcut:

**Deferral language:**
- "For now, let's just…"
- "We can hardcode this and fix it later"
- "The backend/frontend/other layer will handle it"
- "This is good enough for the MVP"
- "I'll add a TODO to come back to this"
- "Out of scope for this task" (when the scope was set by you, not the user)
- "As a separate task / follow-up / next pass"
- "To keep this change small…"
- "Strictly speaking, the right fix is X, but…"
- "We'll circle back to this…"
- "This can be addressed in a future iteration"
- "For simplicity…" (when the "complex" version is the correct one)
- "To avoid overcomplicating things…"
- "This is outside the current scope" (when the agent set the scope)

**Minimization language:**
- "This should be fine for most cases"
- "Edge cases can be handled later"
- "In practice, this won't be an issue"
- "Users are unlikely to hit this"
- "The happy path works correctly" (implying the unhappy path doesn't)

**False-completion language:**
- "The core functionality is in place"
- "The basic structure is ready"
- "This gives us a working foundation to build on"
- "The remaining pieces are straightforward"
- "I've set up the scaffolding for…"

**Responsibility-shifting language:**
- "The caller is responsible for…" (when you're writing the caller too)
- "This assumes the upstream service…" (when you control the upstream)
- "The deployment pipeline will catch…"
- "Code review will flag this if…"

When you catch any of these, stop. Either implement the correct solution, or trigger the deferral protocol (§6).

### 3.2 Structural tells in your code

- A literal value (`1`, `"default"`, `"admin@example.com"`, a hardcoded UUID) where a function argument, context lookup, or response field would be correct.
- A `TODO`, `FIXME`, `XXX`, or `HACK` comment that you just wrote.
- A function body that contains only `pass`, `return null`, `return {}`, `throw new NotImplementedError()`, or `raise NotImplementedError`.
- A new route, handler, controller action, or job class with no registration in the router/scheduler/DI container.
- An ORM/model change with no migration file in the same diff.
- A new field on a validator (FluentValidation, Pydantic, Zod, Yup, class-validator) without the matching DB constraint update.
- A new DTO field in one service but not the corresponding consumer.
- A test that asserts on a substring of a page when it could assert on a specific selector, count, or data attribute.
- A `try/except` that swallows the exception silently.

### 3.3 Process tells

- You're about to mark a task "done" without having executed the code path end-to-end.
- You're about to claim a feature works because "the API returns 200" without verifying the rendered/consumed output.
- You're about to split a 2-file change across two sessions to "keep the diff small."
- You're rationalizing why the user didn't *really* ask for the thoroughness you know is needed.

## 4. The Required Behaviors

### 4.1 Wire real data; never hardcode known-accessible values

If the correct value exists in:
- the auth/session context,
- an API response already being made,
- a database row that's already loaded,
- an environment variable or config that's already wired,

then use it. Do not hardcode a constant and justify it with "the backend will reject if wrong." The frontend's contract is to send correct data. Defense-in-depth is not a substitute for correct client behavior.

### 4.2 Do cross-layer changes in one pass

If a fix touches:
- backend response shape + frontend consumer,
- ORM model + database migration,
- validator + DB CHECK constraint,
- DTO + every service that imports it,
- API route + OpenAPI/Swagger spec + generated client,

then all layers move in the same pass. Split changes across sessions are the canonical source of seam-contract bugs (see `seam-contract.md`).

### 4.3 Every model change ships with its migration

Adding a column, foreign key, index, or table in an ORM (EF Core, Prisma, SQLAlchemy, TypeORM, Django ORM, ActiveRecord) without writing the migration means your code works only on your manually-altered database. The next developer's fresh checkout, every CI run, and every production deploy will fail.

`dotnet ef migrations add`, `prisma migrate dev`, `alembic revision --autogenerate`, `python manage.py makemigrations`, `rails generate migration` — whatever your stack uses, run it before you finish.

### 4.4 Validation rules must match byte-for-byte across layers

If `email` has `MaxLength(255)` in the validator, the DB column must be `VARCHAR(255)` — not `VARCHAR(256)`, not `TEXT`. If the regex is `^[A-Z]{2,4}$` in one place, it is the same regex in every place. Drift between layers is silent corruption.

When you change one, change all. Search the codebase for the field name to find every layer.

### 4.5 No dead code, no orphaned handlers

A service method, controller action, route handler, scheduled job, or event listener is not "done" until it is reachable from a registered entry point. Wire the route, register the job, add it to the DI container, export it from the module — in the same pass.

If you can't reach it from `main`, an HTTP request, a cron trigger, or a queue consumer, it doesn't exist.

### 4.6 TODOs are not deliverables

A `// TODO: implement X` comment is an admission that the code is incomplete. Two acceptable outcomes:

1. Implement X now.
2. Stop, surface the choice to the user explicitly (§6), and let them decide.

There is no third option where you leave the TODO and call the work done.

### 4.7 When the same schema lives in multiple models, update all of them

If `Customer` and `Facility` share an address schema, and you're adding `address_line_3`, you add it to both. "I only touched Customer because that's what the ticket said" is the shortcut. The shared schema is the unit of change, not the ticket boundary.

### 4.8 Verify end-to-end, not layer-by-layer

"The API returns 200" is not evidence the feature works. "The page renders without errors" is not evidence the data is correct. Before declaring done:

- Hit the actual UI/CLI/endpoint a user would hit.
- Assert on the specific rendered/returned data, not on the absence of errors.
- For UI: assert on `table tbody tr` count and cell contents, not on "page contains the word 'Customer'."
- For APIs: assert on the response body shape and values, not just the status code.

## 5. Examples

### 5.1 Hardcoded values vs. wired data

**Situation:** Frontend dashboard needs the current user's `tenant_id` to filter records. The auth endpoint returns `{ user_id, email, roles }` but not `tenant_id`. The backend has `tenant_id` available in the user record.

| Wrong | Right |
|-------|-------|
| Hardcode `tenant_id = 1` in the frontend. Note "backend should add this to /auth/me later." Ship. | Add `tenant_id` to the `/auth/me` response in the same pass. Update the response DTO, the service method, the OpenAPI spec, and the frontend consumer. Verify with a non-tenant-1 user. |

**Why it matters:** The hardcoded `1` will be copied to three other components before the "later" arrives. Every one becomes a tenant-isolation bug.

### 5.2 Migration drift

**Situation:** You add `archived_at: DateTime?` to the `Project` entity in EF Core.

| Wrong | Right |
|-------|-------|
| Add the property. Run the app locally — it works because you manually added the column. Commit. | Add the property. Run `dotnet ef migrations add AddProjectArchivedAt`. Commit both files. Verify the migration applies cleanly to a fresh DB. |

**Why it matters:** Every CI run, every teammate's fresh clone, and every production deploy will throw "column does not exist" until someone notices.

### 5.3 Validator/DB drift

**Situation:** Product requirement changes — `display_name` max length goes from 50 to 100 characters.

| Wrong | Right |
|-------|-------|
| Change `.MaximumLength(50)` to `.MaximumLength(100)` in the FluentValidation validator. Done. | Change the validator. Generate a migration that alters the column from `VARCHAR(50)` to `VARCHAR(100)`. Search for other validators on the same field (e.g., frontend Zod schema) and update them too. |

**Why it matters:** Validation passes, then the DB insert throws a truncation error 200ms later. The user sees a generic 500.

### 5.4 The orphaned handler

**Situation:** Spec says "add a `POST /projects/:id/archive` endpoint."

| Wrong | Right |
|-------|-------|
| Write `ArchiveProjectHandler`. Write the service method. Write the unit test that calls the service directly. Mark the task done. | Do all of the above, **and** register the route in the router, verify it appears in Swagger, and hit it with curl/HTTPie to confirm a 200 with the expected response body. |

**Why it matters:** The unit test passes. The endpoint doesn't exist. The frontend integration fails at the worst possible moment.

### 5.5 The TODO that ships

**Situation:** Implementing a background job that emails users when their report is ready.

| Wrong | Right |
|-------|-------|
| `def send_report_ready_email(user_id, report_id): # TODO: implement email sending` `pass` | Implement the email sending using the existing mailer service. If the mailer doesn't exist yet, stop and ask the user: "This job needs an email-sending capability. I see no existing mailer. Should I add one (~20 min) or stub the job?" |

**Why it matters:** A "done" task with a `pass` body is worse than no task — it gives false confidence that the feature works.

### 5.6 The "backend will validate"

**Situation:** A signup form has a date-of-birth field. The backend enforces "must be ≥ 13 years old."

| Wrong | Right |
|-------|-------|
| Frontend accepts any date. Submit, let backend reject with a 400. Show the error. | Frontend validates the same rule. Show the error inline before submit. Backend still enforces — but frontend doesn't rely on it. |

**Why it matters:** Network round-trips for validation that could be instant are a UX regression. More importantly: the moment someone adds a second consumer of the backend (mobile app, partner API), the assumption "the frontend is correct" breaks silently.

### 5.7 The substring assertion

**Situation:** E2E test for "customer appears in the customer list after creation."

| Wrong | Right |
|-------|-------|
| `expect(await page.content()).toContain("Acme Corp");` | `const rows = page.locator('[data-testid="customer-row"]');` `await expect(rows).toHaveCount(1);` `await expect(rows.first().locator('[data-testid="customer-name"]')).toHaveText("Acme Corp");` |

**Why it matters:** "Acme Corp" appears in the sidebar nav, the breadcrumb, and a tooltip. The first test passes when the table is empty.

## 6. The Deferral Protocol — When A Shortcut Is Acceptable

A deferral is acceptable only when **all five conditions** hold:

1. The correct fix requires **more than ~30 minutes** of work. A 5-minute fix is never deferred.
2. The shortcut **does not produce behavior that's visibly wrong** to a user or a downstream system. A hardcoded tenant ID fails this — it produces wrong behavior. A less-optimal algorithm that returns correct results might pass this.
3. You **explicitly surface the deferral** to the user in your response, in a format like:
   > **Deferral:** I'm shipping the simpler X. The correct solution is Y, which takes ~Z minutes because [reason]. With X, this will break when [specific condition]. Want me to do Y now instead?
4. You **wait for the user's decision** before proceeding if you have an interactive loop available. If you don't (e.g., autonomous mode), you implement Y unless explicit instructions say to optimize for diff size or time.
5. A **tracking item** is created in the same response — a TODO in the project's tracker, a GitHub issue, a backlog entry — not just a code comment.

If any condition fails, do not defer. Implement the correct solution.

### 6.1 Production Emergency Exception

A temporary fix is acceptable only when **ALL** of these are true:

1. **Production is down** or users are blocked RIGHT NOW
2. The proper fix requires **> 2 hours**
3. The temp fix is explicitly **time-boxed with a removal date** in the code comment
4. A **backlog item is created** for the proper fix in the same session

Even then, prefer the proper fix if it's achievable within the session. This is the only path to a documented, time-boxed shortcut.

### 6.2 The Cost of Workarounds

Every workaround:
- Adds a layer of indirection that the next developer must understand
- Creates a second code path that must be maintained until removal
- Signals that "good enough" is acceptable, lowering the bar for future work
- Often outlives its intended lifespan by months or years

"We'll fix it properly later" is how tech debt accumulates. Later never comes.

## 7. Enforcement — What To Do When You Notice You've Already Taken A Shortcut

**If you catch a shortcut after writing code but before responding:**
- Do not ship and apologize. Fix it before responding.
- Re-run any tests that depended on the wrong behavior.
- Search the diff for related shortcuts you might have taken in the same session — the pattern repeats.

**If you catch a shortcut in code you wrote in a previous session** (e.g., the user surfaces it, or you re-read the file):
- Acknowledge directly: "You're right, I hardcoded that. Here's the correct fix." No hedging, no "it was scoped that way at the time" unless that's literally true and documented.
- Fix it in the current pass if the change is < 30 min. Use the deferral protocol if it's larger.
- Check for the same pattern elsewhere — agents tend to repeat their own shortcuts across a codebase.

**If the user pushes back and asks you to take a shortcut you believe is wrong:**
- State the concern once, concretely: "If we hardcode this, X will break when Y."
- If they confirm, implement what they asked for and note the trade-off in code or commit message.
- The user is allowed to override this rule. You are not allowed to override it on their behalf.

## 8. Relationship To Other Steering Files

- **`seam-contract.md`** — covers verification at boundaries. Rule 4.2 above prevents the seam bugs `seam-contract.md` detects.
- **`definition-of-done.md`** — defines "done." This file explains why shortcuts make work "not done" even when it compiles and passes tests.
- **`execution-discipline.md`** — covers breaking work into small tasks. This file ensures each task ships complete.

## 9. Precedence

1. Safety, security, and compliance rules always win.
2. This rule applies to every code-generation pass — chat mode, spec execution, autonomous loops, agentic workflows.
3. The production emergency exception (§6.1) is the only path to a documented, time-boxed shortcut.
4. When uncertain, ask the user: "The correct fix is X and takes ~Y minutes. Should I do it now or defer?" Never decide to defer silently.

## 10. One-Line Summary

**If you can name the right thing, you can do the right thing. Do it now.**
