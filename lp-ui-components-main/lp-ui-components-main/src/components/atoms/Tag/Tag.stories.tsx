import type { Meta, StoryObj } from '@storybook/react';
import { Tag } from './Tag';

const meta: Meta<typeof Tag> = {
  title: 'Atoms/Tag/React',
  component: Tag,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `
## Tag

A generic, configurable pill/tag component. Use for statuses, categories, names,
labels, badges — anything that needs a colored label.

### React
\`\`\`tsx
import { Tag } from 'lp-ui-components';

<Tag label="Pending" color="#ea580c" />
<Tag label="John Doe" color="#7c3aed" variant="soft" />
\`\`\`

### Web Component
\`\`\`html
<lp-tag label="Pending" color="#ea580c" variant="outlined"></lp-tag>
<lp-tag label="Active" color="#16a34a" variant="filled"></lp-tag>
\`\`\`

### Inside DataGrid
\`\`\`tsx
const columns: LPColDef[] = [
  {
    field: 'status',
    headerName: 'Status',
    tagConfig: {
      colorMap: { Pending: '#ea580c', Active: '#16a34a' },
      variant: 'outlined',
    },
  },
];
\`\`\`
        `,
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: { control: 'select', options: ['outlined', 'filled', 'soft'] },
    importance: { control: 'select', options: ['action-required', 'info-only', 'supplemental', 'selected-value-tag'] },
    tone: { control: 'select', options: ['success', 'warning', 'danger', 'neutral', 'brand'] },
    size: { control: 'select', options: ['sm', 'md', 'lg'] },
    shape: { control: 'select', options: ['pill', 'rounded', 'square'] },
    color: { control: 'color' },
    liveStatus: { control: 'boolean' },
    removable: { control: 'boolean' },
  },
};

export default meta;
type Story = StoryObj<typeof Tag>;

export const Outlined: Story = {
  args: { label: 'Pending', color: '#ea580c', variant: 'outlined' },
};

export const Filled: Story = {
  args: { label: 'Active', color: '#16a34a', variant: 'filled' },
};

export const Soft: Story = {
  args: { label: 'John Doe', color: '#7c3aed', variant: 'soft' },
};

export const Sizes: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
      <Tag label="Small" color="#1d4ed8" size="sm" />
      <Tag label="Medium" color="#1d4ed8" size="md" />
      <Tag label="Large" color="#1d4ed8" size="lg" />
    </div>
  ),
};

export const Shapes: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
      <Tag label="Pill" color="#ea580c" shape="pill" />
      <Tag label="Rounded" color="#ea580c" shape="rounded" />
      <Tag label="Square" color="#ea580c" shape="square" />
    </div>
  ),
};

export const AllVariants: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
      <Tag label="Pending" color="#ea580c" variant="outlined" />
      <Tag label="Ready for Assignment" color="#1d4ed8" variant="outlined" />
      <Tag label="Draft" color="#6b7280" variant="outlined" />
      <Tag label="Approved" color="#16a34a" variant="filled" />
      <Tag label="Rejected" color="#dc2626" variant="filled" />
      <Tag label="Frontend" color="#7c3aed" variant="soft" />
      <Tag label="Backend" color="#0891b2" variant="soft" />
    </div>
  ),
};

export const Clickable: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: '12px' }}>
      <Tag label="Click me" color="#1d4ed8" onClick={() => alert('Tag clicked!')} />
      <Tag label="Remove ✕" color="#dc2626" variant="soft" onClick={() => alert('Removed!')} />
    </div>
  ),
};

export const UseCases: Story = {
  name: 'Use Cases',
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <p style={{ margin: '0 0 8px', fontSize: '13px', color: '#525b75' }}>Statuses:</p>
        <div style={{ display: 'flex', gap: '8px' }}>
          <Tag label="Pending" color="#ea580c" />
          <Tag label="Ready for Assignment" color="#1d4ed8" />
          <Tag label="Queued for OCR" color="#6b7280" />
        </div>
      </div>
      <div>
        <p style={{ margin: '0 0 8px', fontSize: '13px', color: '#525b75' }}>Names / Assignees:</p>
        <div style={{ display: 'flex', gap: '8px' }}>
          <Tag label="John Doe" color="#7c3aed" variant="soft" />
          <Tag label="Jane Smith" color="#0891b2" variant="soft" />
          <Tag label="Unassigned" color="#9ca3af" variant="soft" />
        </div>
      </div>
      <div>
        <p style={{ margin: '0 0 8px', fontSize: '13px', color: '#525b75' }}>Categories:</p>
        <div style={{ display: 'flex', gap: '8px' }}>
          <Tag label="Frontend" color="#16a34a" variant="filled" size="sm" />
          <Tag label="Backend" color="#1d4ed8" variant="filled" size="sm" />
          <Tag label="DevOps" color="#ea580c" variant="filled" size="sm" />
        </div>
      </div>
    </div>
  ),
};

/**
 * Importance model – action-required (solid) vs info-only (outlined)
 */
export const ImportanceModel: Story = {
  name: 'Importance Model',
  render: () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <p style={{ margin: '0 0 8px', fontSize: '13px', color: '#525b75' }}>
          Action Required (solid fill – user should look now or act):
        </p>
        <div style={{ display: 'flex', gap: '8px' }}>
          <Tag
            label="Exception"
            color="#dc2626"
            variant="filled"
            importance="action-required"
            tone="danger"
            tooltip="This item requires immediate attention"
          />
          <Tag
            label="Review"
            color="#ea580c"
            variant="filled"
            importance="action-required"
            tone="warning"
            tooltip="Awaiting your review"
          />
          <Tag
            label="Overdue"
            color="#dc2626"
            variant="filled"
            importance="action-required"
            tone="danger"
            tooltip="Past the due date"
          />
        </div>
      </div>
      <div>
        <p style={{ margin: '0 0 8px', fontSize: '13px', color: '#525b75' }}>
          Info Only (outlined – informational state, no action needed):
        </p>
        <div style={{ display: 'flex', gap: '8px' }}>
          <Tag
            label="Ready"
            color="#16a34a"
            variant="outlined"
            importance="info-only"
            tone="success"
            tooltip="Processing complete"
          />
          <Tag
            label="Draft"
            color="#6b7280"
            variant="outlined"
            importance="info-only"
            tone="neutral"
            tooltip="Not yet submitted"
          />
          <Tag
            label="In Progress"
            color="#1d4ed8"
            variant="outlined"
            importance="info-only"
            tone="brand"
            tooltip="Currently being worked on"
          />
        </div>
      </div>
    </div>
  ),
};

/**
 * Removable tags – selected-value-tag variant
 */
export const Removable: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
      <Tag
        label="January"
        color="#1d4ed8"
        removable
        importance="selected-value-tag"
        onRemove={() => alert('Remove January')}
      />
      <Tag
        label="February"
        color="#7c3aed"
        removable
        importance="selected-value-tag"
        onRemove={() => alert('Remove February')}
      />
      <Tag
        label="March"
        color="#0891b2"
        removable
        importance="selected-value-tag"
        onRemove={() => alert('Remove March')}
      />
    </div>
  ),
};

/**
 * With tooltips – hover to see meaning
 */
export const WithTooltips: Story = {
  name: 'With Tooltips',
  render: () => (
    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
      <Tag label="Pending" color="#ea580c" tooltip="Awaiting assignment to an approver" />
      <Tag label="Ready" color="#16a34a" tooltip="All checks passed, ready for processing" />
      <Tag
        label="Exception"
        color="#dc2626"
        variant="filled"
        importance="action-required"
        tooltip="Requires manual review due to validation errors"
      />
    </div>
  ),
};
