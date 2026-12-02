import type { Meta, StoryObj } from '@storybook/react';
import { SplitActionButton } from './SplitActionButton';
import { Button } from '../Button/Button';
import type { SplitActionEntry } from './types';

const INVOICE_ACTIONS: SplitActionEntry[] = [
  { id: 'next', label: 'Submit and next invoice (default)' },
  { id: 'list', label: 'Submit and return to list' },
  { id: 'review', label: 'Submit and go to invoice (this review only)' },
  { type: 'separator' },
  { id: 'attention', label: 'Send to Needs Attention' },
  { id: 'dismiss', label: 'Dismiss' },
];

const meta: Meta<typeof SplitActionButton> = {
  title: 'Atoms/Split Action/React',
  component: SplitActionButton,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `
## Split Action

A primary command fused with a chevron menu of secondary actions in one control.
The main segment runs its command; the chevron opens related commands that execute
immediately. A menu choice does not change the main label or the primary action.

### React
\`\`\`tsx
import { SplitActionButton } from 'lp-ui-components';

<SplitActionButton
  primaryLabel="Submit and next invoice"
  onPrimaryClick={handleSubmit}
  menuItems={[
    { id: 'next', label: 'Submit and next invoice (default)' },
    { id: 'list', label: 'Submit and return to list' },
    { type: 'separator' },
    { id: 'attention', label: 'Send to Needs Attention' },
    { id: 'dismiss', label: 'Dismiss' },
  ]}
  onMenuSelect={(id) => run(id)}
/>
\`\`\`

### Variants
Mirrors \`Button\`: \`primary | secondary | text | danger | link-button | ghost\`.
The chevron chrome mirrors the chosen variant.

### Sizes
\`sm\` (32px), \`md\` (40px, default), \`lg\` (48px) — both segments share the height.

### Keyboard
- **Tab** — focus the primary segment, then the chevron
- **Enter / Space** — run the focused segment / open the menu
- **Arrow Down** — open and move into the menu
- **Arrow keys** — move between menu items
- **Escape** — close the menu and return focus to the chevron
        `,
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: {
      control: 'select',
      options: ['primary', 'secondary', 'text', 'danger', 'link-button', 'ghost'],
    },
    size: { control: 'select', options: ['sm', 'md', 'lg'] },
    menuAlign: {
      control: 'select',
      options: ['bottom-start', 'bottom-end', 'top-start', 'top-end'],
    },
    disabled: { control: 'boolean' },
    primaryDisabled: { control: 'boolean' },
    loading: { control: 'boolean' },
  },
};

export default meta;
type Story = StoryObj<typeof SplitActionButton>;

/** Wrapper pairing a Save Changes button with the split control. */
function InvoiceSplit(props: Partial<React.ComponentProps<typeof SplitActionButton>>) {
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <Button variant="secondary" onClick={() => console.log('Save Changes clicked')}>
        Save Changes
      </Button>
      <SplitActionButton
        primaryLabel="Submit and next invoice"
        menuItems={INVOICE_ACTIONS}
        onPrimaryClick={() => console.log('Primary: Submit and next invoice')}
        onMenuSelect={(id) => console.log('Menu select:', id)}
        {...props}
      />
    </div>
  );
}

/**
 * Split Actions — primary segment plus a chevron menu of secondary actions.
 */
export const SplitActions: Story = {
  name: 'Split Actions',
  render: (args) => <InvoiceSplit {...args} />,
};

/**
 * Variants — the chevron chrome mirrors the primary variant.
 */
export const SplitActionVariants: Story = {
  name: 'Split Action Variants',
  render: () => (
    <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
      <SplitActionButton variant="primary" primaryLabel="Primary" menuItems={INVOICE_ACTIONS} />
      <SplitActionButton variant="secondary" primaryLabel="Secondary" menuItems={INVOICE_ACTIONS} />
      <SplitActionButton variant="text" primaryLabel="Text" menuItems={INVOICE_ACTIONS} />
      <SplitActionButton variant="danger" primaryLabel="Danger" menuItems={INVOICE_ACTIONS} />
      <SplitActionButton variant="ghost" primaryLabel="Ghost" menuItems={INVOICE_ACTIONS} />
    </div>
  ),
};

/**
 * Sizes — sm (32px), md (40px, default), lg (48px). Both segments share the height.
 */
export const SplitActionSizes: Story = {
  name: 'Split Action Sizes',
  render: () => (
    <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
      <SplitActionButton size="sm" primaryLabel="Small" menuItems={INVOICE_ACTIONS} />
      <SplitActionButton size="md" primaryLabel="Medium" menuItems={INVOICE_ACTIONS} />
      <SplitActionButton size="lg" primaryLabel="Large" menuItems={INVOICE_ACTIONS} />
    </div>
  ),
};

/**
 * Disabled — both segments are disabled; the menu cannot be opened.
 */
export const SplitActionDisabled: Story = {
  name: 'Split Action Disabled',
  render: () => (
    <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
      <SplitActionButton disabled primaryLabel="Submit and next invoice" menuItems={INVOICE_ACTIONS} />
      <SplitActionButton loading primaryLabel="Submitting…" menuItems={INVOICE_ACTIONS} />
    </div>
  ),
};

/**
 * Independent Disabled Actions — the primary segment is disabled (greyed) while
 * the chevron and its menu stay fully operable. Individual menu items carry their
 * own disabled state: the three submit commands are unavailable, while "Send to
 * Needs Attention" and "Dismiss" remain enabled. A divider preserves the groups.
 */
export const IndependentDisabledActions: Story = {
  name: 'Independent Disabled Actions',
  render: () => (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <button
        type="button"
        style={{
          height: 40,
          padding: '0 14px',
          border: '1px solid #005390',
          borderRadius: 6,
          background: '#fff',
          color: '#005390',
          fontFamily: 'sans-serif',
          fontWeight: 700,
          cursor: 'pointer',
        }}
      >
        Save Changes
      </button>
      <SplitActionButton
        primaryDisabled
        primaryLabel="Submit and next invoice"
        menuItems={[
          { id: 'next', label: 'Submit and next invoice (default)', disabled: true },
          { id: 'list', label: 'Submit and return to list', disabled: true },
          { id: 'review', label: 'Submit and go to invoice (this review only)', disabled: true },
          { type: 'separator' },
          { id: 'attention', label: 'Send to Needs Attention' },
          { id: 'dismiss', label: 'Dismiss' },
        ]}
      />
    </div>
  ),
};
