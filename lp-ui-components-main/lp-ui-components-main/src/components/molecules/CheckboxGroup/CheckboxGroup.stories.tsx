import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { CheckboxGroup } from './CheckboxGroup';

const meta: Meta<typeof CheckboxGroup> = {
  title: 'Molecules/CheckboxGroup/React',
  component: CheckboxGroup,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof CheckboxGroup>;

const notificationOptions = [
  { value: 'email', label: 'Email notifications' },
  { value: 'sms', label: 'SMS notifications' },
  { value: 'push', label: 'Push notifications', explainer: 'Requires mobile app' },
];

export const Default: Story = {
  render: () => {
    const Demo = () => {
      const [selected, setSelected] = useState<string[]>(['email']);
      return (
        <CheckboxGroup
          label="Notification Preferences"
          options={notificationOptions}
          value={selected}
          onChange={setSelected}
        />
      );
    };
    return <Demo />;
  },
};

export const Horizontal: Story = {
  render: () => {
    const Demo = () => {
      const [selected, setSelected] = useState<string[]>([]);
      return (
        <CheckboxGroup
          label="Export Formats"
          options={[
            { value: 'csv', label: 'CSV' },
            { value: 'xlsx', label: 'Excel' },
            { value: 'pdf', label: 'PDF' },
          ]}
          value={selected}
          onChange={setSelected}
          direction="horizontal"
        />
      );
    };
    return <Demo />;
  },
};

export const WithError: Story = {
  render: () => {
    const Demo = () => {
      const [selected, setSelected] = useState<string[]>([]);
      return (
        <CheckboxGroup
          label="Required Permissions"
          options={[
            { value: 'read', label: 'Read access' },
            { value: 'write', label: 'Write access' },
            { value: 'admin', label: 'Admin access' },
          ]}
          value={selected}
          onChange={setSelected}
          errorText="At least one permission is required."
        />
      );
    };
    return <Demo />;
  },
};

export const Disabled: Story = {
  args: {
    label: 'Features (locked)',
    options: [
      { value: 'a', label: 'Feature A' },
      { value: 'b', label: 'Feature B' },
      { value: 'c', label: 'Feature C' },
    ],
    value: ['a', 'b'],
    disabled: true,
  },
};

export const PartiallyDisabled: Story = {
  render: () => {
    const Demo = () => {
      const [selected, setSelected] = useState<string[]>(['basic']);
      return (
        <CheckboxGroup
          label="Plan Features"
          options={[
            { value: 'basic', label: 'Basic features', disabled: true },
            { value: 'advanced', label: 'Advanced features' },
            { value: 'premium', label: 'Premium features', explainer: 'Requires upgrade' },
          ]}
          value={selected}
          onChange={setSelected}
        />
      );
    };
    return <Demo />;
  },
};
