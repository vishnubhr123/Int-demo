# User Stories — SplitActionButton

> Breakdown approach: **Feature-based**. Each story is Independent, Negotiable,
> Valuable, Estimable, Small, Testable (INVEST). Every "As a ..." clause references
> exactly one Persona_Id (`persona:<id>`) per `.kiro/steering/personas-hierarchy.md`.
> Every story carries a `Layers` tag from `{data, API, UI, notifications}` per
> `.kiro/steering/decomposition-strategy.md`.

---

## US-1 — Consume a split-action control in React
**As a** `persona:ui-consumer-developer`, **I want** a `SplitActionButton` React component that
fuses a primary action with a chevron menu of secondary actions, **so that** I can offer a
main command plus related actions in one governed control without building it myself.

**Layers**: UI

**Acceptance Criteria**
- Importing `SplitActionButton` from the library renders a primary segment (label +
  optional `primaryIcon` + `onPrimaryClick`) fused with a chevron segment.
- Props are fully typed with JSDoc; `menuItems` accepts items and separators.
- A Storybook story exists at `Atoms/Button` → `Split Actions` and responds to the
  `variant` arg.
- The component is exported from `src/index.ts` and as the `./SplitActionButton` package entry.

Traces to: FR-1, FR-4.

---

## US-2 — Run a primary or secondary action predictably
**As a** `persona:app-end-user`, **I want** the main action to be one click and the related
actions one click away under the chevron, **so that** I complete the common task fast and
reach alternates without the primary button changing under me.

**Layers**: UI

**Acceptance Criteria**
- Clicking the primary segment runs the primary action.
- Opening the chevron and selecting an item runs that item's action immediately via
  `onMenuSelect(itemId)`; the primary segment's label/handler do not change.
- Menu items support destructive styling, disabled state, and separators.
- The menu is keyboard operable (open, arrow keys, Escape) and closes on outside click;
  the trigger exposes `aria-haspopup`/`aria-expanded`.

Traces to: FR-2, FR-6.

---

## US-3 — Match Button's variant, size, and disabled behaviour
**As a** `persona:ui-consumer-developer`, **I want** the split control to accept the same
`variant`, `size`, and `disabled`/`loading` props as `Button`, **so that** it stays visually
consistent with the rest of the design system.

**Layers**: UI

**Acceptance Criteria**
- `variant` supports `primary | secondary | text | danger | link-button | ghost`; chevron
  chrome mirrors the chosen variant.
- `size` supports `sm | md | lg` (default `md`) via `resolveControlHeight`; both segments
  share the resolved height.
- `disabled` and `loading` disable both segments; styling uses `var(--lp-*)` tokens only.

Traces to: FR-3, NFR-1.

---

## US-4 — Use the control as a Web Component
**As a** `persona:ui-consumer-developer`, **I want** `<lp-split-action-button>` as a Custom
Element modeled on `<lp-button>`, **so that** I can use it in plain-HTML or non-React hosts
with the same behaviour.

**Layers**: UI

**Acceptance Criteria**
- `<lp-split-action-button>` renders in Shadow DOM; scalar props map to attributes
  (`variant`, `primary-label`, `primary-icon`, `menu-align`, `menu-aria-label`, `size`,
  `disabled`, `loading`, `class-name`).
- Menu items settable via the `menuItems` JS property or a `menu-items` JSON attribute; a
  malformed JSON attribute throws a descriptive error (fail loud).
- `primary-click` and `menu-select` (`detail.itemId`) events bubble and are `composed`.
- Auto-registered in `src/global.ts`; `register.ts` side-effect entry exists; package WC
  export `./split-action-button` and `sideEffects` glob added; the underlying DropdownMenu
  runs non-portal so styles stay in the shadow root.

Traces to: FR-5, NFR-2, NFR-4.
