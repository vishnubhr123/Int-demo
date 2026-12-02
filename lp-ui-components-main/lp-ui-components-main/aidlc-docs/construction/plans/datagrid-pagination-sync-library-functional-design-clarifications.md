# Functional Design Clarifications — Unit 1: `datagrid-pagination-sync-library`

**Created**: 2026-08-03
**Source**: `datagrid-pagination-sync-library-functional-design-plan.md` §3
**Reason**: `functional-design.md` Step 5 requires follow-up questions for any ambiguous answer, and forbids proceeding
until resolved.

---

## Answers settled

| Q | Answer | Taken as |
|---|---|---|
| Q2 | **A** | `onPageChanged` reports **0-based** page indexes, matching AG Grid and the sibling `initialState.pagination.page` prop. Consumers convert to their 1-based API. |
| Q3 | **A** | Neither callback fires for the initial or restored state. User actions only, de-duplicated using the existing `columnStateSigRef` pattern. |

## Answers needing one more turn

| Q | Your answer | What is still open |
|---|---|---|
| Q1 | "X, we should sync page size and page number and we should update consumer about this change." | **When** to sync. The answer settles *that* we sync and notify, but the resize-storm timing is undecided. |
| Q4 | "X, it should work with server and client size pagination" | This reads as a restatement of FR-08 (client-side must keep working), which is already committed. The actual question — what to do when `pagination: false` on a **server-side** model — is unanswered. |

---

## New evidence that reframes Q1

I checked what `paginationAutoPageSize` actually does in the installed AG Grid before writing these follow-ups. Three
findings change the picture:

**1. The page-size selector is hidden in auto mode** (`main.cjs.js:52395`):

```js
return !this.gos.get('paginationAutoPageSize') && this.getPageSizeSelectorOption() !== false;
```

So when `paginationAutoPageSize: true`, the user **cannot choose a page size at all** — the dropdown does not render.

**2. Page size is not persisted in auto mode** (`main.cjs.js:52073`, `52086`):

```js
const pageSize = !gos.get('paginationAutoPageSize') ? pagination.getPageSize() : void 0;
```

The grid omits page size from its saved state, so there is nothing to restore.

**3. Consequence together**: none of your four reported defects can occur in auto mode. D1 needs a *restored* page size;
D2, D3 and D4 all need the user to *select* one. Auto mode removes both preconditions.

**And one consequence of syncing anyway**: the auto-computed page size is derived from viewport height divided by row
height, so it is an arbitrary integer — 17 rows, 23 rows, whatever fits. Aligning `cacheBlockSize` to it means your
**API receives `pageSize=17`**. Every resize that changes the fitted row count also resets the store and refetches.

---

## CFD-1 — Timing of the auto page size sync

You want the sync to happen. The open question is when, given that every resize step changes the computed size.

A) **Debounce, then sync** — wait for resize to settle (proposed 300 ms, matching the existing
   `filterDebounceMs` default in this component), then align `cacheBlockSize` and notify. One refetch per resize
   gesture instead of one per pixel.
B) **Sync immediately on every auto-size change** — simplest code, but dragging a window edge issues a request per
   step, each one resetting the store.
C) **Sync on the mount-time computed size only**, then ignore later resize changes. `cacheBlockSize` stays aligned to
   the size the grid started with.
D) **Reconsider — do not sync in auto mode**, given finding 3 above (none of the reported defects can occur there), and
   emit a dev warning instead.
X) Other (please describe after [Answer]: tag below)

**My recommendation: A.** It honours your instruction to sync and notify, and the debounce is the only thing standing
between a resize gesture and a burst of requests. If the non-round page sizes reaching your API are a problem, D
becomes the better answer — that is your call, not mine, because it depends on what your endpoints accept.

[Answer]: X, it should sync with whatever used pass page siz or immeidately when page size is changed from datagrid.


---

## CFD-2 — Does the mount-time auto size notify the consumer?

This is where Q1 and Q3 meet. In auto mode the grid computes a page size during its first layout. Under **Q3=A** the
initial state is silent; under **Q1** you want the consumer told about auto-size changes. The first computation is both.

A) **Silent at mount, notify on later changes.** Consistent with Q3=A — the first computed size is initial state.
   *(recommended)*
B) **Notify at mount too**, since the consumer cannot know the fitted size any other way and may want to display or log it.
C) Not applicable — I chose CFD-1 = D.
X) Other (please describe after [Answer]: tag below)

**My recommendation: A**, for consistency with the answer you already gave on Q3. B is defensible if you ever want to
show "showing 17 per page" in your own UI.

[Answer]: X, it is responsibility of consumer to ppass page size, and it is responisibiltiy of data-grid to let constumer know if page size is changed


---

## CFD-3 — Q4 restated: `pagination: false` on a server-side model

Q4 was not about client-side versus server-side. To clear that up first: **client-side pagination is already
committed** — FR-08 makes the resolver provably inert for client-side row models, and `cacheBlockSize` has no meaning
there because there is no datasource to fetch blocks from. Nothing in Q4 threatened that.

The actual question is a different configuration: `rowModelType: 'serverSide'` (or `'infinite'`) with
**`pagination: false`** — continuous infinite scrolling, no page controls at all. There are no pages, so there is no
page size to align a block size to. `cacheBlockSize` there is a genuine performance tuning knob: how many rows to
request per scroll fetch.

A) **Leave `cacheBlockSize` alone when `pagination: false`.** The resolver only acts on paginated grids. Matches FR-01
   as written. *(recommended)*
B) **Own `cacheBlockSize` in that case too** — but then the resolver needs a value to use, and there is no page size to
   derive one from. It would have to invent a default, overriding a knob the consumer set deliberately.
X) Other (please describe after [Answer]: tag below)

**My recommendation: A.** With no pages there is nothing to align, and seizing the knob would replace a deliberate
consumer choice with a guess.

[Answer]:X, consumer will have server side pagination and client sde pagination across different pages so check based on this.

---

## Summary

| # | Topic | Recommended |
|---|---|---|
| CFD-1 | Auto page size sync timing | A — debounce 300 ms, then sync and notify |
| CFD-2 | Notify at mount in auto mode | A — silent at mount, consistent with Q3=A |
| CFD-3 | `pagination: false` on server-side | A — leave `cacheBlockSize` alone |

Reply "all recommended" to take all three, or fill the tags. Once these are closed I will generate the four design
artifacts and move to Code Generation for Unit 1.
