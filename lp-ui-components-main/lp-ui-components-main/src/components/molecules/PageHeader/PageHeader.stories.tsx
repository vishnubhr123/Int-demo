import type { Meta, StoryObj } from '@storybook/react';
import { PageHeader } from './PageHeader';
import { Button } from '../../atoms/Button';

const meta: Meta<typeof PageHeader> = {
  title: 'Molecules/PageHeader/React',
  component: PageHeader,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## PageHeader

Reusable page-level header: a title on the left and an optional group of header-level actions on the right, above a divider.

### React
\`\`\`tsx
import { PageHeader, Button } from 'lp-ui-components';

<PageHeader
  title="Projects"
  actions={<Button onClick={handleCreate}>New Project</Button>}
/>
\`\`\`

### Props Summary Table
| Prop | Type | Default | Description |
|------|------|---------|-------------|
| title | \`string \\| React.ReactNode\` | — (required) | Rendered as the single page \`<h1>\`. |
| actions | \`React.ReactNode\` | — | Composed slot rendered in the right-aligned action group. |
| className | \`string\` | \`''\` | Extra CSS class on the \`<header>\`. |
| id | \`string\` | — | DOM id on the \`<header>\`. |
| compact | \`boolean\` | \`false\` | Design-system 56px minimum height instead of the default 70px. The header grows when its content wraps either way. |

### Keyboard
- **Tab** – Reaches actions in visual order, left to right.
- **Enter / Space** – Activates a focused action button.
        `,
      },
    },
  },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof PageHeader>;

/** Title only — no actions. */
export const TitleOnly: Story = {
  args: {
    title: 'Projects',
  },
};

/** Title with a single primary action on the right. */
export const WithPrimaryAction: Story = {
  args: {
    title: 'Projects',
    actions: <Button onClick={() => alert('Create')}>New Project</Button>,
  },
};

/** Title with a secondary action to the left of the primary action. */
export const WithSecondaryAndPrimaryActions: Story = {
  args: {
    title: 'Project Alpha',
    actions: (
      <>
        <Button variant="secondary" onClick={() => alert('Export')}>
          Export
        </Button>
        <Button onClick={() => alert('Save')}>Save Changes</Button>
      </>
    ),
  },
};

/** A long title in a narrow container — the action group wraps below the title. */
export const LongTitleNarrowWraps: Story = {
  args: {
    title: 'Quarterly Procurement Review and Vendor Compliance Summary',
    actions: (
      <>
        <Button variant="secondary" onClick={() => alert('Export')}>
          Export
        </Button>
        <Button onClick={() => alert('Approve')}>Approve</Button>
      </>
    ),
  },
  decorators: [
    (StoryFn) => (
      <div style={{ width: 420, border: '1px dashed #cbd0dd' }}>
        <StoryFn />
      </div>
    ),
  ],
};

/** Design-system height (56px minimum) instead of the 70px default. */
export const Compact: Story = {
  args: {
    title: 'Invoice 299653',
    compact: true,
    actions: <Button variant="secondary">Save Changes</Button>,
  },
};
