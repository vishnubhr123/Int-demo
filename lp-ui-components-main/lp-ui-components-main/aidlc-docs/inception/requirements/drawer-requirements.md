# Drawer Component — Requirements

## Intent Analysis

- **User Request**: Build a Drawer component from the design-system specifications
- **Request Type**: New Feature
- **Scope**: Single component (molecule tier) with two variants
- **Complexity**: Moderate — overlay with accessibility, focus management, resize behavior

## Functional Requirements

### FR-1: Base Drawer Shell — `persona:component-consumer`

The library exposes a generic `Drawer` molecule that renders a side-attached overlay panel. The component is controlled (consumer owns `open` state), renders nothing when closed, and provides a surface with header, scrollable body, and optional sticky footer. The base shell is the composition target for both the compact utility variant and the resizable variant.

### FR-2: Side Panel Variant (compact, fixed-width) — `persona:component-consumer`

When `variant="panel"` (default), the Drawer renders a compact, fixed-width (~302px default) side panel attached flush to the viewport edge (top, right, bottom). Width is configurable via prop but does not resize at runtime. The panel has a white surface, primary-blue leading edge accent, sticky header with title + close icon, scrollable body, and sticky footer with secondary (left) and primary (right) actions.

### FR-3: Resizable Variant — `persona:component-consumer`

When `variant="resizable"`, the Drawer renders a full-height side-attached panel with a visible inboard-edge resize handle. The user can drag the handle to change the panel width between a configurable minimum and 90vw maximum. Default width is configurable by the consumer. The resize handle uses a narrow visible affordance with a larger pointer hit area.

### FR-4: Modal Behavior — `persona:component-consumer`

When `modal={true}` (default), the Drawer:
- Renders a scrim behind the panel
- Locks background scroll (`document.body.style.overflow = 'hidden'`)
- Traps keyboard focus within the drawer (Tab/Shift+Tab cycle)
- Moves focus into the drawer on open (to close button or first focusable)
- Restores focus to the previously-focused element on close
- Makes underlying content inert to pointer interaction

### FR-5: Dismissal — `persona:component-consumer`

The Drawer supports dismissal via:
- Close icon button in the header (always rendered when `dismissible={true}`)
- Escape key (when `dismissible={true}`)
- Scrim/backdrop click is disabled by default for utility drawers with staged changes; enabled via `closeOnBackdropClick` prop

### FR-6: Slide-In Animation — `persona:component-consumer`

The Drawer animates on open/close with a CSS slide-in transition from the attached edge (~200–300ms ease). The animation is always present (no opt-out needed per user decision).

### FR-7: Portal Rendering — `persona:component-consumer`

A `portal` prop (boolean, default `true`) controls whether the Drawer mounts via `ReactDOM.createPortal` to `document.body` or renders in-place within the component tree. Portal ensures correct stacking context; in-place supports Shadow DOM use cases.

### FR-8: Attachment Side — `persona:component-consumer`

A `side` prop (`'left' | 'right'`, default `'right'`) determines which viewport edge the drawer attaches to. The slide-in animation direction matches the side.

### FR-9: Web Component Wrapper — `persona:component-consumer`

The Drawer ships as both:
- A React component (`<Drawer>`) for direct import
- A Custom Element (`<lp-drawer>`) with Shadow DOM, following the existing `ModalWebComponent.ts` pattern. Events: `drawer-close`, `primary-action`, `secondary-action`.

### FR-10: Footer Actions — `persona:component-consumer`

The sticky footer supports:
- A `secondaryAction` prop (label string) rendered left-aligned
- A `primaryAction` prop (label string) rendered right-aligned
- Corresponding `onSecondaryAction` and `onPrimaryAction` callbacks
- A `footer` prop (ReactNode) for fully custom footer content, overriding the default buttons
- `loading` and `primaryDisabled` props that disable the primary button

## Non-Functional Requirements

### NFR-1: Accessibility

- Role: `dialog` with `aria-modal="true"` for modal drawers
- `aria-labelledby` pointing to the visible title
- `aria-describedby` optional for instructional copy
- Close button with accessible name ("Close")
- Focus trap when modal
- Focus restoration on close
- Escape key handling

### NFR-2: Styling

- CSS classes with CSS custom properties (no inline styles for visuals)
- `<style>` block rendered inline (works in both light DOM and Shadow DOM)
- All colors via `var(--lp-*, fallback)` from `tokens.css`
- BEM-style class naming: `.lp-drawer`, `.lp-drawer__header`, `.lp-drawer__body`, `.lp-drawer__footer`

### NFR-3: Performance

- No renders when `open={false}` (unmount entirely)
- Resize drag uses `requestAnimationFrame` or direct style mutation (no React state per pixel)
- Scrim and panel are separate DOM layers for GPU compositing

### NFR-4: Design Token Compliance

- All colors, fonts, radii, and spacing reference `--lp-*` custom properties
- Default width for panel variant: 302px
- Header/body padding: 20px
- Border radius: `var(--lp-radius, 6px)`
- Control height for close button: `var(--lp-control-height-md, 40px)`

### NFR-5: Storybook Documentation

- Stories with autodocs covering both variants
- Interactive controls for all props
- Story title: `'Molecules/Drawer/React'` and `'Molecules/Drawer/Web Component'`

## Personas

This library has a single persona:

- `persona:component-consumer` — A developer consuming the `lp-ui-components` library to build application UIs. They need well-typed, accessible, themeable components with clear prop APIs and Storybook documentation.
