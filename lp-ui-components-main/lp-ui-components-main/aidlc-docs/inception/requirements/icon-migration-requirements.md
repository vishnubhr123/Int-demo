# Requirements — Font Awesome Icon Migration

## Intent Analysis

- **User Request**: Replace inline SVGs and text-character icon placeholders with Font Awesome 7 Sharp Solid icons via a reusable Icon component
- **Request Type**: Migration + Enhancement
- **Scope**: Multiple Components (6 affected + 1 new Icon primitive)
- **Complexity**: Moderate (well-defined target, multiple touch points, no new business logic)

## Background

The design system (`design-system/foundations/icons.md`) mandates:
- **Font Awesome Pro Sharp Solid** as the single icon source
- Feature code uses a governed `<Icon name="..." />` or `<IconButton name="..." label="..." />` API
- Inline SVGs are permitted **only as temporary scaffolding** and must be replaced before visual QA signoff
- The licensed font (`fa-sharp-solid-900.woff2`) is loaded via `@font-face` by the consuming app

`@fortawesome/fontawesome-pro: "^7.2.0"` is already a production dependency but is **not used anywhere in rendering** today.

## Affected Components (Current State)

| Component | Current Icon Implementation | Icon Purpose |
|-----------|---------------------------|--------------|
| CheckboxField | Inline SVG (stroke paths) | Check mark, indeterminate dash |
| SingleSelect | Inline SVG (stroke path) | Chevron-down dropdown indicator |
| AlertInlineMessage | Inline SVG via `dangerouslySetInnerHTML` | Info, success, warning, danger variant icons + dismiss X |
| Toast | Inline SVG (stroke path) | Tone icons (info, success, warning, danger) + dismiss X |
| DataGridToolbar | Text characters (`↻`, `↓`, `⫶`) | Refresh, export, columns |
| Tag | Text character (`×`) | Remove/dismiss |
| Modal | Text character (`×`) | Close |

## Functional Requirements

### FR-1: Icon Primitive Component — `persona:library-consumer`

Build a reusable `Icon` component that resolves semantic icon names to Font Awesome 7 Sharp Solid glyphs via the webfont.

**Acceptance Criteria:**
- Accepts a `name` prop (string) mapping to a Font Awesome glyph unicode code point
- Renders a `<span>` with the correct `font-family`, `font-weight`, and `content` (via CSS pseudo-element or direct glyph text)
- Supports `decorative` prop (boolean) — when true, adds `aria-hidden="true"`
- Supports `label` prop (string) — when set, applies `role="img"` and `aria-label`
- Supports `size` prop with design-system sizing tokens (default: `sizing.iconSmall`)
- Supports `color` prop (inherits from parent by default via `currentColor`)
- Supports `className` prop for external styling
- Exports a `registerIconElement()` function for Web Component registration
- Provides a named icon map (TypeScript `Record<string, string>`) mapping semantic names to unicode code points

### FR-2: Replace CheckboxField SVG Icons — `persona:library-consumer`

Replace the inline SVG check mark and indeterminate dash in CheckboxField with Font Awesome glyphs rendered via the Icon component.

**Acceptance Criteria:**
- Checked state renders FA `check` glyph (`\uf00c`) in white on green background
- Indeterminate state renders FA `minus` glyph (`\uf068`) in white on green background
- Visual appearance (size, position, transitions) remains identical to current SVG implementation
- No font-loading dependency blocks checkbox rendering (fallback: glyph is invisible until font loads, checkbox still functions)

### FR-3: Replace SingleSelect SVG Icon — `persona:library-consumer`

Replace the inline SVG chevron-down in SingleSelect with the Font Awesome glyph.

**Acceptance Criteria:**
- Dropdown trigger renders FA `chevron-down` glyph (`\uf078`)
- Chevron inherits `color` from parent (`TOKENS.primary`)
- Same size and alignment as current 12×12 SVG

### FR-4: Replace AlertInlineMessage SVG Icons — `persona:library-consumer`

Replace all inline SVG icons in AlertInlineMessage (variant icons + dismiss button) with Font Awesome glyphs.

**Acceptance Criteria:**
- Info variant uses FA `circle-info` (`\uf05a`)
- Success variant uses FA `circle-check` (`\uf058`)
- Warning variant uses FA `triangle-exclamation` (`\uf071`)
- Danger variant uses FA `circle-exclamation` (`\uf06a`)
- Neutral variant uses FA `circle-info` (`\uf05a`)
- Dismiss button uses FA `xmark` (`\uf00d`)
- `dangerouslySetInnerHTML` usage is eliminated
- Colors match current variant tokens

### FR-5: Replace Toast SVG Icons — `persona:library-consumer`

Replace all inline SVG icons in Toast (tone icons + dismiss button) with Font Awesome glyphs.

**Acceptance Criteria:**
- Same glyph mapping as AlertInlineMessage (info/success/warning/danger)
- Dismiss button uses FA `xmark` (`\uf00d`)
- Same color, sizing, and alignment as current implementation

### FR-6: Replace DataGridToolbar Text Characters — `persona:library-consumer`

Replace the `↻`, `↓`, `⫶` text characters in DataGridToolbar with Font Awesome glyphs.

**Acceptance Criteria:**
- Refresh button uses FA `arrows-rotate` (`\uf021`)
- Export button uses FA `download` (`\uf019`)
- Columns button uses FA `table-columns` (`\uf0db`)
- Icon sizing matches the 32px icon button design

### FR-7: Replace Close/Dismiss Text Characters — `persona:library-consumer`

Replace `×` text characters used as close/dismiss controls in Tag and Modal.

**Acceptance Criteria:**
- Tag remove button uses FA `xmark` (`\uf00d`)
- Modal close button uses FA `xmark` (`\uf00d`)
- Same sizing, color, and hover states as current implementation

## Non-Functional Requirements

### NFR-1: Font Loading Resilience

Components must remain functional before the Font Awesome webfont loads. The checkbox must still be checkable, selects must still open, and dismiss buttons must still be clickable — even if the glyph is momentarily invisible.

### NFR-2: Bundle Size

The Icon component must use the webfont approach (not SVG sprite or JS kit) to avoid adding individual icon SVGs to the bundle. The webfont is loaded once; individual icons add zero JS weight.

### NFR-3: Design-System Compliance

All icon usage must align with `design-system/foundations/icons.md` and `design-system/components/atoms/icon.yaml`:
- Font Awesome Sharp Solid as default style
- No emoji as product icons
- No mixing icon families
- Icon-only interactive controls require accessible labels
- Decorative icons hidden from assistive tech

### NFR-4: No Visual Regression

After migration, every affected component must render with the same visual density, spacing, alignment, and color as before. Font Awesome glyphs at the correct size should produce pixel-similar results to the current SVGs.

### NFR-5: Web Component Parity

The Icon component must be available as both React component and Web Component (Custom Element), consistent with the library's dual-delivery model.
