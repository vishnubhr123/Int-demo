import type { Meta, StoryObj } from '@storybook/react';
import React, { useState } from 'react';
import { CheckboxTree } from './CheckboxTree';
import type { CheckboxTreeNode } from './types';

// ─── Helper functions for state management ───

function setSubtreeChecked(node: CheckboxTreeNode, checked: boolean): CheckboxTreeNode {
  if (node.disabled) return node;
  return {
    ...node,
    checked,
    indeterminate: false,
    children: node.children?.map((child) => setSubtreeChecked(child, checked)),
  };
}

function syncParentState(node: CheckboxTreeNode): CheckboxTreeNode {
  if (!node.children?.length) return node;
  const children = node.children.map(syncParentState);
  const selectable = children.filter((c) => !c.disabled);
  const checkedCount = selectable.filter((c) => c.checked).length;
  const hasAnyIndeterminate = selectable.some((c) => c.indeterminate);
  const allChecked = selectable.length > 0 && checkedCount === selectable.length && !hasAnyIndeterminate;
  const someChecked = checkedCount > 0 || hasAnyIndeterminate;
  return { ...node, children, checked: allChecked, indeterminate: someChecked && !allChecked };
}

function updateNodeChecked(
  nodes: CheckboxTreeNode[],
  nodeId: string,
  checked: boolean,
): CheckboxTreeNode[] {
  return nodes.map((node) => {
    if (node.id === nodeId) return syncParentState(setSubtreeChecked(node, checked));
    if (!node.children) return node;
    return syncParentState({ ...node, children: updateNodeChecked(node.children, nodeId, checked) });
  });
}

function updateNodeExpanded(
  nodes: CheckboxTreeNode[],
  nodeId: string,
  expanded: boolean,
): CheckboxTreeNode[] {
  return nodes.map((node) => {
    if (node.id === nodeId) return { ...node, expanded };
    if (!node.children) return node;
    return { ...node, children: updateNodeExpanded(node.children, nodeId, expanded) };
  });
}

// ─── Sample data ───

const permissionNodes: CheckboxTreeNode[] = [
  {
    id: 'settings',
    label: 'Settings',
    expanded: true,
    children: [
      { id: 'users', label: 'Users', checked: true },
      { id: 'roles', label: 'Roles', checked: true },
      { id: 'billing', label: 'Billing', checked: false },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    expanded: true,
    children: [
      { id: 'view-reports', label: 'View Reports', checked: true },
      { id: 'export-reports', label: 'Export Reports', checked: false },
      { id: 'schedule-reports', label: 'Schedule Reports', checked: false, disabled: true },
    ],
  },
];

const threeLevelNodes: CheckboxTreeNode[] = [
  {
    id: 'invoices',
    label: 'Invoices',
    indeterminate: true,
    expanded: true,
    children: [
      {
        id: 'processing',
        label: 'Processing',
        indeterminate: true,
        expanded: true,
        children: [
          { id: 'create-invoice', label: 'Create Invoice', checked: false },
          { id: 'edit-invoice', label: 'Edit Invoice', checked: true },
          { id: 'delete-invoice', label: 'Delete Invoice', checked: true },
        ],
      },
      {
        id: 'approval',
        label: 'Approval',
        expanded: true,
        children: [
          { id: 'approve', label: 'Approve', checked: false },
          { id: 'reject', label: 'Reject', checked: false },
        ],
      },
    ],
  },
];

const withHelperText: CheckboxTreeNode[] = [
  {
    id: 'admin',
    label: 'Administration',
    helperText: 'Full system access and configuration',
    expanded: true,
    children: [
      {
        id: 'user-mgmt',
        label: 'User Management',
        helperText: 'Create, edit, and deactivate users',
        checked: true,
      },
      {
        id: 'role-mgmt',
        label: 'Role Management',
        helperText: 'Define and assign permission sets',
        checked: false,
      },
    ],
  },
];

// ─── Interactive wrapper ───

function InteractiveCheckboxTree({
  nodes: initialNodes,
  ...props
}: { nodes: CheckboxTreeNode[] } & Omit<React.ComponentProps<typeof CheckboxTree>, 'nodes'>) {
  const [nodes, setNodes] = useState(() => JSON.parse(JSON.stringify(initialNodes)));

  return (
    <CheckboxTree
      {...props}
      nodes={nodes}
      onToggleNode={(node, checked) => {
        setNodes((current: CheckboxTreeNode[]) => updateNodeChecked(current, node.id, checked));
      }}
      onToggleExpanded={(node, expanded) => {
        setNodes((current: CheckboxTreeNode[]) => updateNodeExpanded(current, node.id, expanded));
      }}
    />
  );
}

// ─── Meta ───

const meta: Meta<typeof CheckboxTree> = {
  title: 'Molecules/CheckboxTree/React',
  component: CheckboxTree,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: `
## CheckboxTree

Hierarchical multi-select with parent indeterminate state, expand/collapse disclosure, and WAI-ARIA tree semantics. Use for permissions, categories, or nested settings up to 3 levels deep.

### Disabled Cascade

Set \`disabled: true\` on any node to disable it and **all its descendants** automatically. You only need to mark the parent — children inherit the disabled state at render time without mutating your data.

\`\`\`
Level 1: disabled=false  →  enabled
  Level 2: disabled=true   →  disabled
    Level 3: (no disabled)  →  disabled (inherited from Level 2)
\`\`\`

### Tooltip

Set \`tooltip: "text"\` on a node to show a hover tooltip (uses the Tooltip component). Tooltip priority:

- If a **disabled parent** has a tooltip, all its descendants show the **parent's tooltip** (explaining why the section is locked).
- If the parent is **not disabled**, each child shows its **own tooltip** independently.

### Data Shape

\`\`\`tsx
const nodes: CheckboxTreeNode[] = [
  {
    id: 'billing',
    label: 'Billing',
    disabled: true,                                    // disables all children
    tooltip: 'Not included in your plan',              // shown on all children too
    expanded: true,
    children: [
      { id: 'invoices', label: 'Invoices' },           // inherits disabled + tooltip
      { id: 'payments', label: 'Payments',
        tooltip: 'Requires billing' },                 // overridden by parent tooltip
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    expanded: true,
    children: [
      { id: 'general', label: 'General', checked: true },
      { id: 'security', label: 'Security',
        tooltip: 'Configure 2FA and SSO' },            // shows own tooltip (parent enabled)
    ],
  },
];
\`\`\`
        `,
      },
    },
  },
  argTypes: {
    label: { control: 'text', description: 'Visible and accessible tree label.' },
    nodes: { control: 'object', description: 'Tree node data.' },
    className: { control: 'text' },
  },
};

export default meta;
type Story = StoryObj<typeof CheckboxTree>;

// ─── Stories ───

export const Default: Story = {
  render: (args) => <InteractiveCheckboxTree {...args} />,
  args: {
    label: 'Permission Groups',
    nodes: permissionNodes,
  },
  parameters: {
    docs: {
      description: {
        story: 'Two-level permission tree with parent state derived from children. Toggle any checkbox to see parent indeterminate/checked state update.',
      },
    },
  },
};

export const ThreeLevel: Story = {
  render: (args) => <InteractiveCheckboxTree {...args} />,
  args: {
    label: 'Invoice Permissions',
    nodes: threeLevelNodes,
  },
  parameters: {
    docs: {
      description: {
        story: 'Three-level tree demonstrating the maximum governed depth for permission hierarchies.',
      },
    },
  },
};

export const WithHelperText: Story = {
  render: (args) => <InteractiveCheckboxTree {...args} />,
  args: {
    label: 'Administration Permissions',
    nodes: withHelperText,
  },
  parameters: {
    docs: {
      description: {
        story: 'Nodes with helper text providing additional context below each label.',
      },
    },
  },
};

export const AllCollapsed: Story = {
  render: (args) => <InteractiveCheckboxTree {...args} />,
  args: {
    label: 'Permission Groups',
    nodes: permissionNodes.map((n) => ({ ...n, expanded: false })),
  },
  parameters: {
    docs: {
      description: {
        story: 'Tree with all parent nodes initially collapsed.',
      },
    },
  },
};

export const DisabledNodes: Story = {
  render: (args) => <InteractiveCheckboxTree {...args} />,
  args: {
    label: 'Feature Access',
    nodes: [
      {
        id: 'features',
        label: 'Features',
        expanded: true,
        children: [
          { id: 'dashboard', label: 'Dashboard', checked: true },
          { id: 'analytics', label: 'Analytics', checked: true, disabled: true },
          { id: 'integrations', label: 'Integrations', checked: false, disabled: true },
          { id: 'exports', label: 'Exports', checked: false },
        ],
      },
    ],
  },
  parameters: {
    docs: {
      description: {
        story: 'Disabled nodes cannot be toggled and are excluded from parent state derivation when toggling a parent.',
      },
    },
  },
};

export const DisabledParentCascade: Story = {
  render: (args) => <InteractiveCheckboxTree {...args} />,
  args: {
    label: 'Cascading Disabled',
    nodes: [
      {
        id: 'billing',
        label: 'Billing',
        disabled: true,
        tooltip: 'Billing module is not included in your plan',
        expanded: true,
        children: [
          { id: 'invoices', label: 'Invoices', checked: true },
          { id: 'payments', label: 'Payments', checked: false, tooltip: 'Requires billing access' },
          { id: 'reports', label: 'Financial Reports', checked: false },
        ],
      },
      {
        id: 'settings',
        label: 'Settings',
        expanded: true,
        children: [
          { id: 'general', label: 'General', checked: true },
          { id: 'security', label: 'Security', checked: false, tooltip: 'Configure 2FA and SSO' },
        ],
      },
    ],
  },
  parameters: {
    docs: {
      description: {
        story:
          'When a parent node is disabled, all children inherit the disabled state. ' +
          'The parent tooltip ("Billing module is not included in your plan") takes priority ' +
          'over child tooltips. Hover over any Billing child to see the parent tooltip. ' +
          'Settings children are independent and show their own tooltips.',
      },
    },
  },
};

export const WithTooltips: Story = {
  render: (args) => <InteractiveCheckboxTree {...args} />,
  args: {
    label: 'Permissions with Tooltips',
    nodes: [
      {
        id: 'admin',
        label: 'Administration',
        tooltip: 'Requires admin role',
        expanded: true,
        children: [
          { id: 'users', label: 'User Management', tooltip: 'Create and manage users', checked: true },
          { id: 'roles', label: 'Role Management', tooltip: 'Define permission sets', checked: false },
        ],
      },
    ],
  },
  parameters: {
    docs: {
      description: {
        story:
          'Each node can have its own tooltip. Since the parent is NOT disabled here, ' +
          'child tooltips show their own text. Hover to see tooltips.',
      },
    },
  },
};
