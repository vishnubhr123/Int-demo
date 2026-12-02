# Frontend Components — Unit 1: `datagrid-pagination-sync-library`

**Created**: 2026-08-03

---

## 1. Component Hierarchy

No new components. One new non-component module, and edits to one existing component.

```
src/components/molecules/DataGrid/
├── paginationSync.ts        NEW — pure resolver, no React import
├── DataGrid.tsx             MODIFIED — applies the resolver, adds two callbacks
├── types.ts                 MODIFIED — two new optional props
├── index.ts                 MODIFIED — export the new types if part of the public surface
├── DataGrid.test.tsx        MODIFIED — example-based tests for D1..D4
├── paginationSync.test.ts   NEW — property tests (P1..P5) plus unit tests
└── DataGridServerSide.stories.tsx   MODIFIED — request-log story
```

`paginationSync.ts` deliberately imports nothing from React. That is what makes properties P1–P5 testable without a
DOM, a grid instance or an async harness.

---

## 2. New Props

Added to `DataGridProps<TData>` in `types.ts`. Both optional, so **BR-29** holds and existing consumers compile
unchanged.

```ts
/**
 * Called when the user changes the page size.
 *
 * Does not fire for the initial or restored page size — only for a genuine user change.
 * When a size change also resets to the first page, `onPageChanged` fires as well.
 *
 * @since 0.2.0
 */
onPageSizeChanged?: (pageSize: number) => void;

/**
 * Called when the user navigates to a different page.
 *
 * The index is **0-based**, matching AG Grid's `paginationGetCurrentPage()` and
 * `initialState.pagination.page`. Does not fire for the initial or restored page.
 *
 * @since 0.2.0
 */
onPageChanged?: (page: number) => void;
```

JSDoc mirrors the existing conventions in `types.ts` — `@since` tags and a note on when a callback does *not* fire, as
`onColumnStateChanged` already documents.

---

## 3. Integration Point in `DataGrid.tsx`

### 3.1 Options transformation

The existing destructure becomes the hook point:

```tsx
// before
const { defaultColDef: _dcd, ...gridOptionsRest } = gridOptions;

// after
const { defaultColDef: _dcd, ...gridOptionsRest } = gridOptions;
const { options: syncedGridOptions, decision: paginationDecision } = useMemo(
  () => resolvePaginationOptions(gridOptionsRest),
  [gridOptionsRest],
);
```

`syncedGridOptions` is then spread onto `<AgGridReact>` in place of `gridOptionsRest`.

**Memo dependency caveat for Code Generation**: `gridOptionsRest` is a fresh object on every render, because consumers
pass `gridOptions` as an inline literal. The `useMemo` therefore recomputes each render. That is acceptable — the
resolver is pure and cheap — but it must not be relied on for referential stability. If a stable reference proves
necessary, memoise on the extracted primitive fields (`rowModelType`, `pagination`, `paginationAutoPageSize`,
`paginationPageSize`, `initialState?.pagination?.pageSize`) rather than the object identity. This mirrors the existing
`sideBarConfig` memo in this file, which was deliberately keyed on contents rather than identity for the same reason.

### 3.2 Pagination event handler

```tsx
const handlePaginationChanged = useCallback((event: PaginationChangedEvent<TData>) => {
  // 1. runtime re-align (FR-03, FR-04)
  // 2. report page size change if newPageSize and changed (BR-19)
  // 3. report page change if newPage and changed (BR-20)
  // 4. always forward to a consumer-supplied gridOptions.onPaginationChanged (BR-30)
}, [...]);
```

### 3.3 The composition hazard — highest risk in this unit

`DataGrid.tsx` places its explicit handler props **before** `{...gridOptionsRest}`:

```tsx
onFilterChanged={onFilterChanged ? handleFilterChanged : undefined}
...
{...gridOptionsRest}
```

Because the spread comes last, a consumer-supplied `gridOptions.onPaginationChanged` **wins** over anything DataGrid
sets as an explicit prop. All five consumer screens currently supply one. So if the internal handler is added as a plain
prop, it will be silently overwritten on every existing screen — and the fix would appear to work in Storybook while
doing nothing in the product, until Unit 2 lands.

**Required approach**: strip `onPaginationChanged` out of the spread and compose explicitly.

```tsx
const { onPaginationChanged: consumerOnPaginationChanged, ...restWithoutPagination } = syncedGridOptions;
// internal handler runs first, then the consumer's
```

This is what **BR-30** exists to test. It is the one place where getting the mechanics right matters more than the
resolver logic itself.

### 3.4 Baseline capture in `onGridReady`

```tsx
const onGridReady = useCallback((event: GridReadyEvent<TData>) => {
  gridApiRef.current = event.api;
  // existing: autoSizeColumns, column state baseline, setGridReady
  // added: lastReportedPageSizeRef / lastReportedPageRef from the api, so a restore is never reported
  onGridReadyProp?.(event.api);
}, [...]);
```

Placed before `onGridReadyProp?.()` so a consumer that navigates inside its own `onGridReady` cannot race the baseline.

---

## 4. User Interaction Flows

### Flow 1 — Mount with a restored page size *(fixes D1)*
1. Consumer renders with `paginationPageSize: 20` from its store
2. Resolver returns Align, `pageSize: 20`, `cacheBlockSize: 20`, `maxBlocksInCache: 1`
3. AG Grid creates the store with block size 20
4. One `getRows` for rows 0–19 → **one request**, where there were two

### Flow 2 — Scrolling within page 2 at size 50 *(fixes D2)*
1. Page 2 is rows 50–99, a single block
2. `maxBlocksInCache: 1` retains exactly that block
3. Scrolling up and down stays inside it → **zero requests**

### Flow 3 — User selects a new page size *(fixes D3)*
1. AG Grid sets its page size, calls `goToFirstPage()` if not already on page 0, dispatches `newPageSize: true`
2. Handler calls `setGridOption('cacheBlockSize', 50)` → `resetRootStore` → one lazy fetch
3. `onPageSizeChanged(50)` fires; `onPageChanged(0)` fires if the page moved
4. **One round of requests**, no `refreshServerSide`

### Flow 4 — User navigates to another page *(fixes D4)*
1. `newPage: true` dispatched
2. `onPageChanged(pageIndex)` fires with the grid's own 0-based index
3. Consumer persists it directly instead of deriving it from `startRow`

### Flow 5 — Client-side grid *(FR-08)*
1. `rowModelType` is undefined or `'clientSide'`
2. Resolver returns Skip; options pass through byte-identical
3. Nothing changes — pagination stays entirely AG Grid's in-memory behavior

---

## 5. State Management

No new React state. Four refs, per `domain-entities.md` §"Runtime State". Adding state here would re-render the grid on
every pagination event, which is both unnecessary and a performance regression against NFR-02.

---

## 6. Storybook

Extend `DataGridServerSide.stories.tsx` with a story that renders a **visible request log** — each `getRows` call
appended with its `startRow`, `endRow` and computed page. This is the Q9=B deliverable and makes the defect class
visually obvious: on `0.1.39` the log shows two entries for page 1 at size 20, and after the fix it shows one.

---

## 7. API Integration Points

None. This unit makes no network calls; the datasource remains entirely consumer-owned. The only "integration" is the
shape of the `getRows` request AG Grid produces, which is what the fix corrects.
