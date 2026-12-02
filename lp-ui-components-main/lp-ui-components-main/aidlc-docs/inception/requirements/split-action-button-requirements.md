# Requirements — SplitActionButton

## Intent Analysis
- **User Request**: Build a `SplitActionButton` atom (the `atoms-button--split-actions`
  Storybook story) and provide it as **both** a React component and a Web Component,
  modeled on the existing `Button`.
- **Request Type**: New Feature (atomic component) + Enhancement (Web Component parity).
- **Scope Estimate**: Single Component (`src/components/atoms/SplitActionButton/`).
- **Complexity Estimate**: Simple–Moderate (composition of two governed components;
  Shadow-DOM styling + attribute/property/event bridging).
- **Depth**: Minimal–Standard. Request and shipped code are unambiguous; no open
  clarifying questions.

## Context (Brownfield)
This is a reusable UI component library. Conventions are codified in
`.kiro/steering/project-conventions.md` (atomic design, CSS-token styling, Web
Component wrapping rule, sizing) and the read-only `design-system/` reference. The
new control composes two existing governed components:
- `Button` (`src/components/atoms/Button/`) — primary segment chrome + variants/sizes.
- `DropdownMenu` (`src/components/molecules/DropdownMenu/`) — menu surface, keyboard
  nav, outside-click dismissal, focus management.

> Naming note: this file is feature-scoped (`split-action-button-requirements.md`) to
> match the repo's established convention (e.g. `icon-expansion-requirements.md`,
> `datagrid-charts-requirements.md`). The generic `requirements.md` belongs to the
> DataGrid Design System Alignment feature and is not touched here.

## Functional Requirements

### FR-1 — Split control: primary action fused with a secondary-action menu
A `SplitActionButton` renders a primary command segment (label + optional icon + click
handler) fused with a chevron segment that opens a menu of secondary actions. The two
segments read as one visual control.
- **Serves**: `persona:ui-consumer-developer`, `persona:app-end-user`

### FR-2 — Menu actions execute immediately and never replace the primary action
Selecting a menu item fires a selection callback immediately with the item id. It does
not change the primary segment's label or handler. Menu entries support label, optional
icon, destructive styling, disabled state, and separators.
- **Serves**: `persona:app-end-user`

### FR-3 — Variant, size, and disabled parity with Button
The control accepts the same `variant` set as `Button` (`primary | secondary | text |
danger | link-button | ghost`), the shared `size` tier (`sm | md | lg`, default `md`
via `resolveControlHeight`), and a `disabled`/`loading` state that applies to both
segments. Chevron chrome mirrors the chosen variant.
- **Serves**: `persona:ui-consumer-developer`

### FR-4 — Available as a React component
Exported from the library barrel (`src/index.ts`) and as a dedicated package entry
(`./SplitActionButton`), with full TypeScript types and JSDoc, and a Storybook story
at `Atoms/Button` → `Split Actions`.
- **Serves**: `persona:ui-consumer-developer`

### FR-5 — Available as a Web Component (`<lp-split-action-button>`)
Provided as a Custom Element with Shadow DOM, modeled on `<lp-button>`: scalar props via
attributes; menu items via a `menuItems` JS property or a `menu-items` JSON attribute;
`primary-click` and `menu-select` events (bubbling + composed). Auto-registered in
`src/global.ts`; side-effect `register.ts` entry; package WC export `./split-action-button`.
- **Serves**: `persona:ui-consumer-developer`

### FR-6 — Accessible, keyboard-operable menu
The chevron menu is keyboard operable (open, arrow navigation, Escape to close, focus
return) and announced via the trigger's `aria-haspopup`/`aria-expanded`; the control
exposes a `role="group"` with an accessible label. This behaviour is inherited from the
governed `DropdownMenu`.
- **Serves**: `persona:app-end-user`

## Non-Functional Requirements

### NFR-1 — Design-system fidelity (styling)
Styling uses CSS classes + `var(--lp-*)` tokens (with fallbacks) in an inline `<style>`
block — no inline style objects for visual appearance, no raw hex. Conforms to
`.kiro/steering/project-conventions.md` "Component Styling".

### NFR-2 — Shadow-DOM safety
The Web Component must render correctly inside a shadow root. The underlying
`DropdownMenu` is used in **non-portal** mode so its surface and `<style>` live inside
the shadow root (per the convention banning `createPortal` in WC wrappers).

### NFR-3 — No regression
Existing library build, type-check, and test suite remain green. New component ships
with its own Storybook stories.

### NFR-4 — Fail loud on authoring errors
A malformed `menu-items` JSON attribute throws a descriptive error rather than silently
rendering an empty menu (developer/authoring error, not runtime-data condition).

## Out of Scope
- Changing the public contract of `Button` or `DropdownMenu`.
- Backend, data, or infrastructure changes (none exist for this library).
- New design tokens (the component reuses existing `--lp-*` tokens).

## Key Requirements Summary
A single governed atom delivering a primary + secondary-action split control, shipped as
both a React component and a Shadow-DOM-safe Web Component, at full variant/size/disabled
parity with `Button`, reusing `DropdownMenu` for menu behaviour and accessibility.
