# Unit of Work — Font Awesome Icon Migration

## Decomposition Summary

**Default Strategy Applied**: 1 unit per FR = 7 initial Proposed_Units.
**Merges Applied**: FR-2 through FR-7 consolidated into a single unit (small-unit-consolidation: each FR is 1 story / UI-only / same bounded context / identical pattern).
**Final Unit Count**: 2

---

## Unit 1: Icon Primitive Component

| Field | Value |
|-------|-------|
| **unitType** | Foundation_Unit |
| **FR** | FR-1 |
| **Bounded Context** | UI Components (icons) |
| **Layers** | UI |
| **Stories** | 3 |
| **Downstream FRs** | FR-2, FR-3, FR-4, FR-5, FR-6, FR-7 |
| **Single-FR Justification** | N/A — serves 6 downstream FRs |

### Responsibilities
- Create `src/components/Icon/` directory with full component structure
- Define the icon name → unicode glyph map (TypeScript `Record<string, string>`)
- Implement `<Icon>` React component (webfont-based rendering)
- Implement `<Icon>` Web Component wrapper
- Write Storybook stories showcasing all available icons
- Write unit tests for Icon component
- Wire into `src/index.ts`, `src/global.ts`, `vite.config.ts`, `package.json` exports
- Provide `@font-face` CSS rule for Font Awesome 7 Sharp in Storybook preview

### Deliverables
- `src/components/Icon/types.ts`
- `src/components/Icon/iconMap.ts`
- `src/components/Icon/Icon.tsx`
- `src/components/Icon/IconWebComponent.ts`
- `src/components/Icon/Icon.stories.tsx`
- `src/components/Icon/Icon.test.tsx`
- `src/components/Icon/index.ts`

---

## Unit 2: Component Icon Migrations

| Field | Value |
|-------|-------|
| **unitType** | Vertical_Slice |
| **FRs** | FR-2, FR-3, FR-4, FR-5, FR-6, FR-7 |
| **Bounded Context** | UI Components (icons) |
| **Layers** | UI |
| **Stories** | 6 (one per FR) |
| **Depends On** | Unit 1 (Icon Primitive) |

### Responsibilities
- Replace CheckboxField inline SVGs with `<Icon name="check" />` and `<Icon name="minus" />`
- Replace SingleSelect inline SVG with `<Icon name="chevron-down" />`
- Replace AlertInlineMessage inline SVGs with semantic icon names + dismiss `<Icon name="xmark" />`
- Replace Toast inline SVGs with semantic icon names + dismiss `<Icon name="xmark" />`
- Replace DataGridToolbar text characters with `<Icon name="arrows-rotate" />`, `<Icon name="download" />`, `<Icon name="table-columns" />`
- Replace Tag/Modal `×` characters with `<Icon name="xmark" />`
- Update related Storybook stories (Button.stories icon examples)
- Verify no inline `<svg>` or text-character icons remain in migrated components

### Deliverables
- Modified: `src/components/CheckboxField/CheckboxField.tsx`
- Modified: `src/components/SingleSelect/SingleSelect.tsx`
- Modified: `src/components/AlertInlineMessage/AlertInlineMessage.tsx`
- Modified: `src/components/Toast/Toast.tsx`
- Modified: `src/components/DataGrid/DataGridToolbar.tsx`
- Modified: `src/components/Tag/Tag.tsx`
- Modified: `src/components/Modal/Modal.tsx`
- Modified: `src/components/Button/Button.stories.tsx` (icon examples)

---

## Execution Order

```
Unit 1: Icon Primitive ──→ Unit 2: Component Migrations
       (foundation)              (depends on Unit 1)
```

Sequential execution required — Unit 2 imports from Unit 1.
