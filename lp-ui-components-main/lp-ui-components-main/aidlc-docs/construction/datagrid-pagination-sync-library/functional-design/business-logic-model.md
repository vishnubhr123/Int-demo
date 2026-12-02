# Business Logic Model — Unit 1: `datagrid-pagination-sync-library`

**Created**: 2026-08-03
**Depth**: Minimal
**Owned FRs**: FR-01…FR-09, FR-12

---

## 1. Division of Responsibility (settled by CFD-1 and CFD-2)

The user's answers established a clean ownership split, and it is the organising principle of this design:

| Concern | Owner |
|---|---|
| **What the page size is** | **Consumer** — passes it via `paginationPageSize` or `initialState.pagination.pageSize` |
| **How that page size becomes fetch behavior** | **DataGrid** — derives `cacheBlockSize` and retention from it |
| **Telling the consumer the page size changed** | **DataGrid** — via `onPageSizeChanged` |
| **Persisting the page size** | **Consumer** — in its own state store |

A consequence worth stating plainly: because the page size is consumer-supplied, **`paginationAutoPageSize` is not a
supported source**. Viewport-derived sizing conflicts with "the consumer passes the page size", so the resolver declines
to act in that mode and says so once in development. This also removes the resize-storm risk that CFD-1 was originally
about, and it avoids arbitrary sizes like `pageSize=17` reaching consumer APIs.

---

## 2. Core Logic — A Pure Resolver

Satisfies **NFR-06** (pure, independently testable, no React or grid-instance dependency).

```
resolvePaginationOptions(gridOptions) -> { options, decision }
```

### Decision Table

Evaluated in order; the first matching row wins.

| # | Condition | Action | Reason code |
|---|---|---|---|
| 1 | `rowModelType` is not `'serverSide'` or `'infinite'` (includes `undefined`, which AG Grid defaults to `'clientSide'`) | **Skip** — return input unchanged | `client-side` |
| 2 | `pagination !== true` | **Skip** — return input unchanged | `pagination-off` |
| 3 | `paginationAutoPageSize === true` | **Skip** + one-time dev warning | `auto-page-size` |
| 4 | Otherwise | **Align** — set `cacheBlockSize` and `maxBlocksInCache` | — |

Row 1 delivers FR-08. Row 2 delivers the CFD-3 outcome. Row 3 delivers the CFD-1/CFD-2 outcome. Row 4 delivers
FR-01 and FR-05.

**Note on row 2**: CFD-3 was answered with a principle rather than an option — *"consumer will have server side
pagination and client side pagination across different pages so check based on this."* Combined with CFD-2 ("it is
responsibility of consumer to pass page size"), the behavior follows by derivation: when `pagination` is off there is no
page size for the consumer to pass, so there is nothing to align to and the resolver leaves `cacheBlockSize` untouched.
**This is a derivation, not an explicit choice** — flagged in the completion message for objection.

### Effective Page Size Resolution (row 4)

First value that is a **positive integer**, checked in this order:

| Priority | Source | Notes |
|---|---|---|
| 1 | `gridOptions.paginationPageSize` | AG Grid resolves a concrete value here above `initialState` (verified at `main.cjs.js:53138-53165`) |
| 2 | `initialState.pagination.pageSize` | Shape confirmed at `gridState.d.ts:87-92`. `AuditLogPage.tsx` passes **both** this and priority 1. |
| 3 | `100` | AG Grid's documented `paginationPageSize` default (`gridOptions.d.ts:872`) |

Values that are zero, negative, fractional, `NaN` or non-numeric are **skipped, not corrected** — resolution falls
through to the next priority. This mirrors AG Grid's own `getBlockSize()`, which requires `blockSize > 0` and otherwise
falls back to `100`. It also gives property **P5 (totality)**: the resolver never throws.

### Output of an Align decision

| Option | Value | FR |
|---|---|---|
| `cacheBlockSize` | the effective page size | FR-01 |
| `maxBlocksInCache` | `1` | FR-05 |

Any consumer-supplied value for either option is **overridden**, and each override is recorded in the decision so
FR-12 can report it.

---

## 3. Two Application Paths

### Path A — Grid creation (FR-02)

The resolver runs during render, at the point where `DataGrid.tsx` already destructures grid options:

```tsx
// today
const { defaultColDef: _dcd, ...gridOptionsRest } = gridOptions;

// after
const { defaultColDef: _dcd, ...gridOptionsRest } = gridOptions;
const { options: paginationSyncedOptions, decision } = resolvePaginationOptions(gridOptionsRest);
// ...spread paginationSyncedOptions onto <AgGridReact> instead of gridOptionsRest
```

**This is the fix for D1.** The alignment happens on the first render, before any fetch, so a page size arriving from
persisted state is honoured immediately. It requires no event, no comparison against React state, and no consumer
cooperation — which is precisely why it closes the gap the consumer's `if (newSize !== pageSize)` guard left open.

`maxBlocksInCache` must be set here and nowhere else: it is an `@initial` AG Grid option
(`gridOptions.d.ts:1481`) and cannot be changed after grid creation.

### Path B — Runtime page-size change (FR-03, FR-04)

Driven by `PaginationChangedEvent`, which carries its own intent flags (`events.d.ts:221-232`) so no state comparison is
needed:

```
on paginationChanged(event):
  if event.newPageSize:
      size = api.paginationGetPageSize()
      if size !== lastAppliedBlockSize:
          api.setGridOption('cacheBlockSize', size)     # resets the store, which refetches
          lastAppliedBlockSize = size
      reportPageSizeChanged(size)                        # deduped
  if event.newPage:
      reportPageChanged(api.paginationGetCurrentPage())  # deduped, 0-based
```

**No `refreshServerSide` call is ever issued.** Setting `cacheBlockSize` is registered against `resetRootStore` in AG
Grid's managed property listeners (`main.cjs.js:46219`), so the grid discards its blocks, rebuilds the store with the
new block size, and the row renderer lazily requests the visible page. That is exactly one round of requests, which is
FR-04 and the fix for **D3**.

---

## 4. Callback Semantics

| Aspect | Decision | Source |
|---|---|---|
| `onPageChanged` numbering | **0-based**, matching `paginationGetCurrentPage()` and the sibling `initialState.pagination.page` prop | Q2=A |
| Fires on initial or restored state | **No** — both callbacks report user actions only | Q3=A |
| De-duplication | Both callbacks compare against the last reported value and stay silent when unchanged | Q3=A |
| Baseline capture | `onGridReady` records the initial page size and page index, so a restore is never reported | Q3=A |

**Why de-duplication is required and not optional**: AG Grid dispatches `{ newPageSize: true }` for *any* source that
changes the effective size, including `initialState` (`main.cjs.js:53161-53164`). Without a baseline, a restore looks
identical to a user action. This is the same problem the existing `columnStateSigRef` and `applyingColumnStateRef` refs
in `DataGrid.tsx` already solve for column state — the pattern is reused rather than reinvented.

**Both callbacks may fire from one user action.** When the page size is changed via the selector, AG Grid calls
`goToFirstPage()` if the current page is not already 0 (`main.cjs.js:53144-53148`). So selecting a new size can produce
both an `onPageSizeChanged` and an `onPageChanged(0)`. This is intended: the consumer must persist both, or its stored
page number will point somewhere the user is not — which is the class of bug behind **D4**.

---

## 5. Defect Traceability

| Defect | Fixed by | Mechanism |
|---|---|---|
| **D1** — restored size 20 issues two fetches of 10 | Path A | Block size aligned before the first fetch, independent of any event or guard |
| **D2** — scrolling page 2 refetches loaded rows | Row 4 output | One page equals one block, so `maxBlocksInCache: 1` retains the whole visible page and there is nothing to purge |
| **D3** — size change issues two rounds of requests | Path B | `setGridOption` alone; no `refreshServerSide` |
| **D4** — consumers derive and persist the wrong page | §4 | `onPageChanged` reports the grid's own page index, so consumers stop deriving it from `startRow` |

---

## 6. Testable Properties (PBT-01 — satisfied here)

| ID | Property | Category | Statement |
|---|---|---|---|
| **P1** | Block equals page | Invariant | For any effective page size `n > 0` and any supplied `cacheBlockSize m`, an Align decision yields `cacheBlockSize === n` |
| **P2** | Idempotence | Idempotence | `resolve(resolve(x)).options` deep-equals `resolve(x).options` |
| **P3** | Client-side untouched | Invariant | For any client-side input, `resolve(x).options` deep-equals `x` |
| **P4** | Retention is one page | Invariant | Every Align decision yields `maxBlocksInCache === 1` |
| **P5** | Totality | Invariant | The resolver never throws, for any input — including `{}`, zero, negative, fractional and non-numeric page sizes |

**Generators (PBT-07)**: page sizes from `{5, 10, 20, 25, 50, 100}` plus boundaries `{1, 0, -1, 2.5, NaN, undefined}`;
row model types from the real union `'clientSide' | 'serverSide' | 'infinite'` plus `undefined`; option fixtures
including the both-`paginationPageSize`-and-`initialState` shape `AuditLogPage.tsx` actually passes.

**Example-based companions (PBT-10)**: one pinned regression test per defect — D1 at page size 20, D2 scrolling page 2
at size 50, D3 one round per size change, D4 correct page index reported.
