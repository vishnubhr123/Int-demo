# Drawer Component — Clarification Questions

## Q1: Scope — Which drawer variant(s) do you want to build?

The design-system defines two drawer molecules:

- **A) Drawer / Side Panel** — Compact (~302px), fixed-width, utility panel for filters, columns, settings. Modal with sticky header/footer.
- **B) Resizable Drawer** — Larger, user-resizable edge-attached panel for document previews, side-by-side comparisons.
- **C) Both** — Build both as a single `Drawer` component with variants, or as two separate components.
- **D) Just the base Drawer shell** — A generic reusable drawer primitive that the DataGrid's GridManagementDrawer (column manager, filter manager) would compose later.

[Answer]: C — Both. Build a base Drawer shell that supports both the compact side panel and resizable variants.

---

## Q2: Relationship to DataGrid

The design-system's `grid-management-drawer` pattern (filter manager, column manager, view manager) composes the Drawer shell. Should this AI-DLC scope include:

- **A) Only the generic Drawer component** — DataGrid integration is a separate future unit.
- **B) Drawer + GridManagementDrawer integration** — Wire it into the existing DataGrid for column/filter management in this same pass.
- **C) Other** — Describe below.

[Answer]: A — Only the generic Drawer component. DataGrid integration is a separate future unit.

---

## Q3: Web Component support

Per project conventions, most molecules are React-only unless Web Component wrapping adds value. Should the Drawer:

- **A) React only** — No Web Component wrapper needed.
- **B) React + Web Component** — Include `DrawerWebComponent.ts` and `register.ts`.

[Answer]: B — React + Web Component.

---

## Q4: Resizable behavior (if Resizable Drawer is in scope)

If building the resizable variant:

- **A) Pointer drag only** — User drags the inboard edge to resize.
- **B) Pointer drag + keyboard** — ArrowLeft/ArrowRight on a focusable separator handle.
- **C) Skip** — Resizable Drawer is not in scope for this pass.

[Answer]: A — Pointer drag only.

---

## Q5: Animation

Should the drawer animate on open/close?

- **A) Yes** — Slide-in from the side with a CSS transition (~200–300ms).
- **B) No** — Instant mount/unmount.
- **C) Optional prop** — Consumer decides via a `disableAnimation` or `animated` prop.

[Answer]: A — Yes, slide-in from the side with a CSS transition.

---

## Q6: Portal rendering

Should the drawer render via a React portal (appended to `document.body`) or render in-place?

- **A) Portal by default** — Ensures stacking context correctness.
- **B) In-place by default** — Consumer wraps in portal if needed.
- **C) Configurable prop** — `portal?: boolean` (default true).

[Answer]: C — Configurable prop (`portal?: boolean`).

---
