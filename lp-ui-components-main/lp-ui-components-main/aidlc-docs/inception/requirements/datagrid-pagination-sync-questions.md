# DataGrid Server-Side Pagination Sync — Requirement Verification Questions

**Stage**: INCEPTION → Requirements Analysis
**Feature**: DataGrid — keep SSRM block size in sync with pagination page size
**Created**: 2026-08-03
**Request Type**: Bug Fix (with an API-surface decision)
**Scope**: `src/components/molecules/DataGrid/` (+ optional consumer cleanup in LP.Invoices)

---

## Diagnosis (please confirm in Question 1)

Both reported defects trace to **one** root cause.

AG Grid's Server-Side Row Model fetches rows in *blocks* of `cacheBlockSize`. Pagination shows *pages* of
`paginationPageSize`. When those two numbers disagree, one page is assembled from several block fetches.

Every consumer today passes them independently:

```tsx
paginationPageSize: pageSize,        // restored from persisted state → can be 20 or 50
cacheBlockSize: DEFAULT_PAGE_SIZE,   // hardcoded 10 — never follows pageSize
maxBlocksInCache: 1,
onPaginationChanged: (event) => {
  const newSize = event.api.paginationGetPageSize();
  if (newSize !== pageSize) {        // ← false when the size was *restored*, not changed
    event.api.setGridOption('cacheBlockSize', newSize);
    event.api.refreshServerSide({ purge: false });
    setPageSize(newSize);
  }
},
```

**Defect 1 — two fetches on return to the page.**
Page size restored to 20, block size still 10. Page 1 needs rows 0–19, so the grid issues two `getRows`
calls: rows 0–9 and rows 10–19. Your backend sees "page 1 size 10" and "page 2 size 10". The
`if (newSize !== pageSize)` guard never fires, because nothing *changed* — 20 was restored, so
`cacheBlockSize` stays 10 for the entire session.

**Defect 2 — refetch while scrolling on page 2.**
Same mismatch, plus `maxBlocksInCache: 1`. Page size 50 with block size 10 means page 2 (rows 50–99) spans
five blocks, but only **one** may be cached. AG Grid keeps the block covering the current viewport and purges
the rest. Scroll to the top of page 2 → the lower block is purged; scroll back down → it is refetched. Repeat
forever.

**Verified against the installed AG Grid types** (`node_modules/ag-grid-community/dist/types/src/entities/gridOptions.d.ts`):
- `cacheBlockSize` has no `@initial` tag → it *can* be updated at runtime.
- `maxBlocksInCache` **is** `@initial` → it cannot be changed after the grid is created.

**Consumers carrying this same wiring** (all five repeat it):
`AuditLogPage.tsx`, `UserManagementPage.tsx`, `RoleManagementPage.tsx`, `ProcessingQueuePanel.tsx`, `InvalidFilesPanel.tsx`.

---

## Question 1
Does the diagnosis above match what you are seeing?

A) Yes — one root cause (`cacheBlockSize` not following `paginationPageSize`), amplified by `maxBlocksInCache: 1`
B) Mostly — but there is an additional symptom not explained above (describe after the tag)
C) No — I believe the cause is different (describe after the tag)
X) Other (please describe after [Answer]: tag below)

[Answer]:X, I dont know the reason but as far as I know, it might be option "A".

---

## Question 2
Where should the fix live?

A) `lp-ui-components` DataGrid only — the wrapper guarantees correctness, consumers keep their current code and stop being able to get it wrong
B) DataGrid **and** remove the now-redundant `cacheBlockSize` / `maxBlocksInCache` / `onPaginationChanged` boilerplate from all five LP.Invoices consumers
C) DataGrid + the audit log page only (verify the fix on one screen first, migrate the rest later)
X) Other (please describe after [Answer]: tag below)

[Answer]: A, I guess it should be here. We need to support server side pagination and client side pagination based on consumer preference. As it will be widely used everywhere, we should fix this in lp-ui-components.

---

## Question 3
How assertive should DataGrid be about `cacheBlockSize` when server-side pagination is on?

A) **Always authoritative** — when `pagination: true` and the row model is `serverSide`/`infinite`, DataGrid forces
   `cacheBlockSize` to equal the effective page size and keeps it synced. A consumer-supplied `cacheBlockSize` is
   ignored (with a one-time `console.warn` in dev). One page = one fetch, always.
B) **Fill the gap only** — DataGrid derives `cacheBlockSize` when the consumer did not supply one, but honours an
   explicit value. (Note: this leaves today's five consumers broken until their code is edited, because they *do*
   supply a value.)
C) **Opt-in prop** — new `syncBlockSizeToPageSize` prop, default `false` now, flipped to `true` in a later major
D) **Opt-out prop** — new `syncBlockSizeToPageSize` prop, default `true`, consumers can disable it
X) Other (please describe after [Answer]: tag below)

[Answer]: A, it should be one page and one fetch only

---

## Question 4
`maxBlocksInCache: 1` is what turns the mismatch into repeated scroll refetches. Once one page equals one block it
is harmless — but it is an `@initial` option, so DataGrid can only influence it at grid creation.

A) When paginated, DataGrid overrides `maxBlocksInCache` to `1` (exactly one page cached — predictable memory, one
   fetch per page navigation, and no partial-page purging)
B) When paginated, DataGrid strips `maxBlocksInCache` entirely (unlimited cache — revisited pages are served from
   memory with **no** refetch, at the cost of holding all visited pages in memory)
C) Leave `maxBlocksInCache` fully to the consumer — fixing the block/page alignment is enough to stop the thrash
X) Other (please describe after [Answer]: tag below)

[Answer]: X, we will not main any caching, we will fetch all the details from API.

---

## Question 5
When the user picks a new page size, the cached blocks are the wrong shape and must be discarded. What should the
data contract be?

A) `refreshServerSide({ purge: true })` — blocks dropped immediately, grid shows the loading state, then renders
   fresh rows for the new size. Safest; one visible reload.
B) `refreshServerSide({ purge: false })` — stale rows stay on screen until the new response lands. Smoother, but
   rows briefly reflect the old page size.
C) Whatever preserves today's behavior per consumer (audit/queues use `purge: false`; user/role management use
   `purge: true`) — make it configurable
X) Other (please describe after [Answer]: tag below)

[Answer]: X, I dont have an answer now.

---

## Question 6
Consumers currently hand-roll `onPaginationChanged` to persist the chosen page size. Should DataGrid expose a
first-class callback so that boilerplate disappears?

A) Yes — add `onPageSizeChanged?: (pageSize: number) => void`, fired only on a genuine page-size change (never on
   page navigation, never on restore). Consumers reduce to `onPageSizeChanged={setPageSize}`.
B) Yes, and also add `onPageChanged?: (page: number) => void` for page navigation, since consumers persist that too
C) No — keep the surface minimal; consumers keep using `gridOptions.onPaginationChanged`
X) Other (please describe after [Answer]: tag below)

[Answer]:

---

## Question 7
Should the same block/page sync apply to the Infinite row model (`rowModelType: 'infinite'`), which has the
identical `cacheBlockSize` semantics?

A) Yes — apply to both `serverSide` and `infinite` whenever `pagination: true`
B) `serverSide` only — that is where the reported defects are; leave `infinite` untouched
X) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question 8
Release framing for `lp-ui-components` (currently `0.1.39`, and `CHANGELOG.md` says PATCH = bug fixes,
MINOR = new backward-compatible props)?

A) PATCH (`0.1.40`) — treat it purely as a bug fix, even if a new optional callback prop comes with it
B) MINOR (`0.2.0`) — the behavior change around `cacheBlockSize`/`maxBlocksInCache` is significant enough to flag
C) Land it under `## [Unreleased]` in the changelog and let the release process assign the version
X) Other (please describe after [Answer]: tag below)

[Answer]: B

---

## Question 9
How should the fix be proven? The defects are about *how many* requests are issued, so the meaningful assertion is
a `getRows` call count.

A) Vitest unit tests in `DataGrid.test.tsx` with a mock `serverSideDatasource`, asserting exactly one `getRows` per
   page for restored sizes (20, 50) and that a size change triggers exactly one refetch
B) Option A plus a Storybook story in `DataGridServerSide.stories.tsx` with a visible request log, so the behavior
   can be checked by hand
C) Option B plus manual verification against the LP.Invoices audit log page with the network tab
X) Other (please describe after [Answer]: tag below)

[Answer]: A, B, C

---

## Question: Security Extensions
Should security extension rules be enforced for this project?

A) Yes — enforce all SECURITY rules as blocking constraints (recommended for production-grade applications)
B) No — skip all SECURITY rules (suitable for PoCs, prototypes, and experimental projects)
X) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## Question: Property-Based Testing Extension
Should property-based testing (PBT) rules be enforced for this project?

A) Yes — enforce all PBT rules as blocking constraints (recommended for projects with business logic, data transformations, serialization, or stateful components)
B) Partial — enforce PBT rules only for pure functions and serialization round-trips (suitable for projects with limited algorithmic complexity)
C) No — skip all PBT rules (suitable for simple CRUD applications, UI-only projects, or thin integration layers with no significant business logic)
X) Other (please describe after [Answer]: tag below)

[Answer]: A

---

## My Recommendation (for reference — your answers govern)

| Q | Recommended | Why |
|---|---|---|
| 1 | A | Both symptoms follow arithmetically from the block/page mismatch; 20/10 = the 2 fetches you described |
| 2 | B | The wrapper should make the bug unreachable, and dead boilerplate in five files will otherwise rot |
| 3 | A | With option B the five existing consumers stay broken, because they all pass an explicit `cacheBlockSize` |
| 4 | A | One page = one block = one cached block is predictable, and it is what the consumers already intended |
| 5 | A | After a size change every cached block is the wrong shape; showing stale rows of a different size is worse than one honest reload |
| 6 | A | It removes the exact hand-rolled guard (`if (newSize !== pageSize)`) that caused defect 1 |
| 7 | A | Identical `cacheBlockSize` semantics; fixing one and not the other invites the same bug back |
| 8 | C | Matches the existing `## [Unreleased]` convention in `CHANGELOG.md` |
| 9 | B | Request-count assertions are the only thing that actually proves the defect is gone; the story makes regressions visible |
