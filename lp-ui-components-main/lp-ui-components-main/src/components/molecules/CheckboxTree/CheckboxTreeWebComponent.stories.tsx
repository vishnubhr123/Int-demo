import type { Meta, StoryObj } from '@storybook/react';
import React, { useEffect, useRef } from 'react';
import type { CheckboxTreeNode } from './types';
import { LPCheckboxTreeElement, registerCheckboxTreeElement } from './CheckboxTreeWebComponent';

// Ensure the custom element is registered
registerCheckboxTreeElement();

/**
 * Web Component demo wrapper that sets nodes via the `config` property.
 */
function CheckboxTreeWebComponentDemo() {
  const ref = useRef<LPCheckboxTreeElement>(null);

  const nodes: CheckboxTreeNode[] = [
    {
      id: 'settings',
      label: 'Settings',
      expanded: true,
      indeterminate: true,
      children: [
        { id: 'users', label: 'Users', checked: true },
        { id: 'roles', label: 'Roles', checked: false },
        { id: 'billing', label: 'Billing', checked: false },
      ],
    },
    {
      id: 'reports',
      label: 'Reports',
      expanded: true,
      checked: true,
      children: [
        { id: 'view', label: 'View Reports', checked: true },
        { id: 'export', label: 'Export Reports', checked: true },
      ],
    },
  ];

  useEffect(() => {
    if (ref.current) {
      ref.current.config = { nodes };
    }
  }, []);

  return React.createElement('lp-checkbox-tree', {
    ref,
    label: 'Permission Groups',
  });
}

const meta: Meta = {
  title: 'Molecules/CheckboxTree/Web Component',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Web Component wrapper `<lp-checkbox-tree>`. Set the `label` attribute ' +
          'and pass complex node data via the `config` or `nodes` property setter.',
      },
    },
  },
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => <CheckboxTreeWebComponentDemo />,
  parameters: {
    docs: {
      description: {
        story: 'Demonstrates `<lp-checkbox-tree>` custom element with nodes set via the `config` property.',
      },
    },
  },
};
