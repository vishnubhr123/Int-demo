# Functional Design Plan — Unit 1: `datagrid-pagination-sync-library`

**Stage**: CONSTRUCTION → Functional Design (Unit 1)
**Created**: 2026-08-03
**Depth**: Minimal
**Unit**: `datagrid-pagination-sync-library` — owns FR-01…FR-09, FR-12
**Compliance duties**: closes **PBT-01** (properties documented in a Functional Design artifact); hosts the relocated
**PBT-09** (framework selection, moved here because NFR Requirements is SKIP)

---

## 1. Unit Context (Step 1)

Read from `application-design/datagrid-pagination-sync-unit-of-work.md` and
`application-design/datagrid-pagination-sync-fr-map.md`.

**Responsibility**: own the decision about how AG Grid fetches paginated server-side data, so no consumer has to.

**Boundary**: everything inside `src/components/molecules/DataGrid/`. No consumer files, no backend, no persistence.

---

## 2. Design Sketch (for context before the questions)

The core is a **pure function** — this satisfies NFR-06 and makes the properties in §4 testable without React or a
grid instance.

```
resolvePaginationOptions(gridOptions) -> gridOptions'
```

It runs in `DataGrid.tsx` at the point where `gridOptions` is already being destructured:

```tsx
// existing code today
const { defaultColDef: _dcd, ...gridOptionsRest } = gridOptions;
```

The resolver transforms `gridOptionsRest` before it is spread onto `<AgGridReact>`. That placement gives FR-02 (applies
at grid creation) for free, because it happens on the very first render — which is the exact gap the consumer's
`if (newSize !== pageSize)` guard left open.

### Effective page size precedence

Verified against the installed AG Grid source (`main.cjs.js:53138-53165`) and types (`gridOptions.d.ts:869-890`):

| Priority | Source | Known at creation? |
|---|---|---|
| 1 | `paginationAutoPageSize: true` — computed from viewport height | **No** — runtime only |
| 2 | Page size panel param (`PageSizePanelParams.paginationPageSize`) | No — runtime only |
| 3 | `gridOptions.paginationPageSize` | Yes |
| 4 | `initialState.pagination.pageSize` | Yes |
| 5 | AG Grid default of `100` | Yes |

Priorities 3 and 4 both matter in practice: `AuditLogPage.tsx` passes **both**, and AG Grid resolves a concrete
`paginationPageSize` above `initialState`. Priorities 1 and 2 cannot be resolved statically, which is what Q1 is about.

### Runtime sync

`PaginationChangedEvent` carries `newPageSize` and `newPage` flags, so the runtime path reads intent from the event
rather than comparing against React state. Setting `cacheBlockSize` triggers AG Grid's own `resetRootStore`, so no
explicit `refreshServerSide` is issued (FR-04, per C2=A).

---

## 3. Questions (Step 3)

Four questions. Each one, if guessed wrong, produces a real bug rather than a stylistic difference.

### Q1 — `paginationAutoPageSize`
When `paginationAutoPageSize: true`, AG Grid recomputes the page size from viewport height — so it changes on **every
window resize**. Since changing `cacheBlockSize` resets the store and refetches, naively syncing would fire a request
on every resize step. No current consumer uses this option, but the library is public API.

A) **Sync, but only after the resize settles** — debounce the auto-calculated size before re-aligning
B) **Do not sync when `paginationAutoPageSize` is true** — leave `cacheBlockSize` to the consumer and emit a dev
   warning explaining why *(recommended)*
C) **Sync immediately on every change** — simplest, but a resize storm becomes a request storm
D) **Refuse the combination** — dev-mode error telling the consumer to pick one
X) Other (please describe after [Answer]: tag below)

**Recommendation: B.** Nobody uses it today, immediate syncing is actively harmful, and debouncing adds timing
complexity to a bug fix. A warning documents the gap honestly instead of half-solving it.

[Answer]: X, we should sync page size and page number and we should update consumer about this change.

---

### Q2 — Page numbering in `onPageChanged`
AG Grid is **0-based** (`paginationGetCurrentPage()`, `initialState.pagination.page`). Your consumers are **1-based** —
`AuditLogPage.tsx` computes `page = Math.floor(startRow / blockSize) + 1` and sends that to the API, then restores with
`page: currentPage > 1 ? currentPage - 1 : 0`, converting back. An off-by-one here silently fetches the wrong page.

A) **0-based**, matching AG Grid exactly. Consumers convert. *(recommended)*
B) **1-based**, matching your API and persisted state. Consumers use it directly, but it disagrees with
   `initialState.pagination.page` in the same component's props.
C) Pass an object carrying both, e.g. `{ page, pageIndex }`
X) Other (please describe after [Answer]: tag below)

**Recommendation: A.** A wrapper that silently re-bases a number its own sibling prop treats differently is a trap.
0-based keeps one convention across the whole DataGrid surface, and the conversion stays visible in consumer code where
the API contract lives.

[Answer]: A

---

### Q3 — Do the callbacks fire on initial mount?
On first render, AG Grid dispatches `newPageSize: true` when `initialState` sets a size different from the current one
— so a restore looks like a change unless suppressed.

A) **Neither callback fires for the initial/restored state.** They report user actions only. *(recommended)*
B) Both fire once on mount with the initial values, so consumers can confirm what was applied
C) `onPageChanged` fires on mount, `onPageSizeChanged` does not
X) Other (please describe after [Answer]: tag below)

**Recommendation: A.** Consumers wire these straight to persistence. Firing on restore means writing back a value that
was just read — harmless but noisy, and it is exactly the "own restore echoed back" problem the existing
`columnStateSigRef` de-duplication in `DataGrid.tsx` was written to prevent. Same pattern, applied to pagination.

[Answer]: A

---

### Q4 — Scope when `pagination` is false
FR-01 scopes the sync to `pagination: true`. With a server-side row model and pagination **off** (infinite scrolling),
`cacheBlockSize` is a legitimate independent tuning knob — there are no pages to align to.

A) **Only sync when `pagination: true`.** Leave `cacheBlockSize` untouched otherwise. *(recommended)*
B) Always own `cacheBlockSize` whenever the row model is server-side or infinite
X) Other (please describe after [Answer]: tag below)

**Recommendation: A.** Matches FR-01 as written, and avoids seizing a knob that has a genuine purpose when there is no
page size to align with.

[Answer]: X, it should work with server and client size pagination

---

## 4. Testable Properties — closes PBT-01

The resolver is pure and total, so its properties are checkable directly. Categories per PBT-01's taxonomy.

| ID | Property | Category | Statement |
|---|---|---|---|
| **P1** | Block size equals page size | Invariant | For any effective page size `n > 0` and any consumer-supplied `cacheBlockSize m`, the resolved `cacheBlockSize` equals `n` |
| **P2** | Resolution is idempotent | Idempotence | `resolve(resolve(x))` deep-equals `resolve(x)` for all valid inputs |
| **P3** | Client-side untouched | Invariant | For any client-side row model input, the returned options deep-equal the input |
| **P4** | Retention is exactly one page | Invariant | When paginated with a server-side or infinite model, resolved `maxBlocksInCache` is always `1` |
| **P5** | Totality | Invariant | The resolver never throws, for any input including empty objects, zero, negative and non-integer page sizes |

**Generator quality (PBT-07)**: domain-constrained generators, not raw primitives.
- Page sizes drawn from realistic selector values `{5, 10, 20, 25, 50, 100}` plus boundary cases `{1, 0, -1, 2.5, undefined}`
- Row model types drawn from the actual union `'clientSide' | 'serverSide' | 'infinite'`
- `gridOptions` fixtures assembled from realistic shapes including the both-`paginationPageSize`-and-`initialState`
  case that `AuditLogPage.tsx` actually passes

**Complementary example-based tests (PBT-10)**: each reported defect gets its own pinned regression test — D1 at page
size 20, D2 scrolling on page 2 at size 50, D3 one round per size change, D4 correct page number reported. Property
tests cover the general rules; these pin the specific reported scenarios.

**Shrinking and reproducibility (PBT-08)**: `fast-check` default shrinking left enabled; seed logged on failure; runs
inside the existing `npm test` (`vitest --run`) so CI picks it up with no new pipeline.

---

## 5. Technology Decision — hosts relocated PBT-09

| Decision | Value | Rationale |
|---|---|---|
| PBT framework | **`fast-check`** | PBT-09's recommended choice for TypeScript; integrates with the installed Vitest 4 |
| Version pinning | **exact, no caret** | SECURITY-10 requires exact versions. Current `package.json` uses carets for dev deps, so this is a deliberate local exception documented here. |
| Dependency type | `devDependencies` | Test-only; must not reach the published bundle |
| Scope of property tests | The pure resolver only (C5=B) | Property-testing through the React component would add harness complexity without finding more bugs |

**Recorded relocation**: PBT-09 normally lands in the NFR Requirements stage, which the approved execution plan marks
SKIP. Documented here so the rule has a home rather than being silently dropped.

---

## 6. Artifact Generation Steps (Step 6, execute after answers)

- [ ] `construction/datagrid-pagination-sync-library/functional-design/business-logic-model.md` — resolver contract,
      precedence table, creation-time vs runtime paths, callback semantics
- [ ] `construction/datagrid-pagination-sync-library/functional-design/business-rules.md` — FR-to-rule mapping,
      override precedence, dev-warning conditions
- [ ] `construction/datagrid-pagination-sync-library/functional-design/domain-entities.md` — the option and event shapes
      the resolver reads and writes
- [ ] `construction/datagrid-pagination-sync-library/functional-design/frontend-components.md` — DataGrid prop surface
      changes, integration point in `DataGrid.tsx`, state and ref additions
- [ ] Carry the §4 property table into the artifacts so PBT-01 is satisfied by a Functional Design artifact
- [ ] Update `aidlc-state.md`

**Note on `domain-entities.md`**: this unit has no business domain — no entities, no persistence, no workflows. The
artifact will describe the AG Grid option and event shapes the resolver operates on, which is the closest honest
equivalent. Recorded rather than fabricating a domain model for a grid configuration fix.
