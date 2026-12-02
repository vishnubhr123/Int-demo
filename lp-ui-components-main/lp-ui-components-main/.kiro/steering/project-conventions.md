---
steering-version: 1.2.0
inclusion: always
applies-to: [engineering]
---

# LP UI Controls – Project Conventions

> Workspace-specific conventions for the `lp-ui-components` component library. Where this file conflicts with the platform-wide `technology-stack.md`, this file takes precedence for this repository.

## Architecture

- This is a **reusable UI component library** built with React.
- Components are exposed as both **React components** and **Web Components** (Custom Elements).
- Components are built from scratch using the Convergence design-system tokens for styling — no third-party UI framework.
- AG Grid is used for the DataGrid component specifically.

## Design System Reference (`design-system/`)

- The `design-system/` folder is a **read-only design reference**. Never modify any files in it.
- Use it only as visual and structural design guidance (layout, spacing, visual hierarchy, component inventory).
- **Do NOT copy props, interfaces, or type definitions** from `design-system/` into component implementations. Props are defined independently in this library based on the Convergence design tokens and our own component design rules.
- If a design-system spec conflicts with the implementation approach, the implementation approach wins.

### AG Grid Design Reference

For the DataGrid component, consult these design-system files for visual and interaction guidance:

- `design-system/patterns/ag-grid-design-system.md` — Master doctrine: theming API, density tiers, container contract, floating filters, sorting/filtering, cell renderer rules, staleness gate, checkbox parity, and governed atom reuse.
- `design-system/components/molecules/grid-region-state.yaml` — Loading, empty, no-results, and error states inside the grid.
- `design-system/components/molecules/data-table-header-tools.yaml` — Table-level toolbar (refresh, export, columns, density, saved views).
- `design-system/components/molecules/inline-cell-action.yaml` — Row-scoped actions inside cells.
- `design-system/components/molecules/row-selection-bulk-action.yaml` — Multi-row selection and bulk actions.
- `design-system/components/molecules/set-filter.yaml` — Inclusion-model column set filter.
- `design-system/components/molecules/pagination-result-count.yaml` — Pagination and result count footer.

These files define **what the grid should look and behave like**. Implementation decisions (AG Grid API usage, prop shape, TypeScript interfaces) are owned by this library — not derived from design-system YAML fields.

## Component Design Rules

1. **Build components from scratch** using Convergence design-system tokens (colors, spacing, radius, typography). No third-party UI framework dependency.
2. **Every new component** should be available as:
   - A React component (direct import)
   - A Web Component (Custom Element with Shadow DOM) via a `<Name>WebComponent.ts` wrapper and `register.ts` side-effect entry
   - Exception: composite/utility components (e.g., CheckboxGroup, RadioGroup, Toast, DateRangePicker, MultiSelect, AlertInlineMessage) may ship as React-only when Web Component wrapping adds no value. Document the rationale in the component's `index.ts`.
3. **Fully dynamic** – All configuration via props/data. No hardcoded values.
4. **Naming must be generic** – No domain-specific names (no "invoice", "order", etc.). Use neutral names like `Tag`, `DataGrid`, `Card`.
5. **Self-contained styles** – Components must bundle their own CSS. Consumers should not need to import stylesheets separately.
6. **TypeScript first** – Full type definitions with JSDoc documentation on all props.
7. **Storybook docs** – Every component must have stories with autodocs for visual testing and documentation.

## Component Sizing

All interactive controls (buttons, inputs, selects, etc.) support the shared `ComponentSize` type via a `size` prop. The sizing system is centralized in `src/tokens.ts` and must be used consistently across all new components.

### Size Tokens (single source of truth: `src/tokens.ts`)

| Size | Height | Use case |
|------|--------|----------|
| `'sm'` | 32px | DataGrid cells, compact toolbars, dense forms |
| `'md'` | 40px | Default for all standalone forms and page actions |
| `'lg'` | 48px | Hero sections, spacious layouts, onboarding flows |

### How to add sizing to a new component

1. **Import the helper** in your component file:
   ```ts
   import { resolveControlHeight } from '../../tokens';
   ```

2. **Add the prop** to your types file:
   ```ts
   /**
    * Control height.
    * - `'sm'` — 32px
    * - `'md'` — 40px (default)
    * - `'lg'` — 48px
    * @default 'md'
    */
   size?: import('../../tokens').ComponentSize;
   ```

3. **Resolve and apply** in the component:
   ```ts
   const controlHeight = resolveControlHeight(size);
   // Pass as a CSS custom property — never in inline style for visual appearance
   const cssVars = { '--lp-btn-height': controlHeight } as React.CSSProperties;
   ```

4. **Do NOT** hardcode `'40px'` or any pixel value for control height — always use `resolveControlHeight(size)` passed as a CSS custom property.

5. **Add a `size` argType** in the component's Storybook meta:
   ```ts
   argTypes: {
     size: { control: 'select', options: ['sm', 'md', 'lg'] },
   }
   ```

### Components that support `size` today

- **Button** — controls button height and icon-only square size
- **SingleSelect** — controls trigger height
- **InputField** — controls input field height
- **Tag** — controls tag min-height and font-size tier

### Design rules

- Default is always `'md'` (40px). Consumers who don't pass `size` get the standard control height.
- Never invent component-specific size names. Use the shared `ComponentSize` type.
- The `CONTROL_HEIGHTS` map and `resolveControlHeight` function are exported from the barrel for consumers who need the raw values.

## Component Styling

All components use **CSS classes with CSS custom properties** for styling. No inline `style` objects for visual appearance — only CSS custom property assignments.

### Architecture

1. **`<style>` block in JSX** — Each component renders a `<style>{COMPONENT_STYLES}</style>` tag containing all its CSS. This works in both light DOM (React) and Shadow DOM (Web Components).
2. **CSS classes for all visual styles** — Layout, colors, borders, typography, states.
3. **CSS custom properties for dynamic values** — Props like `color`, `size`, `width` are passed as `style={{ '--lp-tag-color': color }}`.
4. **`className` is the single override mechanism** — Consumers override styles via their own CSS classes. No ambiguity between `style` and `className`.

### Global Token Layer (`src/tokens.css`)

All shared colors, fonts, radii, and sizing live in `src/tokens.css` as `:root`-level `--lp-*` custom properties. Component CSS references these via `var(--lp-color-primary, #005390)` (with fallback).

Consumers can re-theme all components by overriding tokens at `:root`:
```css
:root { --lp-color-primary: hotpink; }
```

### Token Naming Convention

```
# ─── Brand ───
--lp-color-primary            Brand primary (#005390)
--lp-color-primary-highlight  Brand primary highlight (#d8eaf6)
--lp-color-primary-hover      Brand primary hover (#032843)

# ─── Text ───
--lp-color-text               Default text color
--lp-color-text-muted         Muted/secondary text
--lp-color-text-inverse       White text on dark bg

# ─── Background ───
--lp-color-surface            White background
--lp-color-subtle             Subtle background (#f8fafc)
--lp-color-hover              Hover background
--lp-color-disabled-bg        Disabled background

# ─── Border ───
--lp-color-border             Default border
--lp-color-border-field       Field border (slightly darker)
--lp-color-border-input       Input border (darker still)

# ─── Status ───
--lp-color-danger             Danger/destructive
--lp-color-success            Success
--lp-color-warning            Warning
--lp-color-caution            Caution accent
--lp-color-caution-text       Caution text

# ─── Input states ───
--lp-color-input-error        Input error border
--lp-color-input-error-text   Input error text
--lp-color-input-error-ring   Error focus ring
--lp-color-input-success-ring Success focus ring
--lp-color-input-caution-ring Caution focus ring
--lp-color-input-focus-ring   Focus ring (primary)
--lp-color-input-disabled-bg  Disabled background
--lp-color-input-disabled-text  Disabled text

# ─── Controls (checkbox, radio, switch) ───
--lp-color-control-selected        On color
--lp-color-control-selected-ring   Selected ring
--lp-color-control-selected-disabled  Disabled selected
--lp-color-control-off             Off color
--lp-color-control-off-border      Off border
--lp-color-control-error           Control error (distinct from input error)

# ─── Typography ───
--lp-font-family              UI font stack
--lp-font-family-numeric      Numeric/tabular font stack
--lp-font-family-icon         Icon font (Font Awesome 7 Sharp)

# ─── Sizing ───
--lp-control-height-sm        32px
--lp-control-height-md        40px
--lp-control-height-lg        48px

# ─── Radius ───
--lp-radius                   Standard border radius (6px)
--lp-radius-full              Pill radius (9999px)

# ─── Focus ───
--lp-focus-ring-width         Focus ring width (4px)
--lp-focus-ring-color         Focus ring color (defaults to --lp-color-input-focus-ring)
```

### How to style a new component

1. **Define a `COMPONENT_STYLES` constant** with all CSS as a template string.
2. **Use `var(--lp-*, fallback)` for every color, font-family, and radius** — never raw hex.
3. **Render `<style>{COMPONENT_STYLES}</style>` as the first child** of the component's fragment.
4. **Use modifier classes for states** — `.lp-component--error`, `.lp-component--disabled`, `.lp-component--active`.
5. **Only CSS custom properties in inline `style`** — e.g., `style={{ '--lp-btn-height': controlHeight }}`.
6. **Pseudo-classes for interaction states** — `:hover`, `:focus-visible`, `:focus-within`, `:disabled`. Do NOT use `useState` for hover/focus tracking.
7. **Exception: computed positioning** — Tooltip/portal `top`/`left` values stay inline (runtime DOM measurements).

### Do NOT

- Use inline `style` objects for colors, fonts, borders, padding, or layout.
- Use `useState` to track hover or focus state (use CSS pseudo-classes).
- Define a local `const TOKENS = { ... }` object with hardcoded hex values.
- Import `FONT_FAMILY` from `../../tokens` for use in inline styles in **new** components (use CSS `var(--lp-font-family)` instead). Existing DataGrid sub-components still use `FONT_FAMILY` in inline styles — this is legacy and should not be copied.
- Use `.css` file imports (they don't work inside Shadow DOM).

### Web Component (Shadow DOM) Compatibility

The styling approach is designed to work inside Shadow DOM without modification:

1. **`<style>` blocks render inside the shadow root** — React's `createElement` places them in whatever DOM tree the component mounts into. When a Web Component calls `createRoot(shadowRoot.container)`, all component output (including `<style>`) lives inside the shadow root.
2. **CSS custom properties inherit through shadow boundaries** — `:root { --lp-color-primary: ... }` from `tokens.css` is accessible inside shadow roots via `var(--lp-color-primary)`.
3. **Fallback values guarantee standalone operation** — Every `var(--lp-*, fallback)` works even if `tokens.css` is never loaded.
4. **No `createPortal` in web component wrappers** — Web component wrappers do not set `portal={true}`, so all content renders inside the shadow root where the `<style>` block lives.
5. **No external `.css` file imports** — `import './Component.css'` injects styles into the document head, which does NOT penetrate shadow roots. We use inline `<style>` blocks instead.

## Data Loading

- Support both **offset-based** (`?offset=0&limit=25`) and **page-based** (`?page=1&size=25`) API pagination.
- Support **auth tokens** (Bearer, API key, custom) including async/refresh token patterns.
- Use `createFetcher` / `createPageFetcher` utilities for reusable API data source config.

## Tech Stack

- **React 19** – Component framework
- **AG Grid 35** – DataGrid component
- **TypeScript 6** – Type safety
- **Vite 8** – Build tool
- **Storybook 10** – Visual testing & documentation
- **Vitest 4** – Unit testing

## File Structure Convention — Atomic Design Hierarchy

Components are organized into atomic design tiers that mirror the design-system classification:

```
src/components/
├── atoms/                           # Single-purpose primitives (no child components)
│   └── <ComponentName>/
│       ├── <ComponentName>.tsx
│       ├── <ComponentName>WebComponent.ts
│       ├── <ComponentName>.stories.tsx
│       ├── <ComponentName>WebComponent.stories.tsx
│       ├── <ComponentName>.test.tsx
│       ├── register.ts
│       ├── types.ts
│       └── index.ts
├── molecules/                       # Composed from atoms, complex internal state
│   └── <ComponentName>/
│       ├── <ComponentName>.tsx
│       ├── <ComponentName>.stories.tsx
│       ├── types.ts
│       └── index.ts
├── organisms/                       # Full application sections (future)
└── templates/                       # Page-level compositions (future)
```

### Tier Classification Rule

A component's tier MUST match the design-system. If a spec exists at `design-system/components/atoms/<name>.yaml`, the component lives in `src/components/atoms/`. If at `design-system/components/molecules/<name>.yaml`, it lives in `src/components/molecules/`.

| Tier | Criteria | Current components |
|------|----------|-------------------|
| **atoms/** | Single-purpose control, no child components | Button, Icon, InputField, SingleSelect, CheckboxField, RadioField, SwitchField, TextareaField, Tag |
| **molecules/** | Composes atoms or has complex internal state | AlertInlineMessage, Breadcrumb, CheckboxGroup, CheckboxTree, DataGrid, DateRangePicker, FileUpload, Modal, MultiSelect, RadioGroup, Tabs, Toast, Tooltip |
| **organisms/** | Full application sections (nav shells, panels) | *(none yet)* |
| **templates/** | Complete page layouts | *(none yet)* |

Not all files are required for every component. The minimum set is: `<Name>.tsx`, `<Name>.stories.tsx`, `types.ts`, `index.ts`. Web Component files (`WebComponent.ts`, `WebComponent.stories.tsx`, `register.ts`) are added when the component supports Custom Element registration. Complex components like DataGrid may use subdirectories (`filters/`, `overlays/`, `renderers/`) and additional supporting files (`theme.ts`, hooks, cell renderers).

## New Component Checklist

When adding a new component, update these files in the same pass:

1. **Classify** — determine tier by checking `design-system/components/` for a matching spec
2. `src/index.ts` — add `export * from './components/<tier>/<Name>';`
3. `src/global.ts` — import and call `register<Name>Element()` for auto-registration (only if WC supported)
4. `vite.config.ts` — add component entry: `<Name>: resolve(__dirname, 'src/components/<tier>/<Name>/index.ts')`
5. `vite.config.ts` — add side-effect entry (if WC): `'<kebab-name>.register': resolve(__dirname, 'src/components/<tier>/<Name>/register.ts')`
6. `package.json` — add to `exports` map: `"./<Name>": { "types": "./dist/<Name>.d.ts", "import": "./dist/<Name>.js", "require": "./dist/<Name>.cjs" }`
7. `package.json` — add WC side-effect export (if WC): `"./<kebab-name>": { "import": "./dist/<kebab-name>.register.js", "require": "./dist/<kebab-name>.register.cjs" }`
8. `package.json` — add to `sideEffects` array (if WC): `"./dist/<kebab-name>.register.*"`
9. **Story title** — use `'<Tier>/<Name>/React'` (e.g., `'Atoms/Button/React'`, `'Molecules/Toast/React'`)

## Publishing

This package is published to npm. The `prepublishOnly` script runs tests and builds automatically.

```bash
# Bump version + publish
npm version patch   # or minor / major
npm publish
```

## Versioning

- Follow Semantic Versioning (semver)
- Use `@since` JSDoc tags on interfaces
- Maintain CHANGELOG.md
