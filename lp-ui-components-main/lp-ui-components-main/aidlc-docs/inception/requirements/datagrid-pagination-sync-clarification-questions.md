# DataGrid Pagination Sync — Clarification Questions

**Stage**: INCEPTION → Requirements Analysis (Step 6, contradiction/ambiguity resolution)
**Created**: 2026-08-03
**Source**: `datagrid-pagination-sync-questions.md`

Your answers settled most of it. Four things still need a decision, and I found one new fact in the AG Grid
source that makes your unanswered Q5 answerable.

**Settled and carried forward:**

| Q | Answer | Taken as |
|---|---|---|
| 1 | X → "might be A" | Diagnosis A confirmed — I verified it in the AG Grid source (details below), so this is no longer a guess |
| 2 | A | Fix lives in `lp-ui-components` only |
| 3 | A | DataGrid is authoritative over `cacheBlockSize`: one page = one fetch |
| 7 | A | Applies to both `serverSide` and `infinite` |
| 8 | B | MINOR release → `0.2.0` |
| 9 | A+B+C | Unit tests + Storybook request-log story + manual check on the audit log page |
| Security ext. | A | Enabled, blocking |
| PBT ext. | A | Enabled, blocking, full enforcement |

---

## New evidence (this is what makes C1 and C2 answerable)

I read the AG Grid source rather than relying on the docs. Three findings:

**1. `setGridOption('cacheBlockSize', n)` already refetches by itself.**
In `ag-grid-enterprise/dist/package/main.cjs.js` (~line 46219), `cacheBlockSize` is registered like this:

```js
this.addManagedPropertyListeners(
  ['masterDetail', 'treeData', 'removePivotHeaderRowWhenSingleValueColumn', 'cacheBlockSize'],
  resetListener,          // resetListener = this.resetRootStore.bind(this)
);
```

Changing `cacheBlockSize` resets the root store, which discards all blocks and refetches. So the consumers'
follow-up `refreshServerSide({ purge: false })` is a **second, redundant round of requests** on every page-size
change. That is a third defect, not in your original report.

**2. Retention is computed from the viewport, not the page** (~line 48511):

```js
const numberOfBlocksToRetain = Math.max(blocksInViewport.size, this.storeParams.maxBlocksInCache ?? 0);
```

With five 10-row blocks per 50-row page, only the blocks the viewport currently touches survive. This is defect 2,
exactly — and it confirms that once one page equals one block, the problem disappears.

**3. AG Grid never aligns the two numbers itself** (~line 49620): `getBlockSize()` reads `cacheBlockSize` and
falls back to `100`. Nothing in the grid ties it to `paginationPageSize`. The alignment has to come from our wrapper.

---

## Clarification 1: What "no caching" should mean (resolves Q4)

You answered Q4 with: *"we will not main any caching, we will fetch all the details from API."*

I need to pin this down, because taken literally it would recreate the bug you reported. AG Grid has to hold the
rows it is currently painting — that in-memory page **is** the block. If it held nothing, every scroll would refetch,
which is precisely defect 2.

So the real choice is not "cache or no cache" — it is **how long a page's rows are kept after you navigate away**:

A) **Current page only** — hold exactly the page on screen; discard it the moment you navigate to another page.
   Returning to page 1 refetches from the API (always-fresh data, one request per page view). Scrolling within a
   page never refetches. This is `maxBlocksInCache: 1` with block == page, and I believe it is what you meant.
B) **Keep visited pages for the session** — page 1 stays in memory after you move to page 2, so going back is
   instant with no request. Fresher data requires an explicit refresh. This is unlimited retention (AG Grid's default).
C) **Keep a small window** — e.g. the 3 most recently viewed pages, then discard the oldest.
X) Other (please describe after [Answer]: tag below)

**My recommendation: A.** It matches "we will fetch all the details from API", it gives you one request per page
view, and it keeps memory flat. Audit logs are append-heavy, so refetching on return is a feature, not a cost.

[Answer]: A, only hold current page data.

---

## Clarification 2: Refetch behavior on page-size change (resolves Q5)

You said you had no answer for Q5. Finding 1 above means the question mostly answers itself.

Because setting `cacheBlockSize` already resets the store, the correct implementation is to set it and **stop** —
no explicit `refreshServerSide` at all. Any extra call is a duplicate request.

A) **Set `cacheBlockSize` only, no explicit refresh** — AG Grid's own store reset does the refetch. Exactly one
   round of requests per page-size change.
B) Set it and also call `refreshServerSide({ purge: true })` — belt-and-braces, but issues a second round of
   requests for no benefit
C) Keep the current consumer behavior (`purge: false` after the set) — this is the double-fetch as it exists today
X) Other (please describe after [Answer]: tag below)

**My recommendation: A.** It is strictly fewer requests, and it is what the grid is already designed to do.

[Answer]: A

---

## Clarification 3: The `onPageSizeChanged` callback (Q6 was left blank)

Q6 had no answer, and it decides whether the public API grows. Context: consumers persist the chosen page size,
and today they do it inside a hand-rolled `onPaginationChanged` handler — the same handler whose
`if (newSize !== pageSize)` guard caused defect 1.

A) Add `onPageSizeChanged?: (pageSize: number) => void`, fired only on a genuine size change — never on page
   navigation, never on restore. Consumers reduce to `onPageSizeChanged={setPageSize}`.
B) Add both `onPageSizeChanged` and `onPageChanged?: (page: number) => void`, since consumers persist the current
   page too
C) Add nothing — consumers keep writing their own `gridOptions.onPaginationChanged`
X) Other (please describe after [Answer]: tag below)

**My recommendation: A.** It replaces the exact pattern that broke, and Q8 (MINOR release) already gives room for
a new prop. B is defensible but the page-number persistence in the consumers is not currently broken, so I would
leave it alone.

[Answer]: B

---

## Clarification 4: Q2 and Q9 pull in opposite directions

This is the one genuine contradiction. **Q2 = A** says change `lp-ui-components` only and leave the consumers
untouched. **Q9 = C** says verify the fix by hand on the LP.Invoices audit log page. Those do not fully agree.

With a library-only change, here is what actually happens on the audit log page:

| Scenario | Fixed by library-only change? |
|---|---|
| Defect 1 — restored size 20 fetches 2 blocks of 10 | ✅ Yes. DataGrid overrides `cacheBlockSize` to 20 at startup; the consumer's guard never fires on a restore, so nothing fights it |
| Defect 2 — scrolling on page 2 refetches | ✅ Yes. One page = one block, so there is nothing left to purge |
| Double fetch when the user *picks* a new size | ❌ No. `AuditLogPage.tsx` still runs `setGridOption('cacheBlockSize', newSize)` (store reset → fetch) **and** `refreshServerSide({ purge: false })` (second fetch). That is consumer code, and the library cannot suppress it |

So both defects you reported get fixed, but your manual verification will still show a duplicate request the
moment you change the page size — caused by code in LP.Invoices, not in the grid.

A) **Library only, accept the residual** — ship `0.2.0`, both reported defects fixed; the size-change double fetch
   stays until LP.Invoices is cleaned up separately
B) **Library + audit log page only** — also strip the redundant `cacheBlockSize` / `maxBlocksInCache` /
   `onPaginationChanged` lines from `AuditLogPage.tsx` so your Q9=C manual check is completely clean
C) **Library + all five consumers** — `AuditLogPage`, `UserManagementPage`, `RoleManagementPage`,
   `ProcessingQueuePanel`, `InvalidFilesPanel`. Note this touches the LP.Invoices repo and its existing tests
   (`ProcessingQueuePanel.test.tsx` asserts `setGridOption('cacheBlockSize', 50)` and would need updating)
X) Other (please describe after [Answer]: tag below)

**My recommendation: B.** It honours your instinct to keep the fix in the library, while making the one screen you
named actually verifiable. The other four can follow in their own change once you have seen it work.

[Answer]: C

USER DECISION 2026-08-03, revised A → B → **C**, and reaffirmed as C after the consequences below were flagged
explicitly. My recommendation of B is overridden.

Scope: the library fix in `lp-ui-components`, **plus** removal of the redundant pagination wiring from **all five**
consumers:

| Repo | File | Test files needing updates |
|---|---|---|
| `lp.sharedservice.ui` | `modules/audit/pages/AuditLogPage.tsx` | none (verified: no pagination assertions) |
| `lp.sharedservice.ui` | `modules/usermanagement/container/UserManagementPage.tsx` | to be confirmed |
| `lp.sharedservice.ui` | `modules/settings/role-management/container/RoleManagementPage.tsx` | to be confirmed |
| `LP.Invoice.UI` | `modules/invoiceQueues/queues/processingQueue/ProcessingQueuePanel.tsx` | `ProcessingQueuePanel.test.tsx`, `ProcessingQueuePanel.coverage.test.tsx` — both assert `setGridOption('cacheBlockSize', 50)` and `refreshServerSide({ purge: false })` |
| `LP.Invoice.UI` | `modules/invoiceQueues/queues/invalidFiles/InvalidFilesPanel.tsx` | to be confirmed |

In each file the redundant lines are `cacheBlockSize`, `maxBlocksInCache`, and the hand-rolled `onPaginationChanged`
handler, replaced by `onPageSizeChanged` / `onPageChanged` (per C3=B).

Effect: fully resolves the Q2↔Q9 contradiction. Every paginated screen gets one request per page view and one per
page-size change.

Cross-repo note: reaches outside the `lp-ui-components` workspace into two LP.Invoices UI projects. The library must
be published at `0.2.0` and consumed before the consumer cleanups can land — otherwise stripping the consumer wiring
would leave `cacheBlockSize` at AG Grid's default of 100. Sequencing to be handled in Workflow Planning.

---

## Clarification 5: Property-based testing needs a new dependency (PBT-09)

You enabled the PBT extension with full enforcement, which makes PBT-09 a blocking rule: a PBT framework must be
selected and present in dependencies. `package.json` currently has `vitest ^4.1.8` and `@testing-library/react`
but no PBT framework. `fast-check` is the standard choice for TypeScript + Vitest.

The properties worth testing here are real and small — the resolver is a pure function, so: for any page size and
any consumer-supplied block size, the resolved block size always equals the page size (invariant); resolving twice
changes nothing (idempotence); and for client-side row models the options come back untouched.

SECURITY-10 (also enabled) requires exact version pinning, so it would be added as `"fast-check": "4.3.0"` with no
caret.

A) Add `fast-check` as a pinned dev dependency and write the property tests
B) Add it, but scope PBT to the pure resolver function only (no property tests through the React component)
C) Do not add a dependency — mark PBT-09 as a documented exception in `aidlc-state.md` and rely on example-based
   tests only (this is a deliberate override of a rule you just enabled as blocking)
X) Other (please describe after [Answer]: tag below)

**My recommendation: B.** The resolver is where the properties live; property-testing the React wrapper would add
harness complexity without finding more bugs. It satisfies PBT-09 and keeps PBT-10's example-based tests as the
primary coverage for the two reported defects.

[Answer]: B

---

## Clarification 6: Scope of "client-side pagination" (from your Q2 note)

Alongside Q2 you wrote: *"We need to support server side pagination and client side pagination based on consumer
preference."* I want to be sure I do not under- or over-build here.

For context, DataGrid already supports client-side pagination today — a consumer passes `rowData` with
`pagination: true` and AG Grid paginates in memory. Nothing about it is broken, and `cacheBlockSize` does not
apply to it at all.

A) **Nothing new needed** — just guarantee the block-size sync is inert for client-side row models, and confirm it
   with a test. No API change.
B) **Add a documented convenience** — a `serverSidePagination` / `clientSidePagination` prop that bundles the
   correct AG Grid options for each mode, so consumers stop assembling `gridOptions` by hand
C) **Client-side pagination has a defect too** — describe what you are seeing and I will treat it as a third defect
X) Other (please describe after [Answer]: tag below)

**My recommendation: A** for this change. If B appeals to you, I would rather do it as its own feature than fold an
API-design exercise into a bug fix — the two have very different risk profiles.

[Answer]: DO what is best.

---

## Summary of recommendations

| # | Topic | Recommended |
|---|---|---|
| C1 | What "no caching" means | A — current page only, discard on navigation |
| C2 | Refetch on size change | A — set `cacheBlockSize` only; the store reset refetches |
| C3 | New callback | A — `onPageSizeChanged` only |
| C4 | Q2 vs Q9 conflict | B — library + audit log page |
| C5 | PBT framework | B — pinned `fast-check`, properties on the resolver |
| C6 | Client-side pagination | A — verify it stays inert, no API change |

---

## Status — 2026-08-03

| # | Status | Decision |
|---|--------|----------|
| C1 | ✅ Answered | **A** — "only hold current page data". `maxBlocksInCache: 1` with block == page |
| C2 | ✅ Answered | **A** — set `cacheBlockSize` only, no explicit `refreshServerSide` |
| C3 | ✅ Answered | **B** — add both `onPageSizeChanged` and `onPageChanged` |
| C4 | ✅ Answered | **C** — library + **all five** consumers (revised A → B → C, reaffirmed after consequences flagged) |
| C5 | ✅ Answered | **B** — pinned `fast-check`, properties scoped to the pure resolver |
| C6 | ✅ Answered | **A** — "DO what is best" → delegated; A selected (sync inert for client-side, no API change) |

**ALL CLARIFICATIONS RESOLVED.** Step 6 gate passed 2026-08-03. Proceeding to Step 7 (generate `requirements.md`).

Note on C6: the user's answer "DO what is best." is an explicit delegation, so option **A** was selected — keep the
change a bug fix and prove the sync is inert for client-side row models with a test, rather than folding the
`serverSidePagination` / `clientSidePagination` API-design exercise (option B) into a defect fix. Option B remains a
sensible candidate for its own future AI-DLC feature.
