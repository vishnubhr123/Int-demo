---
steering-version: 1.0.0
inclusion: always
applies-to: [product, engineering, team-lead]
---

# Personas Hierarchy

> Defines the three-level persona hierarchy used across the AI-DLC lifecycle, the canonical schema for Application_Persona files, and the resolution rules that ensure every `persona:<id>` reference in inception artifacts points to a real, governed definition.

## When This Applies

This file applies whenever a persona is created, referenced, specialized, or validated:

1. **Inception** — product defines Application_Persona files and references them in user stories and functional requirements.
2. **Spec authoring** — engineers may create Capability_Persona specializations scoped to a feature cluster.
3. **Inception_Completion_Gate** — the gate validates that every `persona:<id>` reference resolves before inception is marked complete.
4. **Governance** — adding, removing, or renaming an Application_Persona is a steering-style change routed through `governance.md`.

## Persona_Id Format

A Persona_Id is a literal prefix `persona:` followed by a kebab-case name.

- Regex: `persona:[a-z][a-z0-9-]*` where the name portion does not end in a hyphen.
- Valid examples: `persona:approver`, `persona:vendor-admin`, `persona:facility-manager`.
- Invalid examples: `persona:Approver` (uppercase), `persona:-admin` (leading hyphen), `persona:vendor-` (trailing hyphen).

## Three-Level Hierarchy

### Level 1 — Application_Persona

The canonical, stable definition of a user role. Each Application_Persona lives in exactly one file:

```
aidlc-docs/inception/personas/<persona-id>.md
```

where `<persona-id>` is the kebab-case name portion of the Persona_Id (without the `persona:` prefix).

Application_Persona files are the single source of truth for the eight schema attributes defined below. No other artifact may set the canonical values of those attributes for that Persona_Id.

### Level 2 — Capability_Persona

An optional specialization scoped to a feature cluster. Capability_Persona files live alongside the spec that needs them:

```
.kiro/specs/<feature>/personas/<id>.md
```

Rules:

- MUST declare `inherits-from: persona:<parent-id>` referencing an existing Application_Persona.
- May override only attributes that genuinely differ for the feature context.
- Forbidden from appearing inside an Application_Persona file or inside `aidlc-docs/inception/personas/`.

### Level 3 — Story_Persona

A Story_Persona is always a reference in `persona:<id>` form — never a redefinition.

Rules:

- Always expressed as the literal string `persona:<id>`.
- Forbidden from setting any of the eight schema attributes inline.
- Every user story's "As a ..." clause MUST reference exactly one Persona_Id in literal `persona:<id>` form.

## Application_Persona_Schema

Every Application_Persona file MUST contain all eight of the following attributes:

| # | Attribute | Description |
|---|-----------|-------------|
| 1 | `id` | The full Persona_Id in `persona:<name>` form |
| 2 | `display-name` | Human-readable label (e.g., "Vendor Administrator") |
| 3 | `goals` | What this persona is trying to accomplish |
| 4 | `success-measures` | How the persona judges whether the system helps them succeed |
| 5 | `pain-points` | Frustrations or obstacles the persona faces today |
| 6 | `decision-authority` | What this persona can approve, reject, or escalate |
| 7 | `environment` | Devices, connectivity, time constraints, physical context |
| 8 | `knowledge-level` | Domain expertise and technical proficiency |

## Core Rule — Personas Are Referenced, Not Redefined

No artifact other than the Application_Persona file at `aidlc-docs/inception/personas/<persona-id>.md` may set the canonical values of the eight schema attributes for that Persona_Id. All other artifacts — user stories, functional requirements, Capability_Persona files, design documents — reference the persona by its Persona_Id and inherit the canonical definition.

## Functional_Requirement Citation Rule

Every Functional_Requirement MUST cite at least one Persona_Id it serves. A requirement that cannot name the persona it benefits is incomplete and blocks inception completion.

## Alias Mechanism

When an Application_Persona is renamed, an alias row bridges old references to the new Persona_Id during a deprecation window.

### Registry Location

```
aidlc-docs/inception/personas/aliases.md
```

### Registry Schema

| Column | Description |
|--------|-------------|
| `old-id` | The deprecated Persona_Id (full `persona:<name>` form) |
| `new-id` | The replacement Persona_Id (full `persona:<name>` form) |
| `deprecated-at` | ISO 8601 date when the rename took effect |
| `expires-at` | ISO 8601 date when the alias stops resolving |

### Validation Rule

```
expires-at = deprecated-at + 180 days
```

The window is a fixed 180 calendar days, platform-independent.

### Resolution Behavior

- While active (`today < expires-at`): both old and new Persona_Id resolve to the same Application_Persona.
- After `expires-at`: only the new id resolves; references to the old id become unresolved and block the Inception_Completion_Gate.

### Governance

Adding an alias entry is a steering-style change routed through `governance.md`. No parallel approval track.

## Inception_Completion_Gate — Persona-Reference Resolution Check

The Inception_Completion_Gate extends its validation to verify that every `persona:<id>` occurrence in inception artifacts resolves to a real definition.

### Scan Scope

Every artifact under `aidlc-docs/inception/` is scanned for `persona:<id>` occurrences.

### Persona_Scan_Exclusions

The following categories are excluded from the persona-reference scan:

| # | Exclusion | Rationale |
|---|-----------|-----------|
| 1 | Canonical Application_Persona files at `aidlc-docs/inception/personas/<persona-id>.md` | These are definitions, not references |
| 2 | The alias registry at `aidlc-docs/inception/personas/aliases.md` | Contains old-id values by design |
| 3 | Text inside fenced code blocks (delimited by triple backticks) | Example or illustrative content |
| 4 | Text inside HTML or Markdown comments | Non-rendered content |
| 5 | Text inside block quotes (lines beginning with `>`) | Quoted or illustrative content |

### Resolution Paths

A `persona:<id>` reference resolves if any of the following is true:

1. An Application_Persona file exists at `aidlc-docs/inception/personas/<id>.md`.
2. An active alias row maps the id to a valid Application_Persona (`today < expires-at`).
3. A Capability_Persona exists whose `inherits-from` chain ultimately reaches an Application_Persona file.

### Gate Behavior

- **Unresolved reference** → blocks inception completion. Logs one `persona-reference-unresolved` event per failure with: file path, line number, and the unresolved Persona_Id.
- **All resolved** → logs a single `persona-references-resolved` event with the count of references checked.
- **FR citation check** → every Functional_Requirement must cite at least one Persona_Id. Missing citation logs `persona-reference-unresolved` for the FR file.

All audit events use the format defined in [`unit-sizing-guardrails.md`](./unit-sizing-guardrails.md).

## Governance

Adding, removing, or renaming an Application_Persona is a steering-style change routed through `governance.md`: PR with `steering-version:` bump, CODEOWNERS approval, and manifest update. No parallel approval track exists for persona changes.

Renames MUST create an alias row in `aidlc-docs/inception/personas/aliases.md` with the 180-day deprecation window before the old Application_Persona file is removed.

## Precedence

1. Safety and compliance rules always win.
2. The "personas are referenced, not redefined" rule is non-negotiable: no artifact outside the canonical Application_Persona file may set schema attribute values for that Persona_Id.
3. The Inception_Completion_Gate persona-reference check is mechanical: unresolved references block completion with no exemption path.
4. Alias expiration is fixed at 180 calendar days from `deprecated-at`. No extensions.
5. Governance for persona changes flows exclusively through `governance.md`. This file defines the hierarchy and validation rules; `governance.md` defines the change path.
