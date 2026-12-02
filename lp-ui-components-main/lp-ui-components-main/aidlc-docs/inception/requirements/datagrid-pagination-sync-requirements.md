# DataGrid Pagination Block-Size Sync — Requirements

**Stage**: INCEPTION → Requirements Analysis (Step 7)
**Date**: 2026-08-03
**Depth**: Standard
**Feature**: Keep AG Grid's SSRM block size aligned with the effective pagination page size
**Target version**: `0.2.0` (MINOR, per Q8=B)

---

## 1. Intent Analysis

| Attribute | Value |
|---|---|
| **User request** | Changing pagination size fetches default-size pages instead of the selected size; and on page 2 with size 50, scrolling up and down refetches rows already loaded. Reproducible in the audit log listing in LP.Invoices. |
| **Request clarity** | Clear — two concrete defects with reproduction steps |
| **Request type** | Bug Fix |
| **Scope estimate** | Multiple Components — 1 library component + 5 consumer screens across 2 repos |
| **Complexity estimate** | Moderate — AG Grid block/page semantics, cross-repo release sequencing, existing consumer tests assert the removed behavior |

### Defects in scope

| ID | Defect | Reported |
|---|---|---|
| **D1** | Restored page size of 20 issues two `getRows` calls of 10 for page 1 (backend logs "page 1 size 10" and "page 2 size 10") | Yes |
| **D2** | Page size 50 on page 2: scrolling to the top refetches, scrolling back down refetches again | Yes |
| **D3** | Changing page size issues two rounds of requests — the `setGridOption('cacheBlockSize', …)` store reset plus an explicit `refreshServerSide` | No — found during verification |
| **D4** | Consumers derive the page number as `floor(startRow / blockSize) + 1`, which yields the wrong page when a block is smaller than a page, and persists that wrong page | No — found during verification |

---

## 2. Root Cause

`paginationPageSize` (how many rows a page shows) and `cacheBlockSize` (how many rows one fetch returns) are
independent AG Grid options. When they disagree, one page is assembled from several fetches.

Every consumer passes them independently, with the block size hardcoded:

```tsx
paginationPageSize: pageSize,        // restored from persisted state → 10, 20 or 50
cacheBlockSize: DEFAULT_PAGE_SIZE,   // hardcoded 10 — never follows pageSize
maxBlocksInCache: 1,
onPaginationChanged: (event) => {
  const newSize = event.api.paginationGetPageSize();
  if (newSize !== pageSize) {        // false when the size was RESTORED, not changed
    event.api.setGridOption('cacheBlockSize', newSize);
    event.api.refreshServerSide({ purge: false });
    setPageSize(newSize);
  }
},
```

The single correction path is guarded by `newSize !== pageSize`, which compares the grid's size against React state
rather than asking whether the user changed anything. On a restored size the two are equal, so the guard stays
silent and `cacheBlockSize` remains 10 for the whole session.

### Source evidence (verified against installed packages)

| Finding | Location |
|---|---|
| `getBlockSize()` reads `cacheBlockSize` and falls back to `100`; nothing ties it to `paginationPageSize` | `ag-grid-enterprise/dist/package/main.cjs.js:49620` |
| `numberOfBlocksToRetain = Math.max(blocksInViewport.size, maxBlocksInCache ?? 0)` — retention is per **viewport**, not per page, so a multi-block page is partially purged while scrolling | `ag-grid-enterprise/…:48511` |
| `cacheBlockSize` is registered in `addManagedPropertyListeners([…], resetListener)` where `resetListener = resetRootStore.bind(this)` — setting it already discards blocks and reloads | `ag-grid-enterprise/…:46219` |
| `resetRootStore()` destroys the store, rebuilds it (re-reading `cacheBlockSize`), then dispatches `modelUpdated`; the renderer lazily requests only the visible rows | `ag-grid-enterprise/…:46380` |
| `cacheBlockSize` has no `@initial` tag (runtime-updatable); `maxBlocksInCache` **is** `@initial` (creation-time only) | `ag-grid-community/dist/types/src/entities/gridOptions.d.ts:1474-1484` |
| `PaginationChangedEvent` already exposes `newPage: boolean` and `newPageSize?: boolean` | `ag-grid-community/dist/types/src/events.d.ts:221-232` |
| `setPageSize(size, source)` dispatches `{ newPageSize: true }` for **any** source that changes the effective size, including `initialState`; and for source `pageSizeSelector` it calls `goToFirstPage()` when `currentPage !== 0` | `ag-grid-community/…:53138-53165` |
| Default `maxBlocksInCache: -1`, active only when `>= 0` — the default is unlimited retention | `ag-grid-community/…:694` |

---

## 3. Decisions Ledger

| # | Question | Decision |
|---|---|---|
| Q1 | Diagnosis correct? | Confirmed from source, not assumed |
| Q2 | Fix location | `lp-ui-components` is where the sync logic lives |
| Q3 | `cacheBlockSize` authority | DataGrid is authoritative — one page = one fetch, always |
| Q7 | Row models covered | `serverSide` **and** `infinite`, whenever `pagination: true` |
| Q8 | Release framing | MINOR → `0.2.0` |
| Q9 | Verification | Unit tests + Storybook request-log story + manual audit-log check |
| C1 | Retention | Current page only — "only hold current page data" |
| C2 | Refetch on size change | Set `cacheBlockSize` only; no explicit `refreshServerSide` |
| C3 | New callbacks | Both `onPageSizeChanged` **and** `onPageChanged` |
| C4 | Consumer cleanup | All five consumer screens (reaffirmed after test-impact was flagged) |
| C5 | PBT framework | Pinned `fast-check`; properties scoped to the pure resolver |
| C6 | Client-side pagination | Delegated → sync must be provably inert; no API change |
| Ext. | Security Baseline | Enabled, blocking |
| Ext. | Property-Based Testing | Enabled, blocking, full enforcement |

---

## 4. Functional Requirements

### FR-01 — Block size follows the effective page size
When `pagination: true` and `rowModelType` is `serverSide` or `infinite`, DataGrid MUST set `cacheBlockSize` equal to
the effective `paginationPageSize`. A consumer-supplied `cacheBlockSize` MUST be ignored and overridden.
*Serves*: `persona:ui-consumer-developer`, `persona:grid-end-user`
*Addresses*: D1

### FR-02 — Sync applies at grid creation
The alignment MUST be applied when the grid is created, not only when the page size changes. A page size arriving
from persisted state or `initialState` MUST produce an aligned block size on the very first fetch.
*Serves*: `persona:grid-end-user`
*Addresses*: D1 — this is the specific gap the consumer guard left open

### FR-03 — Sync re-applies on runtime page-size change
When the effective page size changes at runtime, DataGrid MUST re-align `cacheBlockSize` before the next fetch.
*Serves*: `persona:grid-end-user`

### FR-04 — Exactly one round of requests per page-size change
DataGrid MUST NOT call `refreshServerSide` after changing `cacheBlockSize`. AG Grid's own store reset performs the
reload; an explicit refresh would duplicate it.
*Serves*: `persona:grid-end-user`, `persona:ui-consumer-developer`
*Addresses*: D3

### FR-05 — Retain the current page only
When paginated, DataGrid MUST configure retention so exactly one page is held in memory: `maxBlocksInCache: 1` in
combination with block == page. Scrolling within a page MUST NOT refetch; navigating away MUST discard the page so
returning to it fetches fresh data.
*Serves*: `persona:grid-end-user`
*Addresses*: D2
*Constraint*: `maxBlocksInCache` is `@initial`, so this MUST be applied at grid creation.

### FR-06 — `onPageSizeChanged` callback
DataGrid MUST expose `onPageSizeChanged?: (pageSize: number) => void`, fired when the effective page size settles on
a new value. It MUST de-duplicate against the last reported value so a restore does not report a value already in
effect. It MUST NOT fire on page navigation.
*Serves*: `persona:ui-consumer-developer`
*Note*: `newPageSize: true` is dispatched for any source including `initialState`, so de-duplication is required —
the existing `columnStateSigRef` pattern in `DataGrid.tsx` is the precedent.

### FR-07 — `onPageChanged` callback
DataGrid MUST expose `onPageChanged?: (page: number) => void`, fired when the user navigates to a different page,
driven by `PaginationChangedEvent.newPage`. This removes the need for consumers to derive the page from
`request.startRow`.
*Serves*: `persona:ui-consumer-developer`
*Addresses*: D4

### FR-08 — Inert for client-side row models
When the row model is client-side, DataGrid MUST NOT set `cacheBlockSize` or `maxBlocksInCache`, and MUST leave
consumer `gridOptions` untouched. Client-side pagination behavior MUST be unchanged.
*Serves*: `persona:ui-consumer-developer`

### FR-09 — Infinite row model parity
FR-01 through FR-05 MUST apply identically when `rowModelType: 'infinite'`.
*Serves*: `persona:ui-consumer-developer`

### FR-10 — Consumer cleanup across five screens
The redundant `cacheBlockSize`, `maxBlocksInCache` and hand-rolled `onPaginationChanged` wiring MUST be removed from
all five consumer screens and replaced with `onPageSizeChanged` / `onPageChanged`:

| Repo | File |
|---|---|
| `lp.sharedservice.ui` | `modules/audit/pages/AuditLogPage.tsx` |
| `lp.sharedservice.ui` | `modules/usermanagement/container/UserManagementPage.tsx` |
| `lp.sharedservice.ui` | `modules/settings/role-management/container/RoleManagementPage.tsx` |
| `LP.Invoice.UI` | `modules/invoiceQueues/queues/processingQueue/ProcessingQueuePanel.tsx` |
| `LP.Invoice.UI` | `modules/invoiceQueues/queues/invalidFiles/InvalidFilesPanel.tsx` |

*Serves*: `persona:ui-consumer-developer`, `persona:grid-end-user`
*Addresses*: D3, D4 in the running applications

### FR-11 — Update consumer tests that assert removed behavior
`ProcessingQueuePanel.test.tsx` and `ProcessingQueuePanel.coverage.test.tsx` assert
`setGridOption('cacheBlockSize', 50)` and `refreshServerSide({ purge: false })`. These MUST be updated to assert the
new contract. `AuditLogPage.test.tsx` was verified to contain no such assertions.
*Serves*: `persona:ui-consumer-developer`

### FR-12 — Developer feedback on overridden configuration
When a consumer-supplied `cacheBlockSize` or `maxBlocksInCache` is overridden, DataGrid SHOULD emit a one-time
development-mode warning naming the option and the value used instead. It MUST NOT warn in production builds.
*Serves*: `persona:ui-consumer-developer`

---

## 5. Non-Functional Requirements

| ID | Requirement |
|---|---|
| **NFR-01** | One page view = one `getRows` call. Verified by call-count assertions for page sizes 10, 20 and 50. |
| **NFR-02** | No regression in existing DataGrid behavior — column state persistence, filters, sorting, side bar, selection. |
| **NFR-03** | New props are optional and additive. The behavior change (block size and retention now grid-controlled) is documented in `CHANGELOG.md` under `0.2.0`. |
| **NFR-04** | Memory bounded to one page of rows regardless of how many pages are visited. |
| **NFR-05** | Full TypeScript typing for new props, exported through the existing `types.ts` surface and the generated `.d.ts` stubs. |
| **NFR-06** | The sync decision MUST be a pure, independently testable function — no dependency on React state or the grid instance. |
| **NFR-07** | Cross-repo sequencing: `0.2.0` published and consumed before FR-10 cleanups land, otherwise the removed wiring leaves `cacheBlockSize` at AG Grid's default of 100. |

---

## 6. Testable Properties (PBT-01, preliminary)

The resolver from NFR-06 is pure, so its properties are:

| Property | Category | Statement |
|---|---|---|
| P1 | Invariant | For any page size `n > 0` and any supplied block size `m`, the resolved block size equals `n` |
| P2 | Idempotence | Resolving twice yields the same result as resolving once |
| P3 | Invariant | For client-side row models, the returned options are structurally equal to the input |
| P4 | Invariant | When paginated, the resolved `maxBlocksInCache` is always `1` |

Generators (PBT-07) must be domain-constrained: page sizes drawn from realistic selector values rather than
unbounded integers, and row model types drawn from the actual union.

**PBT-01 compliance note**: PBT-01 requires these properties to be documented in *Functional Design* artifacts.
Functional Design was provisionally marked SKIP. To satisfy PBT-01, Workflow Planning MUST either include a light
Functional Design stage or formally relocate PBT-01 satisfaction to this document. Flagged for the next stage.

---

## 7. Security Compliance (Security Baseline — enabled, blocking)

| Rule | Status | Rationale |
|---|---|---|
| SECURITY-01 Encryption at rest/transit | N/A | No data store or transport introduced; UI component library |
| SECURITY-02 Network intermediary logging | N/A | No load balancer, gateway or CDN in scope |
| SECURITY-03 Application logging | Compliant | Only a dev-mode `console.warn` (FR-12) carrying option names and numeric sizes — no PII, tokens or secrets |
| SECURITY-04 HTTP security headers | N/A | Library emits no HTTP responses |
| SECURITY-05 Input validation | Compliant | Resolver validates page size is a positive number before use and falls back safely |
| SECURITY-06 Least privilege | N/A | No IAM policies |
| SECURITY-07 Network configuration | N/A | No network resources |
| SECURITY-08 Access control | N/A | No endpoints; row-level authorization stays with the consumer's API |
| SECURITY-09 Hardening | Compliant | No default credentials, no sample apps, no error detail exposure |
| SECURITY-10 Supply chain | **Action required** | `fast-check` MUST be pinned to an exact version (no caret) per C5. Existing lock file is committed. |
| SECURITY-11 Secure design | N/A | No security-critical logic in scope |
| SECURITY-12 Authentication | N/A | No authentication in scope |
| SECURITY-13 Integrity verification | Compliant | No deserialization of untrusted data; no external CDN scripts added |
| SECURITY-14 Alerting/monitoring | N/A | No deployed runtime |
| SECURITY-15 Exception handling | Compliant | Resolver is total — no throwing paths; datasource error handling remains consumer-owned and unchanged |

**No blocking security findings.** SECURITY-10 is an action item carried into Code Generation, not a violation.

---

## 8. PBT Compliance (Property-Based Testing — enabled, blocking, full)

| Rule | Status | Rationale |
|---|---|---|
| PBT-01 Property identification | **Conditional** | Properties identified in §6; must be carried into a Functional Design artifact or PBT-01 formally satisfied here. Resolve in Workflow Planning. |
| PBT-02 Round-trip | N/A | No serialization, encoding or parsing pair in scope |
| PBT-03 Invariant | Planned | P1, P3, P4 |
| PBT-04 Idempotency | Planned | P2 |
| PBT-05 Oracle | N/A | No reference implementation to compare against |
| PBT-06 Stateful | N/A | Resolver is pure; grid state is owned by AG Grid, not by this change |
| PBT-07 Generator quality | Planned | Domain-constrained generators for page sizes and row model types |
| PBT-08 Shrinking/reproducibility | Planned | `fast-check` default shrinking retained; seed logged on failure; runs in CI via `npm test` |
| PBT-09 Framework selection | **Action required** | `fast-check` selected, pinned, added as a dev dependency (C5=B) |
| PBT-10 Complementary testing | Planned | D1 and D2 each get explicit example-based regression tests alongside the property tests |

**One conditional finding: PBT-01.** Not blocking this stage, since properties are documented — but Workflow
Planning must decide where PBT-01 is formally satisfied before Code Generation.

---

## 9. Out of Scope

- `serverSidePagination` / `clientSidePagination` convenience props (C6 option B) — candidate for a separate feature
- Row grouping, master/detail, or pivot interaction with block sizing
- Backend API changes in LP.Invoices — no service or handler is modified
- The `skipCount` / `totalCount` sentinel behavior in `AuditLogService`
- Column state, filter and sort persistence — unchanged by this work

---

## 10. Summary

One root cause explains all four defects: `cacheBlockSize` never follows `paginationPageSize`. Aligning them so one
page equals one fetch fixes D1 and D2; dropping the redundant `refreshServerSide` fixes D3; and exposing
`onPageChanged` removes the faulty page derivation behind D4.

Twelve functional requirements, seven non-functional. The library change is small and centred on a pure resolver
plus its application at grid creation and on page-size change. The larger share of the work is the five consumer
cleanups (FR-10, FR-11) and the cross-repo release sequencing they require (NFR-07).
