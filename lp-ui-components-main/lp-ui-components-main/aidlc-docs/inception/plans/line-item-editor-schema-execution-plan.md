# Execution Plan — DataEntryGrid (Generic Schema-Driven Grid)

> Requirements: `#[[file:aidlc-docs/inception/requirements/line-item-editor-schema-requirements.md]]`

## Detailed Analysis Summary

### Transformation Scope (Brownfield)
- **Transformation Type**: Single-component generalization within the component-library boundary (no infrastructure, no service layer).
- **Primary Changes**: New generic `DataEntryGrid` organism driven by a field schema + generic rows; existing `LineItemEditor`/`ItemsTabPanel` reimplemented as a thin invoice-preset wrapper.
- **Related Components**: library barrel (`src/index.ts`, `src/global.ts`), `vite.config.ts`, `package.json` exports, Storybook; no other runtime components.

### Change Impact Assessment
- **User-facing changes**: Yes — new public component + schema API; end-user behavior preserved for invoice via preset.
- **Structural changes**: Yes — new generic data model (record + reserved keys) and schema-driven renderers/solver.
- **Data model changes**: Yes (component-level API shape; no DB).
- **API changes**: Yes — new `DataEntryGrid` API added; existing `LineItemEditor` API preserved (NFR-1).
- **NFR impact**: Yes — PBT (NFR-4) and Security Baseline (NFR-5) enabled; accessibility parity (NFR-6); fail-loud data path (NFR-7).

### Component Relationships
- **Primary Component**: `src/components/organisms/DataEntryGrid/` (new).
- **Shared Components**: library barrel, exports map, Storybook config.
- **Dependent Components**: `LineItemEditor`/`ItemsTabPanel` (become preset/wrapper over the new component).
- **Supporting Components**: none (no infra/monitoring).

### Risk Assessment
- **Risk Level**: Medium — sizeable internal rewrite, but confined to one component and gated by NFR-1 (no consumer breakage) and the existing test suite as a regression net.
- **Rollback Complexity**: Easy — additive new component + wrapper; revert is a code-only change.
- **Testing Complexity**: Moderate — three-layer tests + property-based tests for the schema solver.

## Workflow Visualization

```mermaid
flowchart TD
    Start(["User Request"])

    subgraph INCEPTION["INCEPTION PHASE"]
        WD["Workspace Detection<br/><b>COMPLETED</b>"]
        RE["Reverse Engineering<br/><b>SKIPPED</b>"]
        RA["Requirements Analysis<br/><b>COMPLETED</b>"]
        US["User Stories<br/><b>SKIPPED</b>"]
        WP["Workflow Planning<br/><b>COMPLETED</b>"]
        AD["Application Design<br/><b>SKIP</b>"]
        UG["Units Generation<br/><b>EXECUTE</b>"]
    end

    subgraph CONSTRUCTION["CONSTRUCTION PHASE"]
        FD["Functional Design<br/><b>EXECUTE</b>"]
        NFRA["NFR Requirements<br/><b>SKIP</b>"]
        NFRD["NFR Design<br/><b>SKIP</b>"]
        ID["Infrastructure Design<br/><b>SKIP</b>"]
        CG["Code Generation<br/><b>EXECUTE</b>"]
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
    FD --> CG
    CG --> BT
    BT --> OPS
    BT --> End(["Complete"])

    style WD fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style RA fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style WP fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style CG fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style BT fill:#4CAF50,stroke:#1B5E20,stroke-width:3px,color:#fff
    style RE fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style US fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style AD fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style NFRA fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style NFRD fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style ID fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style UG fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style FD fill:#FFA726,stroke:#E65100,stroke-width:3px,stroke-dasharray: 5 5,color:#000
    style OPS fill:#BDBDBD,stroke:#424242,stroke-width:2px,stroke-dasharray: 5 5,color:#000
    style INCEPTION fill:#BBDEFB,stroke:#1565C0,stroke-width:3px,color:#000
    style CONSTRUCTION fill:#C8E6C9,stroke:#2E7D32,stroke-width:3px,color:#000
    style OPERATIONS fill:#FFF59D,stroke:#F57F17,stroke-width:3px,color:#000
    style Start fill:#CE93D8,stroke:#6A1B9A,stroke-width:3px,color:#000
    style End fill:#CE93D8,stroke:#6A1B9A,stroke-width:3px,color:#000

    linkStyle default stroke:#333,stroke-width:2px
```

## Phases to Execute

### INCEPTION PHASE
- [x] Workspace Detection (COMPLETED)
- [x] Reverse Engineering (SKIPPED — LineItemEditor already analyzed this session)
- [x] Requirements Analysis (COMPLETED — FR-1..FR-15, NFR-1..NFR-7)
- [x] User Stories (SKIPPED — user chose Approve & Continue; two personas already captured in requirements with persona citations)
- [x] Workflow Planning (IN PROGRESS)
- [ ] Application Design - **SKIP**
  - **Rationale**: Work stays inside one component-library boundary; no new services, no cross-component service layer. Component-internal structure is covered by Functional Design.
- [ ] Units Generation - **EXECUTE**
  - **Rationale**: Scope is large (FR-1..FR-15). Must be validated against `unit-sizing-guardrails.md`; a split is likely and will be proposed with approval (Q11=A honored as intent).

### CONSTRUCTION PHASE
- [ ] Functional Design - **EXECUTE** (per unit)
  - **Rationale**: New data model, schema descriptor, roles/derived-check, opt-in review workflow, and the layout solver all need detailed design + business rules before code.
- [ ] NFR Requirements - **SKIP**
  - **Rationale**: NFRs already specified (NFR-1..NFR-7); tech stack fixed by `technology-stack.md`/`project-conventions.md`.
- [ ] NFR Design - **SKIP**
  - **Rationale**: NFR patterns (PBT, security, a11y, fail-loud) folded into Functional Design and Code Generation.
- [ ] Infrastructure Design - **SKIP**
  - **Rationale**: No infrastructure (client-side component library).
- [ ] Code Generation - **EXECUTE** (ALWAYS, per unit)
  - **Rationale**: Implement the generic grid, invoice preset/wrapper, Web Component, and tests.
- [ ] Build and Test - **EXECUTE** (ALWAYS)
  - **Rationale**: tsc + Vite build, full Vitest suite (incl. PBT), Storybook build, regression of existing LineItemEditor tests.

### OPERATIONS PHASE
- [ ] Operations - PLACEHOLDER

## Estimated Timeline
- **Total stages to execute**: Units Generation, Functional Design (per unit), Code Generation (per unit), Build and Test.
- **Estimated effort**: Medium–large; final unit count decided at Units Generation.

## Success Criteria
- **Primary Goal**: A generic, schema-driven `DataEntryGrid` usable across platforms with dynamic fields/labels/values.
- **Key Deliverables**: `DataEntryGrid` (React + Web Component via properties), field-schema + role/derived-check API, invoice preset, `LineItemEditor` preserved as wrapper, stories, unit + property-based tests.
- **Quality Gates**: NFR-1 no consumer breakage (all existing tests green); tsc clean; build green; PBT on the schema solver; Security Baseline checks on formatters/options/labels; accessibility parity.
