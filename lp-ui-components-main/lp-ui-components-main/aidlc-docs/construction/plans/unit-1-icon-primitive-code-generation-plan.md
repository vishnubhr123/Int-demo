# Code Generation Plan — Unit 1: Icon Primitive Component

## Unit Context
- **Unit**: Icon Primitive (Foundation_Unit)
- **FR**: FR-1
- **Dependencies**: None (this is the foundation)
- **Deliverables**: `src/components/Icon/` (7 files)
- **Wiring**: `src/index.ts`, `src/global.ts`, `vite.config.ts`, `package.json`

## Steps

- [x] Step 1: Create `src/components/Icon/types.ts` — TypeScript interfaces (IconProps, IconName type)
- [x] Step 2: Create `src/components/Icon/iconMap.ts` — Semantic name → unicode code point map
- [x] Step 3: Create `src/components/Icon/Icon.tsx` — React component (webfont span rendering)
- [x] Step 4: Create `src/components/Icon/IconWebComponent.ts` — Web Component wrapper (`<lp-icon>`)
- [x] Step 5: Create `src/components/Icon/register.ts` — Side-effect registration entry
- [x] Step 6: Create `src/components/Icon/index.ts` — Barrel exports
- [x] Step 7: Create `src/components/Icon/Icon.stories.tsx` — Storybook stories with autodocs
- [x] Step 8: Create `src/components/Icon/Icon.test.tsx` — Unit tests
- [x] Step 9: Wire into project — update `src/index.ts`, `src/global.ts`, `vite.config.ts`, `package.json`
- [x] Step 10: Add `@font-face` CSS for FA 7 Sharp in `.storybook/preview-head.html` for dev rendering
