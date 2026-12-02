# Execution Plan — DataGrid Integrated Charts

**Created**: 2026-10-08
**Requirements**: `aidlc-docs/inception/requirements/datagrid-charts-requirements.md` (15 FRs, 11 NFRs — approved)
**Target version**: `0.3.0` (MINOR — additive, opt-in)

---

## 1. Detailed Analysis Summary

### Transformation Scope

| Attribute | Value |
|---|---|
| **Transformation type** | Single component enhancement — no architectural change |
| **Primary changes** | Opt-in `charts` config on `DataGrid`; a pure chart-options resolver; a lazy loader for chart modules; per-grid `modules`; a custom "Chart all rows" menu item; LP chart theme; optional selection-aggregation status bar |
| **Related components** | `<lp-data-grid>` Web Component wrapper (Shadow DOM popup styling); build output (lazy chunk); Storybook |
| **Not changed** | Standalone `<lp-chart>`; global `ModuleRegistry` list; any consumer repo |

### Change Impact Assessment

| Area | Impact |
|---|---|
| **User-facing changes** | Yes — on chart-enabled grids only: cell range selection, AG Grid context menu, chart window, optional status bar. Text selection inside cells is turned off on those grids |
| **Structural changes** | No — new private modules inside `src/components/molecules/DataGrid/`; no new component or service |
| **Data model changes** | No |
| **API changes** | Yes, additive only — new `charts` prop, new `onChartsError` callback, new status-bar option, new exported types. No removals or renames |
| **NFR impact** | Yes — lazy chunk (bundle size), license validation, Shadow DOM rendering, Angular 6 / webpack 4 chunk loading |
| **Dependency changes** | Already done pre-inception: `ag-charts-enterprise@14.0.2` exact pin |

### Component Relationships

- **Primary component**: `src/components/molecules/DataGrid/` (`DataGrid.tsx`, `types.ts`, new `charts/` folder)
- **Shared components**: `src/components/molecules/Chart/theme.ts` (`LP_CHART_THEME` palette — read only); `src/license.ts` (unchanged)
- **Wrapper**: `DataGridWebComponent.ts` — `config.charts` pass-through and popup CSS for chart windows
- **Dependent components**: Hybrent (Angular 6, Web Component) and Oncare Facility pages — out of scope; consume `0.3.0` later via GRID-122 / GRID-123

| Component | Change type | Priority |
|---|---|---|
| `DataGrid/charts/` (new resolver, loader, menu item, theme) | Major (new) | Critical |
| `DataGrid.tsx` | Minor — wire resolver output, per-grid modules, loading gate | Critical |
| `DataGrid/types.ts` | Minor — new prop types | Critical |
| `DataGridWebComponent.ts` + `DataGrid.styles.ts` | Minor — chart popup styling in Shadow DOM | Important |
| Stories, tests, `CHANGELOG.md`, `package.json` | Minor | Important |

### Risk Assessment

| Attribute | Level | Notes |
|---|---|---|
| **Risk level** | **Medium** | Every grid screen consumes `DataGrid`, but the feature is opt-in and plain grids take an unchanged code path. Main unknowns: Shadow DOM chart window (R1) and lazy chunk under webpack 4 (R2) |
| **Rollback complexity** | **Easy** | Consumers simply do not pass `charts`, or pin back to `0.2.2`. Nothing persisted |
| **Testing complexity** | **Moderate** | jsdom cannot draw canvas charts; option mapping is unit/property tested, rendering is verified manually in Storybook and in the Angular 6 app |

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
        SP["Technical Spike<br/>Shadow DOM + license<br/><b>EXECUTE</b>"]
        FD["Functional Design<br/>per unit<br/><b>EXECUTE</b>"]
        NFRA["NFR Requirements<br/><b>SKIP</b>"]
        NFRD["NFR Design<br/><b>SKIP</b>"]
        ID["Infrastructure Design<br/><b>SKIP</b>"]
        CG["Code Generation<br/>per unit<br/><b>EXECUTE</b>"]
        BT["Build and Test<br/><b>EXECUTE</b>"]
    end

    subgraph OPERATIONS["OPERATIONS PHASE"]
        OPS["Operations<br/><b>PLACEHOLDER</b>"]
    end

    Start --> WD
    WD --> RA
    RA --> WP
    WP --> UG
    UG --> SP
    SP --> FD
    FD --> CG
    CG -->|"next unit"| FD
    CG --> BT
    BT --> End(["Complete"])

    style WD fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style RA fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style WP fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style CG fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style BT fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style UG fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style SP fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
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
  Reverse Engineering ........... SKIPPED   DataGrid/Chart analysed pre-inception
  Requirements Analysis ......... COMPLETED 15 FRs, 11 NFRs
  User Stories .................. SKIPPED   GRID-116 already has story + AC
  Workflow Planning ............. IN PROGRESS
  Application Design ............ SKIP      inside existing DataGrid boundary
  Units Generation .............. EXECUTE   15 FRs exceed the 10-per-unit hard limit

CONSTRUCTION PHASE
  Technical Spike ............... EXECUTE   timeboxed, throwaway; Shadow DOM + license
  Per unit:
    Functional Design ........... EXECUTE   resolver contract, PBT properties (core unit)
    NFR Requirements ............ SKIP      NFRs already specified; PBT-09 already met
    NFR Design .................. SKIP      patterns covered in Functional Design
    Infrastructure Design ....... SKIP      no infrastructure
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
  - *Rationale*: No `reverse-engineering/` artifacts, but `DataGrid`, its Web Component wrapper, the `Chart` molecule, module registration, theming, packaging and the IIFE build were analysed in the pre-inception conversation (recorded in audit.md), on top of six prior AI-DLC features on this library.
- [x] Requirements Analysis — **COMPLETED** — approved 2026-10-08
- [x] User Stories — **SKIPPED**
  - *Rationale*: GRID-116 already provides the user story and per-FR acceptance criteria; every FR cites an existing persona. User approved requirements without adding the stage.
- [ ] Workflow Planning — **IN PROGRESS**
- [ ] Application Design — **SKIP**
  - *Rationale*: No new component or service. The resolver, loader and menu item are private modules of `DataGrid`. Their contracts are pinned down in Functional Design instead.
- [ ] Units Generation — **EXECUTE** (minimal depth)
  - *Rationale*: With FRs substituting for stories (as in the previous feature), 15 FRs in one unit breaches the hard limit of 10 in `unit-sizing-guardrails.md`. Units Generation produces the FR-first vertical slices and runs the size and split checks. All units share one bounded context (the DataGrid component library), so no Integration_Spec is expected.

### CONSTRUCTION PHASE

- [ ] Technical Spike — **EXECUTE** (timeboxed, about half a day, before the first Functional Design)
  - *Rationale*: R1 (chart window inside Shadow DOM) and R3 (license) decide whether Q14 stays "AG Grid floating window" or falls back to LP `Modal`. Proving this first keeps the design grounded. Throwaway Storybook story; the outcome is recorded in audit.md and the first unit's Functional Design. No production code is kept from the spike.
- [ ] Functional Design — **EXECUTE** for the core unit; per-unit decision for the others
  - *Rationale*: The `charts` config contract, resolver precedence over `gridOptions`, allowlist validation, loader error handling and the "Chart all rows" range rules need to be fixed before coding. Testable properties for the resolver are documented here (PBT-01 is advisory in Partial mode but feeds the blocking PBT-02/03/07/08 at Code Generation).
- [ ] NFR Requirements — **SKIP**
  - *Rationale*: NFR-01 to NFR-11 are already specified; the stack is fixed. PBT-09 is already satisfied (`fast-check@4.9.0` pinned).
- [ ] NFR Design — **SKIP**
  - *Rationale*: The only NFR mechanisms (lazy loading, per-grid modules, fail-safe loader) are small and are designed in Functional Design alongside the logic they wrap.
- [ ] Infrastructure Design — **SKIP**
  - *Rationale*: Client-side component library; no infrastructure.
- [ ] Code Generation — **EXECUTE** per unit (Planning + Generation)
- [ ] Build and Test — **EXECUTE**
  - *Rationale*: Type check, unit + property tests, build, inspect `dist/DataGrid.js` for no static `ag-charts-enterprise` import, chunk size, `npm audit` (SECURITY-10), Storybook manual verification, Angular 6 manual check of the lazy chunk.

### OPERATIONS PHASE

- [ ] Operations — **PLACEHOLDER**

---

## 4. Package Change Sequence

Single package: `lp-ui-components`. Units run sequentially in one repo; each unit lands green before the next starts.

| # | Step | Depends on |
|---|---|---|
| 1 | Technical spike (throwaway) | — |
| 2 | Units in the order produced by Units Generation (core unit first) | Spike outcome |
| 3 | Build and Test, then `0.3.0` release (publish method chosen at release — registry or `yalc`, as before) | All units |
| 4 | GRID-122 / GRID-123 consume `0.3.0` with config only | Out of scope |

**Rollback**: consumers stop passing `charts` or pin to `0.2.2`.

**Spec handoff**: continuing in the AI-DLC conversational flow (as in the previous feature). If Kiro specs are generated per unit instead, the spec-artifact limits apply (max 20 tasks per `tasks.md`, max 400 lines per `design.md`).

---

## 5. Estimated Effort

| Stage | Effort |
|---|---|
| Units Generation | Small |
| Technical spike | About half a day |
| Functional Design (core unit) | Small to Medium |
| Code Generation (all units) | Medium to Large — resolver and loader are small; Shadow DOM styling, the custom menu item and stories are the bulk |
| Build and Test | Medium — includes manual browser and Angular 6 checks |

Total stages to execute: Workflow Planning, Units Generation, Technical Spike, Functional Design, Code Generation (per unit), Build and Test.
Total stages skipped: Reverse Engineering, User Stories, Application Design, NFR Requirements, NFR Design, Infrastructure Design.

Rough story points from the GRID-116 comment: lp-ui-component 6.

---

## 6. Success Criteria

**Primary goal**: a consumer turns charts on for one grid with configuration only, and users chart a cell selection from the right-click menu using only that grid's allowed chart types — in React and in `<lp-data-grid>`.

**Key deliverables**:
- `charts` prop and types, pure resolver with property tests, lazy loader with failure handling
- Chart Range and "Chart all rows" menu items limited to the allowed types
- LP chart theme; image download; optional selection-aggregation status bar
- Chart window styled correctly inside `<lp-data-grid>`
- Storybook stories, CHANGELOG, `0.3.0`

**Quality gates**:
- Plain grids unchanged — existing test suite passes unchanged; no context menu, no chart modules on a plain grid
- `dist/DataGrid.js` has no static `ag-charts-enterprise` import; chart code is a separate chunk
- Only allowed chart types appear in the Chart Range submenu and in the chart window picker
- Charts honour active filters
- No AG Grid / AG Charts license warning or watermark on a heatmap
- Chart window and menus styled inside Shadow DOM
- Lazy chunk loads in the Angular 6 app
- No blocking Security or PBT findings at any stage
