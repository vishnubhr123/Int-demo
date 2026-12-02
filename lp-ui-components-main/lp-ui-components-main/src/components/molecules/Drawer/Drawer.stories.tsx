import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { Drawer } from './Drawer';

const meta: Meta<typeof Drawer> = {
  title: 'Molecules/Drawer/React',
  component: Drawer,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Drawer

Side-attached overlay panel for compact utility workflows (filters, column management, settings) or large document previews.

### React
\`\`\`tsx
import { Drawer } from 'lp-ui-components';

<Drawer open={isOpen} onClose={() => setOpen(false)} title="Manage Filters">
  <p>Filter controls here</p>
</Drawer>
\`\`\`

### Props Summary Table
| Prop | Type | Default | Description |
|------|------|---------|-------------|
| open | boolean | — | Whether the drawer is visible |
| onClose | () => void | — | Close callback |
| title | string | — | Header title (primary-blue) |
| children | ReactNode | — | Body content |
| variant | 'panel' \\| 'resizable' | 'panel' | Panel type |
| side | 'left' \\| 'right' | 'right' | Attachment edge |
| modal | boolean | true | Scrim + focus trap + scroll lock |
| dismissible | boolean | true | Close button + Escape |
| closeOnBackdropClick | boolean | false | Click scrim to close |
| portal | boolean | true | Render via portal to body |
| width | string | '302px' | Panel width (CSS value) |
| minWidth | string | '240px' | Min resize width |
| maxWidth | string | '90vw' | Max resize width |
| description | string | — | Instructional copy below title |
| primaryAction | string | — | Footer primary button label |
| onPrimaryAction | () => void | — | Primary action callback |
| secondaryAction | string | — | Footer secondary button label |
| onSecondaryAction | () => void | — | Secondary action callback |
| loading | boolean | false | Primary button loading state |
| primaryDisabled | boolean | false | Primary button disabled |
| footer | ReactNode | — | Custom footer content |

### Keyboard
- **Escape** – Close (when dismissible)
- **Tab / Shift+Tab** – Focus cycles within drawer (when modal)

### Variants
| Variant | Use When |
|---------|----------|
| \`panel\` | Compact utility controls (filters, columns, settings) |
| \`resizable\` | Document preview, side-by-side review surfaces |
        `,
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: { control: 'select', options: ['panel', 'resizable'] },
    side: { control: 'select', options: ['left', 'right'] },
    modal: { control: 'boolean' },
    dismissible: { control: 'boolean' },
    closeOnBackdropClick: { control: 'boolean' },
    portal: { control: 'boolean' },
    loading: { control: 'boolean' },
    primaryDisabled: { control: 'boolean' },
  },
};

export default meta;
type Story = StoryObj<typeof Drawer>;

/** Basic side panel with footer actions. */
export const Default: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={{ minHeight: '400px', padding: '20px' }}>
        <button onClick={() => setOpen(true)}>Open Drawer</button>
        <Drawer
          open={open}
          onClose={() => setOpen(false)}
          title="Manage Filters"
          description="Choose which filters are visible in your report."
          primaryAction="Apply Filters"
          onPrimaryAction={() => setOpen(false)}
          secondaryAction="Clear Filters"
          onSecondaryAction={() => alert('Filters cleared')}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input type="checkbox" defaultChecked /> Status
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input type="checkbox" defaultChecked /> Assignee
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input type="checkbox" /> Date Range
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input type="checkbox" /> Priority
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input type="checkbox" /> Category
            </label>
          </div>
        </Drawer>
      </div>
    );
  },
};

/** Drawer attached to the left side. */
export const LeftSide: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={{ minHeight: '400px', padding: '20px' }}>
        <button onClick={() => setOpen(true)}>Open Left Drawer</button>
        <Drawer
          open={open}
          onClose={() => setOpen(false)}
          title="Navigation"
          side="left"
          width="280px"
        >
          <nav style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <a href="#" style={{ color: '#005390', textDecoration: 'none' }}>Dashboard</a>
            <a href="#" style={{ color: '#005390', textDecoration: 'none' }}>Reports</a>
            <a href="#" style={{ color: '#005390', textDecoration: 'none' }}>Settings</a>
          </nav>
        </Drawer>
      </div>
    );
  },
};

/** Resizable variant with drag handle. */
export const Resizable: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={{ minHeight: '400px', padding: '20px' }}>
        <button onClick={() => setOpen(true)}>Open Resizable Drawer</button>
        <Drawer
          open={open}
          onClose={() => setOpen(false)}
          title="Document Preview"
          variant="resizable"
          width="500px"
          minWidth="300px"
        >
          <div style={{ padding: '20px', height: '100%', background: '#f8fafc' }}>
            <p style={{ color: '#525b75', fontSize: '14px' }}>
              Drag the left edge to resize this drawer. Content fills the full body area.
            </p>
            <div
              style={{
                marginTop: '16px',
                height: '300px',
                background: '#e3e6ed',
                borderRadius: '6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#525b75',
              }}
            >
              PDF / Document Preview Area
            </div>
          </div>
        </Drawer>
      </div>
    );
  },
};

/** Drawer with loading primary action. */
export const Loading: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={{ minHeight: '400px', padding: '20px' }}>
        <button onClick={() => setOpen(true)}>Open Drawer</button>
        <Drawer
          open={open}
          onClose={() => setOpen(false)}
          title="Save Settings"
          primaryAction="Saving..."
          loading={true}
          secondaryAction="Cancel"
          onSecondaryAction={() => setOpen(false)}
        >
          <p>Your settings are being saved.</p>
        </Drawer>
      </div>
    );
  },
};

/** Backdrop click closes the drawer (read-only use case). */
export const CloseOnBackdrop: Story = {
  name: 'Close on Backdrop Click',
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={{ minHeight: '400px', padding: '20px' }}>
        <button onClick={() => setOpen(true)}>Open Drawer</button>
        <Drawer
          open={open}
          onClose={() => setOpen(false)}
          title="Quick Info"
          closeOnBackdropClick={true}
        >
          <p>Click the scrim (dark backdrop) to close this drawer.</p>
          <p>This pattern is safe for read-only content with no staged changes.</p>
        </Drawer>
      </div>
    );
  },
};

/** Long scrollable body content with sticky header and footer. */
export const ScrollableContent: Story = {
  name: 'Scrollable Content',
  render: () => {
    const [open, setOpen] = useState(true);
    const filters = Array.from({ length: 20 }, (_, i) => `Filter Option ${i + 1}`);
    return (
      <div style={{ minHeight: '400px', padding: '20px' }}>
        <button onClick={() => setOpen(true)}>Open Drawer</button>
        <Drawer
          open={open}
          onClose={() => setOpen(false)}
          title="Manage Filters"
          description="Header stays sticky. Scroll the body to see the footer remain fixed at the bottom."
          primaryAction="Apply Filters"
          onPrimaryAction={() => setOpen(false)}
          secondaryAction="Clear All"
          onSecondaryAction={() => alert('All cleared')}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {filters.map((label) => (
              <label
                key={label}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 12px',
                  borderRadius: '6px',
                  border: '1px solid #e3e6ed',
                  fontSize: '14px',
                  color: '#31374a',
                }}
              >
                <input type="checkbox" defaultChecked={Math.random() > 0.5} />
                {label}
              </label>
            ))}
          </div>
        </Drawer>
      </div>
    );
  },
};

/** Custom footer with arbitrary content. */
export const CustomFooter: Story = {
  name: 'Custom Footer',
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={{ minHeight: '400px', padding: '20px' }}>
        <button onClick={() => setOpen(true)}>Open Drawer</button>
        <Drawer
          open={open}
          onClose={() => setOpen(false)}
          title="Manage Columns"
          footer={
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
              <button
                style={{
                  background: 'none',
                  border: '1px solid #cbd0dd',
                  borderRadius: '6px',
                  padding: '8px 14px',
                  cursor: 'pointer',
                  color: '#005390',
                  fontWeight: 700,
                  fontSize: '13px',
                }}
              >
                Reset to Default
              </button>
              <button
                style={{
                  background: '#005390',
                  border: '1px solid #005390',
                  borderRadius: '6px',
                  padding: '8px 14px',
                  cursor: 'pointer',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '13px',
                }}
                onClick={() => setOpen(false)}
              >
                Save Changes
              </button>
            </div>
          }
        >
          <p>Column visibility controls would go here.</p>
        </Drawer>
      </div>
    );
  },
};
