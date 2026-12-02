# Integration Test Instructions — Icon Expansion

## Purpose
Verify that all existing components using the Icon atom still render correctly after the architectural change from unicode glyphs to FA CSS classes.

## Visual Integration Testing (Storybook)

### 1. Start Storybook
```bash
npm run storybook
```
Opens at http://localhost:6006

### 2. Verify Icon Component Stories
Navigate to **Atoms → Icon**:
- [ ] Default: renders a solid check icon at medium size
- [ ] Sizes: all 4 sizes render with increasing visual size
- [ ] Variants: house icon shows in solid/regular/light/thin with visible weight difference
- [ ] Colors: status icons render in correct colors
- [ ] Semantic: warning icon has role="img" and aria-label in devtools
- [ ] Catalogue: ~100 icons render correctly in grid
- [ ] InheritColor: icons inherit text color from parent span
- [ ] LightVariant: light-weight icons render with thin strokes

### 3. Verify Icon Web Component Story
Navigate to **Atoms → Icon → Web Component**:
- [ ] Basic usage: icons render inside Shadow DOM
- [ ] Variants: all 4 weights render correctly
- [ ] Any FA icon: mug-hot, rocket, palette, robot all render
- [ ] Accessible: icon with label has correct ARIA attributes

### 4. Verify Consuming Components
Each component below should display icons correctly without code changes:

| Component | Story Path | What to Check |
|-----------|-----------|--------------|
| CheckboxField | Atoms/CheckboxField | Check mark and indeterminate dash render |
| SingleSelect | Atoms/SingleSelect | Chevron-down in dropdown trigger |
| AlertInlineMessage | Molecules/AlertInlineMessage | Variant icons (info, success, warning, danger) + dismiss X |
| Toast | Molecules/Toast | Tone icons + dismiss X |
| DataGrid (Toolbar) | Molecules/DataGrid | Refresh, export, columns toolbar icons |
| Tag | Atoms/Tag | Remove X icon |
| Modal | Molecules/Modal | Close X icon |
| Breadcrumb | Molecules/Breadcrumb | Home icon |
| Drawer | Molecules/Drawer | Close icon |

### 5. Build Storybook Static
```bash
npm run build-storybook
```
Expected: completes without errors.

## Backwards Compatibility Verification

### Alias Resolution
All existing icon usages use canonical FA names or library aliases. Verify no component has broken:

```bash
# Grep for Icon usage patterns — all should still compile
grep -r "name=\"" src/components/ --include="*.tsx" | grep "Icon" | grep -v stories | grep -v test
```

All names used internally (`check`, `xmark`, `chevron-down`, `arrows-rotate`, `download`, `table-columns`, `circle-info`, `circle-check`, `triangle-exclamation`, `circle-exclamation`, `house`) are canonical FA names — no alias resolution needed.
