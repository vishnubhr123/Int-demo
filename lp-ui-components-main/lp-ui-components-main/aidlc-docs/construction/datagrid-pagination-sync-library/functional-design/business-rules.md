# Business Rules — Unit 1: `datagrid-pagination-sync-library`

**Created**: 2026-08-03

Each rule is stated so it can be turned directly into a test assertion.

---

## Alignment Rules

| ID | Rule | FR | Verifiable as |
|---|---|---|---|
| **BR-01** | When the row model is `serverSide` or `infinite` **and** `pagination === true` **and** `paginationAutoPageSize !== true`, `cacheBlockSize` MUST equal the effective page size | FR-01 | Property P1 |
| **BR-02** | A consumer-supplied `cacheBlockSize` MUST be overridden, never merged or honoured | FR-01, Q3=A of the requirements round | Property P1 with a supplied `m ≠ n` |
| **BR-03** | Alignment MUST be applied during grid creation, before the first datasource call | FR-02 | Example test: mount with a restored size of 20, assert exactly one `getRows` with `endRow - startRow === 20` |
| **BR-04** | Alignment MUST be re-applied whenever the effective page size changes at runtime | FR-03 | Example test: change size via selector, assert new block size |
| **BR-05** | `maxBlocksInCache` MUST be `1` for every aligned grid | FR-05 | Property P4 |
| **BR-06** | `maxBlocksInCache` MUST be set only at grid creation | FR-05 | Code review: the option is `@initial` (`gridOptions.d.ts:1481`); no runtime `setGridOption('maxBlocksInCache', …)` anywhere |

## Non-Interference Rules

| ID | Rule | FR | Verifiable as |
|---|---|---|---|
| **BR-07** | For a client-side row model, the returned options MUST be structurally identical to the input | FR-08 | Property P3 |
| **BR-08** | When `pagination !== true`, the returned options MUST be structurally identical to the input, even for server-side models | CFD-3 (derived) | Property variant of P3 |
| **BR-09** | When `paginationAutoPageSize === true`, the returned options MUST be structurally identical to the input | CFD-1, CFD-2 | Property variant of P3 |
| **BR-10** | The resolver MUST NOT mutate its input; it returns a new object | NFR-06 | Property: input deep-equals a pre-call snapshot afterwards |
| **BR-11** | The resolver MUST NOT touch any option other than `cacheBlockSize` and `maxBlocksInCache` | NFR-02 | Property: all other keys deep-equal the input's |

## Request-Count Rules

| ID | Rule | FR | Verifiable as |
|---|---|---|---|
| **BR-12** | A page-size change MUST NOT be followed by an explicit `refreshServerSide` call | FR-04 | Example test: spy on `refreshServerSide`, assert zero calls; assert `getRows` called exactly once |
| **BR-13** | One page view MUST produce exactly one `getRows` call, at page sizes 10, 20 and 50 | NFR-01 | Example tests, one per size |
| **BR-14** | Scrolling within a single page MUST produce zero additional `getRows` calls | FR-05, D2 | Example test: page size 50, scroll to top of page 2 then to bottom, assert no new calls |

## Effective Page Size Rules

| ID | Rule | Verifiable as |
|---|---|---|
| **BR-15** | Resolution order is `paginationPageSize` → `initialState.pagination.pageSize` → `100` | Example tests, one per source |
| **BR-16** | A candidate that is not a positive integer MUST be skipped, and resolution MUST fall through to the next source | Property P5 with values `{0, -1, 2.5, NaN, 'x', null}` |
| **BR-17** | When all candidates are invalid, the effective size MUST be `100`, matching AG Grid's documented default | Example test with `paginationPageSize: -1` and no `initialState` |
| **BR-18** | The resolver MUST NOT throw for any input, including `{}` and `undefined` fields | Property P5 |

## Callback Rules

| ID | Rule | FR | Verifiable as |
|---|---|---|---|
| **BR-19** | `onPageSizeChanged` fires only when `PaginationChangedEvent.newPageSize` is true **and** the size differs from the last reported value | FR-06, Q3=A | Example test: restore at size 20, assert zero calls; then select 50, assert one call with `50` |
| **BR-20** | `onPageChanged` fires only when `PaginationChangedEvent.newPage` is true **and** the page differs from the last reported value | FR-07, Q3=A | Example test: restore to page 3, assert zero calls; navigate to page 4, assert one call |
| **BR-21** | `onPageChanged` reports a **0-based** page index | Q2=A | Example test: navigate to the second page, assert the argument is `1` |
| **BR-22** | Neither callback fires for the initial or restored state | Q3=A | Covered by BR-19 and BR-20 |
| **BR-23** | Both callbacks MAY fire from a single user action, when a size change also resets to the first page | FR-06, FR-07 | Example test: on page 3, select a new size, assert `onPageSizeChanged(newSize)` and `onPageChanged(0)` |
| **BR-24** | Both callbacks are optional; absence MUST NOT change grid behavior | NFR-03 | Example test: mount without either prop, assert alignment still applied |

## Developer Feedback Rules

| ID | Rule | FR | Verifiable as |
|---|---|---|---|
| **BR-25** | When a supplied `cacheBlockSize` or `maxBlocksInCache` is overridden, a warning naming the option, the supplied value and the value used MUST be emitted once per grid instance | FR-12 | Example test: spy on `console.warn`, mount twice-rendering component, assert exactly one call |
| **BR-26** | When `paginationAutoPageSize === true` on a paginated server-side grid, a warning explaining that the page size is consumer-supplied and auto sizing is not synced MUST be emitted once | CFD-1, CFD-2 | Example test with a `console.warn` spy |
| **BR-27** | No warning may be emitted in a production build | FR-12 | Guarded by `import.meta.env.DEV`; asserted by a test that stubs the flag false |
| **BR-28** | Warnings MUST NOT contain user data — option names and numeric sizes only | SECURITY-03 | Code review |

## Backwards Compatibility Rules

| ID | Rule | NFR | Verifiable as |
|---|---|---|---|
| **BR-29** | Both new props are optional; existing consumers compile unchanged | NFR-03 | Type test plus the existing DataGrid suite passing untouched |
| **BR-30** | A consumer that keeps its own `onPaginationChanged` in `gridOptions` MUST continue to receive it | NFR-02 | Example test asserting both the consumer handler and the internal handler run |
| **BR-31** | Existing DataGrid behavior — column state, filters, sorting, side bar, selection — MUST be unaffected | NFR-02 | The existing test suite passes with no modifications |

**BR-30 note**: `DataGrid.tsx` spreads `{...gridOptionsRest}` onto `<AgGridReact>` after its own explicit handler
props. An internal `onPaginationChanged` must therefore compose with a consumer-supplied one rather than be silently
replaced by the spread, or the five consumer screens break the moment they upgrade — before they are migrated in Unit 2.
This is the highest-risk interaction in the unit and needs an explicit test.
