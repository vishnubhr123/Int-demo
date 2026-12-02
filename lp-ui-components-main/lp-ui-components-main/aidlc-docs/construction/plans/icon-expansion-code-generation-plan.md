# Code Generation Plan — Icon Expansion (Full Font Awesome Support)

## Unit Context
- **Unit**: Single unit — Icon Expansion
- **FRs covered**: FR-1, FR-2, FR-3, FR-5, FR-6, FR-7 (FR-4 dropped — no type generation needed)
- **Component**: `src/components/atoms/Icon/`
- **Dependencies**: `@fortawesome/fontawesome-pro` (already installed v7.2.0)
- **Consumers**: CheckboxField, SingleSelect, AlertInlineMessage, Toast, DataGridToolbar, Tag, Modal, Breadcrumb, FileUpload, Drawer, MultiSelect, CheckboxTree

## Code Generation Steps

### Step 1: Create CSS injection utility with deduplication
- [ ] Create `src/components/atoms/Icon/injectFA.ts` — utility that:
  - Reads FA CSS content from `@fortawesome/fontawesome-pro/css/all.css` (imported as string via Vite's `?inline` suffix)
  - Injects the CSS into a `<style id="lp-fa-css">` in `document.head` (deduplicated: checks if element with that ID already exists)
  - Exports a `getFA_CSS()` function that returns the raw CSS string (for Shadow DOM injection)
  - Handles the `@font-face` src URL rewriting so webfonts resolve correctly
- **Output**: `src/components/atoms/Icon/injectFA.ts`

### Step 2: Create icon aliases map (backwards compatibility)
- [ ] Create `src/components/atoms/Icon/iconAliases.ts` — maps old library-specific aliases to canonical FA names
  - `close` → `xmark`, `refresh` → `arrows-rotate`, `edit` → `pen-to-square`, `warning` → `triangle-exclamation`, `info` → `circle-info`, `home` → `house`, `document` → `file`, `automation` → `robot`, `admin` → `user-shield`, `logout` → `right-from-bracket`
  - Exports `resolveIconAlias(name: string): string`
- **Output**: `src/components/atoms/Icon/iconAliases.ts`

### Step 3: Update `types.ts` — new props, simple string name
- [ ] Update `src/components/atoms/Icon/types.ts`:
  - Change `IconName` to simply `string` (any FA icon name accepted)
  - Define `IconVariant = 'solid' | 'regular' | 'light' | 'thin'`
  - Add `variant?: IconVariant` prop to `IconProps` (default: `'solid'`)
  - Remove import of `ICON_MAP`
  - Update JSDoc on all props
- **Output**: Modified `src/components/atoms/Icon/types.ts`

### Step 4: Rewrite `Icon.tsx` — CSS class approach
- [ ] Rewrite `src/components/atoms/Icon/Icon.tsx`:
  - Remove the unicode glyph rendering (no more `ICON_MAP` lookup for rendering)
  - Import and call FA CSS injection on module load (deduplication handled by utility)
  - Render as `<i>` element with classes: `fa-sharp fa-{variant} fa-{resolvedName}` + our size class
  - Keep existing props: `size`, `color`, `className`, `style`, `decorative`, `label`, `data-testid`
  - Apply `--lp-icon-size` and `--lp-icon-color` via CSS custom properties
  - Keep size classes (`.lp-icon--size-sm/md/lg/xl`) for our sizing tokens (override FA's default)
  - Call `resolveIconAlias(name)` before constructing class names
  - Keep `<style>` block for our sizing/color overrides (not FA's CSS — that's injected globally)
  - Accessibility: `aria-hidden="true"` for decorative, `role="img"` + `aria-label` for semantic
- **Output**: Modified `src/components/atoms/Icon/Icon.tsx`

### Step 5: Update `IconWebComponent.ts` — Shadow DOM with FA CSS
- [ ] Update `src/components/atoms/Icon/IconWebComponent.ts`:
  - Switch to Shadow DOM (`attachShadow({ mode: 'open' })`)
  - Inject FA CSS string inside the shadow root via a `<style>` element (using `getFA_CSS()`)
  - Inject our component sizing CSS inside the shadow root
  - Call `injectFA()` for document-level `@font-face` injection (fonts don't load from shadow roots)
  - Add `variant` to observed attributes
  - Pass `variant` prop through to the React Icon component
- **Output**: Modified `src/components/atoms/Icon/IconWebComponent.ts`

### Step 6: Update `index.ts` exports
- [ ] Update `src/components/atoms/Icon/index.ts`:
  - Export `Icon`, `LPIconElement`, `registerIconElement` (unchanged)
  - Export new types: `IconVariant`
  - Keep `ICON_MAP` export (deprecated but not removed — existing consumers may reference it)
  - Export `ICON_ALIASES` for consumers who need the alias mapping
- **Output**: Modified `src/components/atoms/Icon/index.ts`

### Step 7: Update Storybook `preview-head.html` — load all Sharp variants
- [ ] Update `.storybook/preview-head.html`:
  - Add `@font-face` declarations for all four Sharp weights: 900 (solid), 400 (regular), 300 (light), 100 (thin)
  - Reference the webfont files from the existing `staticDirs` `fonts/` mapping
- **Output**: Modified `.storybook/preview-head.html`

### Step 8: Update `Icon.stories.tsx` — expanded stories
- [ ] Update `src/components/atoms/Icon/Icon.stories.tsx`:
  - Add `variant` argType (select: solid, regular, light, thin)
  - Change `name` argType to text input (any FA icon name accepted)
  - Add "Variants" story: shows same icon in all four weights side by side
  - Update "Catalogue" story: show ~100 popular icons (not the full 4,300)
  - Keep existing stories (Default, Sizes, Colors, Semantic, InheritColor) working
- **Output**: Modified `src/components/atoms/Icon/Icon.stories.tsx`

### Step 9: Update `IconWebComponent.stories.tsx` — variant attribute
- [ ] Update `src/components/atoms/Icon/IconWebComponent.stories.tsx`:
  - Add `variant` attribute demo
  - Verify icons render correctly in Web Component mode
- **Output**: Modified `src/components/atoms/Icon/IconWebComponent.stories.tsx`

### Step 10: Verification
- [ ] Run `npx tsc --noEmit` — 0 errors
- [ ] Run `npx vitest --run` — all existing tests pass
- [ ] Run `npx vite build` — successful build
- [ ] Verify existing components (CheckboxField, SingleSelect, etc.) still use `<Icon name="check">` etc. without modification — aliases resolve correctly
- [ ] Verify Storybook renders icons in all variants

## Files Summary

| Action | File |
|--------|------|
| Create | `src/components/atoms/Icon/injectFA.ts` |
| Create | `src/components/atoms/Icon/iconAliases.ts` |
| Modify | `src/components/atoms/Icon/types.ts` |
| Modify | `src/components/atoms/Icon/Icon.tsx` |
| Modify | `src/components/atoms/Icon/IconWebComponent.ts` |
| Modify | `src/components/atoms/Icon/index.ts` |
| Modify | `.storybook/preview-head.html` |
| Modify | `src/components/atoms/Icon/Icon.stories.tsx` |
| Modify | `src/components/atoms/Icon/IconWebComponent.stories.tsx` |
| Keep (deprecated) | `src/components/atoms/Icon/iconMap.ts` |

## Backwards Compatibility Guarantee
- All existing `<Icon name="check" />`, `<Icon name="xmark" />` etc. continue working (canonical FA names)
- All library aliases (`close`, `refresh`, `edit`, `warning`, etc.) continue working via alias resolution
- The old `ICON_MAP` export remains (deprecated) for any consumers that imported it directly
- `name` is now `string` — no compile-time restriction, any FA icon name works
