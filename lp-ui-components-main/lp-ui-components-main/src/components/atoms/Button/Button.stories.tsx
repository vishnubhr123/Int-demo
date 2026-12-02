import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { Button } from './Button';

const meta: Meta<typeof Button> = {
  title: 'Atoms/Button/React',
  component: Button,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `
## Button

A command button for triggering actions with visible text.

### React
\`\`\`tsx
import { Button } from 'lp-ui-components';

<Button onClick={handleSave}>Save Changes</Button>
<Button variant="secondary" onClick={handleCancel}>Cancel</Button>
<Button variant="text" onClick={handleReset}>Reset</Button>
<Button variant="danger" onClick={handleDelete}>Delete</Button>
<Button variant="link-button" href="/records">Back to list</Button>
\`\`\`

### Variants
| Variant | Use for |
|---------|---------|
| primary | Main page/form action (one per group) |
| secondary | Alternative actions alongside primary |
| text | Low-emphasis actions with subtle border |
| danger | Destructive actions (with confirmation) |
| link-button | Navigation that needs button chrome (Cancel, Back to list) |
| ghost | Lowest-emphasis action: transparent, no border, blue label |

### Keyboard
- **Tab** – Focus the button
- **Enter / Space** – Activate

### Sizes
| Size | Height | Use for |
|------|--------|---------|
| sm | 32px | DataGrid cells, compact toolbars |
| md | 40px | Default forms, page actions |
| lg | 48px | Hero sections, spacious layouts |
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
    disabled: { control: 'boolean' },
    loading: { control: 'boolean' },
  },
};

export default meta;
type Story = StoryObj<typeof Button>;

/**
 * Primary button – main action
 */
export const Primary: Story = {
  args: { children: 'Save Changes', variant: 'primary' },
};

/**
 * Secondary button – alternative action
 */
export const Secondary: Story = {
  args: { children: 'Cancel', variant: 'secondary' },
};

/**
 * Text button – low emphasis
 */
export const Text: Story = {
  args: { children: 'Reset', variant: 'text' },
};

/**
 * Danger button – destructive action
 */
export const Danger: Story = {
  args: { children: 'Delete Record', variant: 'danger' },
};

/**
 * Link-button – navigation with button chrome (renders as <a>)
 */
export const LinkButton: Story = {
  name: 'Link Button',
  args: { children: 'Back to list', variant: 'link-button', href: '/records' },
};

/**
 * Ghost button – lowest emphasis (transparent, no border, blue label)
 */
export const Ghost: Story = {
  args: { children: 'Ask AI', variant: 'ghost', icon: 'fa-classic fa-solid fa-sparkles' },
};

/**
 * All variants side by side
 */
export const AllVariants: Story = {
  name: 'All Variants',
  render: () => (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
      <Button variant="primary">Save Changes</Button>
      <Button variant="secondary">Cancel</Button>
      <Button variant="text">Reset</Button>
      <Button variant="danger">Delete</Button>
      <Button variant="link-button" href="/records">
        Back to list
      </Button>
      <Button variant="ghost">Ghost</Button>
    </div>
  ),
};

/**
 * Disabled state
 */
export const Disabled: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
      <Button variant="primary" disabled>
        Save Changes
      </Button>
      <Button variant="secondary" disabled>
        Cancel
      </Button>
      <Button variant="text" disabled>
        Reset
      </Button>
      <Button variant="danger" disabled>
        Delete
      </Button>
      <Button variant="link-button" href="/records" disabled>
        Back to list
      </Button>
    </div>
  ),
};

/**
 * Loading state
 */
export const Loading: Story = {
  render: () => {
    const LoadingStory = () => {
      const [loading, setLoading] = useState(false);
      const handleClick = () => {
        setLoading(true);
        setTimeout(() => setLoading(false), 2000);
      };
      return (
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <Button loading={loading} onClick={handleClick}>
            {loading ? 'Saving...' : 'Save Changes'}
          </Button>
          <Button variant="secondary" loading>
            Processing
          </Button>
        </div>
      );
    };
    return <LoadingStory />;
  },
};

/**
 * Action group pattern – secondary left, primary right
 */
export const ActionGroup: Story = {
  name: 'Action Group',
  render: () => (
    <div
      style={{
        display: 'flex',
        gap: '12px',
        justifyContent: 'flex-end',
        width: '400px',
        padding: '16px',
        borderTop: '1px solid #e3e6ed',
      }}
    >
      <Button variant="text">Reset</Button>
      <Button variant="secondary">Cancel</Button>
      <Button variant="primary">Save Changes</Button>
    </div>
  ),
};

/**
 * Icon-only button (40×40 square)
 */
export const IconOnly: Story = {
  name: 'Icon Only',
  render: () => (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
      <Button variant="secondary" icon="fa-classic fa-solid fa-arrows-rotate" iconOnly ariaLabel="Refresh" />
      <Button variant="secondary" icon="fa-classic fa-solid fa-arrow-down-to-line" iconOnly ariaLabel="Export" />
      <Button variant="secondary" icon="fa-classic fa-solid fa-table-columns" iconOnly ariaLabel="Columns" />
      <Button variant="text" icon="fa-classic fa-solid fa-xmark" iconOnly ariaLabel="Close" />
      <Button variant="primary" icon="fa-classic fa-solid fa-plus" iconOnly ariaLabel="Add" />
    </div>
  ),
};

/**
 * Button with leading icon + text
 */
export const WithIcon: Story = {
  name: 'With Icon',
  render: () => (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
      <Button icon="fa-classic fa-solid fa-plus">Add Record</Button>
      <Button variant="secondary" icon="fa-classic fa-solid fa-arrow-down-to-line">
        Export
      </Button>
      <Button variant="danger" icon="fa-classic fa-solid fa-trash">
        Delete
      </Button>
    </div>
  ),
};

/**
 * Button with trailing icon
 */
export const TrailingIcon: Story = {
  name: 'Trailing Icon',
  render: () => (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
      <Button variant="secondary" icon="fa-classic fa-solid fa-arrow-right" iconPosition="trailing">
        Next
      </Button>
      <Button variant="text" icon="fa-classic fa-solid fa-arrow-up-right-from-square" iconPosition="trailing">
        Open in new tab
      </Button>
    </div>
  ),
};

/**
 * Size variants – sm (32px), md (40px, default), lg (48px)
 */
export const Sizes: Story = {
  name: 'Sizes',
  render: () => (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
      <Button size="sm">Small (32px)</Button>
      <Button size="md">Medium (40px)</Button>
      <Button size="lg">Large (48px)</Button>
    </div>
  ),
};
