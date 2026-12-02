# Execution Plan — DataGrid Pagination Block-Size Sync

**Created**: 2026-08-03
**Requirements**: `aidlc-docs/inception/requirements/datagrid-pagination-sync-requirements.md`
**Target version**: `0.2.0` (MINOR)

---

## 1. Detailed Analysis Summary

### Transformation Scope

| Attribute | Value |
|---|---|
| **Transformation type** | Single component change, with a coordinated consumer migration |
| **Primary changes** | A pure block-size resolver in `DataGrid`, applied at grid creation and on page-size change; two new callback props |
| **Related components** | Five consumer screens across two LP.Invoices UI projects, plus two ProcessingQueuePanel test files |
| **No architectural change** | No new services, no deployment model change, no infrastructure |

### Change Impact Assessment

| Area | Impact |
|---|---|
| **User-facing changes** | Yes — fewer loading states, page size honoured on return, no refetch while scrolling within a page |
| **Structural changes** | No — no new components or services; logic added inside the existing `DataGrid` boundary |
| **Data model changes** | No — no schema or DTO changes; API request shape unchanged |
| **API changes** | Yes, additive only — two new optional props, `onPageSizeChanged` and `onPageChanged`. No removals or renames. |
| **NFR impact** | Yes — request count per page view drops from N to 1; memory bounded to one page |
| **Behavior change** | Yes — `cacheBlockSize` and `maxBlocksInCache` become grid-controlled when paginated. A consumer-supplied value is overridden. This is why Q8 chose MINOR rather than PATCH. |

### Component Relationships

- **Primary component**: `lp-ui-components` → `src/components/molecules/DataGrid/`
- **Shared components**: none — the resolver is new and self-contained
- **Dependent components** — five consumer screens, all consuming `DataGrid` via the published package:

| Repo | File | Change type | Priority |
|---|---|---|---|
| `lp.sharedservice.ui` | `modules/audit/pages/AuditLogPage.tsx` | Minor — remove wiring, adopt callbacks | Critical — the screen named for manual verification |
| `lp.sharedservice.ui` | `modules/usermanagement/container/UserManagementPage.tsx` | Minor | Important |
| `lp.sharedservice.ui` | `modules/settings/role-management/container/RoleManagementPage.tsx` | Minor | Important |
| `LP.Invoice.UI` | `modules/invoiceQueues/queues/processingQueue/ProcessingQueuePanel.tsx` | Minor | Important |
| `LP.Invoice.UI` | `modules/invoiceQueues/queues/invalidFiles/InvalidFilesPanel.tsx` | Minor | Important |

- **Supporting components**: `ProcessingQueuePanel.test.tsx` and `ProcessingQueuePanel.coverage.test.tsx` assert the
  removed behavior and must be updated. `AuditLogPage.test.tsx` verified clear of such assertions.

### Risk Assessment

| Attribute | Level | Notes |
|---|---|---|
| **Risk level** | **Medium** | The library is consumed by every grid screen, and the change overrides options consumers currently set. Blast radius is wide but the logic is small and pure. |
| **Rollback complexity** | **Easy** | Library: pin back to `0.1.39`. Consumers: revert a commit per repo. No data migration, nothing persisted in a new shape. |
| **Testing complexity** | **Moderate** | The meaningful assertion is a request *count*, which needs a mock datasource and careful async handling rather than a simple render assertion. |

**Principal risk**: the release ordering in NFR-07. Removing consumer wiring before `0.2.0` is installed would leave
`cacheBlockSize` at AG Grid's default of 100, making every page fetch 100 rows. The two-unit split below exists
specifically to make that ordering explicit and enforceable.

---

## 2. Workflow Visualization

```mermaid
flowchart TD
    Start(["User Request"])

    subgraph INCEPTION["INCEPTION PHASE"]
        WD["Workspace Detection<br/><b>COMPLETED</b>"]
        RE["Reverse Engineering<br/><b>SKIPPED</b>"]
        RA["Requirements Analysis<br/><b>COMPLETED</b>"]
        US["User Stories<br/><b>SKIPPED</b>"]
        WP["Workflow Planning<br/><b>IN PROGRESS</b>"]
        AD["Application Design<br/><b>SKIP</b>"]
        UG["Units Generation<br/><b>EXECUTE</b>"]
    end

    subgraph CONSTRUCTION["CONSTRUCTION PHASE"]
        FD["Functional Design<br/>Unit 1 only<br/><b>EXECUTE</b>"]
        NFRA["NFR Requirements<br/><b>SKIP</b>"]
        NFRD["NFR Design<br/><b>SKIP</b>"]
        ID["Infrastructure Design<br/><b>SKIP</b>"]
        CG1["Code Generation<br/>Unit 1 Library<br/><b>EXECUTE</b>"]
        CG2["Code Generation<br/>Unit 2 Consumers<br/><b>EXECUTE</b>"]
        BT["Build and Test<br/><b>EXECUTE</b>"]
    end

    subgraph OPERATIONS["OPERATIONS PHASE"]
        OPS["Operations<br/><b>PLACEHOLDER</b>"]
    end

    Start --> WD
    WD --> RA
    RA --> WP
    WP --> UG
    UG --> FD
    FD --> CG1
    CG1 -->|"publish 0.2.0"| CG2
    CG2 --> BT
    BT --> End(["Complete"])

    style WD fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style RA fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style WP fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style CG1 fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style CG2 fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style BT fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style UG fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style FD fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style RE fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style US fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style AD fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style NFRA fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style NFRD fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style ID fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style OPS fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style INCEPTION fill:#BBDEFB,stroke:#1565C0,stroke-width:3px,color:#000
    style CONSTRUCTION fill:#C8E6C9,stroke:#2E7D32,stroke-width:3px,color:#000
    style OPERATIONS fill:#FFF59D,stroke:#F57F17,stroke-width:3px,color:#000
    style Start fill:#CE93D8,stroke:#6A1B9A,stroke-width:3px,color:#000
    style End fill:#CE93D8,stroke:#6A1B9A,stroke-width:3px,color:#000

    linkStyle default stroke:#333,stroke-width:2px
```

### Text Alternative

```
INCEPTION PHASE
  Workspace Detection ........... COMPLETED
  Reverse Engineering ........... SKIPPED   prior artifacts current
  Requirements Analysis ......... COMPLETED 12 FRs, 7 NFRs
  User Stories .................. SKIPPED   user declined
  Workflow Planning ............. IN PROGRESS
  Application Design ............ SKIP      no new components or services
  Units Generation .............. EXECUTE   2 units, hard release dependency

CONSTRUCTION PHASE
  Unit 1 - Library
    Functional Design ........... EXECUTE   resolver contract + PBT properties
    NFR Requirements ............ SKIP      NFRs already in requirements
    NFR Design .................. SKIP
    Infrastructure Design ....... SKIP      no infrastructure
    Code Generation ............. EXECUTE
  --- gate: publish 0.2.0 ---
  Unit 2 - Consumers
    Functional Design ........... SKIP      removal and migration, no new logic
    Code Generation ............. EXECUTE
  Build and Test ................ EXECUTE

OPERATIONS PHASE
  Operations .................... PLACEHOLDER
```

---

## 3. Phases to Execute

### INCEPTION PHASE

- [x] Workspace Detection — **COMPLETED**
- [x] Reverse Engineering — **SKIPPED**
  - *Rationale*: Brownfield with current artifacts from six prior AI-DLC features, two of which covered DataGrid directly.
- [x] Requirements Analysis — **COMPLETED**
  - *Rationale*: 12 FRs, 7 NFRs, 4 defects, 4 testable properties. Approved 2026-08-03.
- [x] User Stories — **SKIPPED**
  - *Rationale*: User explicitly declined. Bug fix with clear reproduction; both personas already defined and every FR cites one.
- [ ] Workflow Planning — **IN PROGRESS**
- [ ] Application Design — **SKIP**
  - *Rationale*: No new components or services. All changes sit inside the existing `DataGrid` boundary; the new resolver is a private module of that component, not a new service layer.
- [ ] Units Generation — **EXECUTE** (minimal depth)
  - *Rationale*: The work spans two repositories with different release cycles and a hard ordering constraint (NFR-07). Two units with an explicit dependency is the artifact that makes that constraint enforceable rather than a footnote. Also aligns with `execution-discipline.md`: independently verifiable units, one at a time.

### CONSTRUCTION PHASE

**Unit 1 — Library fix (`lp-ui-components`)**

- [ ] Functional Design — **EXECUTE** (minimal depth)
  - *Rationale*: Two reasons. First, the resolver's contract deserves to be pinned down before coding — inputs, precedence over consumer options, and behavior per row model. Second, **PBT-01 requires the four testable properties to be documented in a Functional Design artifact**; this stage closes the conditional finding raised during Requirements Analysis.
- [ ] NFR Requirements — **SKIP**
  - *Rationale*: NFR-01 through NFR-07 are already specified, and the tech stack is fixed (TypeScript, Vite, Vitest, AG Grid 35).
  - ⚠️ **Compliance relocation**: PBT-09 (framework selection) normally lands in this stage. With it skipped, the `fast-check` selection and its pinned version will be documented in the Unit 1 Functional Design tech-stack section instead. Flagged explicitly so the relocation is a decision, not an omission.
- [ ] NFR Design — **SKIP**
  - *Rationale*: No NFR patterns to introduce. The performance improvement comes from removing redundant requests, not from adding a mechanism.
- [ ] Infrastructure Design — **SKIP**
  - *Rationale*: No infrastructure. Client-side component library.
- [ ] Code Generation — **EXECUTE**
  - *Rationale*: Resolver, DataGrid wiring, two new props, types, unit tests, property tests, Storybook story, CHANGELOG, version bump.

**Release gate** — publish `0.2.0` and install it in both LP.Invoices UI projects before Unit 2 begins.

**Unit 2 — Consumer migration (`LP.Invoices`)**

- [ ] Functional Design — **SKIP**
  - *Rationale*: Removal and call-site migration only. No new logic; the contract was settled in Unit 1.
- [ ] Code Generation — **EXECUTE**
  - *Rationale*: Five screens migrated, two test files updated.

**Both units**

- [ ] Build and Test — **EXECUTE**
  - *Rationale*: Build both repos, run unit and property tests, then the Q9=C manual verification against the audit log page with the network tab.

### OPERATIONS PHASE

- [ ] Operations — **PLACEHOLDER**

---

## 4. Package Change Sequence

**Update approach**: Sequential. Unit 2 cannot start before Unit 1 is published.

**Critical path**: `lp-ui-components@0.2.0` blocks all five consumer migrations.

| # | Package | Change | Depends on | Status |
|---|---|---|---|---|
| 1 | `lp-ui-components` | Resolver, DataGrid wiring, new props, tests, story, CHANGELOG, `0.2.0` | — | ✅ done 2026-08-03 |
| 2 | `lp-ui-components` | ~~Publish to registry~~ → **`yalc publish` to local store** | Step 1 verified green | ✅ done 2026-08-03 |
| 3 | `lp.sharedservice.ui` | ~~Bump dependency~~ → **`yalc add`** | Step 2 | ✅ done 2026-08-03 |
| 4 | `LP.Invoice.UI` | ~~Bump dependency~~ → **`yalc add`** | Step 2 | ✅ done 2026-08-03 |
| 5 | `lp.sharedservice.ui` | Migrate `AuditLogPage`, `UserManagementPage`, `RoleManagementPage` | Step 3 | pending — Unit 2 |
| 6 | `LP.Invoice.UI` | Migrate `ProcessingQueuePanel`, `InvalidFilesPanel`; update 2 test files | Step 4 | pending — Unit 2 |

Steps 3 and 4 ran in parallel. Steps 5 and 6 can now run in parallel.

**Change of mechanism, 2026-08-03**: steps 2–4 were closed with a local `yalc` link rather than a registry publish, at
the user's request. The build-time dependency is genuinely satisfied — both consumers resolve `0.2.0` and see the new
props in their linked type surface — so the ordering constraint behind NFR-07 holds. Details and the
must-not-be-committed warning are in
`inception/application-design/datagrid-pagination-sync-unit-dependency.md` under "Release Gate".

**Coordination points**: the `DataGrid` prop contract (`onPageSizeChanged`, `onPageChanged`) is the shared interface
between units. It must not change after Unit 1 is approved.

**Testing checkpoints**:
- After step 1 — library unit and property tests green; Storybook request log shows one fetch per page
- After steps 5 and 6 — consumer test suites green
- Final — manual network-tab verification on the audit log page

**Rollback strategy**: revert the consumer commit for a single screen, or pin the dependency back to `0.1.39` to
restore prior behavior wholesale. Nothing is persisted in a new shape, so no data cleanup is required.

**Note on repository boundaries**: all AI-DLC documentation stays in `lp-ui-components/aidlc-docs/`. Unit 2's code
changes land in the `LP.Invoices` repo, which has no `aidlc-docs` of its own for this feature.

---

## 5. Estimated Effort

| Stage | Effort |
|---|---|
| Units Generation | Small — 2 units, minimal artifacts |
| Functional Design (Unit 1) | Small — resolver contract, property list, framework note |
| Code Generation (Unit 1) | Medium — the resolver is small; the request-count tests are the real work |
| Release gate | External — depends on your publish and install process |
| Code Generation (Unit 2) | Medium — 5 screens, mostly deletion, plus 2 test files |
| Build and Test | Small to Medium — two repos, plus manual verification |

**Total stages to execute**: 6 (Units Generation, Functional Design, Code Generation ×2, Build and Test, plus this
Workflow Planning stage).
**Total stages skipped**: 6 (Reverse Engineering, User Stories, Application Design, NFR Requirements, NFR Design,
Infrastructure Design).

Wall-clock duration is dominated by the publish-and-install gate between units, which is outside the workflow.

---

## 6. Success Criteria

**Primary goal**: one page view produces exactly one API request, at every page size, on every paginated screen.

**Key deliverables**:
- Pure block-size resolver with property tests
- `DataGrid` applying alignment at creation and on page-size change
- `onPageSizeChanged` and `onPageChanged` props
- `lp-ui-components@0.2.0` published with CHANGELOG entry
- Five consumer screens migrated, two test files updated

**Quality gates**:
- D1 — restored page size of 20 issues exactly one `getRows` call for page 1
- D2 — scrolling anywhere within a 50-row page issues zero additional requests
- D3 — a page-size change issues exactly one round of requests
- D4 — the page number reported to consumers matches the page the user is on
- Client-side pagination behavior provably unchanged
- Infinite row model behaves identically to server-side
- Existing DataGrid tests pass unchanged — column state, filters, sorting, side bar, selection
- No blocking Security or PBT findings at any stage
- Manual network-tab verification on the audit log page confirms all four gates

---

## 7. Open Item Carried Into Construction

**PBT-01** is resolved by executing Functional Design for Unit 1.
**PBT-09** is relocated from the skipped NFR Requirements stage into Unit 1 Functional Design — flagged above.
**SECURITY-10** requires `fast-check` pinned to an exact version, actioned during Unit 1 Code Generation.
