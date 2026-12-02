---
inclusion: fileMatch
fileMatchPattern: "*.stories.tsx"
---

# Storybook Stories & Documentation Standards

> How to write stories and docs for lp-ui-components. Every component MUST have documentation in Storybook via autodocs + well-structured stories.

## File Structure Per Component

Every component produces exactly two story files:

```
src/components/<Name>/
├── <Name>.stories.tsx              # React component stories + autodocs
└── <Name>WebComponent.stories.tsx  # Web Component demo story
```

## Story File Template — React Component

```tsx
import type { Meta, StoryObj } from '@storybook/react';
import { ComponentName } from './ComponentName';

const meta: Meta<typeof ComponentName> = {
  title: '<Tier>/<ComponentName>',  // Tier = 'Atoms' | 'Molecules' | 'Organisms' | 'Templates'
  component: ComponentName,
  parameters: {
    layout: 'centered',  // or 'fullscreen' for full-width components
    docs: {
      description: {
        component: `
## ComponentName

One-sentence purpose.

### React
\`\`\`tsx
import { ComponentName } from 'lp-ui-components';

<ComponentName prop="value">Content</ComponentName>
\`\`\`

### Props Summary Table
| Prop | Type | Default | Description |
|------|------|---------|-------------|
| ...  | ...  | ...     | ...         |

### Keyboard
- **Tab** – Focus
- **Enter / Space** – Activate
        `,
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    // Controls for Storybook UI
  },
};

export default meta;
type Story = StoryObj<typeof ComponentName>;
```

## Story File Template — Web Component

```tsx
import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerComponentElement, LPComponentElement } from './ComponentWebComponent';

registerComponentElement();

const meta: Meta = {
  title: '<Tier>/<ComponentName>/Web Component',  // Tier matches the component's atomic tier
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

Available as \`<lp-component-name>\`.

### Plain HTML
\`\`\`html
<lp-component-name attribute="value"></lp-component-name>
\`\`\`

### Register
\`\`\`ts
import { registerComponentElement } from 'lp-ui-components';
registerComponentElement();
\`\`\`

### Attributes
| Attribute | Values | Description |
|-----------|--------|-------------|

### Events
| Event | Description |
|-------|-------------|
        `,
      },
    },
  },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;
```

## Required Sections in Component Docs

Every `meta.parameters.docs.description.component` MUST include:

1. **Component name as H2** — `## ComponentName`
2. **One-line purpose** — what it does
3. **React usage example** — import path + basic JSX
4. **Props summary table** — all public props with type, default, description
5. **Keyboard behavior** — for interactive components
6. **Variants** — if the component has visual variants, show a table

## Story Naming Convention

Use descriptive export names in PascalCase. Add explicit `name` only when the sidebar label needs spaces or special characters:

```tsx
// Export name IS the sidebar label (no name needed)
export const Primary: Story = { ... };
export const AllVariants: Story = { ... };

// Use name when you need readable labels
export const WithExplainer: Story = {
  name: 'With Explainer',
};

export const SettingsGroup: Story = {
  name: 'Settings Group',
};
```

For complex components with many stories (DataGrid), use numbered names for ordering:

```tsx
export const BasicMinimal: Story = {
  name: '1. Basic — Minimal',
};
export const DensityTiers: Story = {
  name: '3. Density — All Tiers',
};
```

Only number stories when the file has 8+ exports and order matters for learning flow.

## Story Requirements

| Rule | Details |
|------|---------|
| Every prop must have a story | At least one story demonstrates each prop |
| Interactive stories use `render` | Stateful demos with hooks use `render: () => {}` |
| Static stories use `args` | Simple prop variations use `args: {}` |
| Every story has a JSDoc comment | One-line description above the export |
| No hardcoded domain terms | Use generic data (Project Alpha, not Invoice #123) |
| Use design-system colors | Reference Convergence tokens in demo data, not Tailwind |

## ArgTypes for Controls

Define `argTypes` for props that benefit from Storybook controls:

```tsx
argTypes: {
  variant: { control: 'select', options: ['primary', 'secondary', 'text'] },
  disabled: { control: 'boolean' },
  size: { control: 'radio', options: ['sm', 'md', 'lg'] },
},
```

## Layout Parameter

| Component type | `layout` value |
|---------------|---------------|
| Small atoms (Button, Badge, Input) | `'centered'` |
| Full-width molecules (Grid, Toolbar) | `'fullscreen'` |
| Patterns with padding | `'padded'` |

## Sidebar Organization — Atomic Design Hierarchy

The Storybook sidebar MUST use the atomic design tier as the top-level grouping. This mirrors the design-system's hierarchy (`design-system/components/atoms/`, `molecules/`, `organisms/`, `templates/`).

### Tier-based title convention (MANDATORY)

Every story `title` MUST start with the component's atomic tier:

| Tier | Title prefix | Components |
|------|-------------|------------|
| `Atoms/` | `'Atoms/<Name>/React'` | Button, Icon, InputField, SingleSelect, CheckboxField, RadioField, SwitchField, TextareaField, Tag |
| `Molecules/` | `'Molecules/<Name>/React'` | AlertInlineMessage, Breadcrumb, CheckboxGroup, CheckboxTree, DataGrid, DateRangePicker, FileUpload, Modal, MultiSelect, RadioGroup, Tabs, Toast, Tooltip |
| `Organisms/` | `'Organisms/<Name>/React'` | (future — full application sections) |
| `Templates/` | `'Templates/<Name>/React'` | (future — page-level compositions) |

**Classification rule**: A component's tier MUST match the design-system classification. If a component has a spec file in `design-system/components/atoms/`, it goes under `Atoms/` in Storybook. If it's in `design-system/components/molecules/`, it goes under `Molecules/`.

### Sidebar result

```
▾ ATOMS
  ▸ Button
      📄 Docs
      🏷 React stories...
      ▸ Web Component
  ▸ CheckboxField
  ▸ Icon
  ▸ InputField
  ...
▾ MOLECULES
  ▸ AlertInlineMessage
  ▸ Breadcrumb
  ▸ DataGrid
      ▸ Props Reference
      ▸ Toolbar
      ▸ SetFilter
      ▸ Web Component
  ...
```

### Simple components (single story file)

For atoms and simple molecules (≤8 stories), use ONE story file:

```tsx
const meta: Meta<typeof InputField> = {
  title: 'Atoms/InputField/React',
};
```

### Complex components (multiple story files)

For components with many sub-features (DataGrid), use MULTIPLE files with nested paths under the same tier:

```tsx
// DataGridProps.stories.tsx
title: 'Molecules/DataGrid/Props Reference'

// DataGridToolbar.stories.tsx
title: 'Molecules/DataGrid/Toolbar'

// DataGridInfiniteScroll.stories.tsx
title: 'Molecules/DataGrid/Infinite Scroll'
```

### Web Component file title

Always use `<Tier>/<Name>/Web Component`:
```tsx
title: 'Atoms/Button/Web Component'
title: 'Molecules/DataGrid/Web Component'
```

### Decision rule
| Condition | Pattern |
|-----------|---------|
| ≤8 stories total | Single file, flat title under tier |
| 9+ stories OR multiple distinct sub-features | Multiple files, nested title under tier |
| Web Component demo | Always separate file: `<Tier>/<Name>/Web Component` |

### Adding a new component

When classifying a new component for Storybook:
1. Check if a matching spec exists in `design-system/components/atoms/` or `design-system/components/molecules/`
2. Use the matching tier as the title prefix
3. If no design-system spec exists, classify by composition complexity:
   - Single-purpose controls with no child components → `Atoms/`
   - Components that compose multiple atoms or have complex internal state → `Molecules/`
   - Full application sections (navigation shells, page layouts) → `Organisms/`
   - Complete page templates → `Templates/`

## Sample Data Guidelines

- Use 5–8 rows for demos (enough to show patterns, not overwhelming)
- Use generic names: Project Alpha, Project Beta, Employee 1
- Use realistic but non-domain-specific values
- Status values: Active, Pending, Draft, Rejected, Completed
- Define the data interface and sample data at the top of the file
- Reuse the same `sampleData` across stories in the same file

## Do / Don't

| Do | Don't |
|----|-------|
| Include import path in docs | Assume the reader knows the package structure |
| Show keyboard behavior for interactive components | Skip accessibility docs |
| Use `tags: ['autodocs']` on all metas | Rely solely on manual MDX for docs |
| Add JSDoc comments on every exported story | Leave stories undocumented |
| Use `data-testid` attributes in demos | Use DOM-dependent selectors in docs |
| Show error/loading/empty states | Only show happy path |
| Demonstrate events with `alert()` or console | Leave callbacks without visible feedback |
| Use Convergence token colors in component code | Use Tailwind default palette in components |

## Color Token Standard

**All component source code** (not stories) MUST use Convergence design-system token values. The following Tailwind defaults are BANNED in component implementations:

| Banned (Tailwind) | Correct (Convergence) | Token |
|-------------------|----------------------|-------|
| `#1f2937` | `#31374a` | color.text.default |
| `#374151` | `#31374a` | color.text.default |
| `#6b7280` | `#525b75` | color.text.muted |
| `#9ca3af` | `#9fa6bc` | color.control.offBorder |
| `#e5e7eb` | `#e3e6ed` | color.border.default |
| `#d1d5db` | `#cbd0dd` | color.border.field |
| `#f9fafb` | `#f8fafc` | color.background.subtle |
| `#f3f4f6` | `#f8fafc` | color.background.subtle |
| `#2563eb` | `#005390` | color.brand.primary |

**Exception:** Story files (`*.stories.tsx`) may use arbitrary colors in demo `colorMap` values (Tag colorMaps, status badges) since those represent consumer-chosen values. But wrapper styles in stories (labels, descriptions) should still use Convergence tokens.

**Action link / accent color:** Always use `#005390` (brand primary) — never Tailwind blue-600 (`#2563eb`).

**Checkbox / control selected:** Always use `#23890b` (green) — never blue.

## Web Component Story Pattern

Web Component stories always:
1. Register the element at the top of the file
2. Use a `useRef` + `useEffect` to create elements imperatively
3. Show both attribute-based and property-based configuration
4. Document all available attributes and events in the description

## Precedence

This steering file applies only to `*.stories.tsx` files in this workspace. It supplements (does not override) the component design rules in `project-conventions.md`.
