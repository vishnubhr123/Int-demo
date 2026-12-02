# Requirements — Icon Expansion (Full Font Awesome Support)

## Intent Analysis

- **User Request**: Support every icon that Font Awesome has — all Sharp variants (Solid, Regular, Light, Thin)
- **Request Type**: Enhancement to existing Icon component
- **Scope**: Single component (`src/components/atoms/Icon/`)
- **Complexity**: Moderate — architectural shift from curated unicode map to FA's CSS class approach

## Background

The current Icon component uses a hand-curated `ICON_MAP` (~60 entries) mapping semantic names to unicode code points. This limits consumers to only those 60 icons. Font Awesome Pro 7.2 (already installed as `@fortawesome/fontawesome-pro`) provides ~4,300+ icons across multiple families including all Sharp variants.

The user wants to switch to Font Awesome's native CSS class approach where:
- `fontawesome.css` provides base element styles and the `::before { content: var(--fa) }` rule
- Individual family CSS files (`sharp-solid.css`, `sharp-regular.css`, etc.) provide `@font-face` declarations
- `all.css` (or individual icon CSS) provides `.fa-<name> { --fa: "\uf00c" }` mappings
- Icons render via: `<i class="fa-sharp fa-solid fa-check"></i>`

## Design Decisions (from User Answers)

| Question | Decision |
|----------|----------|
| Icon families | All Sharp variants: Solid, Regular, Light, Thin |
| TypeScript typing | Preferred: typed union from FA metadata; fallback: plain string |
| Runtime resolution | FA CSS class approach — import CSS in component, deduplicate |
| Variant support | Yes — `variant` prop (`solid`, `regular`, `light`, `thin`) |
| Backwards compat | Maintain existing aliases via mapping layer |

## Functional Requirements

### FR-1: CSS Class-Based Icon Rendering — `persona:library-consumer`

Replace the current unicode glyph rendering with Font Awesome's CSS class approach.

**Acceptance Criteria:**
- Icon renders as a `<i>` (or `<span>`) element with FA class names: `fa-sharp fa-<variant> fa-<name>`
- The `::before` pseudo-element renders the glyph via FA's `content: var(--fa)` mechanism
- No more inline unicode text content — FA's CSS handles the glyph mapping
- All ~4,300 FA icon names are valid without any code change to this library
- The component continues to support `size`, `color`, `className`, `style`, `decorative`, `label`, and `data-testid` props

### FR-2: Variant Prop — `persona:library-consumer`

Add a `variant` prop to select the icon weight/style from the Sharp family.

**Acceptance Criteria:**
- `variant` prop accepts: `'solid'` | `'regular'` | `'light'` | `'thin'`
- Default is `'solid'` (matches current Sharp Solid behavior)
- Each variant maps to the correct FA class:
  - `solid` → `fa-sharp fa-solid` (font-weight 900)
  - `regular` → `fa-sharp fa-regular` (font-weight 400)
  - `light` → `fa-sharp fa-light` (font-weight 300)
  - `thin` → `fa-sharp fa-thin` (font-weight 100)
- All four Sharp webfonts are loaded via the imported CSS

### FR-3: CSS Loading with Deduplication — `persona:library-consumer`

Import FA's CSS from the `@fortawesome/fontawesome-pro` package, with deduplication to prevent loading the same CSS multiple times.

**Acceptance Criteria:**
- The Icon component imports and injects FA's required CSS:
  - `fontawesome.css` (base styles + icon class → unicode mappings + `::before` rule)
  - `sharp-solid.css` (Sharp Solid `@font-face`)
  - `sharp-regular.css` (Sharp Regular `@font-face`)
  - `sharp-light.css` (Sharp Light `@font-face`)
  - `sharp-thin.css` (Sharp Thin `@font-face`)
- OR: use `all.css` which bundles everything (simpler, but larger — includes non-Sharp families too)
- A deduplication mechanism prevents injecting the same CSS if it's already been loaded (check for existing `<style>` or `<link>` with a known marker/ID before injecting)
- Works in both light DOM (React) and Shadow DOM (Web Component)
- The webfont URLs resolve correctly relative to the CSS (webfont files served from `@fortawesome/fontawesome-pro/webfonts/`)

### FR-4: TypeScript Icon Name Type — `persona:library-consumer`

Provide TypeScript type safety for the `name` prop by generating a union type from FA's metadata.

**Acceptance Criteria:**
- A build-time script extracts all icon names from `@fortawesome/fontawesome-pro/metadata/icons.yml`
- Generates a TypeScript type file (e.g., `iconNames.generated.ts`) exporting a union type of all valid icon names
- The `name` prop type uses this generated union with a `(string & {})` fallback so:
  - Consumers get autocomplete for all known FA icon names
  - Unknown strings are accepted without compile errors (future-proof)
- A npm script (`generate:icon-types` or similar) regenerates the type file when FA is updated
- The generated file is committed to source control (not gitignored)

### FR-5: Backwards Compatibility Aliases — `persona:library-consumer`

Maintain existing library aliases so current consumers don't break.

**Acceptance Criteria:**
- Existing aliases from the old `ICON_MAP` continue to work: `close` → `xmark`, `refresh` → `arrows-rotate`, `edit` → `pen-to-square`, `warning` → `triangle-exclamation`, `info` → `circle-info`, `home` → `house`, `document` → `file`, `automation` → `robot`, `logout` → `right-from-bracket`
- The alias resolution happens in the component before constructing the FA class name
- Aliases are maintained in a separate, small `iconAliases.ts` map (not mixed into the generated types)
- JSDoc deprecation notices on alias entries guide consumers toward canonical names

### FR-6: Web Component Parity — `persona:library-consumer`

The Web Component wrapper (`LPIconElement`) continues to work with the new CSS class approach.

**Acceptance Criteria:**
- `LPIconElement` observes `name`, `variant`, `size`, `color`, `decorative`, and `label` attributes
- FA CSS is injected inside the Shadow DOM root so glyphs render correctly
- The deduplication mechanism handles Shadow DOM: CSS inside shadow roots is always injected (Shadow DOM doesn't share document styles)
- Web Component stories render correctly in Storybook

### FR-7: Updated Storybook Stories — `persona:library-consumer`

Update stories to showcase the expanded icon support and variant selection.

**Acceptance Criteria:**
- The `name` argType control allows typing/searching any FA icon name
- A `variant` argType control (select: solid/regular/light/thin) is available
- The Catalogue story shows a representative sample of icons (not all 4,300 — pick ~100 popular ones)
- A "Variants" story shows the same icon in all four weights
- Existing stories (Default, Sizes, Colors, Semantic, InheritColor) still work

## Non-Functional Requirements

### NFR-1: Bundle Size

The CSS class approach means the full `all.css` (~160KB minified) or subset CSS is included. This is acceptable because:
- The webfonts are already loaded by consuming apps
- CSS is highly compressible (gzip reduces to ~20-30KB)
- No JS bundle cost for individual icon definitions

### NFR-2: Font Loading Resilience

Components must remain functional before webfonts load. The `font-display: block` in FA's CSS handles the FOIT (flash of invisible text) — icons are invisible briefly until the font loads, but the space is reserved. No layout shift.

### NFR-3: No Visual Regression for Existing Usage

All existing icon usages in the library (CheckboxField, SingleSelect, AlertInlineMessage, Toast, DataGridToolbar, Tag, Modal) must continue to render identically after the migration to the CSS class approach.

### NFR-4: Shadow DOM Compatibility

FA CSS must work inside Shadow DOM. Since `@font-face` declarations need to be in the document (they don't work inside Shadow DOM), the component must:
- Inject `@font-face` rules at the document level (once, deduplicated)
- Inject icon class rules inside the shadow root

### NFR-5: Design-System Compliance

All icon usage must align with `design-system/foundations/icons.md`:
- Font Awesome Sharp as the default family
- Decorative icons hidden from assistive tech
- Icon-only interactive controls require accessible labels
- Icons inherit color from parent unless overridden
