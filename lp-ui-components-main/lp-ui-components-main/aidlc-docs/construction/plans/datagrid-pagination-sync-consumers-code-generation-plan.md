# Code Generation Plan — Unit 2: `datagrid-pagination-sync-consumers`

**Stage**: CONSTRUCTION → Code Generation, Part 1 (Planning)
**Created**: 2026-08-03
**Unit**: `datagrid-pagination-sync-consumers`
**Owned FRs**: FR-10 (consumer cleanup), FR-11 (update consumer tests)
**Repositories**: `LP.Invoices/lp.sharedservice.ui`, `LP.Invoices/LP.Invoice.UI`
**Prerequisite**: Unit 1 complete and linked via yalc (`0.2.0` resolves in both consumers)

---

## 1. Migration Pattern (identical across all five screens)

Every screen follows the same wiring today:

```tsx
gridOptions={{
  …
  cacheBlockSize: DEFAULT_PAGE_SIZE,               // DELETE — now grid-controlled
  maxBlocksInCache: 1,                             // DELETE — now grid-controlled
  onPaginationChanged: (event) => {                // DELETE ENTIRE HANDLER
    const newSize = event.api.paginationGetPageSize();
    if (newSize !== pageSize) {
      event.api.setGridOption('cacheBlockSize', newSize);
      event.api.refreshServerSide({ purge: … });
      setPageSize(newSize);
    }
  },
}}
```

Replace with two new props on `<DataGrid>`:

```tsx
onPageSizeChanged={(size) => setPageSize(size)}
onPageChanged={(page) => setCurrentPage(page + 1)}   // library is 0-based; API/state is 1-based
```

**The `+ 1` in `onPageChanged` is load-bearing.** All five consumers call their APIs with 1-based page numbers, and all persist 1-based pages via `usePageState`. The library reports 0-based (Q2=A). Omitting it means fetching and persisting page 0 instead of page 1.

Additionally, delete the inline page-number derivation from inside each datasource:

```tsx
// DELETE these lines from the datasource's getRows
const page = Math.floor(startRow / blockSize) + 1;
setCurrentPage(page);
```

The `page` variable itself is still needed for the API call — rename the computation or keep it — but the **`setCurrentPage`** call moves out to `onPageChanged`.

---

## 2. Per-File Specifics

### 2a. `AuditLogPage.tsx` (lp.sharedservice.ui)

| Line range | Current | Action |
|---|---|---|
| ~230 | `cacheBlockSize: DEFAULT_PAGE_SIZE,` | DELETE |
| ~231 | `maxBlocksInCache: 1,` | DELETE |
| ~234–240 | `onPaginationChanged: …` block (purge: false) | DELETE |
| datasource `getRows` | `setCurrentPage(page);` | DELETE (page derivation kept for the API call) |
| `<DataGrid>` | no pagination callbacks | ADD `onPageSizeChanged` and `onPageChanged` |

**`totalCount`**: the datasource uses `totalCountRef` for pagination — unchanged by this migration.

### 2b. `UserManagementPage.tsx` (lp.sharedservice.ui)

| Line range | Current | Action |
|---|---|---|
| ~284 | `cacheBlockSize: DEFAULT_PAGE_SIZE,` | DELETE |
| ~285 | `maxBlocksInCache: 1,` | DELETE |
| ~289–295 | `onPaginationChanged: …` (purge: **true**) | DELETE |
| datasource `getRows` | `setCurrentPage(page);` | DELETE |
| `<DataGrid>` | — | ADD `onPageSizeChanged` and `onPageChanged` |

### 2c. `RoleManagementPage.tsx` (lp.sharedservice.ui)

| Line range | Current | Action |
|---|---|---|
| ~302 | `cacheBlockSize: DEFAULT_PAGE_SIZE,` | DELETE |
| ~303 | `maxBlocksInCache: 1,` | DELETE |
| ~307–313 | `onPaginationChanged: …` (purge: **true**) | DELETE |
| datasource `getRows` | `setCurrentPage(page);` | DELETE |
| `<DataGrid>` | — | ADD `onPageSizeChanged` and `onPageChanged` |

### 2d. `ProcessingQueuePanel.tsx` (LP.Invoice.UI)

| Line range | Current | Action |
|---|---|---|
| ~190 | `cacheBlockSize: DEFAULT_PAGE_SIZE,` | DELETE |
| ~191 | `maxBlocksInCache: 1,` | DELETE |
| ~196–201 | `onPaginationChanged: …` (purge: false) | DELETE |
| datasource `getRows` | `setCurrentPage(page);` (via `usePageState`) | DELETE |
| `<DataGrid>` | — | ADD `onPageSizeChanged` and `onPageChanged` |

### 2e. `InvalidFilesPanel.tsx` (LP.Invoice.UI)

| Line range | Current | Action |
|---|---|---|
| ~243 | `cacheBlockSize: DEFAULT_PAGE_SIZE,` | DELETE |
| ~244 | `maxBlocksInCache: 1,` | DELETE |
| ~247–253 | `onPaginationChanged: …` (purge: false, uses `pageSizeRef` instead of closure) | DELETE |
| datasource `getRows` | `setPage(page);` | DELETE |
| `<DataGrid>` | — | ADD `onPageSizeChanged` and `onPageChanged` |

**Note**: `InvalidFilesPanel` uses `pageSizeRef` for its page-size comparison inside the handler, which was the workaround for stale closures. With the handler deleted, `pageSizeRef` can be removed too — **but only if nothing else reads it**. Check before deleting.

---

## 3. Test File Changes

### 3a. `ProcessingQueuePanel.test.tsx`

**Assertions to DELETE (they assert the removed behavior):**

| Line range | Assertion | Action |
|---|---|---|
| ~177–184 | `'should set cacheBlockSize to DEFAULT_PAGE_SIZE'` → asserts `gridOptions.cacheBlockSize === 20` | DELETE |
| ~186–193 | `'should set maxBlocksInCache to 1'` → asserts `gridOptions.maxBlocksInCache === 1` | DELETE |
| ~205–211 | `'should provide onPaginationChanged handler'` → asserts it's defined | DELETE |
| ~736–758 | `'should update cache block size and refresh when page size changes'` → asserts `setGridOption('cacheBlockSize', 50)` and `refreshServerSide({ purge: false })` | **REPLACE** with `onPageSizeChanged` assertion |
| ~760–786 | `'should not refresh when page size has not changed'` → asserts `setGridOption` NOT called | **REPLACE** with "onPageSizeChanged is not called spuriously" — but since that's the library's contract now, a simpler assertion proves the prop is wired |

**Assertions to ADD (proving the new contract):**
- `it('should wire onPageSizeChanged to setPageSize')` — assert the prop is present and points to `setPageSize`
- `it('should wire onPageChanged')` — assert the prop converts 0-based to 1-based and calls `setCurrentPage`

### 3b. `ProcessingQueuePanel.coverage.test.tsx`

| Line range | Assertion | Action |
|---|---|---|
| ~226–241 | `'should update cache block size and refresh when page size changes'` → same assertions | DELETE or REPLACE |
| ~243–260 | `'should not refresh when page size has not changed'` | DELETE |

---

## 4. Generation Steps

### Step 1 — Migrate `AuditLogPage.tsx`
- [ ] DELETE `cacheBlockSize`, `maxBlocksInCache`, `onPaginationChanged`
- [ ] DELETE `setCurrentPage(page)` from the datasource
- [ ] ADD `onPageSizeChanged={(size) => setPageSize(size)}` on `<DataGrid>`
- [ ] ADD `onPageChanged={(page) => setCurrentPage(page + 1)}` on `<DataGrid>`
- [ ] Verify TypeScript compiles

### Step 2 — Migrate `UserManagementPage.tsx`
- [ ] Same pattern as Step 1, adapted to this file's variable names
- [ ] Verify TypeScript compiles

### Step 3 — Migrate `RoleManagementPage.tsx`
- [ ] Same pattern as Step 1
- [ ] Verify TypeScript compiles

### Step 4 — Migrate `ProcessingQueuePanel.tsx`
- [ ] Same pattern as Step 1
- [ ] Check if `pageSizeRef` or similar workarounds are now dead code; delete if unused
- [ ] Verify TypeScript compiles

### Step 5 — Migrate `InvalidFilesPanel.tsx`
- [ ] Same pattern as Step 1
- [ ] DELETE `pageSizeRef` if nothing else reads it after the handler is gone
- [ ] Verify TypeScript compiles

### Step 6 — Update `ProcessingQueuePanel.test.tsx`
- [ ] DELETE the 5 test cases asserting `cacheBlockSize`, `maxBlocksInCache`, `onPaginationChanged`
- [ ] REPLACE the `onPaginationChanged` describe block with assertions on the new props:
  - `onPageSizeChanged` is present and wired to `setPageSize`
  - `onPageChanged` is present and converts to 1-based
- [ ] Verify test suite passes

### Step 7 — Update `ProcessingQueuePanel.coverage.test.tsx`
- [ ] DELETE or REPLACE the 2 assertions on `cacheBlockSize` / `refreshServerSide`
- [ ] Verify test suite passes

### Step 8 — Verify full test suites in both repos
- [ ] Run tests in `lp.sharedservice.ui`
- [ ] Run tests in `LP.Invoice.UI`
- [ ] Confirm no other tests assert on the removed behavior

### Step 9 — Documentation
- [ ] CREATE `aidlc-docs/construction/datagrid-pagination-sync-consumers/code/code-summary.md`
- [ ] Record files modified, tests updated, and the 0-based → 1-based conversion pattern

---

## 5. Scope Summary

| Metric | Value |
|---|---|
| Steps | 9 |
| Files to MODIFY | 7 (5 screens + 2 test files) |
| Files to CREATE | 1 (code summary) |
| Repos touched | 2 (`lp.sharedservice.ui`, `LP.Invoice.UI`) |
| Lines removed (estimated) | ~60 (12 per screen) |
| Lines added (estimated) | ~10 (2 per screen) |
| Net change | Substantial code deletion |

---

## 6. Risk: the `+ 1` conversion

The single highest-risk line in this unit is `setCurrentPage(page + 1)`. If omitted, the consumer persists 0-based
pages into its Redux state, and the next visit restores to the wrong page (one too few). It is easy to miss because
everything else about this migration is deletion.

A test in Step 6 explicitly asserts the conversion, pinning it against regression.
