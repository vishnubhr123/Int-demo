---
steering-version: 1.1.0
inclusion: auto
description: Multi-team coordination rules for cross-team dependencies and integration
applies-to: [engineering, team-lead]
---

# Multi-Team Coordination — Leveraged Platform (LP)

## When This Applies

This rule applies when "Multi-Team" is selected at the team mode decision point in `team-workflow.md`. That decision happens at the end of the Units Generation stage, after the unit-of-work.md is approved and the dependency graph is clear.

If "Single Team" was selected, this entire rule is skipped — no multi-team artifacts are created.

## Core Principle

Teams must be isolated by ownership boundaries. Each team's AI agent must know what it owns, what it can't touch, and what interfaces it depends on from other teams. This prevents merge conflicts, accidental overwrites, and blocked dependencies.

## Required Artifacts

### 1. `aidlc-docs/teams/` — Team-Scoped Folder Structure

Each team gets its own folder under `aidlc-docs/teams/`. Units of work are nested under the team that owns them.

```
aidlc-docs/
  teams/
    team-core/
      units/
        UOW-001/              ← Unit 0: Foundation
          requirements.md
          design.md
          impl-plan.md
        UOW-002/              ← Unit 1: Submission
        UOW-003/              ← Unit 2: Approval
      context-extension.md    ← Ownership + constraints for this team
    team-admin/
      units/
        UOW-004/              ← Unit 3: Admin
      context-extension.md
    team-integration/
      units/
        UOW-005/              ← Unit 4: Integration
        UOW-006/              ← Unit 5: Frontend
      context-extension.md
  shared/
    org-constraints.md        ← Org-wide blocking rules
    interface-registry.md     ← Cross-team interface contracts
```

Kiro specs (`.kiro/specs/`) continue to exist alongside this structure — they are the execution mechanism. The `aidlc-docs/teams/` structure is the coordination layer.

### 2. `context-extension.md` — Per-Team Ownership Declaration

Every team directory must contain a `context-extension.md` that the AI agent loads before modifying any code. This file declares:

```markdown
# Context Extension — [Team Name]

## Owned Paths
Files and directories this team is allowed to create and modify:
- `LP.<ServiceName>/Controllers/EntitiesController.cs`
- `LP.<ServiceName>/Controllers/ServiceNameController.cs`
- `LP.<ServiceName>.Core/Commands/CreateEntity/`
- `LP.<ServiceName>.Core/Commands/ProcessEntity/`
- `LP.<ServiceName>.Core/Queries/GetPendingServiceName/`
- `LP.<ServiceName>.Infra/DomainEngineService.cs`

## Off-Limits Paths
Files this team must NOT modify (owned by other teams):
- `LP.<ServiceName>/Controllers/AdminController.cs` (team-admin)
- `LP.<ServiceName>/Controllers/ReferenceDataController.cs` (team-admin)
- `LP.<ServiceName>/Controllers/IntegrationController.cs` (team-integration)
- `LP.<ServiceName>.UI/` (team-integration)

## Shared Paths (Append-Only)
Files multiple teams contribute to — append only, never rewrite:
- `LP.<ServiceName>/ServiceStartup.cs` (add registrations for your handlers only)
- `LP.<ServiceName>.Domain/Entities/` (read-only — created by team-core in Unit 0)
- `LP.<ServiceName>.Domain/Interfaces/` (read-only — created by team-core in Unit 0)

## Stack Conventions
- Test coverage threshold: 80% line coverage for all new handlers
- All new CQRS handlers must have a corresponding validator
- All new controllers must have integration tests

## Team Members
- [Developer names or agent IDs]
```

### 3. `shared/interface-registry.md` — Cross-Team Interface Contracts

When one team's unit depends on another team's output, the dependency is declared here as an interface contract — not discovered at merge time.

#### Mandatory Contract Columns

Every Interface_Registry entry MUST include the following four columns in addition to the existing fields. The full definitions of Schema_As_Source_Of_Truth, Provider_Contract_Test, Consumer_Contract_Test, and the schema-versioning rule live in [`integration-contracts.md`](./integration-contracts.md). Do not duplicate those definitions here.

| Column | Owner | Rule |
|--------|-------|------|
| `Schema` | Provider unit | Repository-relative path to the schema file (OpenAPI, JSON Schema, Avro, or equivalent) |
| `Schema technology` | Provider unit | The schema technology used (e.g., `OpenAPI 3.x`, `Avro`); defaults per platform in `integration-contracts.md` |
| `Provider_Contract_Test` | Provider unit | Repository-relative path to the provider contract test |
| `Consumer_Contract_Test` | Consumer unit | Repository-relative path to the consumer contract test |

**Same-change-set completeness rule**: When an Interface_Registry entry is added or modified, all four columns above MUST be present in the same change set. An entry is incomplete and fails review until all four are present.

**Prose `Shape` rows are illustrative only**: The `Shape` field in existing contract entries is illustrative and does not override the schema file. Provider and consumer assertions test the schema, not the prose. See [`integration-contracts.md`](./integration-contracts.md) for the full Schema_As_Source_Of_Truth rule.

```markdown
# Interface Registry — Cross-Team Contracts

## Contract: Approval Events → Notification Triggers

| Field | Value |
|-------|-------|
| Provider | team-core (Unit 2: Approval Flow) |
| Consumer | team-integration (Unit 4: Integration Flow) |
| Interface | `IDomainEngineService.ProgressStep` fires workflow events |
| Shape | `NotifyWorkflowEvent(documentId: int, eventType: WorkflowEventType)` |
| Event Types | `Approved`, `Rejected`, `SentBack`, `Reassigned`, `Escalated` |
| Available At Gate | Construction (provider ~40% complete) |
| Fallback | Consumer mocks `INotificationService` until provider delivers |

## Contract: All Backend APIs → Frontend

| Field | Value |
|-------|-------|
| Provider | team-core + team-admin (Units 1-3) |
| Consumer | team-integration (Unit 5: Frontend) |
| Interface | REST API endpoints per `component-methods.md` |
| Shape | See `aidlc-docs/inception/application-design/component-methods.md` |
| Available At Gate | Construction (all backend units complete) |
| Fallback | Frontend uses mock API service layer until backends are ready |

## Contract: Entity Definitions → All Teams

| Field | Value |
|-------|-------|
| Provider | team-core (Unit 0: Foundation) |
| Consumer | team-admin, team-integration |
| Interface | Domain entities + repository interfaces |
| Shape | `LP.<ServiceName>.Domain/Entities/` and `Domain/Interfaces/` |
| Available At Gate | Inception (Unit 0 is first to complete) |
| Fallback | None — Unit 0 must complete before other teams start |
```

Each contract entry must include:
- Provider and consumer team + unit
- The interface shape (not implementation details)
- `available_at_gate` — when the consumer can expect the interface to be ready
- A mandatory fallback — what the consumer does if the provider is delayed
- Schema file path (repository-relative) per [`integration-contracts.md`](./integration-contracts.md)
- Provider_Contract_Test path (owned by provider unit)
- Consumer_Contract_Test path (owned by consumer unit)
- Schema technology (per-platform defaults in `integration-contracts.md`)

### 4. `shared/org-constraints.md` — Organization-Wide Blocking Rules

Rules that apply to ALL teams as hard constraints. These override any team-level decisions.

```markdown
# Organization Constraints — Procurement Platform

## Security Baseline (Blocking)
- `[AuthorizePage()]` on all controllers — no exceptions except health endpoints
- No stack traces in production error responses
- FluentValidation on all commands/queries — no manual validation in handlers
- JWT secrets from `IAppConfiguration` — never hardcoded

## API Standards (Blocking)
- All routes: `/api/v1/[controller]`
- All responses use the standard envelope (`serviceCallSucceeded`, `validationErrors`, `error`)
- No raw `HttpClient` — use `InternalServiceBase` for service-to-service calls

## Approved Libraries (Blocking)
- ORM: Entity Framework Core only (no Dapper)
- DI: Autofac only (no built-in .NET DI for app types)
- Serialization: `System.Text.Json` only (no Newtonsoft)
- Validation: FluentValidation only
- Logging: Serilog only

## Test Standards (Blocking)
- NUnit for unit tests, xUnit for integration tests
- AAA pattern with explicit comment blocks
- `Assert.That` fluent syntax — no `Assert.AreEqual`

## Data Versioning
- API versioning: `/api/v1/` prefix on all endpoints
- Database migrations: never edit after applied to any environment
```

## How Teams Use These Artifacts

### Before Starting Work
1. AI agent loads `shared/org-constraints.md` — hard constraints
2. AI agent loads its team's `context-extension.md` — ownership boundaries
3. AI agent loads `shared/interface-registry.md` — dependency contracts
4. AI agent checks if provider interfaces are available or uses fallback

### During Code Generation
- Agent only modifies files listed in "Owned Paths"
- Agent appends to "Shared Paths" — never rewrites
- Agent never touches "Off-Limits Paths"
- If a cross-team interface is needed but not yet available, agent uses the declared fallback

### At Integration
- Team lead reviews `interface-registry.md` to verify all contracts are fulfilled
- Integration tests validate cross-team interfaces
- Merge conflicts in shared files (like `ServiceStartup.cs`) are resolved by the team lead

## Team Assignment for This Project

Based on the unit-of-work decomposition and dependency graph:

| Team | Units | Key Deliverables |
|------|-------|-----------------|
| team-core | Unit 0, Unit 1, Unit 2 | Foundation, submission flow, approval engine |
| team-admin | Unit 3 | User/vendor/chain CRUD, reports, dashboard |
| team-integration | Unit 4, Unit 5 | Notifications, ERP integration, frontend UI |

### Parallelization Timeline

```
Week 1:  team-core → Unit 0         (team-admin and team-integration blocked)
Week 2:  team-core → Unit 1         team-admin → Unit 3 (parallel)
Week 3:  team-core → Unit 2         team-admin → Unit 3 tests
Week 4:  team-integration → Unit 4  (needs Unit 2 approval events)
Week 5:  team-integration → Unit 5  (needs all backend APIs)
```

### Critical Path
Unit 0 → Unit 1 → Unit 2 → Unit 4 → Unit 5 (team-core then team-integration)

Unit 3 (team-admin) runs in parallel with Units 1-2, saving ~1 week of wall-clock time.

## Do / Don't

| Do | Don't |
|----|-------|
| Create `context-extension.md` per team before any code generation | Let agents modify files outside their owned paths |
| Declare cross-team dependencies in `interface-registry.md` | Discover interface mismatches at merge time |
| Include a fallback for every cross-team contract | Block a consumer team waiting for a provider |
| Use `shared/org-constraints.md` for platform-wide rules | Duplicate org rules in each team's context-extension |
| Append to shared files (`ServiceStartup.cs`) | Rewrite shared files from scratch |
| Review interface contracts before integration | Assume teams will produce compatible interfaces |
