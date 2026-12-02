# Domain Entities — Unit 1: `datagrid-pagination-sync-library`

**Created**: 2026-08-03

> **Honest scoping note**: this unit has no business domain. There are no persisted entities, no relationships, no
> workflows and no business objects — it is a grid configuration fix inside a component library. Rather than fabricate a
> domain model, this artifact documents the **data shapes the resolver reads and writes**, which is the closest truthful
> equivalent and is what Code Generation actually needs. Flagged in the functional design plan §6.

---

## Shapes Read

### `PaginationSyncInput` — the subset of `GridOptions` the resolver inspects

| Field | Type | Read for | Source of truth |
|---|---|---|---|
| `rowModelType` | `'clientSide' \| 'serverSide' \| 'infinite' \| undefined` | Decision row 1. `undefined` means client-side. | `gridOptions.d.ts` |
| `pagination` | `boolean \| undefined` | Decision row 2 | `gridOptions.d.ts:869` |
| `paginationAutoPageSize` | `boolean \| undefined` | Decision row 3. Default `false`. | `gridOptions.d.ts:890` |
| `paginationPageSize` | `number \| undefined` | Effective size, priority 1. Default `100`. | `gridOptions.d.ts:875` |
| `initialState.pagination.pageSize` | `number \| undefined` | Effective size, priority 2 | `gridState.d.ts:87-92` |
| `cacheBlockSize` | `number \| undefined` | Detecting an override for FR-12 | `gridOptions.d.ts:1478` |
| `maxBlocksInCache` | `number \| undefined` | Detecting an override for FR-12 | `gridOptions.d.ts:1484` |

Everything else in `GridOptions` passes through untouched (BR-11).

### `PaginationChangedEvent` — the runtime signal

| Field | Type | Used for |
|---|---|---|
| `newPage` | `boolean` | Gate for `onPageChanged` (BR-20) |
| `newPageSize` | `boolean \| undefined` | Gate for `onPageSizeChanged` and the runtime re-align (BR-04, BR-19) |
| `api` | `GridApi` | Reading `paginationGetPageSize()` and `paginationGetCurrentPage()` |

Source: `events.d.ts:221-232`. `newData`, `animate` and `keepRenderedRows` are not used.

---

## Shapes Written

### Grid options mutated on an Align decision

| Field | Written value |
|---|---|
| `cacheBlockSize` | the effective page size |
| `maxBlocksInCache` | `1` |

No other option is written, ever.

### `PaginationSyncDecision` — the resolver's second return value

Carries why the resolver did what it did, so the caller can emit FR-12 warnings without re-deriving the logic.

```
PaginationSyncDecision =
  | { action: 'skip';  reason: 'client-side' | 'pagination-off' | 'auto-page-size' }
  | { action: 'align'; pageSize: number
                     ; pageSizeSource: 'paginationPageSize' | 'initialState' | 'default'
                     ; overridden: OverriddenOption[] }

OverriddenOption = { option: 'cacheBlockSize' | 'maxBlocksInCache'
                   ; suppliedValue: number
                   ; appliedValue: number }
```

`overridden` is empty when the consumer supplied nothing, which is the case that must **not** warn.

---

## Runtime State Held by the Component

Refs, not React state — none of these should trigger a re-render. This mirrors how `DataGrid.tsx` already holds
`columnStateSigRef`, `prevColumnStateRef` and `applyingColumnStateRef`.

| Ref | Type | Purpose | Initialised |
|---|---|---|---|
| `lastAppliedBlockSizeRef` | `number \| null` | Avoids a redundant `setGridOption`, which would reset the store for nothing | On the Align decision at creation |
| `lastReportedPageSizeRef` | `number \| null` | De-duplication baseline for `onPageSizeChanged` (BR-19) | In `onGridReady` from `paginationGetPageSize()` |
| `lastReportedPageRef` | `number \| null` | De-duplication baseline for `onPageChanged` (BR-20) | In `onGridReady` from `paginationGetCurrentPage()` |
| `warnedRef` | `Set<string>` | One warning per grid instance per condition (BR-25, BR-26) | Empty on mount |

**Why the baselines are captured in `onGridReady` rather than at first render**: `initialState` is applied by AG Grid
during its own initialisation, so the restored page size and page index are only observable once the API exists. Reading
them earlier would capture pre-restore values and a restore would then be misreported as a user action — the exact
failure Q3=A rules out.

---

## Relationship to Existing DataGrid State

| Existing | Interaction |
|---|---|
| `gridApiRef` | Reused. No second API reference is introduced. |
| `gridReady` state | Reused if the baseline capture needs to run in an effect; preferred approach is to capture inside the existing `onGridReady` callback. |
| `columnState*` refs | No interaction. Column state and pagination state are independent. |
| `onGridReadyProp` | Must still be called. The baseline capture is added to the existing `onGridReady` handler, before the consumer's callback is invoked. |
