import type { Meta, StoryObj } from '@storybook/react';
import { Tooltip } from './Tooltip';

const meta: Meta<typeof Tooltip> = {
  title: 'Molecules/Tooltip/React',
  component: Tooltip,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `
## Tooltip

Short explanatory text for compact controls, badges, icons, and dense UI elements.

### React
\`\`\`tsx
import { Tooltip } from '@procurementpartners/lp-ui-components';

<Tooltip content="Reload the current table">
  <button aria-label="Refresh">↻</button>
</Tooltip>

<Tooltip content="Awaiting assignment" placement="right">
  <Tag label="Pending" color="#ea580c" />
</Tooltip>

// Portal to document.body (escapes overflow: hidden)
<Tooltip content="Help" container={true}>
  <button>?</button>
</Tooltip>

// Portal to a specific element
<Tooltip content="Help" container={scrollContainerRef.current}>
  <button>?</button>
</Tooltip>
\`\`\`

### Props
| Prop | Type | Default | Description |
|------|------|---------|-------------|
| content | string | required | Tooltip text (short phrase) |
| children | ReactNode | required | Trigger element |
| placement | top/right/bottom/left | top | Preferred position |
| trigger | hover/click/focus/hover-focus | hover | What shows the tooltip |
| showDelay | number | 200 | Hover delay before showing (ms) |
| hideDelay | number | 100 | Delay before hiding (ms) |
| disabled | boolean | false | Prevent tooltip from showing |
| container | boolean \\| HTMLElement | body | Portal target (true/undefined = body, element = node, false = inline) |
| className | string | — | CSS class for tooltip surface |
| id | string | auto | Custom id for tooltip element |

### Keyboard
- **Focus** – Shows tooltip on trigger focus
- **Escape** – Hides the tooltip
- **Blur** – Hides tooltip when focus leaves
        `,
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    placement: { control: 'select', options: ['top', 'right', 'bottom', 'left'] },
    disabled: { control: 'boolean' },
    showDelay: { control: 'number' },
    hideDelay: { control: 'number' },
  },
};

export default meta;
type Story = StoryObj<typeof Tooltip>;

/**
 * Default tooltip — appears above on hover/focus
 */
export const Default: Story = {
  render: () => (
    <Tooltip content="Reload the current table">
      <button style={{ padding: '8px 16px', border: '1px solid #e3e6ed', borderRadius: '4px', cursor: 'pointer' }}>
        Hover me
      </button>
    </Tooltip>
  ),
};

/**
 * All placement options
 */
export const Placements: Story = {
  render: () => (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '32px', padding: '48px' }}>
      <Tooltip content="I appear above" placement="top">
        <button style={{ padding: '8px 16px', border: '1px solid #e3e6ed', borderRadius: '4px', cursor: 'pointer' }}>
          Top
        </button>
      </Tooltip>
      <Tooltip content="I appear below" placement="bottom">
        <button style={{ padding: '8px 16px', border: '1px solid #e3e6ed', borderRadius: '4px', cursor: 'pointer' }}>
          Bottom
        </button>
      </Tooltip>
      <Tooltip content="I appear on the left" placement="left">
        <button style={{ padding: '8px 16px', border: '1px solid #e3e6ed', borderRadius: '4px', cursor: 'pointer' }}>
          Left
        </button>
      </Tooltip>
      <Tooltip content="I appear on the right" placement="right">
        <button style={{ padding: '8px 16px', border: '1px solid #e3e6ed', borderRadius: '4px', cursor: 'pointer' }}>
          Right
        </button>
      </Tooltip>
    </div>
  ),
};

/**
 * Icon button with tooltip
 */
export const IconButton: Story = {
  name: 'Icon Button',
  render: () => (
    <div style={{ display: 'flex', gap: '12px' }}>
      <Tooltip content="Refresh data">
        <button
          aria-label="Refresh"
          style={{
            width: '32px',
            height: '32px',
            border: '1px solid #e3e6ed',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '16px',
          }}
        >
          ↻
        </button>
      </Tooltip>
      <Tooltip content="Export as CSV">
        <button
          aria-label="Export"
          style={{
            width: '32px',
            height: '32px',
            border: '1px solid #e3e6ed',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '16px',
          }}
        >
          ↓
        </button>
      </Tooltip>
      <Tooltip content="Manage visible columns">
        <button
          aria-label="Columns"
          style={{
            width: '32px',
            height: '32px',
            border: '1px solid #e3e6ed',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '16px',
          }}
        >
          ⫶
        </button>
      </Tooltip>
    </div>
  ),
};

/**
 * Disabled tooltip (never shows)
 */
export const Disabled: Story = {
  render: () => (
    <Tooltip content="You won't see this" disabled>
      <button style={{ padding: '8px 16px', border: '1px solid #e3e6ed', borderRadius: '4px', cursor: 'pointer' }}>
        Tooltip disabled
      </button>
    </Tooltip>
  ),
};

/**
 * Long content wraps within max-width
 */
export const LongContent: Story = {
  name: 'Long Content',
  render: () => (
    <Tooltip content="This invoice is awaiting assignment to an approver. Once assigned, the approver will review and either approve or reject.">
      <button style={{ padding: '8px 16px', border: '1px solid #e3e6ed', borderRadius: '4px', cursor: 'pointer' }}>
        Hover for details
      </button>
    </Tooltip>
  ),
};

/**
 * Custom delays
 */
export const CustomDelay: Story = {
  name: 'Custom Delay (500ms)',
  render: () => (
    <Tooltip content="I take longer to appear" showDelay={500} hideDelay={200}>
      <button style={{ padding: '8px 16px', border: '1px solid #e3e6ed', borderRadius: '4px', cursor: 'pointer' }}>
        Slow tooltip (500ms)
      </button>
    </Tooltip>
  ),
};

/**
 * Portal to document.body — escapes overflow: hidden containers
 */
export const PortalToBody: Story = {
  name: 'Portal (container={true})',
  render: () => (
    <div style={{ overflow: 'hidden', border: '1px dashed #e3e6ed', padding: '16px', borderRadius: '6px' }}>
      <p style={{ fontSize: '12px', color: '#525b75', margin: '0 0 12px' }}>
        This container has <code>overflow: hidden</code> — tooltip still shows because it portals to body.
      </p>
      <Tooltip content="I escape overflow: hidden!" placement="top" container={true}>
        <button style={{ padding: '8px 16px', border: '1px solid #e3e6ed', borderRadius: '4px', cursor: 'pointer' }}>
          Hover me (portaled)
        </button>
      </Tooltip>
    </div>
  ),
};

/**
 * Click trigger — toggle on click, dismiss on outside click or Escape
 */
export const ClickTrigger: Story = {
  name: 'Trigger — Click',
  render: () => (
    <Tooltip content="Click again or press Escape to dismiss" trigger="click" placement="bottom">
      <button style={{ padding: '8px 16px', border: '1px solid #e3e6ed', borderRadius: '4px', cursor: 'pointer' }}>
        Click me
      </button>
    </Tooltip>
  ),
};

/**
 * Focus-only trigger — shows only on keyboard focus
 */
export const FocusTrigger: Story = {
  name: 'Trigger — Focus Only',
  render: () => (
    <Tooltip content="Tab to focus, then blur to dismiss" trigger="focus">
      <button style={{ padding: '8px 16px', border: '1px solid #e3e6ed', borderRadius: '4px', cursor: 'pointer' }}>
        Tab to me
      </button>
    </Tooltip>
  ),
};

/**
 * All trigger modes side by side
 */
export const AllTriggers: Story = {
  name: 'All Trigger Modes',
  render: () => (
    <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
      <Tooltip content="Hover tooltip" trigger="hover">
        <button style={{ padding: '8px 16px', border: '1px solid #e3e6ed', borderRadius: '4px', cursor: 'pointer' }}>
          Hover
        </button>
      </Tooltip>
      <Tooltip content="Click tooltip" trigger="click">
        <button style={{ padding: '8px 16px', border: '1px solid #e3e6ed', borderRadius: '4px', cursor: 'pointer' }}>
          Click
        </button>
      </Tooltip>
      <Tooltip content="Focus tooltip" trigger="focus">
        <button style={{ padding: '8px 16px', border: '1px solid #e3e6ed', borderRadius: '4px', cursor: 'pointer' }}>
          Focus (Tab)
        </button>
      </Tooltip>
    </div>
  ),
};
