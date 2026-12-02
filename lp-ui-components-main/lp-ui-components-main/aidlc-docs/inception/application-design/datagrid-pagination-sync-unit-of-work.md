# Unit of Work — DataGrid Pagination Block-Size Sync

**Created**: 2026-08-03
**Mode**: Adapted execution — FRs substitute for stories (deviation D-1, see
`plans/datagrid-pagination-sync-unit-of-work-plan.md` §0)
**Decomposition**: Created directly at user instruction, 2026-08-03T12:35Z — *"We font need separaate FR, create unit
of work directly."* The 12-unit FR-based candidate set from Step 9.5 was consolidated without running the eight
planning questions.

---

## Unit Set

### Unit 1 — Library: block-size sync and pagination callbacks

| Attribute | Value |
|---|---|
| **Unit id** | `datagrid-pagination-sync-library` |
| **Repository** | `lp-ui-components` |
| **`unitType`** | `Vertical_Slice` |
| **`layers`** | `{UI}` |
| **Bounded context** | `design-system-library` |
| **Owned FRs** | FR-01, FR-02, FR-03, FR-04, FR-05, FR-06, FR-07, FR-08, FR-09, FR-12 — **10 FRs** |
| **Threshold status** | ⚠️ Soft warning — 10 is inside the soft range [8, 10]. Hard threshold of 10 is not *exceeded*, so no block. |

**Responsibility**: own the entire decision about how AG Grid fetches paginated server-side data, so no consumer has
to. Specifically: derive `cacheBlockSize` from the effective `paginationPageSize`, apply it at grid creation and on
runtime change, retain exactly one page, avoid any redundant refresh call, stay inert for client-side row models, and
report page and page-size changes through first-class callbacks.

**Deliverables**
- A pure block-size resolver module, independently testable, with no React or grid-instance dependency
- `DataGrid.tsx` wiring that applies the resolver at creation and on page-size change
- `onPageSizeChanged` and `onPageChanged` props, typed and exported through `types.ts`
- Example-based tests pinning defects D1 through D4, plus property tests on the resolver
- Storybook story with a visible request log
- `fast-check` added as a pinned dev dependency
- `CHANGELOG.md` entry and version bump to `0.2.0`

**Definition of done**: one `getRows` call per page view at page sizes 10, 20 and 50; zero additional requests while
scrolling within a page; exactly one round of requests on a page-size change; client-side pagination provably
unchanged; all existing DataGrid tests still green.

**Independently shippable**: yes. Nothing outside this repository must change for `0.2.0` to be correct and useful.

---

### Unit 2 — Consumers: migrate five paginated screens

| Attribute | Value |
|---|---|
| **Unit id** | `datagrid-pagination-sync-consumers` |
| **Repositories** | `LP.Invoices/lp.sharedservice.ui`, `LP.Invoices/LP.Invoice.UI` |
| **`unitType`** | `Vertical_Slice` |
| **`layers`** | `{UI}` |
| **Bounded context** | `lp-invoices-product-ui` |
| **Owned FRs** | FR-10, FR-11 — **2 FRs** |
| **Threshold status** | Clear — 2 FRs, 1 bounded context |

**Responsibility**: remove the hand-rolled pagination wiring now owned by the library, and adopt the new callbacks.

**Deliverables** — per screen, delete `cacheBlockSize`, `maxBlocksInCache` and the `onPaginationChanged` handler, then
wire `onPageSizeChanged` / `onPageChanged`:

| Repo | File | Test impact |
|---|---|---|
| `lp.sharedservice.ui` | `modules/audit/pages/AuditLogPage.tsx` | none — verified no pagination assertions in `AuditLogPage.test.tsx` |
| `lp.sharedservice.ui` | `modules/usermanagement/container/UserManagementPage.tsx` | to be confirmed during Construction |
| `lp.sharedservice.ui` | `modules/settings/role-management/container/RoleManagementPage.tsx` | to be confirmed during Construction |
| `LP.Invoice.UI` | `modules/invoiceQueues/queues/processingQueue/ProcessingQueuePanel.tsx` | `ProcessingQueuePanel.test.tsx` and `ProcessingQueuePanel.coverage.test.tsx` both assert `setGridOption('cacheBlockSize', 50)` and `refreshServerSide({ purge: false })` — must be updated |
| `LP.Invoice.UI` | `modules/invoiceQueues/queues/invalidFiles/InvalidFilesPanel.tsx` | to be confirmed during Construction |

**Definition of done**: all five screens issue one request per page view; both consumer test suites green; manual
network-tab verification on the audit log page confirms all four defect gates.

**Independently shippable**: no. Requires `lp-ui-components@0.2.0` published and installed first. Classified
`Vertical_Slice` with that build-order dependency recorded in the dependency matrix — the coupling is a package
version constraint, not runtime coupling.

---

## Why Two Units and Not One

`unit-sizing-guardrails.md` hard-blocks any unit spanning two or more bounded contexts. Unit 1 sits in
`design-system-library`; Unit 2 sits in `lp-invoices-product-ui`. **Merging them is mechanically forbidden**, with no
exemption path at the unit level. The split is a constraint, not a preference.

## Merge Record

Both units were formed by consolidating the 12-unit FR-based candidate set produced in Step 9.5.

| Target unit | Source units | Justification category |
|---|---|---|
| `datagrid-pagination-sync-library` | U-01…U-09, U-12 | `team-lead-requested` — user instructed direct creation of the unit of work. `small-unit-consolidation` does not cover this merge, because the result (10 FRs) is not under the soft threshold of 8. |
| `datagrid-pagination-sync-consumers` | U-10, U-11 | `small-unit-consolidation` — both sources at 1 FR each, combined total of 2 is under the soft threshold of 8 |

## Outstanding Item

Unit 1 carries 10 FRs, inside the advisory soft range [8, 10]. A `unit-warn` event is logged. The user's instruction
to create the unit of work directly is being treated as proceeding past that warning, recorded as
`unit-proceed-despite-warning`. Say so if you would rather split Unit 1 — the natural seam is to lift FR-06 and FR-07
(the two callbacks) into their own unit, leaving 8 FRs in Unit 1.
